import type { Theme } from "@earendil-works/pi-coding-agent";
import type { CodexQuota } from "./codex-quota.ts";
import { renderCompletionPalette } from "./completion-menu.ts";
import { componentColor, editorShellColor } from "./component-colors.ts";
import type { EditorStyle, ZentuiConfig } from "./config.ts";
import { editorMetadataReferences } from "./custom-variable-demand.ts";
import {
	type EditorDetailValues,
	type EditorMetadataValues,
	type EditorMetadataZones,
	renderEditorMetadataTokens,
} from "./editor-metadata-format.ts";
import { type EditorRowTokens, fitEditorRow } from "./editor-positions.ts";
import {
	editorTemplateVariables,
	effectiveEditorPositions,
	type PositionedEditorStyle,
	positionedEditorStyle,
} from "./editor-templates.ts";
import type { ReadonlyFormatToken } from "./footer-format.ts";
import type { HostTemplateValues } from "./host-template-values.ts";
import { resolveEditorFrameRailGlyph } from "./rail-glyph.ts";
import {
	EDITOR_ACCENT_FALLBACK,
	EDITOR_BORDER_FALLBACK,
	renderStyleForSourceOrFallback,
} from "./style.ts";
import { truncateToWidth, visibleWidth } from "./text-width.ts";

// Reserve at least four label cells beside Minimalist metadata.
export const MIN_WORKING_LINE_BORDER_WIDTH = 16;

export type ViewportCounts = {
	above?: string;
	below?: string;
};

export type EditorMeta = {
	codexQuota?: CodexQuota;
	modelLabel: string;
	modelId?: string;
	modelName?: string;
	fastMode?: string;
	providerLabel: string;
	sessionName?: string;
	contextPercent?: number;
	contextWindow?: number;
	inputTokens?: number;
	outputTokens?: number;
	cacheHitRate?: number;
	customVariables?: ReadonlyMap<string, string>;
	hostTemplateValues?: HostTemplateValues;
} & EditorDetailValues;

export type PolishedEditorFrameOptions = {
	width: number;
	editorLines: string[];
	autocompleteLines?: string[];
	viewport?: ViewportCounts;
	uiTheme: Theme;
	config: ZentuiConfig;
	modelMeta: EditorMeta;
	thinkingLevel?: string;
	rightStatus?: string;
	workingLineFrame?: string;
	shellMode?: boolean;
	/** Padding the native editor already drew around `editorLines`. */
	paddingX?: number;
	borderColor?: (text: string) => string;
};

export function clampRenderedLines(lines: readonly string[], width: number): string[] {
	const maxWidth = Math.max(0, width);
	return lines.map((line) => truncateToWidth(line, maxWidth, ""));
}

export function fillLine(content: string, width: number): string {
	const truncated = truncateToWidth(content, Math.max(0, width), "");
	const pad = " ".repeat(Math.max(0, width - visibleWidth(truncated)));
	return `${truncated}${pad}`;
}

export function isLowRailPolishedStyle(style: EditorStyle): boolean {
	return style === "opencode-copy-friendly";
}

export function editorWantsContext(config: ZentuiConfig): boolean {
	const references = editorMetadataReferences(config);
	return references.has("context") || references.has("context_percent");
}

export function selectedPolishedConfig(config: ZentuiConfig) {
	const { style, styles } = config.components.editor;
	return style === "opencode" || style === "opencode-copy-friendly" ? styles[style] : undefined;
}

/** Fits a row of the selected style's positions into the cells it has. */
export function editorRowFitter(options: {
	config: ZentuiConfig;
	style: PositionedEditorStyle;
	uiTheme: Theme;
	modelMeta: EditorMeta;
	thinkingLevel?: string;
	shellMode: boolean;
	/** Draws a whole position its own way, such as in separate chips, with the given renderer. */
	renderPosition?: (
		tokens: readonly ReadonlyFormatToken[],
		render: (tokens: readonly ReadonlyFormatToken[]) => string,
	) => string;
}): (row: EditorRowTokens, budget: number, gap?: number) => EditorMetadataZones {
	const { config, style, uiTheme, modelMeta, thinkingLevel, shellMode, renderPosition } = options;
	const values: EditorMetadataValues = {
		...modelMeta,
		model: modelMeta.modelLabel,
		modelId: modelMeta.modelId ?? "",
		modelName: modelMeta.modelName ?? "",
		provider: modelMeta.providerLabel,
		thinking: thinkingLevel ?? "",
		sessionName: modelMeta.sessionName ?? "",
	};
	const customNames = new Set(Object.keys(editorTemplateVariables(config, style).variables));
	const render = (tokens: readonly ReadonlyFormatToken[]) =>
		renderEditorMetadataTokens(tokens, values, uiTheme, config, shellMode);
	return (row, budget, gap) =>
		fitEditorRow({
			row,
			budget,
			gap,
			customNames,
			render: renderPosition ? (tokens) => renderPosition(tokens, render) : render,
			keepBlanks: renderPosition !== undefined,
		});
}

/** The editor's border color, or Pi's own shell and thinking color when it should adapt. */
export function editorBorderPainter(
	config: ZentuiConfig,
	uiTheme: Theme,
	borderColor: ((text: string) => string) | undefined,
): (text: string) => string {
	const editor = config.components.editor;
	const configured = (text: string) =>
		renderStyleForSourceOrFallback(
			uiTheme,
			editor.colorSource,
			componentColor(config, "editor", "border"),
			EDITOR_BORDER_FALLBACK,
			text,
		);
	if (editor.borderColorMode !== "adaptive" || typeof borderColor !== "function") return configured;
	return (text) => {
		try {
			const rendered = borderColor(text);
			return typeof rendered === "string" ? rendered : configured(text);
		} catch {
			return configured(text);
		}
	};
}

function lowRailPrompt(config: ZentuiConfig, uiTheme: Theme, reset: string): string {
	const promptIcon = config.icons.editorPrompt;
	return promptIcon
		? `${renderStyleForSourceOrFallback(
				uiTheme,
				config.components.editor.colorSource,
				componentColor(config, "editor", "prompt") ?? componentColor(config, "editor", "accent"),
				EDITOR_ACCENT_FALLBACK,
				promptIcon,
			)}${reset} `
		: "";
}

/**
 * Columns of one Outline frame. Pi's `editorPaddingX` moves the draft inside the native editor, so
 * the metadata and the menu take the same padding here, on both sides.
 */
export type PolishedGeometry = {
	/** Cells before the native editor's first column, and after its last. */
	gutter: number;
	endGutter: number;
	/** Where draft text and command names start. */
	contentX: number;
	metadataX: number;
	metadataEnd: number;
};

export function polishedGeometry(config: ZentuiConfig, paddingX = 0): PolishedGeometry {
	if (!isLowRailPolishedStyle(config.components.editor.style)) {
		const gutter = visibleWidth(resolveEditorFrameRailGlyph(config)) + 1;
		const inset = gutter + paddingX;
		return {
			gutter,
			endGutter: 0,
			contentX: inset,
			metadataX: inset,
			metadataEnd: paddingX,
		};
	}
	const icon = config.icons.editorPrompt;
	if (icon) {
		const gutter = visibleWidth(icon) + 1;
		return {
			gutter,
			endGutter: 0,
			contentX: gutter + paddingX,
			metadataX: 1 + paddingX,
			metadataEnd: paddingX,
		};
	}
	// Messages and the Footer start at column one, so an unpadded draft does too.
	const gutter = paddingX > 0 ? 0 : 1;
	const inset = Math.max(1, paddingX);
	return {
		gutter,
		endGutter: gutter,
		contentX: inset,
		metadataX: inset,
		metadataEnd: inset,
	};
}

/** Cells the rail glyph or prompt takes before the first editor column. */
export function polishedGutterWidth(config: ZentuiConfig): number {
	return polishedGeometry(config).gutter;
}

export function getEditorChromeWidths(
	config: ZentuiConfig,
	uiTheme: Theme,
	reset: string,
	shellMode = false,
) {
	const lowRail = isLowRailPolishedStyle(config.components.editor.style);
	const prompt = lowRailPrompt(config, uiTheme, reset);
	const chromeColor = shellMode
		? editorShellColor(config)
		: { color: componentColor(config, "editor", "accent"), fallback: EDITOR_ACCENT_FALLBACK };
	const rail = lowRail
		? ""
		: `${renderStyleForSourceOrFallback(
				uiTheme,
				config.components.editor.colorSource,
				chromeColor.color,
				chromeColor.fallback,
				resolveEditorFrameRailGlyph(config),
			)}${reset} `;
	return {
		prompt,
		promptWidth: visibleWidth(prompt),
		rail,
	};
}

export function composeEditorMetadataLine(
	{ left, middle, right }: EditorMetadataZones,
	rightStatus: string | undefined,
	width: number,
): string {
	const maxWidth = Math.max(0, width);

	// Preserve the legacy no-fill path exactly, including deferring left-only
	// truncation to the style-specific frame clamp below.
	if (!middle && !right) {
		if (!rightStatus) return left;
		const rightStatusWidth = visibleWidth(rightStatus);
		if (rightStatusWidth >= maxWidth) return truncateToWidth(rightStatus, maxWidth, "");

		const leftBudget = Math.max(0, maxWidth - rightStatusWidth - 1);
		const leftText = truncateToWidth(left, leftBudget, "");
		const gap = " ".repeat(Math.max(1, maxWidth - visibleWidth(leftText) - rightStatusWidth));
		return `${leftText}${gap}${rightStatus}`;
	}

	const statusText = rightStatus ? truncateToWidth(rightStatus, maxWidth, "") : "";
	const statusWidth = visibleWidth(statusText);
	const leftBudget = Math.max(0, maxWidth - statusWidth - (statusText && left ? 1 : 0));
	const leftText = truncateToWidth(left, leftBudget, "");
	const leftWidth = visibleWidth(leftText);

	const rightBudget = Math.max(
		0,
		maxWidth - leftWidth - statusWidth - (leftText ? 1 : 0) - (statusText ? 1 : 0),
	);
	const configuredRight = truncateToWidth(right, rightBudget, "");
	const rightText =
		configuredRight && statusText
			? `${configuredRight} ${statusText}`
			: configuredRight || statusText;
	const rightWidth = visibleWidth(rightText);
	const gapWidth = Math.max(0, maxWidth - leftWidth - rightWidth);
	const middleWidth = visibleWidth(middle);
	const minimumMiddleGap = (leftText ? 1 : 0) + (rightText ? 1 : 0);

	if (!middle || middleWidth + minimumMiddleGap > gapWidth) {
		return `${leftText}${" ".repeat(gapWidth)}${rightText}`;
	}

	const availablePadding = gapWidth - middleWidth;
	const minimumLeftPadding = leftText ? 1 : 0;
	const maximumLeftPadding = availablePadding - (rightText ? 1 : 0);
	const leftPadding = Math.min(
		maximumLeftPadding,
		Math.max(minimumLeftPadding, Math.floor(availablePadding / 2)),
	);
	return `${leftText}${" ".repeat(leftPadding)}${middle}${" ".repeat(
		availablePadding - leftPadding,
	)}${rightText}`;
}

export function renderEditorBorder(
	width: number,
	direction: keyof ViewportCounts,
	count: string | undefined,
): string {
	if (!count) return "─".repeat(width);
	const arrow = direction === "above" ? "↑" : "↓";
	const indicator = `─── ${arrow} ${count} more `;
	return `${indicator}${"─".repeat(Math.max(0, width - visibleWidth(indicator)))}`;
}

/** The top border with its positions; without any it is the plain border it always was. */
function renderOutlineTop(options: {
	width: number;
	count: string | undefined;
	workingLine: string | undefined;
	fit: (budget: number, gap: number, only?: "right") => EditorMetadataZones;
	renderBorder: (text: string) => string;
}): string {
	const { width, count, workingLine, fit, renderBorder } = options;
	const tail = (right: string) => `${renderBorder(" ")}${right}${renderBorder(" ──")}`;
	if (workingLine) {
		const label = truncateToWidth(workingLine, width - 6, "…");
		const rest = width - visibleWidth(label) - 4;
		const indicator = count ? visibleWidth(renderEditorBorder(0, "above", count)) : 0;
		const budget = rest - indicator - 5;
		const { right } = budget > 0 ? fit(budget, 0, "right") : { right: "" };
		const shown = right && visibleWidth(right) <= budget ? right : "";
		const border = renderEditorBorder(
			shown ? rest - visibleWidth(shown) - 4 : rest,
			"above",
			count,
		);
		return `${renderBorder("── ")}${label}${renderBorder(` ${border}`)}${shown ? tail(shown) : ""}`;
	}
	const head = count ? renderEditorBorder(0, "above", count) : "";
	const lead = head ? "─ " : "── ";
	const budget = width - visibleWidth(head) - visibleWidth(lead) - 3;
	const zones = budget > 0 ? fit(budget, 3) : { left: "", middle: "", right: "" };
	if (!zones.left && !zones.middle && !zones.right)
		return renderBorder(renderEditorBorder(width, "above", count));
	const left = truncateToWidth(zones.left, budget, "…");
	const rightBudget = budget - visibleWidth(left) - (left ? 3 : 0);
	const right = rightBudget > 0 ? truncateToWidth(zones.right, rightBudget, "…") : "";
	const leftPart = left ? `${renderBorder(lead)}${left}${renderBorder(" ")}` : "";
	const rightPart = right ? tail(right) : "";
	const start = visibleWidth(head) + visibleWidth(leftPart);
	const end = width - visibleWidth(rightPart);
	const middleWidth = visibleWidth(zones.middle);
	const centered = Math.floor((width - middleWidth) / 2);
	// One dash on each side keeps the middle apart from its neighbours.
	const at = Math.max(start + 2, Math.min(centered, end - middleWidth - 2));
	const fill =
		zones.middle && at + middleWidth + 2 <= end
			? `${renderBorder(`${"─".repeat(at - start - 1)} `)}${zones.middle}${renderBorder(` ${"─".repeat(end - at - middleWidth - 1)}`)}`
			: renderBorder("─".repeat(Math.max(0, end - start)));
	return `${head ? renderBorder(head) : ""}${leftPart}${fill}${rightPart}`;
}

/** Pure Opencode frame composition shared by the live editor and settings preview. */
export function renderPolishedEditorFrame({
	width,
	editorLines,
	autocompleteLines = [],
	viewport = {},
	uiTheme,
	config,
	modelMeta,
	thinkingLevel,
	rightStatus,
	workingLineFrame,
	shellMode = false,
	paddingX = 0,
	borderColor,
}: PolishedEditorFrameOptions): string[] {
	if (width <= 2) return clampRenderedLines(editorLines, width);
	const reset = "\x1b[0m";
	const { prompt, rail } = getEditorChromeWidths(config, uiTheme, reset, shellMode);
	const { gutter, contentX, metadataX, metadataEnd } = polishedGeometry(config, paddingX);
	const contentWidth = Math.max(0, width - gutter);
	const style = positionedEditorStyle(config.components.editor.style) ?? "opencode";
	const positions = effectiveEditorPositions(config, style);
	const fit = editorRowFitter({ config, style, uiTheme, modelMeta, thinkingLevel, shellMode });
	const metadataWidth = Math.max(0, width - metadataX - metadataEnd);
	const metadata = composeEditorMetadataLine(
		fit(
			{
				left: positions.bottomLeft,
				middle: positions.bottomMiddle,
				right: positions.bottomRight,
			},
			metadataWidth - (rightStatus ? visibleWidth(rightStatus) + 1 : 0),
		),
		rightStatus,
		metadataWidth,
	);

	const renderBorder = editorBorderPainter(config, uiTheme, borderColor);
	const top = renderOutlineTop({
		width,
		count: config.components.editor.viewportIndicators ? viewport.above : undefined,
		workingLine: width >= MIN_WORKING_LINE_BORDER_WIDTH ? workingLineFrame : undefined,
		fit: (budget, gap, only) =>
			fit(
				{
					left: only ? [] : positions.topLeft,
					middle: only ? [] : positions.topMiddle,
					right: positions.topRight,
				},
				budget,
				gap,
			),
		renderBorder,
	});
	const bottom = renderBorder(
		renderEditorBorder(
			width,
			"below",
			config.components.editor.viewportIndicators ? viewport.below : undefined,
		),
	);
	const completionLines =
		selectedPolishedConfig(config)?.completionMenu === "palette"
			? renderCompletionPalette({
					lines: autocompleteLines,
					width,
					theme: uiTheme,
					renderSeparator: renderBorder,
					ownedBackground: false,
					indent: contentX,
				})
			: autocompleteLines.map((line) => `${" ".repeat(Math.max(0, contentX - 2))}${line}`);
	const metadataRow = `${" ".repeat(metadataX - (rail ? gutter : 0))}${truncateToWidth(metadata, metadataWidth, "")}`;
	const renderedLines = isLowRailPolishedStyle(config.components.editor.style)
		? [
				top,
				"",
				...editorLines.map(
					(line, index) =>
						`${index === 0 && prompt ? prompt : " ".repeat(gutter)}${fillLine(line, contentWidth)}`,
				),
				"",
				metadataRow,
				bottom,
				...completionLines,
			]
		: [
				top,
				...["", ...editorLines, "", metadataRow].map(
					(line) => `${rail}${fillLine(line, contentWidth)}`,
				),
				bottom,
				...completionLines,
			];

	return clampRenderedLines(renderedLines, width);
}
