import { CustomEditor, type KeybindingsManager, type Theme } from "@earendil-works/pi-coding-agent";
import {
	type AutocompleteProvider,
	type Component,
	CURSOR_MARKER,
	type EditorComponent,
	type EditorTheme,
	sliceByColumn,
	type TUI,
	visibleWidth,
} from "@earendil-works/pi-tui";
import { ACCENT_RAIL_CHROME_WIDTH, renderAccentRailEditorFrame } from "./accent-rail-editor.ts";
import type { CodexQuota } from "./codex-quota.ts";
import { renderCodexQuota } from "./codex-quota-display.ts";
import { omitTrailingNativeCompletionCountRow } from "./completion-menu.ts";
import { type EditorStyle, isRailEditorStyle, type ZentuiConfig } from "./config.ts";
import {
	EditorMouseForwarder,
	type EditorMouseHandler,
	editorMouseCells,
	rememberEditorMouseLayout,
} from "./editor-mouse.ts";
import { bashModeLabel } from "./format.ts";
import {
	type HostStatusIndicator,
	isNonWorkingHostStatus,
	parseHostStatusIndicator,
	renderHostStatusBorderLabel,
	renderHostStatusRows,
	resolveHostStatusPlacement,
} from "./host-status.ts";
import { type DraftSource, paintDraft } from "./live-markdown.ts";
import { type MinimalistEditorMetadata, renderMinimalistFrame } from "./minimalist-editor.ts";
import {
	isPanelStyle,
	PANEL_MIN_WIDTH,
	panelEditorRows,
	panelGeometry,
	renderPanelEditor,
} from "./panel-editor.ts";
import {
	clampRenderedLines,
	type EditorMeta,
	getEditorChromeWidths,
	isLowRailPolishedStyle,
	MIN_WORKING_LINE_BORDER_WIDTH,
	polishedGeometry,
	renderPolishedEditorFrame,
	selectedPolishedConfig,
	type ViewportCounts,
} from "./polished-frame.ts";
import { safeThemeFg } from "./style.ts";

export {
	composeEditorMetadataLine,
	editorWantsContext,
	renderPolishedEditorFrame,
} from "./polished-frame.ts";
export type { EditorMeta, PolishedEditorFrameOptions, ViewportCounts } from "./polished-frame.ts";

const LEGACY_SPLIT_POLISHED_FRAME = Symbol.for("pi-zentui.polished-frame");

type PolishedFrameSplit = {
	editorLines: string[];
	/** Logical, unframed autocomplete payload rows owned by this module. */
	trailingLines: string[];
	viewport: ViewportCounts;
	nativeStatusLine?: string;
};

type PolishedFrameProvenance = {
	rows: readonly string[];
	split: PolishedFrameSplit;
};

const POLISHED_FRAME_SPLITS = new WeakMap<readonly string[], PolishedFrameProvenance>();

type AutocompleteListInternals = Pick<Component, "render">;

type AutocompleteEditorInternals = {
	autocompleteList?: AutocompleteListInternals;
	debugChildren?: readonly AutocompleteListInternals[];
	isShowingAutocomplete?: () => boolean;
	getPaddingX?: () => number;
	getBorderStyle?: () => unknown;
} & DraftSource;

type AutocompleteCapture = {
	compatible: boolean;
	called: number;
	rows: string[];
};

type WrappedEditor = EditorComponent &
	AutocompleteEditorInternals & {
		handleMouse?: EditorMouseHandler;
		focused?: boolean;
		onEscape?: () => void;
		onCtrlD?: () => void;
		onPasteImage?: () => void;
		onExtensionShortcut?: (data: string) => boolean;
		actionHandlers?: Map<unknown, () => void>;
		wantsKeyRelease?: boolean;
		disableSubmit?: boolean;
		getLines?: () => string[];
		getCursor?: () => unknown;
		getMode?: () => unknown;
		getPaddingX?: () => number;
		getAutocompleteMaxVisible?: () => number;
		addToHistory?: (text: string) => void;
		getExpandedText?: () => string;
		insertTextAtCursor?: (text: string) => void;
		setAutocompleteProvider?: (provider: AutocompleteProvider) => void;
		setPaddingX?: (padding: number) => void;
		setAutocompleteMaxVisible?: (maxVisible: number) => void;
		setWorkingStatusIndicator?: (
			indicator: Parameters<CustomEditor["setWorkingStatusIndicator"]>[0],
		) => void;
	};

type PolishedFrameOptions = {
	width: number;
	baseWidth: number;
	baseRendered: readonly string[];
	autocompleteSource: AutocompleteEditorInternals;
	autocompleteCapture?: AutocompleteCapture;
	uiTheme: Theme;
	config: ZentuiConfig;
	modelMeta: EditorMeta;
	thinkingLevel: string | undefined;
	rightStatus?: string;
	shellMode?: boolean;
	ownedFrame?: PolishedFrameSplit;
	trustedBaseFrame?: boolean;
	getWorkingLineFrame: () => string | undefined;
	reportWorkingLineBorder: (active: boolean) => void;
	getHostStatusIndicator?: () => HostStatusIndicator | undefined;
	borderColor?: (text: string) => string;
};

type PolishedFrameResult = {
	lines: string[];
	decorated: boolean;
};

type AccentRailFrameAdapterOptions = {
	codexQuota?: CodexQuota;
	width: number;
	baseWidth: number;
	baseRendered: readonly string[];
	autocompleteSource: AutocompleteEditorInternals;
	autocompleteCapture?: AutocompleteCapture;
	uiTheme: Theme;
	config: ZentuiConfig;
	rightStatus?: string;
	ownedFrame?: PolishedFrameSplit;
	trustedBaseFrame?: boolean;
	getHostStatusIndicator?: () => HostStatusIndicator | undefined;
};

type MinimalistFrameAdapterOptions = {
	width: number;
	baseWidth: number;
	baseRendered: readonly string[];
	autocompleteSource: AutocompleteEditorInternals;
	autocompleteCapture?: AutocompleteCapture;
	uiTheme: Theme;
	config: ZentuiConfig;
	inputText: string;
	getMetadata: () => MinimalistEditorMetadata;
	reportWorkingLineBorder: (active: boolean) => void;
	ownedFrame?: PolishedFrameSplit;
	trustedBaseFrame?: boolean;
	getHostStatusIndicator?: () => HostStatusIndicator | undefined;
	borderColor?: (text: string) => string;
};

type PanelFrameAdapterOptions = {
	width: number;
	source: AutocompleteEditorInternals & Pick<EditorComponent, "getText">;
	renderBase: (width: number) => readonly string[];
	/** Checks a wrapped editor's rows; Zentui's own editor needs no check. */
	inspect?: (rendered: readonly string[]) => { safe: boolean; ownedFrame?: PolishedFrameSplit };
	getRightStatus?: (rendered: readonly string[]) => string | undefined;
	uiTheme: Theme;
	config: ZentuiConfig;
	getModelMeta: () => EditorMeta;
	getThinkingLevel: () => string | undefined;
	getHostStatusIndicator: () => HostStatusIndicator | undefined;
	borderColor?: (text: string) => string;
};

type AutocompleteCount = { known: true; count: number } | { known: false };

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((line) => typeof line === "string");
}

function isViewportCounts(value: unknown): value is ViewportCounts {
	if (!value || typeof value !== "object") return false;
	const counts = value as Record<string, unknown>;
	return [counts.above, counts.below].every(
		(count) => count === undefined || (typeof count === "string" && /^[1-9]\d*$/.test(count)),
	);
}

function isPolishedFrameSplit(value: unknown, baseLineCount: number): value is PolishedFrameSplit {
	if (!value || typeof value !== "object") return false;
	const split = value as Record<string, unknown>;
	return (
		isStringArray(split.editorLines) &&
		isStringArray(split.trailingLines) &&
		split.trailingLines.length <= baseLineCount &&
		isViewportCounts(split.viewport)
	);
}

function stripNativeRightPadding(value: string): string {
	return value.replace(/ +$/, "");
}

/** The `editorPaddingX` the native editor was given, before it clamps it to the width. */
function requestedPadding(source: { getPaddingX?: () => number }): number {
	try {
		const padding = source.getPaddingX?.();
		return Number.isFinite(padding) ? Math.max(0, Math.floor(padding as number)) : 0;
	} catch {
		return 0;
	}
}

// Mirrors the native editor's per-render padding clamp: effective horizontal
// padding never exceeds half of the rendered width.
function nativeHorizontalPadding(source: AutocompleteEditorInternals, baseWidth: number): number {
	try {
		if (typeof source.getPaddingX !== "function") return 0;
		const padding = source.getPaddingX.call(source);
		if (!Number.isFinite(padding)) return 0;
		const maxPadding = Math.max(0, Math.floor((baseWidth - 1) / 2));
		return Math.min(Math.max(0, Math.floor(padding)), maxPadding);
	} catch {
		return 0;
	}
}

function autocompleteCount(
	source: AutocompleteEditorInternals,
	capture: AutocompleteCapture | undefined,
	baseRendered: readonly string[],
	baseWidth: number,
): AutocompleteCount {
	try {
		const showing = source.isShowingAutocomplete;
		if (typeof showing !== "function" || !showing.call(source)) return { known: true, count: 0 };
		if (
			!capture?.compatible ||
			capture.called !== 1 ||
			capture.rows.length <= 0 ||
			capture.rows.length >= baseRendered.length
		)
			return { known: false };
		const paddingX = nativeHorizontalPadding(source, baseWidth);
		const leftPadding = " ".repeat(paddingX);
		const suffix = baseRendered.slice(-capture.rows.length);
		const modal = typeof (source as WrappedEditor).getMode === "function";
		if (
			!suffix.every((line, index) => {
				const captured = capture.rows[index];
				const unpadded =
					paddingX > 0 && line.startsWith(leftPadding) ? line.slice(leftPadding.length) : line;
				return (
					captured !== undefined &&
					(line === captured ||
						stripNativeRightPadding(unpadded) === stripNativeRightPadding(captured) ||
						// A modal editor labels the last rendered row, which is the menu's last row.
						(modal && index === suffix.length - 1 && isModeLabelledRow(unpadded, captured)))
				);
			})
		)
			return { known: false };
		return { known: true, count: capture.rows.length };
	} catch {
		return { known: false };
	}
}

// The native editor renders autocomplete rows wrapped in its horizontal
// padding; prefer the raw captured rows so decoration starts at column zero.
function capturedAutocompleteLines(
	capture: AutocompleteCapture | undefined,
	baseRendered: readonly string[],
	count: number,
): string[] {
	if (count <= 0) return [];
	return capture && capture.rows.length === count ? capture.rows : baseRendered.slice(-count);
}

/** @internal Exported only for descriptor-safety regression tests. */
export function renderWithAutocompleteCapture<T>(
	source: AutocompleteEditorInternals,
	render: () => T,
): { value: T; capture?: AutocompleteCapture } {
	let showing = false;
	try {
		showing =
			typeof source.isShowingAutocomplete === "function" &&
			source.isShowingAutocomplete.call(source);
	} catch {
		return { value: render() };
	}
	if (!showing) return { value: render(), capture: { compatible: true, called: 0, rows: [] } };

	let list: AutocompleteListInternals;
	let own: PropertyDescriptor | undefined;
	let predecessor: (...args: unknown[]) => unknown;
	try {
		const candidate = source.autocompleteList ?? source.debugChildren?.[0];
		if (!candidate) return { value: render() };
		own = Object.getOwnPropertyDescriptor(candidate, "render");
		const current = Reflect.get(candidate, "render");
		if (typeof current !== "function") return { value: render() };
		if (own && (!("value" in own) || own.writable !== true)) return { value: render() };
		if (!own && !Object.isExtensible(candidate)) return { value: render() };
		list = candidate;
		predecessor = current as (...args: unknown[]) => unknown;
	} catch {
		return { value: render() };
	}

	const capture: AutocompleteCapture = { compatible: true, called: 0, rows: [] };
	const wrapper = function (this: AutocompleteListInternals, ...args: unknown[]) {
		const result = Reflect.apply(predecessor, this, args);
		capture.called++;
		if (!isStringArray(result)) {
			capture.compatible = false;
			return result;
		}
		capture.rows = [...result];
		return result;
	};
	const installedDescriptor: PropertyDescriptor = {
		...(own ?? { configurable: true, enumerable: false, writable: true }),
		value: wrapper,
	};
	try {
		Object.defineProperty(list, "render", installedDescriptor);
	} catch {
		return { value: render() };
	}

	try {
		return { value: render(), capture };
	} finally {
		let current: PropertyDescriptor | undefined;
		let currentValue: unknown;
		let descriptorKnown = true;
		try {
			current = Object.getOwnPropertyDescriptor(list, "render");
			currentValue = current && "value" in current ? current.value : Reflect.get(list, "render");
		} catch {
			descriptorKnown = false;
			try {
				currentValue = Reflect.get(list, "render");
			} catch {
				currentValue = undefined;
			}
		}
		if (currentValue === wrapper) {
			if (
				!descriptorKnown ||
				!current ||
				current.configurable !== installedDescriptor.configurable ||
				current.enumerable !== installedDescriptor.enumerable ||
				current.writable !== installedDescriptor.writable
			)
				capture.compatible = false;
			try {
				if (own) Object.defineProperty(list, "render", own);
				else if (!Reflect.deleteProperty(list, "render")) capture.compatible = false;
			} catch {
				capture.compatible = false;
			}
		} else {
			// A synchronous third-party replacement wins; captured semantics are no longer trustworthy.
			capture.compatible = false;
		}
	}
}

function isShellModeInput(text: string): boolean {
	return bashModeLabel(text) !== "";
}

/** Visible text: drops SGR/CSI, OSC and APC sequences. Pi 1.4+ marks the fake
 * cursor with zero-width APC markers (`\x1b_pi:fc\x07`) inside editor rows. */
function ansiStrippedText(line: string): string {
	return line
		.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
		.replace(/\x1b[\]_][^\x07\x1b]*(?:\x07|\x1b\\)/g, "");
}

function plainRenderedText(line: string): string {
	return ansiStrippedText(line).replace(/\[\/?[^\]]+\]/g, "");
}

function parseEditorBorder(
	line: string,
	direction: keyof ViewportCounts,
): { count?: string } | undefined {
	const plain = ansiStrippedText(line);
	if (/^─+$/.test(plain)) return {};

	const arrow = direction === "above" ? "↑" : "↓";
	const match = new RegExp(`^─{3,} ${arrow} ([1-9]\\d*) more ─*$`).exec(plain);
	return match?.[1] ? { count: match[1] } : undefined;
}

function vimModeLabel(mode: string): string {
	return mode.trim().toLowerCase() === "visual-line" ? "V-LINE" : mode.trim().toUpperCase();
}

// Modal-editor labels spliced into a native border edge, e.g. ` NORMAL `, ` V-LINE `,
// or ` EX :w_ `. The pending-command tail is recognized but never displayed.
const MODE_LABEL = "(INSERT|NORMAL|VISUAL|V-LINE|EX)(?: [^─]*_)?";
const MODE_LABEL_AT_END = new RegExp(` ${MODE_LABEL} $`);
const MODE_LABEL_AT_START = new RegExp(`^ ${MODE_LABEL} `);

/** A mode label on a border edge, plus the border with the label cells restored to dashes. */
function borderModeLabel(line: string): { mode: string; border: string } | undefined {
	const plain = ansiStrippedText(line);
	// The label replaces border cells; a row without any border cell is never a border.
	if (!plain.includes("─")) return undefined;
	const end = MODE_LABEL_AT_END.exec(plain);
	if (end?.[1]) {
		return {
			mode: end[1],
			border: plain.slice(0, end.index) + "─".repeat(visibleWidth(end[0])),
		};
	}
	const start = MODE_LABEL_AT_START.exec(plain);
	if (start?.[1]) {
		return {
			mode: start[1],
			border: "─".repeat(visibleWidth(start[0])) + plain.slice(start[0].length),
		};
	}
	return undefined;
}

/** `line` is `captured`, truncated where needed, with a mode label written over its end. */
function isModeLabelledRow(line: string, captured: string): boolean {
	const plain = ansiStrippedText(line);
	const label = MODE_LABEL_AT_END.exec(plain);
	if (!label) return false;
	const kept = stripNativeRightPadding(plain.slice(0, label.index));
	return stripNativeRightPadding(ansiStrippedText(captured)).startsWith(kept);
}

function vimBorderMode(line: string): string | undefined {
	const label = borderModeLabel(line);
	return label &&
		(parseEditorBorder(label.border, "above") ?? parseEditorBorder(label.border, "below"))
		? label.mode
		: undefined;
}

function parseBaseEditorBorder(
	source: AutocompleteEditorInternals,
	line: string,
	direction: keyof ViewportCounts,
): { count?: string } | undefined {
	const native = parseEditorBorder(line, direction);
	if (native || typeof (source as WrappedEditor).getMode !== "function") return native;
	// Keep viewport counts when a modal editor spliced its label into a scroll indicator.
	const label = borderModeLabel(line);
	return label ? parseEditorBorder(label.border, direction) : undefined;
}

/** Slice native chrome in terminal cells without dropping the zero-width caret. */
function sliceEditorColumns(line: string, start: number, length: number): string | undefined {
	const markerIndex = line.indexOf(CURSOR_MARKER);
	if (markerIndex < 0) return sliceByColumn(line, start, length, true);
	if (line.indexOf(CURSOR_MARKER, markerIndex + CURSOR_MARKER.length) >= 0) return undefined;
	const before = line.slice(0, markerIndex);
	const after = line.slice(markerIndex + CURSOR_MARKER.length);
	const markerColumn = visibleWidth(before);
	if (markerColumn < start || markerColumn > start + length) return undefined;
	const beforeLength = markerColumn - start;
	return (
		sliceByColumn(before, start, beforeLength, true) +
		CURSOR_MARKER +
		sliceByColumn(after, 0, length - beforeLength, true)
	);
}

type NormalizedBaseFrame = PolishedFrameSplit & { nativeFrame: boolean };

/** Both hosts feed the same unframed payload into the existing style renderers. */
function normalizeBaseFrame(
	baseRendered: readonly string[],
	baseWidth: number,
	source: AutocompleteEditorInternals,
	capture: AutocompleteCapture | undefined,
	ownedFrame: PolishedFrameSplit | undefined,
	trustedBaseFrame: boolean,
): NormalizedBaseFrame | undefined {
	if (ownedFrame) return { ...ownedFrame, nativeFrame: false };
	if (source.getBorderStyle?.() === "band") {
		if (!trustedBaseFrame && source.getPaddingX?.() !== 0) return undefined;
		const autocomplete = autocompleteCount(source, capture, baseRendered, baseWidth);
		if (!autocomplete.known) return undefined;
		const end = baseRendered.length - autocomplete.count;
		if (end < 2) return undefined;
		const editorLines: string[] = [];
		for (let index = 1; index < end; index++) {
			const row = baseRendered[index];
			const plain = ansiStrippedText(row.replaceAll(CURSOR_MARKER, ""));
			if (!plain.startsWith(index === 1 ? "╰─ " : "   ")) return undefined;
			const rowWidth = visibleWidth(row.replaceAll(CURSOR_MARKER, ""));
			if (rowWidth < 3 || rowWidth > baseWidth) return undefined;
			const content = sliceEditorColumns(row, 3, rowWidth - 3);
			if (content === undefined) return undefined;
			editorLines.push(content);
		}
		return {
			editorLines,
			trailingLines: capturedAutocompleteLines(capture, baseRendered, autocomplete.count),
			viewport: {},
			nativeFrame: true,
			nativeStatusLine: baseRendered[0],
		};
	}
	const top = ansiStrippedText(baseRendered[0] ?? "");
	if (top.startsWith("╭")) {
		// The native subclass explicitly selects zero padding. A predecessor with
		// unknown padding is not safe to unwrap: leading spaces may be prompt text.
		if (
			!/^╭.*╮$/.test(top) ||
			visibleWidth(top) !== baseWidth ||
			top.includes(CURSOR_MARKER) ||
			(typeof source.getBorderStyle === "function" && source.getBorderStyle() !== "box") ||
			baseWidth < 4 ||
			(!trustedBaseFrame &&
				(typeof source.getPaddingX !== "function" || source.getPaddingX() !== 0))
		)
			return undefined;
		const editorLines: string[] = [];
		for (let index = 1; index < baseRendered.length; index++) {
			const row = baseRendered[index] ?? "";
			const plain = ansiStrippedText(row.replaceAll(CURSOR_MARKER, ""));
			const rowWidth = visibleWidth(row.replaceAll(CURSOR_MARKER, ""));
			const last = plain.startsWith("╰─") && plain.endsWith("╯");
			if (
				rowWidth < 3 ||
				rowWidth > baseWidth + 1 ||
				(!last && !(plain.startsWith("│") && /[│█]$/.test(plain)))
			)
				return undefined;
			const leftWidth = last ? 2 : 1;
			const content = sliceEditorColumns(row, leftWidth, rowWidth - leftWidth - 1);
			if (content === undefined) return undefined;
			editorLines.push(content);
			if (last) {
				return {
					editorLines,
					trailingLines: baseRendered.slice(index + 1),
					viewport: {},
					nativeFrame: true,
					nativeStatusLine: /[^╭╮─\s]/u.test(top) ? baseRendered[0] : undefined,
				};
			}
		}
		return undefined;
	}
	// Other OMP composer shapes are not Pi frames, even when the source is native.
	if (typeof source.getBorderStyle === "function") return undefined;
	const autocomplete = autocompleteCount(source, capture, baseRendered, baseWidth);
	if (!autocomplete.known) return undefined;
	const frame = autocomplete.count > 0 ? baseRendered.slice(0, -autocomplete.count) : baseRendered;
	if (frame.length < 2) return undefined;
	const parsedTop = parseBaseEditorBorder(source, frame[0] ?? "", "above");
	const parsedBottom = parseBaseEditorBorder(source, frame.at(-1) ?? "", "below");
	if (!trustedBaseFrame && (!parsedTop || !parsedBottom)) return undefined;
	return {
		editorLines: frame.slice(1, -1),
		trailingLines: capturedAutocompleteLines(capture, baseRendered, autocomplete.count),
		viewport: { above: parsedTop?.count, below: parsedBottom?.count },
		nativeFrame: false,
	};
}

/** The base frame, with the draft's Markdown colored when the user wants that. */
function readBaseFrame(
	config: ZentuiConfig,
	uiTheme: Theme,
	...input: Parameters<typeof normalizeBaseFrame>
): NormalizedBaseFrame | undefined {
	const frame = normalizeBaseFrame(...input);
	if (!frame || !config.components.editor.liveMarkdown) return frame;
	try {
		return { ...frame, editorLines: [...paintDraft(frame.editorLines, input[2], uiTheme)] };
	} catch {
		return frame;
	}
}

function rememberNormalizedMouseLayout(
	lines: string[],
	baseRendered: readonly string[],
	frame: NormalizedBaseFrame,
	layout: Parameters<typeof rememberEditorMouseLayout>[4],
): void {
	// OMP's merged bottom has different per-row offsets and completion origins.
	// Until its geometry is exposed, consume decorated clicks rather than send
	// Pi coordinates to a predecessor's native input handler.
	rememberEditorMouseLayout(
		lines,
		baseRendered,
		frame.editorLines.length,
		frame.trailingLines.length,
		frame.nativeFrame ? { body: [], completion: [] } : layout,
	);
}

type PreparedHostStatus = {
	borderFrame?: string;
	rows?: string[];
};

function prepareHostStatus(
	indicator: HostStatusIndicator | undefined,
	config: ZentuiConfig,
	workingLineFrame: string | undefined,
	width: number,
	borderBudget: number,
): PreparedHostStatus {
	if (!indicator) return {};
	const placement = resolveHostStatusPlacement(
		indicator,
		config,
		workingLineFrame,
		width >= MIN_WORKING_LINE_BORDER_WIDTH,
	);
	if (placement === "ignore") return {};
	if (placement === "border") {
		const borderFrame = renderHostStatusBorderLabel(indicator, borderBudget);
		if (borderFrame && visibleWidth(borderFrame) > 0) return { borderFrame };
	}
	const rows = renderHostStatusRows(indicator, width);
	return rows.length > 0 ? { rows } : {};
}

function unwrapPolishedFrameOnly(
	lines: string[],
	config: ZentuiConfig,
	uiTheme: Theme,
	shellMode = false,
): { editorLines: string[]; viewport: ViewportCounts } | undefined {
	if (lines.length < 5) return undefined;
	const top = parseEditorBorder(lines[0] ?? "", "above");
	const bottom = parseEditorBorder(lines.at(-1) ?? "", "below");
	if (!top || !bottom) return undefined;

	const viewport = { above: top.count, below: bottom.count };
	const interior = lines.slice(1, -1);
	if (interior.length < 3) return undefined;

	if (isLowRailPolishedStyle(config.components.editor.style)) {
		if (
			plainRenderedText(interior[0] ?? "").trim() !== "" ||
			plainRenderedText(interior.at(-2) ?? "").trim() !== "" ||
			!(interior.at(-1) ?? "").startsWith(" ")
		)
			return undefined;

		const { prompt, promptWidth } = getEditorChromeWidths(config, uiTheme, "\x1b[0m");
		const continuation = " ".repeat(promptWidth);
		const content = interior.slice(1, -2);
		const unwrapped: string[] = [];
		for (let index = 0; index < content.length; index++) {
			const prefix = index === 0 ? prompt : continuation;
			const line = content[index] ?? "";
			if (prefix && !line.startsWith(prefix)) return undefined;
			unwrapped.push(prefix ? line.slice(prefix.length) : line);
		}
		return { editorLines: unwrapped, viewport };
	}

	const { rail } = getEditorChromeWidths(config, uiTheme, "\x1b[0m", shellMode);
	if (!rail || interior.some((line) => !line.startsWith(rail))) return undefined;
	const unrailed = interior.map((line) => line.slice(rail.length));
	if (
		plainRenderedText(unrailed[0] ?? "").trim() !== "" ||
		plainRenderedText(unrailed.at(-2) ?? "").trim() !== ""
	)
		return undefined;
	return { editorLines: unrailed.slice(1, -2), viewport };
}

function splitPolishedFrame(
	lines: readonly string[],
	config: ZentuiConfig,
	uiTheme: Theme,
	shellMode = false,
): PolishedFrameSplit | undefined {
	if (!parseEditorBorder(lines[0] ?? "", "above")) return undefined;

	for (let bottomIndex = lines.length - 1; bottomIndex >= 4; bottomIndex--) {
		if (!parseEditorBorder(lines[bottomIndex] ?? "", "below")) continue;
		const frame = unwrapPolishedFrameOnly(
			lines.slice(0, bottomIndex + 1),
			config,
			uiTheme,
			shellMode,
		);
		if (frame) return { ...frame, trailingLines: lines.slice(bottomIndex + 1) };
	}
	return undefined;
}

function inspectPolishedFrameProvenance(
	base: WrappedEditor,
	rendered: readonly string[],
	config: ZentuiConfig,
	uiTheme: Theme,
): { safe: boolean; ownedFrame?: PolishedFrameSplit } {
	const provenance = POLISHED_FRAME_SPLITS.get(rendered);
	const provenanceMatches = Boolean(
		provenance &&
		provenance.rows.length === rendered.length &&
		provenance.rows.every((line, index) => line === rendered[index]),
	);
	const ownedFrame = provenanceMatches ? provenance?.split : undefined;
	const unsafe =
		Boolean(provenance && !provenanceMatches) ||
		LEGACY_SPLIT_POLISHED_FRAME in base ||
		// A predecessor may return cached rows from either input mode.
		(!ownedFrame &&
			Boolean(
				splitPolishedFrame(rendered, config, uiTheme) ||
				splitPolishedFrame(rendered, config, uiTheme, true),
			));
	return { safe: !unsafe, ownedFrame };
}

function vimModeColor(mode: string): string {
	switch (mode.toLowerCase()) {
		case "insert":
			return "success";
		case "normal":
			return "accent";
		case "ex":
			return "warning";
		case "replace":
			return "error";
		case "visual":
		case "v-line":
		case "visual-line":
			return "syntaxKeyword";
		default:
			return "muted";
	}
}

/** Styled mode of an editor exposing `getMode()`, preferring the label it displayed. */
function readVimStatus(
	editor: WrappedEditor,
	uiTheme: Theme,
	rendered?: readonly string[],
): string | undefined {
	const displayedMode = rendered?.map(vimBorderMode).findLast(Boolean);
	const mode = displayedMode ?? editor.getMode?.();
	if (typeof mode !== "string") return undefined;
	const normalized = mode.trim();
	if (!normalized) return undefined;
	const label = `${displayedMode ?? vimModeLabel(normalized)} `;
	return safeThemeFg(uiTheme, vimModeColor(normalized), label);
}

function renderAccentRailFrameFromBase({
	codexQuota,
	width,
	baseWidth,
	baseRendered,
	autocompleteSource,
	autocompleteCapture,
	uiTheme,
	config,
	rightStatus,
	ownedFrame,
	trustedBaseFrame = false,
	getHostStatusIndicator,
}: AccentRailFrameAdapterOptions): PolishedFrameResult {
	if (width < ACCENT_RAIL_CHROME_WIDTH + 1) {
		return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	}
	if (ownedFrame && !isPolishedFrameSplit(ownedFrame, baseRendered.length)) {
		return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	}
	const frame = readBaseFrame(
		config,
		uiTheme,
		baseRendered,
		baseWidth,
		autocompleteSource,
		autocompleteCapture,
		ownedFrame,
		trustedBaseFrame,
	);
	if (!frame) return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	const { editorLines, trailingLines: autocompleteLines, viewport } = frame;
	const paddingX = frame.nativeFrame ? 0 : nativeHorizontalPadding(autocompleteSource, baseWidth);
	const quotaRow = renderCodexQuota(codexQuota, uiTheme, config, "editor");
	const quotaVisible = quotaRow && visibleWidth(quotaRow) <= baseWidth - 2 * paddingX;
	const renderedLines = renderAccentRailEditorFrame({
		codexQuota,
		width,
		editorLines,
		autocompleteLines,
		paddingX,
		viewport,
		rightStatus,
		uiTheme,
		config,
	});
	const hostStatusIndicator = getHostStatusIndicator?.();
	const lines = renderedLines.length === 1 ? ["", ...renderedLines, ""] : renderedLines;
	if (frame.nativeStatusLine !== undefined) lines.unshift(frame.nativeStatusLine);
	const hostStatusRows = hostStatusIndicator
		? renderHostStatusRows(hostStatusIndicator, width)
		: [];
	if (hostStatusRows.length > 0) lines.unshift(...hostStatusRows);
	const leadingRows = hostStatusRows.length;
	const bodyStart =
		(renderedLines.length === 1 ? 1 : 0) +
		(config.components.editor.viewportIndicators && viewport.above ? 1 : 0) +
		leadingRows;
	rememberNormalizedMouseLayout(lines, baseRendered, frame, {
		body: editorMouseCells(editorLines.length, ACCENT_RAIL_CHROME_WIDTH, bodyStart),
		completion: editorMouseCells(
			autocompleteLines.length,
			paddingX,
			bodyStart +
				editorLines.length +
				(quotaVisible ? 1 : 0) +
				(rightStatus ? 1 : 0) +
				(config.components.editor.viewportIndicators && viewport.below ? 1 : 0),
		),
	});
	POLISHED_FRAME_SPLITS.set(lines, {
		rows: Object.freeze([...lines]),
		split: {
			editorLines,
			trailingLines: autocompleteLines,
			viewport,
			nativeStatusLine: frame.nativeStatusLine,
		},
	});
	return { lines, decorated: true };
}

function renderMinimalistFrameFromBase({
	width,
	baseWidth,
	baseRendered,
	autocompleteSource,
	autocompleteCapture,
	uiTheme,
	config,
	inputText,
	getMetadata,
	reportWorkingLineBorder,
	ownedFrame,
	trustedBaseFrame = false,
	getHostStatusIndicator,
	borderColor,
}: MinimalistFrameAdapterOptions): PolishedFrameResult {
	if (width <= 4) {
		return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	}
	if (ownedFrame && !isPolishedFrameSplit(ownedFrame, baseRendered.length)) {
		return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	}
	const frame = readBaseFrame(
		config,
		uiTheme,
		baseRendered,
		baseWidth,
		autocompleteSource,
		autocompleteCapture,
		ownedFrame,
		trustedBaseFrame,
	);
	if (!frame) return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	const { editorLines, trailingLines: autocompleteLines, viewport } = frame;
	// Publish safe geometry before reading the controller-gated Working frame.
	reportWorkingLineBorder(
		width >= MIN_WORKING_LINE_BORDER_WIDTH &&
			Boolean(
				ownedFrame ||
				frame.nativeFrame ||
				(typeof autocompleteSource.isShowingAutocomplete === "function" &&
					autocompleteCapture?.compatible),
			),
	);
	const metadata = getMetadata();
	const hostStatusIndicator = getHostStatusIndicator?.();
	const host = prepareHostStatus(
		hostStatusIndicator,
		config,
		metadata.workingLineFrame,
		width,
		Math.max(1, width - 8),
	);
	const frameMetadata = host.borderFrame
		? { ...metadata, workingLineFrame: host.borderFrame }
		: metadata;
	const paddingX = frame.nativeFrame ? 0 : nativeHorizontalPadding(autocompleteSource, baseWidth);
	const lines = renderMinimalistFrame({
		width,
		editorLines,
		autocompleteLines,
		paddingX,
		viewport: config.components.editor.viewportIndicators ? viewport : undefined,
		inputText,
		metadata: frameMetadata,
		uiTheme,
		config,
		borderColor,
	});
	if (frame.nativeStatusLine !== undefined) lines.unshift(frame.nativeStatusLine);
	const statusRows = host.rows ?? [];
	if (statusRows.length > 0) lines.unshift(...statusRows);
	const leadingRows = statusRows.length;
	rememberNormalizedMouseLayout(lines, baseRendered, frame, {
		body: editorMouseCells(editorLines.length, 2, 1 + leadingRows),
		completion: editorMouseCells(
			autocompleteLines.length,
			2 + paddingX,
			editorLines.length + 2 + leadingRows,
		),
	});
	return { lines, decorated: true };
}

function renderPolishedFrame({
	width,
	baseWidth,
	baseRendered,
	autocompleteSource,
	autocompleteCapture,
	uiTheme,
	config,
	modelMeta,
	thinkingLevel,
	rightStatus,
	shellMode = false,
	ownedFrame,
	trustedBaseFrame = false,
	getWorkingLineFrame,
	reportWorkingLineBorder,
	getHostStatusIndicator,
	borderColor,
}: PolishedFrameOptions): PolishedFrameResult {
	if (width <= 2) return { lines: clampRenderedLines(baseRendered, width), decorated: false };

	if (ownedFrame && !isPolishedFrameSplit(ownedFrame, baseRendered.length)) {
		return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	}

	const frame = readBaseFrame(
		config,
		uiTheme,
		baseRendered,
		baseWidth,
		autocompleteSource,
		autocompleteCapture,
		ownedFrame,
		trustedBaseFrame,
	);
	if (!frame) return { lines: clampRenderedLines(baseRendered, width), decorated: false };
	const { editorLines, trailingLines: autocompleteLines, viewport } = frame;
	// Publish safe geometry before reading the controller-gated Working frame.
	reportWorkingLineBorder(
		width >= MIN_WORKING_LINE_BORDER_WIDTH &&
			Boolean(
				ownedFrame ||
				frame.nativeFrame ||
				(typeof autocompleteSource.isShowingAutocomplete === "function" &&
					autocompleteCapture?.compatible),
			),
	);
	const workingLineFrame = getWorkingLineFrame();
	const hostStatusIndicator = getHostStatusIndicator?.();
	const host = prepareHostStatus(
		hostStatusIndicator,
		config,
		workingLineFrame,
		width,
		Math.max(1, width - 6),
	);
	const borderFrame = host.borderFrame ?? workingLineFrame;
	const paddingX = frame.nativeFrame ? 0 : nativeHorizontalPadding(autocompleteSource, baseWidth);
	const { gutter, contentX } = polishedGeometry(config, paddingX);
	const lines = renderPolishedEditorFrame({
		width,
		editorLines,
		autocompleteLines,
		viewport,
		uiTheme,
		config,
		modelMeta,
		thinkingLevel,
		rightStatus,
		workingLineFrame: borderFrame,
		shellMode,
		paddingX,
		borderColor,
	});
	if (frame.nativeStatusLine !== undefined) lines.unshift(frame.nativeStatusLine);
	const statusRows = host.rows ?? [];
	if (statusRows.length > 0) lines.unshift(...statusRows);
	const leadingRows = statusRows.length;
	const palette = selectedPolishedConfig(config)?.completionMenu === "palette";
	const completionCount = palette
		? omitTrailingNativeCompletionCountRow(autocompleteLines).length
		: autocompleteLines.length;
	const menuX = contentX - 2;
	rememberNormalizedMouseLayout(lines, baseRendered, frame, {
		body: editorMouseCells(editorLines.length, gutter, 2 + leadingRows),
		completion: editorMouseCells(
			completionCount,
			palette ? menuX : Math.max(0, menuX),
			editorLines.length + 5 + leadingRows,
		),
	});
	POLISHED_FRAME_SPLITS.set(lines, {
		rows: Object.freeze([...lines]),
		split: {
			editorLines,
			trailingLines: autocompleteLines,
			viewport,
			nativeStatusLine: frame.nativeStatusLine,
		},
	});
	return { lines, decorated: true };
}

/** Filled editors, for both Zentui's own editor and one it wraps. */
function renderPanelFrame({
	width,
	source,
	renderBase,
	inspect,
	getRightStatus,
	uiTheme,
	config,
	getModelMeta,
	getThinkingLevel,
	getHostStatusIndicator,
	borderColor,
}: PanelFrameAdapterOptions): PolishedFrameResult {
	const { left, right } = panelGeometry(config);
	const baseWidth = width - left - right;
	if (width < PANEL_MIN_WIDTH) return { lines: [...renderBase(width)], decorated: false };
	let captured: { value: readonly string[]; capture?: AutocompleteCapture };
	try {
		captured = renderWithAutocompleteCapture(source, () => renderBase(baseWidth));
	} catch {
		return { lines: [...renderBase(width)], decorated: false };
	}
	const baseRendered = captured.value;
	const undecorated = { lines: [...baseRendered], decorated: false };
	try {
		const { safe, ownedFrame } = inspect?.(baseRendered) ?? { safe: true };
		if (!safe || (ownedFrame && !isPolishedFrameSplit(ownedFrame, baseRendered.length)))
			return undecorated;
		const frame = readBaseFrame(
			config,
			uiTheme,
			baseRendered,
			baseWidth,
			source,
			captured.capture,
			ownedFrame,
			inspect === undefined,
		);
		if (!frame) return undecorated;
		const { editorLines, trailingLines: autocompleteLines, viewport } = frame;
		const paddingX = frame.nativeFrame ? 0 : nativeHorizontalPadding(source, baseWidth);
		const text = source.getText();
		const sections = renderPanelEditor({
			width,
			editorLines,
			autocompleteLines,
			viewport,
			uiTheme,
			config,
			modelMeta: getModelMeta(),
			thinkingLevel: getThinkingLevel(),
			rightStatus: getRightStatus?.(baseRendered),
			shellMode: isShellModeInput(text),
			paddingX,
			borderColor,
			empty: text === "",
		});
		const { lines, bodyRow, menuRow } = panelEditorRows(sections);
		// A single railed row gets air around it, as in Accent Rail.
		const air = lines.length === 1 ? 1 : 0;
		if (air) lines.splice(0, 1, "", ...lines, "");
		if (frame.nativeStatusLine !== undefined) lines.unshift(frame.nativeStatusLine);
		// Filled editors have no border to put Pi's status in, so it stays above them.
		const hostStatus = getHostStatusIndicator();
		const statusRows = hostStatus ? renderHostStatusRows(hostStatus, width) : [];
		lines.unshift(...statusRows);
		const leadingRows = statusRows.length;
		rememberNormalizedMouseLayout(lines, baseRendered, frame, {
			body: editorMouseCells(sections.body.length, left, bodyRow + air + leadingRows),
			// Native rows start with two cells for the selection arrow; the panel draws none.
			completion: editorMouseCells(sections.menu.length, left - 2, menuRow + leadingRows),
		});
		POLISHED_FRAME_SPLITS.set(lines, {
			rows: Object.freeze([...lines]),
			split: {
				editorLines,
				trailingLines: autocompleteLines,
				viewport,
				nativeStatusLine: frame.nativeStatusLine,
			},
		});
		return { lines, decorated: true };
	} catch {
		// Decoration is optional; the rows of this render are already complete.
		return undecorated;
	}
}

export class PolishedEditor extends CustomEditor {
	private readonly getModelMeta: () => EditorMeta;
	private readonly getThinkingLevel: () => string | undefined;
	private readonly getMinimalistMetadata: () => MinimalistEditorMetadata;
	private readonly onMinimalistDecorationChange: (active: boolean) => void;
	private readonly getConfig: () => ZentuiConfig;
	private readonly uiTheme: Theme;

	private readonly mouse = new EditorMouseForwarder();
	private workingLineBorderCapable = false;
	private metadataDecorated = false;
	private metadataDecoratedStyle?: EditorStyle;
	private hostStatusIndicator: HostStatusIndicator | undefined;
	/** Pi's working message was moved to its own row on focus loss and can come back. */
	workingStatusRerouted = false;
	private hasBeenFocused = false;
	private pendingLeadingRows = 0;

	constructor(
		tui: TUI,
		theme: EditorTheme,
		keybindings: KeybindingsManager,
		uiTheme: Theme,
		getConfig: () => ZentuiConfig,
		getModelMeta: () => EditorMeta,
		getThinkingLevel: () => string | undefined,
		getMinimalistMetadata: () => MinimalistEditorMetadata = () => ({ cwd: "" }),
		onMinimalistDecorationChange: (active: boolean) => void = () => {},
		private readonly onWorkingLineBorderCapabilityChange: () => void = () => {},
		private readonly onMetadataDecorationChange: () => void = () => {},
		private readonly onHostStatusChange: () => void = () => {},
	) {
		super(tui, theme, keybindings, { paddingX: 0, embedWorkingStatus: true });
		// OMP accepts the legacy constructor but ignores its options argument.
		this.setPaddingX(0);
		this.borderColor = (text: string) => safeThemeFg(uiTheme, "border", text);
		this.uiTheme = uiTheme;
		this.getConfig = getConfig;
		this.getModelMeta = getModelMeta;
		this.getThinkingLevel = getThinkingLevel;
		this.getMinimalistMetadata = getMinimalistMetadata;
		this.onMinimalistDecorationChange = onMinimalistDecorationChange;
		// Pi defines focused as an instance field; observe its public focus lifecycle
		// without shadowing the native cursor's value with a prototype accessor.
		let focused = this.focused;
		this.hasBeenFocused = focused;
		Object.defineProperty(this, "focused", {
			configurable: true,
			enumerable: true,
			get: () => focused,
			set: (value: boolean) => {
				focused = value;
				if (value) {
					this.hasBeenFocused = true;
					if (this.workingStatusRerouted) queueMicrotask(() => this.onHostStatusChange());
				} else {
					this.reportWorkingLineBorder(false);
					if (this.hostStatusIndicator?.kind === "working") {
						queueMicrotask(() => this.onHostStatusChange());
					}
				}
			},
		});
		Object.defineProperty(this, "embedWorkingStatus", {
			configurable: true,
			enumerable: true,
			get: () => !this.hasBeenFocused || this.focused || this.hostStatusIndicator !== undefined,
		});
		// Resolve subclass prototype overrides before installing the instance adapter.
		// Their super call reaches the native prototype directly, so translate once.
		const handleMouse = (this as unknown as { handleMouse?: EditorMouseHandler }).handleMouse;
		if (typeof handleMouse === "function") {
			Object.defineProperty(this, "handleMouse", {
				value: (event: Parameters<EditorMouseHandler>[0]) =>
					this.mouse.forward(this, handleMouse, event),
				writable: true,
				configurable: true,
			});
		}
	}

	/** OMP's native tree adapter falls back to render() for a null description. */
	describe(): null {
		return null;
	}

	setWorkingStatusIndicator(
		indicator: Parameters<CustomEditor["setWorkingStatusIndicator"]>[0],
	): void {
		const previous = this.hostStatusIndicator;
		const next = parseHostStatusIndicator(indicator);
		if (previous === next) return;
		this.hostStatusIndicator = next;
		if (isNonWorkingHostStatus(previous) || isNonWorkingHostStatus(next)) {
			queueMicrotask(() => this.onHostStatusChange());
		}
	}

	hostStatusKind(): string | undefined {
		return this.hostStatusIndicator?.kind;
	}

	hasActiveNonWorkingHostStatus(): boolean {
		return isNonWorkingHostStatus(this.hostStatusIndicator);
	}

	isMetadataDecorated(): boolean {
		return (
			this.metadataDecorated &&
			this.metadataDecoratedStyle === this.getConfig().components.editor.style
		);
	}
	private reportMetadataDecoration(active: boolean): void {
		const style = active ? this.getConfig().components.editor.style : undefined;
		if (this.metadataDecorated === active && this.metadataDecoratedStyle === style) return;
		this.metadataDecorated = active;
		this.metadataDecoratedStyle = style;
		this.onMetadataDecorationChange();
	}

	private reportMinimalistDecoration(active: boolean): void {
		this.onMinimalistDecorationChange(active);
	}

	private renderBase(width: number): string[] {
		return this.mouse.baseRendered(width, super.render(width));
	}

	canEmbedWorkingLineBorder(): boolean {
		return this.focused && this.workingLineBorderCapable;
	}

	private reportWorkingLineBorder = (active: boolean): void => {
		active = active && this.focused;
		if (this.workingLineBorderCapable === active) return;
		this.workingLineBorderCapable = active;
		this.onWorkingLineBorderCapabilityChange();
	};

	private renderFallback(lines: string[], width: number): string[] {
		this.reportMetadataDecoration(false);
		this.reportWorkingLineBorder(false);
		const clamped = clampRenderedLines(lines, width);
		const statusRows = this.hostStatusIndicator
			? renderHostStatusRows(this.hostStatusIndicator, width)
			: [];
		if (statusRows.length === 0) return clamped;
		this.pendingLeadingRows = statusRows.length;
		return clampRenderedLines([...statusRows, ...clamped], width);
	}

	render(width: number): string[] {
		this.pendingLeadingRows = 0;
		try {
			return this.mouse.rendered(this.renderDecorated(width), this.pendingLeadingRows);
		} catch (error) {
			this.reportMetadataDecoration(false);
			this.reportWorkingLineBorder(false);
			throw error;
		}
	}

	private renderDecorated(width: number): string[] {
		const config = this.getConfig();
		if (!config.components.editor.enabled) {
			this.reportMinimalistDecoration(false);
			return this.renderFallback(this.renderBase(width), width);
		}
		if (isPanelStyle(config.components.editor.style)) {
			this.reportMinimalistDecoration(false);
			this.reportWorkingLineBorder(false);
			const result = renderPanelFrame({
				width,
				source: this as unknown as PanelFrameAdapterOptions["source"],
				renderBase: (columns) => this.renderBase(columns),
				uiTheme: this.uiTheme,
				config,
				getModelMeta: this.getModelMeta,
				getThinkingLevel: this.getThinkingLevel,
				getHostStatusIndicator: () => this.hostStatusIndicator,
				borderColor: this.borderColor,
			});
			if (!result.decorated) return this.renderFallback(result.lines, width);
			this.reportMetadataDecoration(!isRailEditorStyle(config.components.editor.style));
			return result.lines;
		}
		if (config.components.editor.style === "accent-rail") {
			this.reportMetadataDecoration(false);
			this.reportWorkingLineBorder(false);
			this.reportMinimalistDecoration(false);
			if (width < ACCENT_RAIL_CHROME_WIDTH + 1) {
				return this.renderFallback(this.renderBase(width), width);
			}
			let captured: { value: string[]; capture?: AutocompleteCapture };
			try {
				captured = renderWithAutocompleteCapture(
					this as unknown as AutocompleteEditorInternals,
					() => this.renderBase(width - ACCENT_RAIL_CHROME_WIDTH),
				);
			} catch {
				return this.renderFallback(this.renderBase(width), width);
			}
			try {
				const result = renderAccentRailFrameFromBase({
					codexQuota: this.getModelMeta().codexQuota,
					width,
					baseWidth: width - ACCENT_RAIL_CHROME_WIDTH,
					baseRendered: captured.value,
					autocompleteSource: this as unknown as AutocompleteEditorInternals,
					autocompleteCapture: captured.capture,
					uiTheme: this.uiTheme,
					config,
					trustedBaseFrame: true,
					getHostStatusIndicator: () => this.hostStatusIndicator,
				});
				if (result.decorated) return result.lines;
			} catch {
				// Decoration is optional; preserve the completed same-render rows below.
			}
			return this.renderFallback(captured.value, width);
		}
		if (config.components.editor.style === "minimalist") {
			if (width <= 4) {
				this.reportMinimalistDecoration(false);
				return this.renderFallback(this.renderBase(width), width);
			}
			let captured: { value: string[]; capture?: AutocompleteCapture };
			try {
				captured = renderWithAutocompleteCapture(
					this as unknown as AutocompleteEditorInternals,
					() => this.renderBase(Math.max(0, width - 4)),
				);
			} catch {
				this.reportMinimalistDecoration(false);
				return this.renderFallback(this.renderBase(width), width);
			}
			try {
				const result = renderMinimalistFrameFromBase({
					width,
					baseWidth: Math.max(0, width - 4),
					baseRendered: captured.value,
					autocompleteSource: this as unknown as AutocompleteEditorInternals,
					autocompleteCapture: captured.capture,
					uiTheme: this.uiTheme,
					config,
					inputText: this.getText(),
					getMetadata: this.getMinimalistMetadata,
					reportWorkingLineBorder: this.reportWorkingLineBorder,
					trustedBaseFrame: true,
					getHostStatusIndicator: () => this.hostStatusIndicator,
					borderColor: this.borderColor,
				});
				this.reportMetadataDecoration(result.decorated);
				this.reportMinimalistDecoration(result.decorated);
				if (!result.decorated) {
					this.reportWorkingLineBorder(false);
					return this.renderFallback(captured.value, width);
				}
				return result.lines;
			} catch {
				this.reportMinimalistDecoration(false);
				return this.renderFallback(captured.value, width);
			}
		}
		this.reportMinimalistDecoration(false);
		if (width <= 2) {
			return this.renderFallback(this.renderBase(width), width);
		}

		const shellMode = isShellModeInput(this.getText());
		const { gutter, endGutter } = polishedGeometry(config, requestedPadding(this));
		const innerWidth = Math.max(0, width - gutter - endGutter);
		let captured: { value: string[]; capture?: AutocompleteCapture };
		try {
			captured = renderWithAutocompleteCapture(this as unknown as AutocompleteEditorInternals, () =>
				this.renderBase(innerWidth),
			);
		} catch {
			return this.renderFallback(this.renderBase(width), width);
		}
		try {
			const result = renderPolishedFrame({
				width,
				baseWidth: innerWidth,
				baseRendered: captured.value,
				autocompleteSource: this as unknown as AutocompleteEditorInternals,
				autocompleteCapture: captured.capture,
				uiTheme: this.uiTheme,
				config,
				modelMeta: this.getModelMeta(),
				getWorkingLineFrame: () => this.getMinimalistMetadata().workingLineFrame,
				reportWorkingLineBorder: this.reportWorkingLineBorder,
				thinkingLevel: this.getThinkingLevel(),
				shellMode,
				trustedBaseFrame: true,
				getHostStatusIndicator: () => this.hostStatusIndicator,
				borderColor: this.borderColor,
			});
			if (result.decorated) {
				this.reportMetadataDecoration(true);
				return result.lines;
			}
		} catch {
			// Decoration is optional; preserve the completed same-render rows below.
		}
		return this.renderFallback(captured.value, width);
	}
}

export class WrappedPolishedEditor implements EditorComponent {
	declare readonly handleMouse?: EditorMouseHandler;
	declare readonly addToHistory?: (text: string) => void;
	declare readonly insertTextAtCursor?: (text: string) => void;
	declare readonly setAutocompleteProvider?: (provider: AutocompleteProvider) => void;
	declare readonly setPaddingX?: (padding: number) => void;
	declare readonly setAutocompleteMaxVisible?: (maxVisible: number) => void;

	get embedWorkingStatus(): boolean {
		return !this.hasBeenFocused || this.focused || this.hostStatusIndicator !== undefined;
	}

	private readonly mouse = new EditorMouseForwarder();
	private workingLineBorderCapable = false;
	private metadataDecorated = false;
	private metadataDecoratedStyle?: EditorStyle;
	private hostStatusIndicator: HostStatusIndicator | undefined;
	/** Pi's working message was moved to its own row on focus loss and can come back. */
	workingStatusRerouted = false;
	private hasBeenFocused = false;
	private pendingLeadingRows = 0;

	constructor(
		private readonly base: WrappedEditor,
		private readonly uiTheme: Theme,
		private readonly getConfig: () => ZentuiConfig,
		private readonly getModelMeta: () => EditorMeta,
		private readonly getThinkingLevel: () => string | undefined,
		private readonly getMinimalistMetadata: () => MinimalistEditorMetadata = () => ({ cwd: "" }),
		private readonly onMinimalistDecorationChange: (active: boolean) => void = () => {},
		private readonly onWorkingLineBorderCapabilityChange: () => void = () => {},
		private readonly onMetadataDecorationChange: () => void = () => {},
		private readonly onHostStatusChange: () => void = () => {},
	) {
		this.hasBeenFocused = Boolean(base.focused);
		if (typeof base.setWorkingStatusIndicator === "function") {
			try {
				base.setWorkingStatusIndicator(undefined);
			} catch {
				// Clearing a predecessor's embedded status is best-effort.
			}
		}
		if (typeof base.handleMouse === "function") {
			this.handleMouse = (event) => {
				const handler = base.handleMouse;
				return typeof handler === "function" ? this.mouse.forward(base, handler, event) : undefined;
			};
		}
		if (typeof base.addToHistory === "function") {
			this.addToHistory = (text) => base.addToHistory?.(text);
		}
		if (typeof base.insertTextAtCursor === "function") {
			this.insertTextAtCursor = (text) => base.insertTextAtCursor?.(text);
		}
		if (typeof base.setAutocompleteProvider === "function") {
			this.setAutocompleteProvider = (provider) => base.setAutocompleteProvider?.(provider);
		}
		if (typeof base.setPaddingX === "function") {
			this.setPaddingX = (padding) => base.setPaddingX?.(padding);
		}
		if (typeof base.setAutocompleteMaxVisible === "function") {
			this.setAutocompleteMaxVisible = (maxVisible) => base.setAutocompleteMaxVisible?.(maxVisible);
		}
	}

	get focused(): boolean {
		return Boolean(this.base.focused);
	}
	set focused(value: boolean) {
		try {
			this.base.focused = value;
		} finally {
			if (value) {
				this.hasBeenFocused = true;
				if (this.workingStatusRerouted) queueMicrotask(() => this.onHostStatusChange());
			} else {
				this.reportWorkingLineBorder(false);
				if (this.hostStatusIndicator?.kind === "working") {
					queueMicrotask(() => this.onHostStatusChange());
				}
			}
		}
	}

	get borderColor(): ((str: string) => string) | undefined {
		return this.base.borderColor;
	}
	set borderColor(value: ((str: string) => string) | undefined) {
		this.base.borderColor = value;
	}

	get onSubmit(): ((text: string) => void) | undefined {
		return this.base.onSubmit;
	}
	set onSubmit(value: ((text: string) => void) | undefined) {
		this.base.onSubmit = value;
	}

	get onChange(): ((text: string) => void) | undefined {
		return this.base.onChange;
	}
	set onChange(value: ((text: string) => void) | undefined) {
		this.base.onChange = value;
	}

	get onEscape(): (() => void) | undefined {
		return this.base.onEscape;
	}
	set onEscape(value: (() => void) | undefined) {
		this.base.onEscape = value;
	}

	get onCtrlD(): (() => void) | undefined {
		return this.base.onCtrlD;
	}
	set onCtrlD(value: (() => void) | undefined) {
		this.base.onCtrlD = value;
	}

	get onPasteImage(): (() => void) | undefined {
		return this.base.onPasteImage;
	}
	set onPasteImage(value: (() => void) | undefined) {
		this.base.onPasteImage = value;
	}

	get onExtensionShortcut(): ((data: string) => boolean) | undefined {
		return this.base.onExtensionShortcut;
	}
	set onExtensionShortcut(value: ((data: string) => boolean) | undefined) {
		this.base.onExtensionShortcut = value;
	}

	get actionHandlers(): Map<unknown, () => void> | undefined {
		return this.base.actionHandlers;
	}
	set actionHandlers(value: Map<unknown, () => void> | undefined) {
		this.base.actionHandlers = value;
	}

	get wantsKeyRelease(): boolean | undefined {
		return this.base.wantsKeyRelease;
	}
	set wantsKeyRelease(value: boolean | undefined) {
		this.base.wantsKeyRelease = value;
	}

	get disableSubmit(): boolean | undefined {
		return this.base.disableSubmit;
	}
	set disableSubmit(value: boolean | undefined) {
		this.base.disableSubmit = value;
	}

	setWorkingStatusIndicator(
		indicator: Parameters<CustomEditor["setWorkingStatusIndicator"]>[0],
	): void {
		const previous = this.hostStatusIndicator;
		const next = parseHostStatusIndicator(indicator);
		if (previous === next) return;
		this.hostStatusIndicator = next;
		if (isNonWorkingHostStatus(previous) || isNonWorkingHostStatus(next)) {
			queueMicrotask(() => this.onHostStatusChange());
		}
	}

	hostStatusKind(): string | undefined {
		return this.hostStatusIndicator?.kind;
	}

	hasActiveNonWorkingHostStatus(): boolean {
		return isNonWorkingHostStatus(this.hostStatusIndicator);
	}

	isMetadataDecorated(): boolean {
		return (
			this.metadataDecorated &&
			this.metadataDecoratedStyle === this.getConfig().components.editor.style
		);
	}
	private reportMetadataDecoration(active: boolean): void {
		const style = active ? this.getConfig().components.editor.style : undefined;
		if (this.metadataDecorated === active && this.metadataDecoratedStyle === style) return;
		this.metadataDecorated = active;
		this.metadataDecoratedStyle = style;
		this.onMetadataDecorationChange();
	}

	private reportMinimalistDecoration(active: boolean): void {
		this.onMinimalistDecorationChange(active);
	}

	private renderBase(width: number): readonly string[] {
		return this.mouse.baseRendered(width, this.base.render(width));
	}

	canEmbedWorkingLineBorder(): boolean {
		return this.focused && this.workingLineBorderCapable;
	}

	private reportWorkingLineBorder = (active: boolean): void => {
		active = active && this.focused;
		if (this.workingLineBorderCapable === active) return;
		this.workingLineBorderCapable = active;
		this.onWorkingLineBorderCapabilityChange();
	};

	private renderFallback(lines: readonly string[], width: number): string[] {
		this.reportMetadataDecoration(false);
		this.reportWorkingLineBorder(false);
		const clamped = clampRenderedLines(lines, width);
		const statusRows = this.hostStatusIndicator
			? renderHostStatusRows(this.hostStatusIndicator, width)
			: [];
		if (statusRows.length === 0) return clamped;
		this.pendingLeadingRows = statusRows.length;
		return clampRenderedLines([...statusRows, ...clamped], width);
	}

	render(width: number): string[] {
		this.pendingLeadingRows = 0;
		try {
			return this.mouse.rendered(this.renderDecorated(width), this.pendingLeadingRows);
		} catch (error) {
			this.reportMetadataDecoration(false);
			this.reportWorkingLineBorder(false);
			throw error;
		}
	}

	private renderDecorated(width: number): string[] {
		const config = this.getConfig();
		if (!config.components.editor.enabled) {
			this.reportMinimalistDecoration(false);
			return this.renderFallback(this.renderBase(width), width);
		}
		if (isPanelStyle(config.components.editor.style)) {
			this.reportMinimalistDecoration(false);
			this.reportWorkingLineBorder(false);
			const result = renderPanelFrame({
				width,
				source: this.base,
				renderBase: (columns) => this.renderBase(columns),
				inspect: (rendered) =>
					inspectPolishedFrameProvenance(this.base, rendered, config, this.uiTheme),
				getRightStatus: (rendered) => readVimStatus(this.base, this.uiTheme, rendered),
				uiTheme: this.uiTheme,
				config,
				getModelMeta: this.getModelMeta,
				getThinkingLevel: this.getThinkingLevel,
				getHostStatusIndicator: () => this.hostStatusIndicator,
				borderColor: this.borderColor,
			});
			if (!result.decorated) return this.renderFallback(result.lines, width);
			this.reportMetadataDecoration(!isRailEditorStyle(config.components.editor.style));
			return result.lines;
		}
		if (config.components.editor.style === "accent-rail") {
			this.reportMetadataDecoration(false);
			this.reportWorkingLineBorder(false);
			this.reportMinimalistDecoration(false);
			if (width < ACCENT_RAIL_CHROME_WIDTH + 1) {
				return this.renderFallback(this.renderBase(width), width);
			}
			let captured: { value: readonly string[]; capture?: AutocompleteCapture };
			try {
				captured = renderWithAutocompleteCapture(this.base, () =>
					this.renderBase(width - ACCENT_RAIL_CHROME_WIDTH),
				);
			} catch {
				return this.renderFallback(this.renderBase(width), width);
			}
			try {
				const provenance = inspectPolishedFrameProvenance(
					this.base,
					captured.value,
					config,
					this.uiTheme,
				);
				if (provenance.safe) {
					const result = renderAccentRailFrameFromBase({
						codexQuota: this.getModelMeta().codexQuota,
						width,
						baseWidth: width - ACCENT_RAIL_CHROME_WIDTH,
						baseRendered: captured.value,
						autocompleteSource: this.base,
						autocompleteCapture: captured.capture,
						uiTheme: this.uiTheme,
						config,
						rightStatus: readVimStatus(this.base, this.uiTheme, captured.value),
						ownedFrame: provenance.ownedFrame,
						getHostStatusIndicator: () => this.hostStatusIndicator,
					});
					if (result.decorated) return result.lines;
				}
			} catch {
				// Decoration is optional; preserve the completed same-render rows below.
			}
			return this.renderFallback(captured.value, width);
		}
		if (config.components.editor.style === "minimalist") {
			if (width <= 4) {
				this.reportMinimalistDecoration(false);
				return this.renderFallback(this.renderBase(width), width);
			}
			let captured: { value: readonly string[]; capture?: AutocompleteCapture };
			try {
				captured = renderWithAutocompleteCapture(this.base, () =>
					this.renderBase(Math.max(0, width - 4)),
				);
			} catch {
				this.reportMinimalistDecoration(false);
				return this.renderFallback(this.renderBase(width), width);
			}
			try {
				const provenance = inspectPolishedFrameProvenance(
					this.base,
					captured.value,
					config,
					this.uiTheme,
				);
				if (provenance.safe) {
					const result = renderMinimalistFrameFromBase({
						width,
						baseWidth: Math.max(0, width - 4),
						baseRendered: captured.value,
						autocompleteSource: this.base,
						autocompleteCapture: captured.capture,
						uiTheme: this.uiTheme,
						config,
						inputText: this.base.getText(),
						getMetadata: this.getMinimalistMetadata,
						reportWorkingLineBorder: this.reportWorkingLineBorder,
						ownedFrame: provenance.ownedFrame,
						getHostStatusIndicator: () => this.hostStatusIndicator,
						borderColor: this.borderColor,
					});
					if (result.decorated) {
						this.reportMetadataDecoration(true);
						this.reportMinimalistDecoration(true);
						return result.lines;
					}
				}
			} catch {
				// Decoration is optional; preserve the completed same-render rows below.
			}
			this.reportMinimalistDecoration(false);
			return this.renderFallback(captured.value, width);
		}
		this.reportMinimalistDecoration(false);
		if (width <= 2) return this.renderFallback(this.renderBase(width), width);

		const shellMode = isShellModeInput(this.base.getText());
		const { gutter, endGutter } = polishedGeometry(config, requestedPadding(this.base));
		const innerWidth = Math.max(0, width - gutter - endGutter);
		let captured: { value: readonly string[]; capture?: AutocompleteCapture };
		try {
			captured = renderWithAutocompleteCapture(this.base, () => this.renderBase(innerWidth));
		} catch {
			return this.renderFallback(this.renderBase(width), width);
		}
		let result: PolishedFrameResult | undefined;
		try {
			const provenance = inspectPolishedFrameProvenance(
				this.base,
				captured.value,
				config,
				this.uiTheme,
			);
			if (provenance.safe) {
				result = renderPolishedFrame({
					width,
					baseWidth: innerWidth,
					baseRendered: captured.value,
					autocompleteSource: this.base,
					autocompleteCapture: captured.capture,
					uiTheme: this.uiTheme,
					config,
					modelMeta: this.getModelMeta(),
					getWorkingLineFrame: () => this.getMinimalistMetadata().workingLineFrame,
					reportWorkingLineBorder: this.reportWorkingLineBorder,
					thinkingLevel: this.getThinkingLevel(),
					rightStatus: readVimStatus(this.base, this.uiTheme, captured.value),
					shellMode,
					ownedFrame: provenance.ownedFrame,
					getHostStatusIndicator: () => this.hostStatusIndicator,
					borderColor: this.borderColor,
				});
			}
		} catch {
			// Decoration is optional; preserve the completed same-render rows below.
		}
		if (result?.decorated) {
			this.reportMetadataDecoration(true);
			return result.lines;
		}
		return this.renderFallback(captured.value, width);
	}

	invalidate(): void {
		this.base.invalidate?.();
	}

	handleInput(data: string): void {
		this.base.handleInput(data);
	}

	getText(): string {
		return this.base.getText();
	}

	setText(text: string): void {
		this.base.setText(text);
	}

	getExpandedText(): string {
		return this.base.getExpandedText?.() ?? this.base.getText();
	}

	getLines(): string[] {
		return this.base.getLines?.() ?? this.base.getText().split("\n");
	}

	getCursor(): unknown {
		return this.base.getCursor?.();
	}

	getMode(): unknown {
		return this.base.getMode?.();
	}

	getPaddingX(): number | undefined {
		return this.base.getPaddingX?.();
	}

	getAutocompleteMaxVisible(): number | undefined {
		return this.base.getAutocompleteMaxVisible?.();
	}
}
