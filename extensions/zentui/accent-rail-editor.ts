import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "./text-width.ts";
import type { CodexQuota } from "./codex-quota.ts";
import { renderCodexQuota } from "./codex-quota-display.ts";
import {
	applyOwnedSurfaceBackground,
	fillTerminalLine,
	renderCompletionRows,
	replaceNativeSelectedPrefix,
} from "./completion-menu.ts";
import { componentColor } from "./component-colors.ts";
import type { ZentuiConfig } from "./config.ts";
import { resolveEditorRailGlyph } from "./rail-glyph.ts";
import { renderStyleForSourceOrFallback, type SourceStyleFallback } from "./style.ts";

export const ACCENT_RAIL_CHROME_WIDTH = 2;

export const ACCENT_RAIL_FALLBACK: SourceStyleFallback = {
	theme: "syntaxNumber",
	terminal: "fg:215",
};

export type AccentRailViewport = {
	above?: string;
	below?: string;
};

export type AccentRailEditorFrameOptions = {
	codexQuota?: CodexQuota;
	width: number;
	editorLines: string[];
	autocompleteLines?: string[];
	/** Padding the native editor drew around `editorLines`; the other rows get the same. */
	paddingX?: number;
	viewport?: AccentRailViewport;
	rightStatus?: string;
	uiTheme: Theme;
	config: ZentuiConfig;
};

function clampLines(lines: string[], width: number): string[] {
	const maxWidth = Math.max(0, width);
	return lines.map((line) => truncateToWidth(line, maxWidth, ""));
}

function viewportLabel(
	direction: "above" | "below",
	count: string | undefined,
): string | undefined {
	if (!count || !/^[1-9]\d*$/.test(count)) return undefined;
	return `${direction === "above" ? "↑" : "↓"} ${count} more`;
}

/** Pure compact accent-rail composition shared by live rendering and settings previews. */
export function renderAccentRailEditorFrame({
	codexQuota,
	width,
	editorLines,
	autocompleteLines = [],
	paddingX = 0,
	viewport = {},
	rightStatus,
	uiTheme,
	config,
}: AccentRailEditorFrameOptions): string[] {
	if (width < ACCENT_RAIL_CHROME_WIDTH + 1) {
		return clampLines([...editorLines, ...autocompleteLines], width);
	}

	const contentWidth = width - ACCENT_RAIL_CHROME_WIDTH;
	const padding = " ".repeat(paddingX);
	const ownWidth = Math.max(0, contentWidth - 2 * paddingX);
	const rail = renderStyleForSourceOrFallback(
		uiTheme,
		config.components.editor.colorSource,
		componentColor(config, "editor", "rail"),
		ACCENT_RAIL_FALLBACK,
		resolveEditorRailGlyph(config, "accent-rail"),
	);
	const above = config.components.editor.viewportIndicators
		? viewportLabel("above", viewport.above)
		: undefined;
	const below = config.components.editor.viewportIndicators
		? viewportLabel("below", viewport.below)
		: undefined;
	const quota = renderCodexQuota(codexQuota, uiTheme, config, "editor");
	const status = rightStatus
		? `${padding}${" ".repeat(Math.max(0, ownWidth - visibleWidth(rightStatus)))}${rightStatus}`
		: undefined;
	const rows = [
		...(above ? [`${padding}${above}`] : []),
		...editorLines,
		...(below ? [`${padding}${below}`] : []),
		...(quota && visibleWidth(quota) <= ownWidth ? [`${padding}${quota}`] : []),
		...(status ? [status] : []),
	];
	const transparent = config.components.editor.styles["accent-rail"].transparent;
	const surface = rows.map((line) => {
		const railCell = transparent ? rail : applyOwnedSurfaceBackground(uiTheme, rail);
		const bodyText = ` ${fillTerminalLine(line, contentWidth)}`;
		const body = transparent ? bodyText : applyOwnedSurfaceBackground(uiTheme, bodyText);
		return `${railCell}${body}`;
	});
	const autocompleteSurface = renderCompletionRows({
		lines: autocompleteLines.map((line) =>
			replaceNativeSelectedPrefix(line, "") === line ? `${padding}${line}` : line,
		),
		width,
		theme: uiTheme,
		selectedPrefix: `${rail} ${padding}`,
		ownedBackground: !transparent,
	});

	return clampLines([...surface, ...autocompleteSurface], width);
}
