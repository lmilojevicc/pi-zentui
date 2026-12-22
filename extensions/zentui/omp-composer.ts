import type { Theme } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { ACCENT_RAIL_CHROME_WIDTH, renderAccentRailEditorFrame } from "./accent-rail-editor.ts";
import type { ZentuiConfig } from "./config.ts";
import { bashModeLabel } from "./format.ts";
import { type MinimalistEditorMetadata, renderMinimalistFrame } from "./minimalist-editor.ts";
import {
	type EditorMeta,
	polishedGutterWidth,
	renderPolishedEditorFrame,
} from "./polished-frame.ts";

export const OMP_COMPOSER_SHAPE_ID = "zentui";

type ComposerShape = Parameters<ExtensionAPI["registerComposerShape"]>[0];
type ChromeContext = Parameters<NonNullable<ComposerShape["top"]>>[0];
type RowContext = Parameters<ComposerShape["row"]>[0];

/** Live values the composer chrome reads while painting. */
export type OmpComposerSnapshot = {
	meta: EditorMeta;
	minimalist: MinimalistEditorMetadata;
	thinkingLevel?: string;
	inputText: string;
};

export type OmpComposerHost = {
	readonly config: ZentuiConfig;
	/** Draw OMP's own status line under the frame. */
	readonly nativeStatus: boolean;
	/** Costs a pass over the session's metadata; only rows that show it should ask. */
	snapshot(): OmpComposerSnapshot;
};

/** The Pi theme surface Zentui calls, over OMP's TSP theme. */
export function ompThemeAsPi(theme: ChromeContext["theme"]): Theme {
	return {
		fg: (color: string, text: string) => theme.fg(color, text),
		bg: (color: string, text: string) => theme.bg(color, text),
		bold: (text: string) => theme.style("strong", text),
		italic: (text: string) => theme.style("em", text),
		underline: (text: string) => theme.style("underline", text),
	} as unknown as Theme;
}

const isMinimalist = (config: ZentuiConfig) => config.components.editor.style === "minimalist";

function gutterWidth(config: ZentuiConfig): number {
	switch (config.components.editor.style) {
		case "accent-rail":
			return ACCENT_RAIL_CHROME_WIDTH;
		case "minimalist":
			return 0;
		default:
			return polishedGutterWidth(config);
	}
}

/**
 * One OMP composer shape that paints the configured Zentui editor style. Rows come from
 * the same pure frame renderers Pi uses, fed the composer's own text rows.
 */
export function createZentuiComposerShape(
	host: OmpComposerHost,
): ComposerShape & { readonly label: string } {
	const frameOptions = (cx: ChromeContext, editorLines: string[]) => {
		const snapshot = host.snapshot();
		return {
			snapshot,
			options: {
				width: cx.width,
				editorLines,
				uiTheme: ompThemeAsPi(cx.theme),
				config: host.config,
				borderColor: (text: string) => cx.border(text),
			},
		};
	};
	const polished = (cx: ChromeContext, editorLines: string[]) => {
		const { snapshot, options } = frameOptions(cx, editorLines);
		return renderPolishedEditorFrame({
			...options,
			modelMeta: snapshot.meta,
			thinkingLevel: snapshot.thinkingLevel,
			shellMode: bashModeLabel(snapshot.inputText) !== "",
		});
	};
	const minimalist = (cx: ChromeContext, editorLines: string[]) => {
		const { snapshot, options } = frameOptions(cx, editorLines);
		return renderMinimalistFrame({
			...options,
			inputText: snapshot.inputText,
			metadata: { ...snapshot.minimalist, thinkingLevel: snapshot.thinkingLevel },
		});
	};
	// Below these widths a renderer returns the bare editor rows instead of chrome.
	const framed = (cx: ChromeContext, config: ZentuiConfig) =>
		cx.width > (isMinimalist(config) ? 4 : 2);

	const contentRows = (cx: RowContext, config: ZentuiConfig): string[] => {
		const line = `${cx.text}${cx.pad}`;
		if (!framed(cx, config) && config.components.editor.style !== "accent-rail") return [line];
		switch (config.components.editor.style) {
			case "accent-rail":
				return renderAccentRailEditorFrame({
					width: cx.width,
					editorLines: [line],
					uiTheme: ompThemeAsPi(cx.theme),
					config,
				}).slice(0, 1);
			case "minimalist":
				return [minimalist(cx, [line])[1] ?? line];
			default: {
				// The low-rail prompt only shows on the first row, so give later rows a predecessor.
				const frame = polished(cx, cx.first ? [line] : ["", line]);
				const at = cx.first ? 2 : 3;
				const row = frame[at] ?? line;
				return cx.last ? [row, ...frame.slice(at + 1, at + 3)] : [row];
			}
		}
	};
	const frameBottom = (cx: ChromeContext, config: ZentuiConfig) => {
		if (!framed(cx, config)) return undefined;
		switch (config.components.editor.style) {
			case "accent-rail":
				return undefined;
			case "minimalist":
				return minimalist(cx, []).at(-1);
			default:
				return polished(cx, []).at(-1);
		}
	};
	// OMP places its status line by the user's configured shape, not by this one, so the frame
	// draws the content OMP hands it. It takes the bottom row; the frame's own moves up one.
	const nativeStatus = (cx: ChromeContext) => (host.nativeStatus ? cx.status?.content : undefined);

	return {
		id: OMP_COMPOSER_SHAPE_ID,
		label: "Zentui",
		description: "Zentui editor style from zentui.json",
		// Also repaints the composer when OMP's model, usage or Git facts change.
		statusAttachment: "top-band",
		bottomBar: "none",
		paddingX: 0,
		get sideBorders() {
			return isMinimalist(host.config);
		},
		// Plain cells: the frame renderers paint the rail or prompt inside each row.
		get gutter() {
			return " ".repeat(gutterWidth(host.config));
		},
		sideWidth: () => (isMinimalist(host.config) ? 2 : 0),
		top(cx) {
			const { config } = host;
			if (!framed(cx, config)) return undefined;
			switch (config.components.editor.style) {
				case "accent-rail":
					return undefined;
				case "minimalist":
					return minimalist(cx, [])[0];
				default:
					return polished(cx, [])[0];
			}
		},
		row(cx: RowContext) {
			const { config } = host;
			const rows = contentRows(cx, config);
			const below = cx.last && nativeStatus(cx) !== undefined ? frameBottom(cx, config) : undefined;
			return below === undefined ? rows : [...rows, below];
		},
		bottom: (cx) => nativeStatus(cx) ?? frameBottom(cx, host.config),
	};
}
