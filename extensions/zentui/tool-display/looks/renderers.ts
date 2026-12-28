import type { Theme } from "@earendil-works/pi-coding-agent";
import { type Component, truncateToWidth } from "@earendil-works/pi-tui";
import {
	type ChangeResources,
	changeRows,
	finishedChange,
	pendingChange,
	type ToolDisplayRenderContext,
} from "../changes.ts";
import { renderEditDiffResult } from "../diff-renderer.ts";
import type { ToolRenderers } from "../host-contract.ts";
import { lookForKind } from "../presets.ts";
import { expandKeyLabel } from "../render-utils.ts";
import type { ToolDisplayConfig, ToolLook } from "../types.ts";
import { drawCodemode } from "./codemode.ts";
import { type DrawnLook, drawCall } from "./draw.ts";
import { callFacts, plainText, type ToolResult, toolKind } from "./facts.ts";
import { spinnerFrame, statusMarks } from "./rows.ts";
import type { ScriptDiffs } from "./script-diffs.ts";

const HIDDEN: string[] = [];
const MAX_EXPANDED_LINES = 20_000;

const SECOND = 1000;
const SPINNER_INTERVAL = 100;

/** Redraws running rows. One timer serves every row and stops with the last. */
export class RunningClock {
	private readonly rows = new Map<object, { startedAt: number; redraw: () => void }>();
	private timer: ReturnType<typeof setInterval> | undefined;
	private interval = 0;
	/** Counts redraws; all spinners show the same frame. */
	tick = 0;
	start(row: object, redraw: () => void, interval = SECOND): void {
		const known = this.rows.get(row);
		this.rows.set(row, { startedAt: known?.startedAt ?? Date.now(), redraw });
		if (this.timer && this.interval === interval) return;
		if (this.timer) clearInterval(this.timer);
		this.interval = interval;
		this.timer = setInterval(() => {
			this.tick++;
			for (const { redraw } of Array.from(this.rows.values())) redraw();
		}, interval);
		this.timer.unref?.();
	}
	stop(row: object): void {
		this.rows.delete(row);
		if (this.rows.size === 0) this.clear();
	}
	elapsed(row: object): number | undefined {
		const startedAt = this.rows.get(row)?.startedAt;
		return startedAt === undefined ? undefined : Date.now() - startedAt;
	}
	clear(): void {
		this.rows.clear();
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
	}
}

export interface LookResources extends ChangeResources {
	clock: RunningClock;
	scriptDiffs: ScriptDiffs;
	/** Whether Zentui's icon mode allows Nerd Font icons. Read on every draw. */
	nerdIcons?(): boolean;
	/** Called whenever the host updates a call, before it is drawn. */
	onCall?(args: unknown, context: ToolDisplayRenderContext): void;
}
interface Row {
	/** Goes up with every host callback; drawn rows are reused until it does. */
	version: number;
	result?: ToolResult;
	/** The parsed diff, so a new pane width only lays it out again. */
	change?: { key: readonly unknown[]; component: Component | undefined };
}

/** The diff renderer tints rows against Pi's tool box; these looks have none. */
function withoutBox(theme: Theme): Theme {
	return {
		fg: theme.fg.bind(theme),
		bg: theme.bg?.bind(theme),
		bold: theme.bold.bind(theme),
		italic: theme.italic?.bind(theme),
		underline: theme.underline?.bind(theme),
		getFgAnsi: theme.getFgAnsi?.bind(theme),
		getBgAnsi: () => "\x1b[49m",
	} as unknown as Theme;
}
const bare = (row: string) => row.replace(/\x1b\[[0-9;:]*m/g, "").trim();
/** Every look already names the file and counts its changes, so the diff keeps only its lines. */
export function diffBody(rows: readonly string[]): string[] {
	const body = [...rows];
	const drop = (end: boolean, test: (text: string) => boolean) => {
		while (body.length && test(bare(body[end ? body.length - 1 : 0]))) body.splice(end ? -1 : 0, 1);
	};
	drop(false, (text) => !text || /^↳ (?:diff|written|created|overwritten)\b/.test(text));
	drop(false, (text) => /^─+$/.test(text));
	drop(true, (text) => !text || /^─+$/.test(text));
	return body;
}

/**
 * Draws a call by itself, without Pi's tool box. Rows follow the current config, so switching
 * between looks updates them in place; a row keeps its look if its kind goes back to Pi,
 * because Pi only builds its box when the transcript is rebuilt.
 */
export function createLookRenderers(
	name: string,
	initial: DrawnLook,
	getConfig: () => ToolDisplayConfig,
	resources: LookResources,
): ToolRenderers {
	const kind = toolKind(name);
	const { clock, scriptDiffs } = resources;
	const rows = new WeakMap<object, Row>();
	let lastLook = initial;
	const currentLook = (config: ToolDisplayConfig): DrawnLook => {
		const look: ToolLook = config.enabled ? lookForKind(config, kind) : "pi";
		if (look !== "pi") lastLook = look;
		return lastLook;
	};
	const rowOf = (context: ToolDisplayRenderContext): Row => {
		const key = context.state as object;
		let row = rows.get(key);
		if (!row) {
			row = { version: 0 };
			rows.set(key, row);
		}
		return row;
	};

	const change = (
		row: Row,
		args: unknown,
		context: ToolDisplayRenderContext,
		theme: Theme,
		config: ToolDisplayConfig,
	): ((width: number) => string[]) | undefined => {
		if (name !== "edit" && name !== "write") return undefined;
		const key = [row.version, config, theme];
		if (!row.change || key.some((value, i) => value !== row.change?.key[i])) {
			const change = { name, args, context, theme: withoutBox(theme), config, resources } as const;
			row.change = {
				key,
				component: context.isPartial ? pendingChange(change) : finishedChange(change, row.result),
			};
		}
		const { component } = row.change;
		return component && ((width) => diffBody(changeRows(component, width)));
	};
	const draw = (
		row: Row,
		args: unknown,
		context: ToolDisplayRenderContext,
		theme: Theme,
		config: ToolDisplayConfig,
		paneWidth: number,
	): string[] => {
		// Pi draws its scrollbar over the last column.
		const width = paneWidth > 20 ? paneWidth - 1 : paneWidth;
		const running = context.isPartial;
		const failed = !running && context.isError;
		const elapsed = running ? clock.elapsed(context.state) : context.durationMs;
		const look = currentLook(config);
		const icons = statusMarks(config.statusIcons, resources.nerdIcons?.() === true);
		const spins = running && config.runningIcon === "braille";
		const marks = spins ? { ...icons, running: spinnerFrame(clock.tick) } : icons;
		const key = expandKeyLabel(context);
		const expandedLines = config.expandedPreviewMaxLines || MAX_EXPANDED_LINES;
		if (kind === "codemode")
			return drawCodemode(look === "card" ? "card" : "block", args, row.result, {
				theme,
				marks,
				spins,
				width,
				expanded: context.expanded,
				key,
				running,
				failed,
				elapsed,
				bashSyntax: config.bashSyntax,
				outputRows: config.bashCollapsedLines,
				scriptRows: config.bashCommandPreviewLines,
				expandedLines,
				diffFor: (callId) => scriptDiffs.get(context.toolCallId, callId),
				drawDiff: (filePath, diff, room) =>
					diffBody(
						renderEditDiffResult(
							{ diff },
							{ expanded: context.expanded, filePath, highlighter: resources.highlighter },
							{ ...config, expandKey: key },
							withoutBox(theme) as never,
							"",
						).render(Math.max(1, room)),
					),
			});
		const facts = callFacts(name, args, row.result, { running, failed, cwd: context.cwd }, theme);
		return drawCall(look, facts, {
			theme,
			marks,
			spins,
			width,
			expanded: context.expanded,
			key,
			cwd: context.cwd,
			elapsed,
			bashSyntax: config.bashSyntax,
			outputRows: config.bashCollapsedLines,
			previewRows: config.previewLines,
			commandRows: config.bashCommandPreviewLines,
			expandedLines,
			change: failed ? undefined : change(row, args, context, theme, config),
		});
	};
	/** Drawing must never break the session: a call that can't be drawn shows its name and output. */
	const fallback = (row: Row, width: number): string[] => {
		const content = Array.isArray(row.result?.content) ? row.result.content : [];
		const text = content
			.map((block) => (block?.type === "text" && typeof block.text === "string" ? block.text : ""))
			.join("\n");
		return [name, ...(text ? plainText(text, 4000).split("\n") : [])].map((line) =>
			truncateToWidth(line, Math.max(1, width), "…"),
		);
	};

	return {
		renderShell: "self",
		renderCall(args, theme, context) {
			const row = rowOf(context);
			row.version++;
			resources.onCall?.(args, context);
			if (context.isPartial && context.executionStarted)
				clock.start(
					context.state,
					context.invalidate,
					getConfig().runningIcon === "braille" ? SPINNER_INTERVAL : SECOND,
				);
			else clock.stop(context.state);
			let drawn: { rows: string[]; key: readonly unknown[] } | undefined;
			const component: Component = {
				invalidate() {
					drawn = undefined;
					row.change = undefined;
				},
				render(width) {
					const config = getConfig();
					const key = [
						width,
						row.version,
						config,
						kind === "codemode" ? scriptDiffs.version : 0,
						context.isPartial ? Math.floor((clock.elapsed(context.state) ?? 0) / 1000) : 0,
						context.isPartial && config.runningIcon === "braille" ? clock.tick : 0,
					];
					if (drawn && key.every((value, i) => Object.is(value, drawn?.key[i]))) return drawn.rows;
					let next: string[];
					try {
						next = draw(row, args, context, theme, config, width);
					} catch {
						next = fallback(row, width);
					}
					drawn = { rows: next, key };
					return next;
				},
			};
			return component;
		},
		// The call draws its own result, so a frame can close around both.
		renderResult(result, _options, _theme, context) {
			const row = rowOf(context);
			row.result = result;
			row.version++;
			if (!context.isPartial) clock.stop(context.state);
			return { invalidate() {}, render: () => HIDDEN };
		},
	};
}
