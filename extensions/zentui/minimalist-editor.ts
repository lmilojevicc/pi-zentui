import { basename, isAbsolute, relative, sep } from "node:path";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "./text-width.ts";
import type { CodexQuota } from "./codex-quota.ts";
import { renderCodexQuota } from "./codex-quota-display.ts";
import { componentColor } from "./component-colors.ts";
import type { ZentuiConfig } from "./config.ts";
import { renderCustomValue } from "./custom-value-colors.ts";
import { sanitizeEditorMetadataText } from "./editor-metadata-format.ts";
import {
	bashModeLabel,
	buildContextGauge,
	buildSessionTokenLabel,
	contextColorTier,
	formatCacheHitRate,
	formatCount,
	formatCwdLabel,
	formatElapsedDuration,
} from "./format.ts";
import { type HostTemplateValues, isHostTemplateVariable } from "./host-template-values.ts";
import { liveMetadataColor } from "./live-metadata-display.ts";
import {
	type MinimalistFormatSlot,
	minimalistExplicitCustomKeys,
	normalizeMinimalistVariables,
	renderMinimalistTemplate,
} from "./minimalist-template.ts";

export { formatElapsedDuration } from "./format.ts";

import {
	EDITOR_ACCENT_FALLBACK,
	EDITOR_BORDER_FALLBACK,
	renderStyleForSource,
	renderStyleForSourceOrFallback,
	safeThemeFg,
} from "./style.ts";

const MINIMALIST_MODEL_FALLBACK = {
	theme: "syntaxKeyword",
	terminal: "bold purple",
};
const MINIMALIST_THINKING_FALLBACK = { theme: "warning", terminal: "bold yellow" };
const MINIMALIST_ADAPTIVE_TERMINAL_THINKING_FALLBACKS: Record<string, string> = {
	minimal: "bright-black",
	low: "blue",
	medium: "cyan",
	high: "yellow",
	xhigh: "red",
	max: "bright-red",
};
const MINIMALIST_BRANCH_FALLBACK = { theme: "bold syntaxKeyword", terminal: "bold blue" };

export type MinimalistEditorMetadata = {
	codexQuota?: CodexQuota;
	cwd: string;
	projectRoot?: string;
	branch?: string;
	dirty?: boolean;
	ahead?: number;
	behind?: number;
	costLabel?: string;
	modelLabel?: string;
	modelId?: string;
	modelName?: string;
	provider?: string;
	inputTokens?: number;
	outputTokens?: number;
	customVariables?: ReadonlyMap<string, string>;
	hostTemplateValues?: HostTemplateValues;
	thinkingLevel?: string;
	fastMode?: string;
	contextPercent?: number;
	contextWindow?: number;
	cacheHitRate?: number;
	sessionName?: string;
	agentDurationMs?: number;
	agentActive?: boolean;
	/** Controller-gated border content; never resolve canonical placement in the renderer. */
	workingLineFrame?: string;
};

export type MinimalistFrameOptions = {
	width: number;
	editorLines: string[];
	autocompleteLines?: string[];
	/** Padding the native editor drew around `editorLines`; the menu rows get the same. */
	paddingX?: number;
	viewport?: {
		above?: string;
		below?: string;
	};
	inputText: string;
	metadata: MinimalistEditorMetadata;
	uiTheme: Theme;
	config: ZentuiConfig;
	borderColor?: (text: string) => string;
};

function fillLine(content: string, width: number): string {
	const truncated = truncateToWidth(content, Math.max(0, width), "");
	return `${truncated}${" ".repeat(Math.max(0, width - visibleWidth(truncated)))}`;
}

function clampLines(lines: string[], width: number): string[] {
	return lines.map((line) => truncateToWidth(line, Math.max(0, width), ""));
}

export function renderFramedAutocompleteRows({
	width,
	lines,
	renderBorder,
}: {
	width: number;
	lines: string[];
	renderBorder: (text: string) => string;
}): string[] {
	if (width <= 4 || lines.length === 0) return clampLines(lines, width);
	const contentWidth = width - 4;
	return clampLines(
		[
			`${renderBorder("├")}${renderBorder("─".repeat(width - 2))}${renderBorder("┤")}`,
			...lines.map(
				(line) => `${renderBorder("│")} ${fillLine(line, contentWidth)} ${renderBorder("│")}`,
			),
		],
		width,
	);
}

function joinStyled(parts: string[], separator: string): string {
	return parts.filter(Boolean).join(separator);
}

function thinkingStyle(config: ZentuiConfig, level: string): string | undefined {
	switch (level.toLowerCase()) {
		case "minimal":
			return (
				componentColor(config, "editor", "thinkingMinimal") ??
				componentColor(config, "editor", "thinking")
			);
		case "low":
			return (
				componentColor(config, "editor", "thinkingLow") ??
				componentColor(config, "editor", "thinking")
			);
		case "medium":
			return (
				componentColor(config, "editor", "thinkingMedium") ??
				componentColor(config, "editor", "thinking")
			);
		case "high":
			return (
				componentColor(config, "editor", "thinkingHigh") ??
				componentColor(config, "editor", "thinking")
			);
		case "xhigh":
			return (
				componentColor(config, "editor", "thinkingXhigh") ??
				componentColor(config, "editor", "thinking")
			);
		case "max":
			return (
				componentColor(config, "editor", "thinkingMax") ??
				componentColor(config, "editor", "thinkingXhigh") ??
				componentColor(config, "editor", "thinking")
			);
		default:
			return componentColor(config, "editor", "thinking");
	}
}

function renderTopLeft(
	inputText: string,
	metadata: MinimalistEditorMetadata,
	uiTheme: Theme,
	config: ZentuiConfig,
	renderBorder: (text: string) => string,
	includeSessionName = true,
): string {
	const source = config.components.editor.colorSource;
	const separator = safeThemeFg(uiTheme, "muted", " · ");
	const bashMode = bashModeLabel(inputText);
	const parts: string[] = [];
	if (bashMode) {
		parts.push(
			bashMode === "no-context"
				? safeThemeFg(uiTheme, "muted", "$")
				: safeThemeFg(uiTheme, "bashMode", "$"),
		);
	}
	if (
		config.components.editor.styles.minimalist.showTimer &&
		metadata.agentDurationMs !== undefined
	) {
		const duration = formatElapsedDuration(metadata.agentDurationMs);
		parts.push(
			metadata.agentActive
				? renderStyleForSourceOrFallback(
						uiTheme,
						source,
						componentColor(config, "editor", "sessionDuration"),
						EDITOR_ACCENT_FALLBACK,
						duration,
					)
				: safeThemeFg(uiTheme, "muted", duration),
		);
	}
	if (metadata.workingLineFrame) parts.push(metadata.workingLineFrame);
	const sessionName = includeSessionName
		? sanitizeEditorMetadataText(metadata.sessionName ?? "")
		: "";
	if (config.components.editor.styles.minimalist.showSessionName && sessionName) {
		return joinStyled(
			[
				joinStyled(parts, separator),
				renderStyleForSource(
					uiTheme,
					source,
					componentColor(config, "editor", "sessionName"),
					sessionName,
				),
			],
			metadata.workingLineFrame ? renderBorder(" ─ ") : separator,
		);
	}
	return joinStyled(parts, separator);
}

function renderTopRight(
	metadata: MinimalistEditorMetadata,
	uiTheme: Theme,
	config: ZentuiConfig,
	availableWidth: number,
	renderBorder: (text: string) => string,
	renderThinking: (text: string) => string,
	fit = false,
	extensions = "",
): string {
	const source = config.components.editor.colorSource;
	const parts: string[] = [];
	const separator = config.components.editor.styles.minimalist.separator === "dot" ? " · " : " – ";
	const joinParts = (values: string[]) =>
		values.map((part, index) => (index > 0 ? `${renderBorder(separator)}${part}` : part)).join("");
	const cost = config.components.editor.styles.minimalist.showCost
		? sanitizeEditorMetadataText(metadata.costLabel ?? "")
		: "";
	if (cost) {
		parts.push(
			renderStyleForSource(uiTheme, source, componentColor(config, "editor", "cost"), cost),
		);
	}
	const model = sanitizeEditorMetadataText(metadata.modelLabel ?? "");
	if (model) {
		parts.push(
			renderStyleForSourceOrFallback(
				uiTheme,
				source,
				componentColor(config, "editor", "model"),
				MINIMALIST_MODEL_FALLBACK,
				model,
			),
		);
	}
	const thinking = sanitizeEditorMetadataText(metadata.thinkingLevel ?? "");
	if (thinking && thinking.toLowerCase() !== "off") {
		parts.push(renderThinking(thinking));
	}
	const fastMode = sanitizeEditorMetadataText(metadata.fastMode ?? "");
	if (fastMode) parts.push(safeThemeFg(uiTheme, "accent", fastMode));
	if (metadata.contextPercent !== undefined && Number.isFinite(metadata.contextPercent)) {
		const percent = Math.round(Math.max(0, Math.min(999, metadata.contextPercent)));
		const tier = contextColorTier(
			percent,
			config.components.editor.styles.minimalist.contextThresholds,
		);
		const style =
			tier === "error"
				? componentColor(config, "editor", "contextError")
				: tier === "warning"
					? componentColor(config, "editor", "contextWarning")
					: componentColor(config, "editor", "contextNormal");
		const total =
			config.components.editor.styles.minimalist.contextFormat === "percent-total" &&
			metadata.contextWindow !== undefined &&
			Number.isFinite(metadata.contextWindow) &&
			metadata.contextWindow > 0
				? `/${formatCount(metadata.contextWindow)}`
				: "";
		const text = `${percent}%${total}`;
		let context = renderStyleForSource(uiTheme, source, style, text);
		if (config.components.editor.styles.minimalist.contextGauge) {
			for (const gaugeWidth of [5, 3]) {
				const gauge = `[${buildContextGauge(
					percent,
					gaugeWidth,
					config.icons.effectiveMode === "ascii",
				)}] ${text}`;
				const styledGauge = renderStyleForSource(uiTheme, source, style, gauge);
				const candidate = joinParts([...parts, styledGauge]);
				if (visibleWidth(candidate) <= availableWidth) {
					context = styledGauge;
					break;
				}
			}
		}
		if (fit && visibleWidth(joinParts([...parts, context])) > availableWidth) {
			// Descriptive adornments yield before the context percentage. Keep the
			// established cost/model/thinking order in the remaining prefix budget.
			context = renderStyleForSource(uiTheme, source, style, `${percent}%`);
			const contextWidth = visibleWidth(context);
			if (contextWidth > availableWidth) return "";
			const prefixBudget = Math.max(0, availableWidth - contextWidth - 3);
			const prefix = prefixBudget > 0 ? truncateToWidth(joinParts(parts), prefixBudget, "…") : "";
			return joinParts([...(prefix ? [prefix] : []), context]);
		}
		parts.push(context);
	}
	const cacheHit =
		config.components.editor.styles.minimalist.showCacheHit &&
		metadata.cacheHitRate !== undefined &&
		Number.isFinite(metadata.cacheHitRate)
			? renderStyleForSource(
					uiTheme,
					source,
					componentColor(config, "editor", "cacheHit") ??
						componentColor(config, "editor", "contextNormal"),
					`Cache ${formatCacheHitRate(metadata.cacheHitRate)}`,
				)
			: "";
	if (cacheHit && (!fit || visibleWidth(joinParts([...parts, cacheHit])) <= availableWidth)) {
		parts.push(cacheHit);
	}
	const quota = renderCodexQuota(metadata.codexQuota, uiTheme, config, "editor");
	if (quota && visibleWidth(joinParts([...parts, quota])) <= availableWidth) parts.push(quota);
	let joined = joinParts(parts);
	// Optional values never displace the established context/gauge/cache/quota layout.
	if (extensions) {
		const candidate = [...parts];
		candidate.splice(cost ? 1 : 0, 0, extensions);
		if (visibleWidth(joinParts(candidate)) <= availableWidth) joined = joinParts(candidate);
	}
	return fit ? truncateToWidth(joined, availableWidth, "…") : joined;
}

function renderBottomLeft(
	metadata: MinimalistEditorMetadata,
	uiTheme: Theme,
	config: ZentuiConfig,
): string {
	if (!config.components.editor.styles.minimalist.showGit) return "";
	const source = config.components.editor.colorSource;
	const branch = sanitizeEditorMetadataText(metadata.branch ?? "");
	const parts = branch
		? [
				renderStyleForSourceOrFallback(
					uiTheme,
					source,
					componentColor(config, "editor", "gitBranch"),
					MINIMALIST_BRANCH_FALLBACK,
					branch,
				),
			]
		: [];
	if (metadata.dirty) {
		parts.push(
			renderStyleForSource(uiTheme, source, componentColor(config, "editor", "gitStatus"), "*"),
		);
	}
	if ((metadata.ahead ?? 0) > 0) {
		parts.push(safeThemeFg(uiTheme, "success", `↑${metadata.ahead}`));
	}
	if ((metadata.behind ?? 0) > 0) {
		parts.push(safeThemeFg(uiTheme, "error", `↓${metadata.behind}`));
	}
	return parts.join(" ");
}

function minimalistCwdLabel(metadata: MinimalistEditorMetadata, config: ZentuiConfig): string {
	const full = () => formatCwdLabel(metadata.cwd, "", { mode: "full", depth: 0 });
	if (config.components.editor.styles.minimalist.pathDisplay === "full") return full();
	if (config.components.editor.styles.minimalist.pathDisplay === "compact")
		return basename(metadata.cwd) || metadata.cwd;
	if (!metadata.projectRoot) return full();

	const pathFromRoot = relative(metadata.projectRoot, metadata.cwd);
	if (pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) {
		return full();
	}
	const project = basename(metadata.projectRoot) || metadata.projectRoot;
	return pathFromRoot ? `${project}/${pathFromRoot}` : project;
}

function renderBottomRight(
	metadata: MinimalistEditorMetadata,
	uiTheme: Theme,
	config: ZentuiConfig,
): string {
	const cwd = sanitizeEditorMetadataText(minimalistCwdLabel(metadata, config));
	return cwd
		? renderStyleForSource(
				uiTheme,
				config.components.editor.colorSource,
				componentColor(config, "editor", "cwd"),
				cwd,
			)
		: "";
}

function renderTemplateBuiltin(
	name: string,
	metadata: MinimalistEditorMetadata,
	uiTheme: Theme,
	config: ZentuiConfig,
	width: number,
	renderBorder: (text: string) => string,
	renderThinking: (text: string) => string,
): string {
	if (isHostTemplateVariable(name)) {
		const text = sanitizeEditorMetadataText(metadata.hostTemplateValues?.[name] ?? "");
		return text
			? renderStyleForSourceOrFallback(
					uiTheme,
					config.components.editor.colorSource,
					liveMetadataColor(config, "editor", name) ?? componentColor(config, "editor", "border"),
					"border",
					text,
				)
			: "";
	}
	const style = config.components.editor.styles.minimalist;
	const explicitConfig: ZentuiConfig = {
		...config,
		components: {
			...config.components,
			editor: {
				...config.components.editor,
				styles: {
					...config.components.editor.styles,
					minimalist: {
						...style,
						showTimer: true,
						showSessionName: true,
						showCost: true,
						showCacheHit: true,
						showGit: true,
					},
				},
			},
		},
	};
	const isolated: MinimalistEditorMetadata = { cwd: "" };
	switch (name) {
		case "context_percent":
			isolated.contextPercent = metadata.contextPercent;
			break;
		case "cwd":
			return renderBottomRight(metadata, uiTheme, config);
		case "git_branch":
			return renderBottomLeft({ cwd: "", branch: metadata.branch }, uiTheme, explicitConfig);
		case "git_status":
			return renderBottomLeft({ ...metadata, branch: undefined }, uiTheme, explicitConfig);
		case "session_name":
			return renderTopLeft(
				"",
				{ cwd: "", sessionName: metadata.sessionName },
				uiTheme,
				explicitConfig,
				renderBorder,
			);
		case "turn_duration":
			return renderTopLeft(
				"",
				{ cwd: "", agentDurationMs: metadata.agentDurationMs, agentActive: metadata.agentActive },
				uiTheme,
				explicitConfig,
				renderBorder,
			);
		case "model":
			isolated.modelLabel = metadata.modelLabel;
			break;
		case "model_id":
			isolated.modelLabel = metadata.modelId;
			break;
		case "model_name":
			isolated.modelLabel = metadata.modelName;
			break;
		case "cost":
			isolated.costLabel = metadata.costLabel;
			break;
		case "thinking":
			isolated.thinkingLevel = metadata.thinkingLevel;
			break;
		case "fast_mode":
			isolated.fastMode = metadata.fastMode;
			break;
		case "context":
			isolated.contextPercent = metadata.contextPercent;
			isolated.contextWindow = metadata.contextWindow;
			break;
		case "cache_hit":
			isolated.cacheHitRate = metadata.cacheHitRate;
			break;
		case "codex_quota":
			return renderCodexQuota(metadata.codexQuota, uiTheme, config, "editor");
		case "sep":
		case "separator":
			return renderBorder(style.separator === "dot" ? " · " : " – ");
		case "provider": {
			const provider = sanitizeEditorMetadataText(metadata.provider ?? "");
			return provider
				? renderStyleForSourceOrFallback(
						uiTheme,
						config.components.editor.colorSource,
						componentColor(config, "editor", "provider"),
						"text",
						provider,
					)
				: "";
		}
		case "tokens":
			return safeThemeFg(
				uiTheme,
				"muted",
				buildSessionTokenLabel({
					input: metadata.inputTokens ?? 0,
					output: metadata.outputTokens ?? 0,
				}),
			);
		case "input_tokens":
		case "output_tokens": {
			const value = name === "input_tokens" ? metadata.inputTokens : metadata.outputTokens;
			return value !== undefined && Number.isFinite(value)
				? safeThemeFg(uiTheme, "muted", formatCount(value))
				: "";
		}
		default:
			return "";
	}
	return renderTopRight(
		isolated,
		uiTheme,
		explicitConfig,
		width,
		renderBorder,
		renderThinking,
		true,
	);
}

function renderLabeledBorder(options: {
	width: number;
	left: string;
	leftFallbacks?: string[];
	fitLeft?: (width: number) => string;
	middle?: string;
	right: string;
	fitRight?: (width: number) => string;
	leftCorner: string;
	rightCorner: string;
	renderBorder: (text: string) => string;
}): string {
	const innerWidth = Math.max(0, options.width - 2);
	let left = options.left;
	let right = options.right;
	const fitLabels = () => {
		const overhead = (left ? 3 : 1) + (right ? 3 : 1);
		const budget = Math.max(0, innerWidth - overhead);
		const leftNatural = visibleWidth(left);
		const rightNatural = visibleWidth(right);
		if (leftNatural + rightNatural <= budget) return false;

		let leftBudget = left ? budget : 0;
		let rightBudget = right ? budget : 0;
		if (left && right) {
			leftBudget = Math.ceil(budget / 2);
			rightBudget = budget - leftBudget;
			if (leftNatural < leftBudget) {
				leftBudget = leftNatural;
				rightBudget = budget - leftBudget;
			} else if (rightNatural < rightBudget) {
				rightBudget = rightNatural;
				leftBudget = budget - rightBudget;
			}
		}
		left =
			leftBudget > 0
				? (options.fitLeft?.(leftBudget) ?? truncateToWidth(left, leftBudget, "…"))
				: "";
		right =
			rightBudget > 0
				? (options.fitRight?.(rightBudget) ?? truncateToWidth(right, rightBudget, "…"))
				: "";
		return leftBudget < leftNatural;
	};
	let leftTruncated = fitLabels();
	for (const fallback of options.leftFallbacks ?? []) {
		if (!leftTruncated) break;
		left = fallback;
		right = options.right;
		leftTruncated = fitLabels();
	}
	const partWidth = (label: string) => (label ? visibleWidth(label) + 3 : 1);
	let leftWidth = partWidth(left);
	let rightWidth = partWidth(right);
	if (leftWidth + rightWidth > innerWidth) {
		left = "";
		right = "";
		leftWidth = 1;
		rightWidth = 1;
	}

	const fillWidth = Math.max(0, innerWidth - leftWidth - rightWidth);
	const leftPart = left
		? `${options.renderBorder("─ ")}${left}${options.renderBorder(" ")}`
		: options.renderBorder("─");
	const rightPart = right
		? `${options.renderBorder(" ")}${right}${options.renderBorder(" ─")}`
		: options.renderBorder("─");
	let fill = options.renderBorder("─".repeat(fillWidth));
	const middle = options.middle ?? "";
	const middleWidth = visibleWidth(middle);
	if (middle && middleWidth + 2 <= fillWidth) {
		const start = Math.max(
			leftWidth + 1,
			Math.min(
				Math.floor((options.width - middleWidth) / 2) - 1,
				innerWidth - rightWidth - middleWidth - 1,
			),
		);
		fill = `${options.renderBorder("─".repeat(start - leftWidth - 1))}${options.renderBorder(" ")}${middle}${options.renderBorder(" ")}${options.renderBorder("─".repeat(innerWidth - rightWidth - start - middleWidth - 1))}`;
	}
	return `${options.renderBorder(options.leftCorner)}${leftPart}${fill}${rightPart}${options.renderBorder(options.rightCorner)}`;
}

export function renderMinimalistFrame({
	width,
	editorLines,
	autocompleteLines = [],
	paddingX = 0,
	viewport,
	inputText,
	metadata,
	uiTheme,
	config,
	borderColor,
}: MinimalistFrameOptions): string[] {
	if (width <= 4) return clampLines(editorLines, width);
	const contentWidth = Math.max(0, width - 4);
	const source = config.components.editor.colorSource;
	const adaptive = config.components.editor.borderColorMode === "adaptive";
	const thinking = sanitizeEditorMetadataText(metadata.thinkingLevel ?? "");
	const activeThinking = thinking && thinking.toLowerCase() !== "off" ? thinking : "";
	const renderStaticBorder = (text: string) =>
		renderStyleForSourceOrFallback(
			uiTheme,
			source,
			componentColor(config, "editor", "border"),
			EDITOR_BORDER_FALLBACK,
			text,
		);
	const terminalAdaptiveThinkingStyle = activeThinking
		? (thinkingStyle(config, activeThinking) ??
			MINIMALIST_ADAPTIVE_TERMINAL_THINKING_FALLBACKS[activeThinking.toLowerCase()] ??
			MINIMALIST_THINKING_FALLBACK.terminal)
		: undefined;
	const renderBorder = (text: string) => {
		if (!adaptive) return renderStaticBorder(text);
		if (source === "terminal") {
			return terminalAdaptiveThinkingStyle
				? renderStyleForSource(uiTheme, source, terminalAdaptiveThinkingStyle, text)
				: renderStaticBorder(text);
		}
		if (!borderColor) return renderStaticBorder(text);
		try {
			const rendered = borderColor(text);
			return typeof rendered === "string" ? rendered : renderStaticBorder(text);
		} catch {
			return renderStaticBorder(text);
		}
	};
	const renderStaticThinking = (text: string) =>
		renderStyleForSourceOrFallback(
			uiTheme,
			source,
			thinkingStyle(config, text),
			MINIMALIST_THINKING_FALLBACK,
			text,
		);
	const renderThinking = adaptive ? renderBorder : renderStaticThinking;
	const separator = safeThemeFg(uiTheme, "muted", " · ");
	const minimalist = config.components.editor.styles.minimalist;
	const aliases = normalizeMinimalistVariables(minimalist.variables);
	const customNames = new Set([...Object.keys(aliases), "extensions"]);
	const explicitKeys = minimalistExplicitCustomKeys(minimalist);
	const customValue = (key: string) => {
		const raw = metadata.customVariables?.get(key);
		if (!raw) return "";
		const text = renderCustomValue({
			key,
			raw,
			colors: config.components.editor.customValueColors,
			mode: minimalist.extensionColorMode ?? "original",
			theme: uiTheme,
			source,
			fallbackStyle: config.colors.extensionStatus,
		});
		if (!visibleWidth(text.trim())) return "";
		return text;
	};
	const extensionValues = [...(metadata.customVariables?.keys() ?? [])]
		.sort()
		.filter((key) => !explicitKeys.has(key))
		.map(customValue)
		.filter(Boolean);
	const extensions = extensionValues.join(
		renderBorder(minimalist.separator === "dot" ? " · " : " – "),
	);
	const viewportLabel = (direction: "above" | "below", count: string | undefined) => {
		if (!count || !/^[1-9]\d*$/.test(count)) return "";
		return safeThemeFg(uiTheme, "muted", `${direction === "above" ? "↑" : "↓"} ${count} more`);
	};
	const topMetadata = renderTopLeft(inputText, metadata, uiTheme, config, renderBorder);
	const topOperational = renderTopLeft(inputText, metadata, uiTheme, config, renderBorder, false);
	const topViewport = viewportLabel("above", viewport?.above);
	const topLeft = joinStyled([topViewport, topMetadata], separator);
	const topRightBudget = Math.max(0, width - 8 - visibleWidth(topLeft));
	const topFallbacks = [
		joinStyled([topViewport, topOperational], separator),
		topOperational,
		...(metadata.workingLineFrame ? [metadata.workingLineFrame] : []),
	].filter((value, index, values) => value !== topLeft && values.indexOf(value) === index);
	let top = renderLabeledBorder({
		width,
		left: topLeft,
		leftFallbacks: topFallbacks,
		right: renderTopRight(
			metadata,
			uiTheme,
			config,
			topRightBudget,
			renderBorder,
			renderThinking,
			false,
			extensions,
		),
		fitRight: (budget) =>
			renderTopRight(
				metadata,
				uiTheme,
				config,
				budget,
				renderBorder,
				renderThinking,
				true,
				extensions,
			),
		leftCorner: "╭",
		rightCorner: "╮",
		renderBorder,
	});
	const bottomMetadata = renderBottomLeft(metadata, uiTheme, config);
	const bottomViewport = viewportLabel("below", viewport?.below);
	let bottom = renderLabeledBorder({
		width,
		left: joinStyled([bottomViewport, bottomMetadata], separator),
		leftFallbacks: bottomViewport ? [bottomMetadata] : undefined,
		right: renderBottomRight(metadata, uiTheme, config),
		leftCorner: "╰",
		rightCorner: "╯",
		renderBorder,
	});
	if (Object.keys(minimalist.formats ?? {}).length) {
		const row = (position: "top" | "bottom") => {
			let includeCustom = true;
			const label = (slot: MinimalistFormatSlot, budget = Number.POSITIVE_INFINITY): string => {
				const format = minimalist.formats?.[slot];
				let rendered: string;
				if (format !== undefined) {
					const resolve = (name: string) => {
						if (customNames.has(name))
							return includeCustom
								? name === "extensions"
									? extensions
									: customValue(aliases[name])
								: "";
						return renderTemplateBuiltin(
							name,
							metadata,
							uiTheme,
							config,
							budget,
							renderBorder,
							renderThinking,
						);
					};
					// Operational indicators are not configurable template metadata.
					const operational =
						slot === "topLeft"
							? renderTopLeft(
									inputText,
									{ cwd: "", workingLineFrame: metadata.workingLineFrame },
									uiTheme,
									config,
									renderBorder,
									false,
								)
							: "";
					const viewportText =
						slot === "topLeft" ? topViewport : slot === "bottomLeft" ? bottomViewport : "";
					let prefix = joinStyled([viewportText, operational], separator);
					if (visibleWidth(prefix) > budget) prefix = operational;
					if (visibleWidth(prefix) > budget)
						prefix = truncateToWidth(prefix, Math.max(0, budget), "…");
					const metadataSeparator =
						operational && metadata.workingLineFrame ? renderBorder(" ─ ") : separator;
					rendered = renderMinimalistTemplate(
						format,
						resolve,
						customNames,
						Math.max(
							0,
							budget - visibleWidth(prefix) - (prefix ? visibleWidth(metadataSeparator) : 0),
						),
					);
					return joinStyled([prefix, rendered], metadataSeparator);
				}
				switch (slot) {
					case "topLeft": {
						rendered = topLeft;
						for (const fallback of topFallbacks) {
							if (visibleWidth(rendered) <= budget) break;
							rendered = fallback;
						}
						break;
					}
					case "topRight":
						return renderTopRight(
							metadata,
							uiTheme,
							config,
							Number.isFinite(budget)
								? budget
								: Math.max(0, width - 8 - visibleWidth(label("topLeft"))),
							renderBorder,
							renderThinking,
							Number.isFinite(budget),
							includeCustom ? extensions : "",
						);
					case "bottomLeft":
						rendered = joinStyled([bottomViewport, bottomMetadata], separator);
						if (visibleWidth(rendered) > budget && bottomViewport) rendered = bottomMetadata;
						break;
					case "bottomRight":
						rendered = renderBottomRight(metadata, uiTheme, config);
						break;
					default:
						return "";
				}
				return Number.isFinite(budget)
					? truncateToWidth(rendered, Math.max(0, budget), "…")
					: rendered;
			};
			const leftSlot = position === "top" ? "topLeft" : "bottomLeft";
			const rightSlot = position === "top" ? "topRight" : "bottomRight";
			const middleSlot = position === "top" ? "topMiddle" : "bottomMiddle";
			let left = label(leftSlot);
			let right = label(rightSlot);
			if (visibleWidth(left) + visibleWidth(right) + (left ? 3 : 1) + (right ? 3 : 1) > width - 2) {
				includeCustom = false;
				left = label(leftSlot);
				right = label(rightSlot);
			}
			return renderLabeledBorder({
				width,
				left,
				right,
				middle: label(middleSlot),
				leftFallbacks:
					minimalist.formats?.[leftSlot] === undefined
						? position === "top"
							? topFallbacks
							: bottomViewport
								? [bottomMetadata]
								: undefined
						: undefined,
				fitLeft:
					minimalist.formats?.[leftSlot] === undefined
						? undefined
						: (budget) => label(leftSlot, budget),
				fitRight: (budget) => label(rightSlot, budget),
				leftCorner: position === "top" ? "╭" : "╰",
				rightCorner: position === "top" ? "╮" : "╯",
				renderBorder,
			});
		};
		top = row("top");
		bottom = row("bottom");
	}
	const content = editorLines.map(
		(line) => `${renderBorder("│")} ${fillLine(line, contentWidth)} ${renderBorder("│")}`,
	);
	const autocomplete = renderFramedAutocompleteRows({
		width,
		lines: autocompleteLines.map((line) => `${" ".repeat(paddingX)}${line}`),
		renderBorder,
	});
	return clampLines([top, ...content, ...autocomplete, bottom], width);
}
