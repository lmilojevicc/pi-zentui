import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { ACCENT_RAIL_FALLBACK } from "./accent-rail-editor.ts";
import { renderCodexQuota } from "./codex-quota-display.ts";
import { indentCompletionRow, omitTrailingNativeCompletionCountRow } from "./completion-menu.ts";
import { componentColor } from "./component-colors.ts";
import type { EditorStyle, ZentuiConfig } from "./config.ts";
import { editorDetail } from "./editor-metadata-format.ts";
import { chipTokens, trimBlanks } from "./editor-positions.ts";
import { effectiveEditorPositions, panelEditorStyle } from "./editor-templates.ts";
import { hostBorderPainter } from "./editor-thinking.ts";
import {
	clampRenderedLines,
	composeEditorMetadataLine,
	editorRowFitter,
	fillLine,
	type PolishedEditorFrameOptions,
	type ViewportCounts,
} from "./polished-frame.ts";
import { opencodeRailGlyphs, resolveEditorRailGlyph } from "./rail-glyph.ts";
import {
	EDITOR_ACCENT_FALLBACK,
	EDITOR_SHELL_RAIL_FALLBACK,
	renderStyleForSourceOrFallback,
	type SourceStyleFallback,
} from "./style.ts";
import {
	hasSurface,
	raisedTextTheme,
	selectedSurface,
	surfaceEdge,
	surfaceRow,
	type Surface,
} from "./surface.ts";
import { truncateToWidth, visibleWidth } from "./text-width.ts";

/** Below this a panel has no room beside its margins, and the native editor stays. */
export const PANEL_MIN_WIDTH = 10;

const PLACEHOLDER = 'Ask anything… "Fix a TODO in the codebase"';
const SHELL_FALLBACK: SourceStyleFallback = { theme: "syntaxKeyword", terminal: "purple" };

export type PanelEditorOptions = Omit<PolishedEditorFrameOptions, "workingLineFrame"> & {
	/** Nothing typed yet, so the panel may suggest something. */
	empty?: boolean;
	/** The draft has more rows than `editorLines`, for a host that asks for them one by one. */
	multiline?: boolean;
	/** Columns the draft uses, when the host's cursor leaves no trace in `editorLines`. */
	usedWidth?: number;
};

/** What the draft's own rows need. */
type PanelBodyOptions = Omit<PanelEditorOptions, "modelMeta">;

/** Editors this module draws. */
export const isPanelStyle = (style: EditorStyle) =>
	style === "double-rail" || panelEditorStyle(style) !== undefined;

/** The rows of a filled editor, by what they belong to. */
export type PanelEditorSections = {
	above: string[];
	body: string[];
	/** An empty row that keeps the menu apart from the draft. */
	gap: string[];
	menu: string[];
	below: string[];
	/** Where the menu opens: over the panel, inside it below the draft, or under it. */
	menuPlace: "over" | "inside" | "under";
	/** Flex only: the details sit beside the draft instead of in a strip. */
	oneLine: boolean;
};

/** All rows in screen order, and where the draft and the menu start. */
export function panelEditorRows(sections: PanelEditorSections): {
	lines: string[];
	bodyRow: number;
	menuRow: number;
} {
	const { above, body, gap, menu, below, menuPlace } = sections;
	const blocks = {
		over: [menu, above, body, gap, below],
		inside: [above, body, gap, menu, below],
		under: [above, body, gap, below, menu],
	}[menuPlace];
	const rowOf = (block: string[]) => blocks.slice(0, blocks.indexOf(block)).flat().length;
	return { lines: blocks.flat(), bodyRow: rowOf(body), menuRow: rowOf(menu) };
}

export type PanelGeometry = {
	/** Cells before the native editor's first column, and after its last. */
	left: number;
	right: number;
	/** Where draft text, metadata and command names start, and how far they stay from the end. */
	contentX: number;
	contentEnd: number;
};

export function panelGeometry(config: ZentuiConfig, paddingX = 0): PanelGeometry {
	const { style, styles } = config.components.editor;
	const railed = style === "opencode-filled" && !styles[style].copyFriendly;
	const left = railed ? 3 : 2;
	return { left, right: 2, contentX: left + paddingX, contentEnd: 2 + paddingX };
}

const APC = /\x1b_[^\x07\x1b]*(?:\x07|\x1b\\)/g;

/** Put the suggestion into a blank draft row, with the cursor on its first letter. */
function placeholderRow(
	line: string,
	paddingX: number,
	width: number,
	paint: (text: string) => string,
): string {
	const room = Math.max(1, width - 2 * paddingX);
	const short = stripVTControlCharacters(truncateToWidth(PLACEHOLDER, Math.max(1, room - 1), ""));
	const text = visibleWidth(PLACEHOLDER) <= room ? PLACEHOLDER : room > 1 ? `${short}…` : short;
	const first = text.slice(0, 1);
	const rest = text.slice(1);
	const visible = stripVTControlCharacters(line.replace(APC, "")).trim();
	// OMP draws its cursor as a bar after the text, so the suggestion follows it.
	if (visible === "▏") return line.replace(/▏ */, (bar) => `${bar[0]}${paint(text)}`).trimEnd();
	if (visible) return line;
	// Pi marks its cursor cell and other hosts reverse it. Without either, the terminal draws its own.
	const cursor = /^(.*?(?:\x1b_pi:fc\x07|\x1b\[7m)) (\x1b_pi:\/fc\x07|\x1b\[(?:0|27)?m)/.exec(line);
	if (cursor) return `${cursor[1]}${first}${cursor[2]}${paint(rest)}`;
	return `${" ".repeat(paddingX)}${(line.match(APC) ?? []).join("")}${paint(text)}`;
}

const accentPainter =
	({ config, uiTheme }: PanelBodyOptions) =>
	(text: string) =>
		renderStyleForSourceOrFallback(
			uiTheme,
			config.components.editor.colorSource,
			componentColor(config, "editor", "accent"),
			EDITOR_ACCENT_FALLBACK,
			text,
		);

/** Block elements that fill the cell from its left; at the right side the panel ends before them. */
const LEFT_BLOCK = /^[▉▊▋▌▍▎▏]$/;

/** Double rail's rail at both ends of a row. */
function doubleRails({ config, uiTheme, shellMode = false }: PanelBodyOptions): {
	start: string;
	end: string;
} {
	const glyph = resolveEditorRailGlyph(config, "double-rail");
	const rail = renderStyleForSourceOrFallback(
		uiTheme,
		config.components.editor.colorSource,
		componentColor(config, "editor", shellMode ? "shellRail" : "rail"),
		shellMode ? EDITOR_SHELL_RAIL_FALLBACK : ACCENT_RAIL_FALLBACK,
		glyph,
	);
	const start = surfaceRow(uiTheme, "panel", rail, 1);
	return { start, end: LEFT_BLOCK.test(glyph) ? rail : start };
}

/** The draft's own rows, which need none of the details around them. */
export function panelEditorBody(options: PanelBodyOptions): string[] {
	const { width, editorLines, uiTheme, config, shellMode = false, paddingX = 0, empty } = options;
	const { style, styles } = config.components.editor;
	const { left } = panelGeometry(config, paddingX);
	if (style === "double-rail") {
		const { start, end } = doubleRails(options);
		return editorLines.map((line) => {
			const content = `${" ".repeat(left - 1)}${line}`;
			return `${start}${surfaceRow(uiTheme, "panel", content, width - 2)}${end}`;
		});
	}
	if (style !== "opencode-filled")
		return editorLines.map((line) =>
			surfaceRow(uiTheme, "panel", `${" ".repeat(left)}${line}`, width),
		);
	const { copyFriendly, rail } = styles[style];
	const paint = shellMode ? shellPainter(options) : accentPainter(options);
	const railCell = copyFriendly ? "" : paint(opencodeRailGlyphs(config, rail).rail);
	const railWidth = copyFriendly ? 0 : 1;
	const suggest = empty && editorLines.length === 1;
	return editorLines.map((line) => {
		const text = suggest
			? placeholderRow(line, paddingX, width - left - 2, (part) => editorDetail(uiTheme, part))
			: line;
		const content = `${" ".repeat(left - railWidth)}${text}`;
		return `${railCell}${surfaceRow(uiTheme, "panel", content, width - railWidth)}`;
	});
}

/** The outer edge of a panel without a rail; a theme without surfaces gets a line there instead. */
function panelEdge(options: PanelEditorOptions, surface: Surface, glyph: "▀" | "▄"): string {
	const { width, uiTheme, config } = options;
	return hasSurface(uiTheme, surface)
		? surfaceEdge(uiTheme, surface, glyph, width)
		: hostBorderPainter(config, uiTheme, options.borderColor)("─".repeat(Math.max(0, width)));
}

function renderPanelSections(options: PanelEditorOptions): PanelEditorSections {
	const { style } = options.config.components.editor;
	switch (style) {
		case "slab":
		case "flex":
			return renderStripPanel(options, style);
		case "chips":
			return renderChipsPanel(options);
		case "double-rail":
			return renderDoubleRailPanel(options);
		default:
			return renderOpencodePanel(options);
	}
}

/** Pure composition of the filled editors, shared by Pi, OMP and the settings preview. */
export function renderPanelEditor(options: PanelEditorOptions): PanelEditorSections {
	const sections = renderPanelSections(options);
	const clamp = (rows: string[]) => clampRenderedLines(rows, options.width);
	const { above, body, gap, menu, below } = sections;
	return {
		...sections,
		above: clamp(above),
		body: clamp(body),
		gap: clamp(gap),
		menu: clamp(menu),
		below: clamp(below),
	};
}

/**
 * Menu rows on the panel's own surface, or on the terminal's when they stand below it. `side`
 * closes them off where they leave the panel.
 */
function panelMenu(
	options: PanelEditorOptions,
	side = "",
	surface: Surface | null = "panel",
): string[] {
	const { width, autocompleteLines = [], uiTheme, config, paddingX = 0 } = options;
	const sideWidth = visibleWidth(side);
	const indent = panelGeometry(config, paddingX).contentX - sideWidth;
	return omitTrailingNativeCompletionCountRow(autocompleteLines).map((line) => {
		const selected = /^(?:(?:\x1b\[|\u009b)[0-9:;]*m)*→ /.test(line);
		const fill = selected ? selectedSurface(uiTheme, surface) : surface;
		const inner = indentCompletionRow(line, indent);
		if (!fill) return fillLine(inner, width);
		return `${side}${surfaceRow(uiTheme, fill, inner, width - 2 * sideWidth)}${side}`;
	});
}

const shellPainter = ({ config, uiTheme }: PanelBodyOptions) => {
	const color = componentColor(config, "editor", "shellRail");
	return (text: string) =>
		renderStyleForSourceOrFallback(
			uiTheme,
			config.components.editor.colorSource,
			color,
			SHELL_FALLBACK,
			text,
		);
};

function renderOpencodePanel(options: PanelEditorOptions): PanelEditorSections {
	const {
		width,
		viewport = {},
		uiTheme,
		config,
		modelMeta,
		thinkingLevel,
		rightStatus,
		shellMode = false,
		paddingX = 0,
	} = options;
	const editor = config.components.editor;
	const style = "opencode-filled";
	const { copyFriendly, rail } = editor.styles["opencode-filled"];
	const { contentX, contentEnd } = panelGeometry(config, paddingX);
	const fill: Surface = "panel";
	const detail = (text: string) => editorDetail(uiTheme, text);
	const shell = shellPainter(options);
	const accent = shellMode ? shell : accentPainter(options);

	const glyphs = opencodeRailGlyphs(config, rail);
	const railCell = copyFriendly ? "" : accent(glyphs.rail);
	const railWidth = copyFriendly ? 0 : 1;
	const row = (content = "") =>
		`${railCell}${surfaceRow(uiTheme, fill, content, width - railWidth)}`;
	const indent = " ".repeat(contentX - railWidth);
	const contentWidth = Math.max(0, width - contentX - contentEnd);

	const fit = editorRowFitter({ config, style, uiTheme, modelMeta, thinkingLevel, shellMode });
	const positions = effectiveEditorPositions(config, style);
	const top = composeEditorMetadataLine(
		fit(
			{ left: positions.topLeft, middle: positions.topMiddle, right: positions.topRight },
			contentWidth,
		),
		undefined,
		contentWidth,
	);
	const shellLabel = shellMode ? shell("Shell") : "";
	const reserved = (rightStatus ? visibleWidth(rightStatus) + 1 : 0) + (shellMode ? 6 : 0);
	const zones = fit(
		{
			left: shellMode ? [] : positions.bottomLeft,
			middle: positions.bottomMiddle,
			right: positions.bottomRight,
		},
		contentWidth - reserved,
	);
	const bottom = composeEditorMetadataLine(
		shellMode ? { ...zones, left: shellLabel } : zones,
		rightStatus,
		contentWidth,
	);

	/** The empty rows around the draft also say how much of it is out of view. */
	const spacer = (direction: keyof ViewportCounts) => {
		const count = editor.viewportIndicators ? viewport[direction] : undefined;
		return row(
			count ? `${indent}${detail(`${direction === "above" ? "↑" : "↓"} ${count} more`)}` : "",
		);
	};
	const content = (line: string) =>
		`${indent}${truncateToWidth(line, contentWidth, "")}${" ".repeat(contentEnd)}`;

	const border = hostBorderPainter(config, uiTheme, options.borderColor);
	const edge = `${copyFriendly ? "" : accent(glyphs.foot)}${surfaceEdge(uiTheme, fill, "▀", width - railWidth)}`;
	return {
		menu: panelMenu(options, copyFriendly ? "" : border(glyphs.rail), "message"),
		above: [...(visibleWidth(top) > 0 ? [row(content(top))] : []), spacer("above")],
		body: panelEditorBody(options),
		gap: [],
		below: [spacer("below"), row(content(bottom)), edge],
		menuPlace: "over",
		oneLine: false,
	};
}

/** Space between two details that belong to different positions or to the editor itself. */
const DETAIL_GAP = 2;
/** The hidden row counts leave when the details would have fewer cells than this. */
const MIN_DETAIL_WIDTH = 16;

const joinDetails = (parts: string[], gap = DETAIL_GAP) =>
	parts.filter((part) => visibleWidth(part) > 0).join(" ".repeat(gap));

/** How much of the draft is out of view, in words. */
function hiddenRows({ config, uiTheme, viewport = {} }: PanelEditorOptions): string {
	if (!config.components.editor.viewportIndicators) return "";
	const counts = [
		viewport.above ? `↑ ${viewport.above}` : "",
		viewport.below ? `↓ ${viewport.below}` : "",
	].filter(Boolean);
	return counts.length > 0 ? editorDetail(uiTheme, `${counts.join(" ")} more`) : "";
}

/** Columns the draft row uses, including the blanks before its cursor. */
function usedColumns(line: string): number {
	const cursor = /\x1b_pi:(?:fc|c)\x07|\x1b\[7m/.exec(line);
	const before = cursor ? visibleWidth(line.slice(0, cursor.index)) + 1 : 0;
	const text = stripVTControlCharacters(line.replace(APC, "")).trimEnd();
	return Math.max(before, visibleWidth(text));
}

/** Slab and Flex: the draft on one surface, its details in a strip of a stronger one. */
function renderStripPanel(
	options: PanelEditorOptions,
	style: "slab" | "flex",
): PanelEditorSections {
	const { width, editorLines, uiTheme, config, rightStatus, shellMode = false } = options;
	const { paddingX = 0, multiline = false, usedWidth = 0 } = options;
	const { left, right, contentX, contentEnd } = panelGeometry(config, paddingX);
	const contentWidth = Math.max(0, width - contentX - contentEnd);
	const draft: Surface = "panel";
	const strip: Surface = "raised";
	const margin = " ".repeat(left);
	const menu = panelMenu(options);
	const top = panelEdge(options, draft, "▄");

	// The label names the mode, so the model keeps its own color.
	const fitOn = (theme: Theme) =>
		editorRowFitter({ ...options, uiTheme: theme, style, shellMode: false });
	const positions = effectiveEditorPositions(config, style);
	const raised = raisedTextTheme(uiTheme);
	const shell = shellMode ? shellPainter(options)("Shell") : "";
	const reserve = (text: string, gap = DETAIL_GAP) => (text ? visibleWidth(text) + gap : 0);
	const reserved = reserve(shell) + reserve(rightStatus ?? "", 1);
	const { bottomLeft, bottomMiddle, bottomRight } = positions;
	const hidden = hiddenRows({ ...options, uiTheme: raised });

	if (style === "flex" && !multiline && editorLines.length <= 1 && !hidden && menu.length === 0) {
		const line = editorLines[0] ?? "";
		const zones = fitOn(uiTheme)(
			{ left: [], middle: [], right: bottomRight },
			contentWidth - reserved - DETAIL_GAP - 1,
			DETAIL_GAP,
		);
		const details = joinDetails([joinDetails([shell, zones.right]), rightStatus ?? ""], 1);
		const detailsWidth = visibleWidth(details);
		// Without details the whole native row stays: its cursor may use the padding at the end.
		const room = width - left - (detailsWidth > 0 ? contentEnd + detailsWidth : right);
		const used = Math.max(usedWidth, usedColumns(line));
		if (detailsWidth === 0 || used + DETAIL_GAP <= room) {
			const row = `${margin}${fillLine(line, room)}${details}`;
			return {
				above: [top],
				body: editorLines.length > 0 ? [surfaceRow(uiTheme, draft, row, width)] : [],
				gap: [],
				menu,
				below: [panelEdge(options, draft, "▀")],
				menuPlace: "inside",
				oneLine: true,
			};
		}
	}

	const counts = contentWidth - reserved - reserve(hidden) >= MIN_DETAIL_WIDTH ? hidden : "";
	const zones = fitOn(raised)(
		{ left: bottomLeft, middle: bottomMiddle, right: bottomRight },
		contentWidth - reserved - reserve(counts),
		DETAIL_GAP,
	);
	// Flex keeps the label where it was beside the draft.
	const details = composeEditorMetadataLine(
		{
			left: joinDetails([style === "slab" ? shell : "", zones.left, counts]),
			middle: zones.middle,
			right: joinDetails([style === "flex" ? shell : "", zones.right]),
		},
		rightStatus,
		contentWidth,
	);
	const content = `${" ".repeat(contentX)}${truncateToWidth(details, contentWidth, "")}`;
	return {
		above: [top],
		body: panelEditorBody(options),
		gap: menu.length > 0 ? [surfaceRow(uiTheme, draft, "", width)] : [],
		menu,
		below: [
			surfaceRow(uiTheme, draft, surfaceEdge(uiTheme, strip, "▄", width), width),
			surfaceRow(uiTheme, strip, content, width),
			panelEdge(options, strip, "▀"),
		],
		menuPlace: "inside",
		oneLine: false,
	};
}

/** Chips: one surface, with every detail on a small one of its own. */
function renderChipsPanel(options: PanelEditorOptions): PanelEditorSections {
	const { width, uiTheme, config, rightStatus, shellMode = false } = options;
	const { paddingX = 0 } = options;
	const { contentX, contentEnd } = panelGeometry(config, paddingX);
	const contentWidth = Math.max(0, width - contentX - contentEnd);
	const fill: Surface = "panel";
	const row = (content = "") => surfaceRow(uiTheme, fill, content, width);
	const inset = (content: string) =>
		row(`${" ".repeat(contentX)}${truncateToWidth(content, contentWidth, "")}`);
	const chip = (text: string) => surfaceRow(uiTheme, "raised", ` ${text} `, visibleWidth(text) + 2);
	const fit = editorRowFitter({
		...options,
		uiTheme: raisedTextTheme(uiTheme),
		style: "chips",
		shellMode: false,
		renderPosition: (tokens, render) =>
			chipTokens(tokens)
				// A group disappears with its value, also when a word was written beside it.
				.map((part) => render([{ kind: "group", tokens: part }]))
				.map((text) => trimBlanks(trimBlanks(text, "end"), "start"))
				.filter(Boolean)
				.map(chip)
				.join(" "),
	});
	const positions = effectiveEditorPositions(config, "chips");
	const top = composeEditorMetadataLine(
		fit(
			{ left: positions.topLeft, middle: positions.topMiddle, right: positions.topRight },
			contentWidth,
		),
		undefined,
		contentWidth,
	);
	const shell = shellMode ? chip(shellPainter(options)("Shell")) : "";
	const reserved =
		(shell ? visibleWidth(shell) + 1 : 0) + (rightStatus ? visibleWidth(rightStatus) + 1 : 0);
	const zones = fit(
		{
			left: positions.bottomLeft,
			middle: positions.bottomMiddle,
			right: positions.bottomRight,
		},
		contentWidth - reserved,
	);
	const bottom = composeEditorMetadataLine(
		{ ...zones, left: joinDetails([shell, zones.left], 1) },
		rightStatus,
		contentWidth,
	);
	const hidden = hiddenRows(options);
	return {
		above: [panelEdge(options, fill, "▄"), ...(visibleWidth(top) > 0 ? [inset(top), row()] : [])],
		body: panelEditorBody(options),
		gap: [],
		menu: panelMenu(options),
		below: [
			inset(`${" ".repeat(Math.max(0, contentWidth - visibleWidth(hidden)))}${hidden}`),
			inset(bottom),
			panelEdge(options, fill, "▀"),
		],
		menuPlace: "inside",
		oneLine: false,
	};
}

/** Double rail: like Accent Rail, with the same rail again where the row ends. */
function renderDoubleRailPanel(options: PanelEditorOptions): PanelEditorSections {
	const { width, uiTheme, config, modelMeta, rightStatus } = options;
	const { paddingX = 0, viewport = {} } = options;
	const editor = config.components.editor;
	const { contentX, contentEnd } = panelGeometry(config, paddingX);
	const contentWidth = Math.max(0, width - contentX - contentEnd);
	const { start, end } = doubleRails(options);
	const inset = (content: string) => {
		const line = `${" ".repeat(contentX - 1)}${content}`;
		return `${start}${surfaceRow(uiTheme, "panel", line, width - 2)}${end}`;
	};
	const hidden = (direction: keyof ViewportCounts) => {
		const count = editor.viewportIndicators ? viewport[direction] : undefined;
		const arrow = direction === "above" ? "↑" : "↓";
		return count ? [inset(editorDetail(uiTheme, `${arrow} ${count} more`))] : [];
	};
	const quota = renderCodexQuota(modelMeta.codexQuota, uiTheme, config, "editor");
	const status = rightStatus
		? composeEditorMetadataLine(EMPTY_ZONES, rightStatus, contentWidth)
		: "";
	return {
		above: hidden("above"),
		body: panelEditorBody(options),
		gap: [],
		menu: panelMenu(options, "", null),
		below: [
			...hidden("below"),
			...(quota && visibleWidth(quota) <= contentWidth ? [inset(quota)] : []),
			...(status ? [inset(status)] : []),
		],
		menuPlace: "under",
		oneLine: false,
	};
}

const EMPTY_ZONES = { left: "", middle: "", right: "" };
