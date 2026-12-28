/* Adapted from pi-tool-display 0.5.0, commit91cef7580078371f8dc49a8607222807ad6a424d.
 * MIT License
 *
 * Copyright (c) 2026 MasuRii
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import type { EditToolDetails, Theme } from "@earendil-works/pi-coding-agent";
import { type Component, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { CodeHighlighter } from "./bounds.ts";
import { renderEditDiffResult, renderWriteDiffResult } from "./diff-renderer.ts";
import type { ToolRenderers } from "./host-contract.ts";
import {
	pendingArgumentLines,
	pendingArgumentRows,
	type PendingRowCache,
} from "./pending-arguments.ts";
import { type PendingPreimages, projectPending } from "./pending.ts";
import { FittedRows, PresentationText as Text } from "./presentation-text.ts";
import { record } from "./presets.ts";
import { expandHint, expandKeyLabel, extractTextOutput } from "./render-utils.ts";
import { boundedContentMetadata } from "./source-bounds.ts";
import type { ToolDisplayConfig } from "./types.ts";

export type ToolDisplayRenderContext = Parameters<NonNullable<ToolRenderers["renderCall"]>>[2];
export interface ChangeResources {
	pending?: PendingPreimages;
	highlighter?: CodeHighlighter;
}
export interface Change {
	name: "write" | "edit";
	args: unknown;
	context: ToolDisplayRenderContext;
	theme: Theme;
	config: ToolDisplayConfig;
	resources: ChangeResources;
}

const MAX_CHANGE_ROWS = 20_000;
const MAX_PENDING_ARGUMENT_ROWS = 8000;
const pendingRowCaches = new WeakMap<object, PendingRowCache>();
/** The host keeps one `state` object per tool row, so parallel calls never share a cache. */
function pendingRowCacheFor(state: unknown): PendingRowCache {
	const key = state !== null && typeof state === "object" ? state : undefined;
	const cache = (key && pendingRowCaches.get(key)) ?? { lines: [] };
	if (key) pendingRowCaches.set(key, cache);
	return cache;
}
function stringField(value: unknown, ...fields: string[]): string | undefined {
	const input = record(value);
	return fields.map((field) => input[field]).find((entry) => typeof entry === "string") as
		| string
		| undefined;
}
const pathOf = (args: unknown) => stringField(args, "file_path", "path");
const message = (text: string) => new Text(text);

/**
 * The text a running write or edit asks for, as far as the model has sent it. It never implies
 * a comparison with disk; `notice` replaces the heading when a comparison was made but the edit
 * does not fit the file.
 */
function requestedText(
	{ name, args, context, theme, config }: Change,
	notice?: string,
): Component | undefined {
	const { expanded } = context;
	const lineLimit = expanded
		? Math.min(config.expandedPreviewMaxLines || 4000, 4000)
		: config.diffCollapsedLines;
	const { lines, capped } = pendingArgumentLines(name, args, lineLimit);
	if (!lines.length && !capped) return undefined;
	const rowLimit = expanded ? MAX_PENDING_ARGUMENT_ROWS : lineLimit;
	const cache = pendingRowCacheFor(context.state);
	const colors = { "": "toolOutput", "- ": "toolDiffRemoved", "+ ": "toolDiffAdded" } as const;
	const heading = message(
		notice
			? theme.fg("warning", notice)
			: theme.fg("muted", `↳ proposed ${name} (file not compared)`),
	);
	const hint = message(
		theme.fg(
			"muted",
			expanded
				? "… (preview capped)"
				: `… (${[expandHint(expandKeyLabel(context)), "preview bounded"].filter(Boolean).join("; ")})`,
		),
	);
	return new FittedRows((width) => {
		const body = pendingArgumentRows(lines, rowLimit, width, cache);
		return [
			...heading.render(width),
			...body.rows.map(({ marker, text }) => theme.fg(colors[marker], text)),
			...(capped || body.capped ? hint.render(width) : []),
		];
	});
}

/** Whether new text is too long to compare, so only its beginning can be shown. */
function tooLong(args: unknown): boolean {
	const { content, edits, newText } = record(args);
	const texts = Array.isArray(edits)
		? edits.slice(0, 4000).map((edit) => record(edit).newText)
		: [content, newText];
	return texts.some((text) => boundedContentMetadata(text).capped);
}

/** What a running write or edit is about to change. */
export function pendingChange(change: Change): Component | undefined {
	const { name, args, context, theme, config, resources } = change;
	if (!context.argsComplete) return requestedText(change);
	if (tooLong(args)) {
		const requested = requestedText(change);
		if (requested) return requested;
	}
	const preimage = resources.pending?.get(context.toolCallId, name, args, context.cwd);
	const projected = projectPending(
		name,
		args,
		preimage ?? { notice: "Preview unavailable: no live preimage." },
	);
	// A refused or unavailable file comparison must not hide the requested text.
	if (projected.notice) {
		// A file that was read but does not fit the edit keeps its warning.
		const compared = preimage && !preimage.notice;
		const requested = requestedText(change, compared ? projected.notice : undefined);
		if (requested) return requested;
	}
	if (projected.notice || typeof projected.nextContent !== "string")
		return message(theme.fg("warning", projected.notice || "Preview unavailable."));
	return renderWriteDiffResult(
		projected.nextContent,
		{
			expanded: context.expanded,
			filePath: pathOf(args) ?? "",
			previousContent: projected.content,
			fileExistedBeforeWrite: projected.exists === true,
			headerLabel: projected.label,
		},
		{ ...config, expandKey: expandKeyLabel(context) },
		theme,
		"",
	);
}

/** What a finished write or edit changed. */
export function finishedChange(change: Change, result: unknown): Component {
	const { name, args, context, theme, resources } = change;
	const config = { ...change.config, expandKey: expandKeyLabel(context) };
	const fallbackText = extractTextOutput(record(result));
	const { expanded } = context;
	const { highlighter } = resources;
	const filePath = pathOf(args);
	if (name === "edit")
		return renderEditDiffResult(
			record(result).details as EditToolDetails | undefined,
			{ expanded, filePath, highlighter },
			config,
			theme,
			fallbackText,
		);
	const content = stringField(args, "content");
	if (content === undefined)
		return message(theme.fg("muted", "↳ write completed • content unavailable"));
	if (boundedContentMetadata(content).capped)
		return message(
			theme.fg("warning", "↳ write completed • diff preview omitted (bounded input limit)"),
		);
	const preimage = resources.pending?.get(context.toolCallId, "write", args, context.cwd);
	const previous = preimage?.notice ? undefined : preimage;
	return renderWriteDiffResult(
		content,
		{
			expanded,
			filePath,
			previousContent: previous?.content,
			fileExistedBeforeWrite: previous?.exists === true,
			headerLabel: previous?.content === undefined ? "written" : undefined,
			highlighter,
		},
		config,
		theme,
		fallbackText,
	);
}

/** The change's rows, never wider than the pane and never more than Pi can lay out. */
export function changeRows(component: Component, width: number): string[] {
	const rows = component.render(width);
	const fitted = rows
		.slice(0, MAX_CHANGE_ROWS)
		.map((row) => (visibleWidth(row) > width ? truncateToWidth(row, width, "") : row));
	if (rows.length > MAX_CHANGE_ROWS)
		fitted.push(truncateToWidth("… (preview output omitted)", width, ""));
	return fitted;
}
