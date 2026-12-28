import type { Theme } from "@earendil-works/pi-coding-agent";
import type { CodexQuota } from "./codex-quota.ts";
import { renderCompletionPalette } from "./completion-menu.ts";
import { componentColor, editorShellColor } from "./component-colors.ts";
import type { EditorStyle, ZentuiConfig } from "./config.ts";
import {
	type EditorMetadataZones,
	renderEditorMetadataFormatSplit,
	sanitizeEditorMetadataText,
} from "./editor-metadata-format.ts";
import {
	ADAPTIVE_TERMINAL_THINKING_FALLBACK,
	ADAPTIVE_TERMINAL_THINKING_FALLBACKS,
	editorThinkingStyle,
} from "./editor-thinking.ts";
import { collectFooterFormatReferences, parseFooterFormat } from "./footer-format.ts";
import type { HostTemplateValues } from "./host-template-values.ts";
import { minimalistTemplateReferences } from "./minimalist-template.ts";
import { resolveEditorFrameRailGlyph } from "./rail-glyph.ts";
import {
	EDITOR_ACCENT_FALLBACK,
	EDITOR_BORDER_FALLBACK,
	renderStyleForSource,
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
};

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
	const editor = config.components.editor;
	if (!editor.enabled || editor.style === "accent-rail") return false;
	if (editor.style === "minimalist")
		return minimalistTemplateReferences(editor.styles.minimalist).has("context");
	return collectFooterFormatReferences(
		parseFooterFormat(sanitizeEditorMetadataText(editor.styles[editor.style].metadataFormat)),
	).has("context");
}

export function selectedPolishedConfig(config: ZentuiConfig) {
	switch (config.components.editor.style) {
		case "opencode":
			return config.components.editor.styles.opencode;
		case "opencode-copy-friendly":
			return config.components.editor.styles["opencode-copy-friendly"];
		case "accent-rail":
		case "minimalist":
			return undefined;
	}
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

/** Cells the rail glyph or prompt takes before the first editor column. */
export function polishedGutterWidth(config: ZentuiConfig): number {
	if (isLowRailPolishedStyle(config.components.editor.style)) {
		const icon = config.icons.editorPrompt;
		return icon ? visibleWidth(icon) + 1 : 0;
	}
	return visibleWidth(resolveEditorFrameRailGlyph(config)) + 1;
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
		railWidth: lowRail ? visibleWidth(prompt) : visibleWidth(rail),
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
	borderColor,
}: PolishedEditorFrameOptions): string[] {
	if (width <= 2) return clampRenderedLines(editorLines, width);
	const reset = "\x1b[0m";
	const colorSource = config.components.editor.colorSource;
	const { prompt, promptWidth, rail, railWidth } = getEditorChromeWidths(
		config,
		uiTheme,
		reset,
		shellMode,
	);
	const innerWidth = Math.max(0, width - railWidth);
	const lowRailContinuation = " ".repeat(promptWidth);
	const adaptiveBorder = config.components.editor.borderColorMode === "adaptive";
	const thinking = sanitizeEditorMetadataText(thinkingLevel ?? "");
	const activeThinking = thinking && thinking.toLowerCase() !== "off" ? thinking : "";
	const terminalAdaptiveThinkingStyle = activeThinking
		? (editorThinkingStyle(config, activeThinking) ??
			ADAPTIVE_TERMINAL_THINKING_FALLBACKS[activeThinking.toLowerCase()] ??
			ADAPTIVE_TERMINAL_THINKING_FALLBACK)
		: undefined;
	const renderStaticBorder = (text: string) =>
		renderStyleForSourceOrFallback(
			uiTheme,
			colorSource,
			componentColor(config, "editor", "border"),
			EDITOR_BORDER_FALLBACK,
			text,
		);
	const renderBorder = (text: string) => {
		if (!adaptiveBorder) return renderStaticBorder(text);
		if (colorSource === "terminal") {
			if (shellMode) {
				const shell = editorShellColor(config);
				return renderStyleForSourceOrFallback(
					uiTheme,
					colorSource,
					shell.color,
					shell.fallback,
					text,
				);
			}
			return terminalAdaptiveThinkingStyle !== undefined
				? renderStyleForSource(uiTheme, colorSource, terminalAdaptiveThinkingStyle, text)
				: renderStaticBorder(text);
		}
		if (typeof borderColor !== "function") return renderStaticBorder(text);
		try {
			const rendered = borderColor(text);
			return typeof rendered === "string" ? rendered : renderStaticBorder(text);
		} catch {
			return renderStaticBorder(text);
		}
	};
	const renderMetadata = (codexQuota?: CodexQuota, includeCustom = true) =>
		renderEditorMetadataFormatSplit(
			selectedPolishedConfig(config)?.metadataFormat ??
				config.components.editor.styles.opencode.metadataFormat,
			{
				codexQuota,
				model: modelMeta.modelLabel,
				modelId: modelMeta.modelId ?? "",
				modelName: modelMeta.modelName ?? "",
				provider: modelMeta.providerLabel,
				thinking: thinkingLevel ?? "",
				fastMode: modelMeta.fastMode,
				sessionName: modelMeta.sessionName ?? "",
				contextPercent: modelMeta.contextPercent,
				contextWindow: modelMeta.contextWindow,
				inputTokens: modelMeta.inputTokens,
				outputTokens: modelMeta.outputTokens,
				cacheHitRate: modelMeta.cacheHitRate,
				customVariables: includeCustom ? modelMeta.customVariables : undefined,
				hostTemplateValues: modelMeta.hostTemplateValues,
				renderThinking: adaptiveBorder ? renderBorder : undefined,
			},
			uiTheme,
			config,
			shellMode,
		);
	let metadataZones = renderMetadata(modelMeta.codexQuota);
	// Quota is atomic: never clip away its labels or trailing stale warning.
	const metadataBudget = isLowRailPolishedStyle(config.components.editor.style)
		? width - 1
		: innerWidth;
	const naturalWidth = () =>
		Object.values(metadataZones).reduce((sum, zone) => sum + visibleWidth(zone), 0) +
		Object.values(metadataZones).filter(Boolean).length -
		1 +
		(rightStatus ? visibleWidth(rightStatus) + 1 : 0);
	// Configured extension values yield whole before any built-in metadata is cropped.
	const includeCustom = naturalWidth() <= metadataBudget;
	if (!includeCustom) metadataZones = renderMetadata(modelMeta.codexQuota, false);
	if (modelMeta.codexQuota && naturalWidth() > metadataBudget)
		metadataZones = renderMetadata(undefined, includeCustom);
	const lowRailMeta = composeEditorMetadataLine(metadataZones, rightStatus, Math.max(0, width - 1));
	const railedMeta = composeEditorMetadataLine(metadataZones, rightStatus, innerWidth);

	let top = renderBorder(
		renderEditorBorder(
			width,
			"above",
			config.components.editor.viewportIndicators ? viewport.above : undefined,
		),
	);
	if (workingLineFrame && width >= MIN_WORKING_LINE_BORDER_WIDTH) {
		const label = truncateToWidth(workingLineFrame, width - 6, "…");
		top = `${renderBorder("── ")}${label}${renderBorder(
			` ${renderEditorBorder(
				width - visibleWidth(label) - 4,
				"above",
				config.components.editor.viewportIndicators ? viewport.above : undefined,
			)}`,
		)}`;
	}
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
				})
			: autocompleteLines;
	const lines = ["", ...editorLines, "", railedMeta];
	const renderedLines = isLowRailPolishedStyle(config.components.editor.style)
		? [
				top,
				"",
				...editorLines.map(
					(line, index) =>
						`${index === 0 ? prompt : lowRailContinuation}${fillLine(line, innerWidth)}`,
				),
				"",
				` ${truncateToWidth(lowRailMeta, Math.max(0, width - 1), "")}`,
				bottom,
				...completionLines,
			]
		: [
				top,
				...lines.map((line) => `${rail}${fillLine(line, innerWidth)}`),
				bottom,
				...completionLines,
			];

	return clampRenderedLines(renderedLines, width);
}
