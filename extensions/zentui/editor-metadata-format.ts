import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import type { CodexQuota } from "./codex-quota.ts";
import { codexQuotaText, renderCodexQuota } from "./codex-quota-display.ts";
import { type ComponentColorKey, componentColor, editorShellColor } from "./component-colors.ts";
import type { EditorStyle, ZentuiConfig } from "./config.ts";
import { renderCustomValue } from "./custom-value-colors.ts";
import {
	editorTemplateVariables,
	panelEditorStyle,
	positionedEditorStyle,
} from "./editor-templates.ts";
import {
	parseFooterFormat,
	type ReadonlyFormatToken,
	renderJoinedTokenFields,
} from "./footer-format.ts";
import {
	buildSessionTokenLabel,
	formatCacheHitRate,
	formatContextPercentLabel,
	formatCount,
	formatCwdLabel,
	formatElapsedDuration,
} from "./format.ts";
import { type HostTemplateValues, isHostTemplateVariable } from "./host-template-values.ts";
import { liveMetadataColor } from "./live-metadata-display.ts";
import { sanitizeEditorMetadataText } from "./metadata-text.ts";
import {
	EDITOR_ACCENT_FALLBACK,
	renderStyleForSourceOrFallback,
	safeThemeFg,
	type SourceStyleFallback,
} from "./style.ts";

export { sanitizeEditorMetadataText } from "./metadata-text.ts";

/** Project and session details, collected only while a template refers to them. */
export type EditorDetailValues = {
	cwd?: string;
	branch?: string;
	dirty?: boolean;
	ahead?: number;
	behind?: number;
	costLabel?: string;
	agentDurationMs?: number;
	agentActive?: boolean;
};

export type EditorMetadataValues = {
	codexQuota?: CodexQuota;
	model: string;
	modelId: string;
	modelName: string;
	provider: string;
	thinking: string;
	sessionName: string;
	fastMode?: string;
	contextPercent?: number;
	contextWindow?: number;
	inputTokens?: number;
	outputTokens?: number;
	cacheHitRate?: number;
	customVariables?: ReadonlyMap<string, string>;
	hostTemplateValues?: HostTemplateValues;
} & EditorDetailValues;

type RenderedTokens = {
	styled: string;
	hasDynamic: boolean;
	hasNonEmptyDynamic: boolean;
};

export type EditorMetadataZones = {
	left: string;
	middle: string;
	right: string;
};

/** Separators and side details: readable on a filled surface, quieter than the provider. */
const DETAIL_COLOR = "dim";
/** Quiet text beside the model, readable on a filled surface too. */
export const editorDetail = (uiTheme: Theme, text: string) =>
	safeThemeFg(uiTheme, DETAIL_COLOR, text);
/** OpenCode's own metadata row: gray provider, bold orange thinking level. */
const PROVIDER_FALLBACK: SourceStyleFallback = { theme: "muted", terminal: "bright-black" };
const THINKING_FALLBACK: SourceStyleFallback = { theme: "bold warning", terminal: "bold fg:215" };

function editorThinkingStyle(config: ZentuiConfig, level: string): string | undefined {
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

function renderVariable(
	name: string,
	values: EditorMetadataValues,
	uiTheme: Theme,
	config: ZentuiConfig,
	shellMode = false,
): { plain: string; styled: string } {
	const editor = config.components.editor;
	const template = editorTemplateVariables(
		config,
		positionedEditorStyle(editor.style) ?? "opencode",
	);
	const aliases = template.variables;
	const customValue = (key: string) =>
		renderCustomValue({
			key,
			raw: values.customVariables?.get(key) ?? "",
			colors: editor.customValueColors,
			mode: template.extensionColorMode ?? "original",
			theme: uiTheme,
			source: editor.colorSource,
			fallbackStyle: config.colors.extensionStatus,
		});
	if (isHostTemplateVariable(name) && !Object.hasOwn(aliases, name)) {
		const plain = sanitizeEditorMetadataText(values.hostTemplateValues?.[name] ?? "");
		return {
			plain,
			styled: plain
				? renderStyleForSourceOrFallback(
						uiTheme,
						editor.colorSource,
						liveMetadataColor(config, "editor", name) ?? componentColor(config, "editor", "border"),
						DETAIL_COLOR,
						plain,
					)
				: "",
		};
	}
	if (Object.hasOwn(aliases, name)) {
		const text = customValue(aliases[name]);
		const plain = sanitizeEditorMetadataText(text);
		return {
			plain,
			styled: plain ? text : "",
		};
	}
	if (name === "extensions") {
		const named = new Set(Object.values(aliases));
		const published = [...(values.customVariables?.keys() ?? [])]
			.sort()
			.filter((key) => !named.has(key))
			.map(customValue)
			.filter((text) => sanitizeEditorMetadataText(text).trim());
		return {
			plain: published.map(sanitizeEditorMetadataText).join(" · "),
			styled: published.join(safeThemeFg(uiTheme, DETAIL_COLOR, " · ")),
		};
	}
	if (name === "codex_quota") {
		const styled = renderCodexQuota(values.codexQuota, uiTheme, config, "editor");
		return { plain: styled ? codexQuotaText(values.codexQuota) : "", styled };
	}
	if (name === "fast_mode") {
		const plain = sanitizeEditorMetadataText(values.fastMode ?? "");
		return { plain, styled: plain ? safeThemeFg(uiTheme, "accent", plain) : "" };
	}
	const colorSource = config.components.editor.colorSource;
	const thinking = values.thinking.toLowerCase() === "off" ? "" : values.thinking;
	const raw =
		name === "model"
			? values.model
			: name === "model_id"
				? values.modelId
				: name === "model_name"
					? values.modelName
					: name === "provider"
						? values.provider
						: name === "thinking"
							? thinking
							: name === "session_name"
								? values.sessionName
								: name === "context"
									? formatContextPercentLabel(values.contextPercent, values.contextWindow)
									: name === "tokens"
										? buildSessionTokenLabel({
												input: values.inputTokens ?? 0,
												output: values.outputTokens ?? 0,
											})
										: name === "cache_hit"
											? formatCacheHitRate(values.cacheHitRate)
											: undefined;
	if (raw === undefined) return renderDetail(name, values, uiTheme, config);
	const plain = sanitizeEditorMetadataText(raw);
	if (!plain) return { plain: "", styled: "" };

	if (name === "model" || name === "model_id" || name === "model_name") {
		const chrome = shellMode
			? editorShellColor(config)
			: {
					color: componentColor(config, "editor", "model"),
					fallback: EDITOR_ACCENT_FALLBACK,
				};
		return {
			plain,
			styled: renderStyleForSourceOrFallback(
				uiTheme,
				colorSource,
				chrome.color,
				chrome.fallback,
				plain,
			),
		};
	}
	if (name === "provider") {
		return {
			plain,
			styled: renderStyleForSourceOrFallback(
				uiTheme,
				colorSource,
				componentColor(config, "editor", "provider"),
				PROVIDER_FALLBACK,
				plain,
			),
		};
	}
	if (name === "thinking") {
		return {
			plain,
			styled: renderStyleForSourceOrFallback(
				uiTheme,
				colorSource,
				editorThinkingStyle(config, plain),
				THINKING_FALLBACK,
				plain,
			),
		};
	}
	if (name === "context") return contextDetail(plain, values.contextPercent, uiTheme, config);
	if (name === "session_name" || name === "tokens" || name === "cache_hit") {
		return { plain, styled: safeThemeFg(uiTheme, DETAIL_COLOR, plain) };
	}
	return { plain: "", styled: "" };
}

/** Slab, Flex and Chips color their details like the Footer; the OpenCode looks keep them gray. */
const colorsDetails = (style: EditorStyle) =>
	style !== "opencode-filled" && panelEditorStyle(style) !== undefined;

/** Details beside the model stay gray unless the style or the user colors them. */
function renderDetail(
	name: string,
	values: EditorMetadataValues,
	uiTheme: Theme,
	config: ZentuiConfig,
): { plain: string; styled: string } {
	const { colors, colorSource, style } = config.components.editor;
	type DetailColor = "cwd" | "gitBranch" | "gitStatus" | "cost" | "sessionDuration";
	const paint = (key: DetailColor | undefined, text: string, fallback?: "success" | "error") => {
		const shared = (name: DetailColor) =>
			colorsDetails(style)
				? (componentColor(config, "editor", name) ?? config.colors[name])
				: colors?.[name];
		const own = key && shared(key);
		return own === undefined
			? fallback
				? safeThemeFg(uiTheme, fallback, text)
				: editorDetail(uiTheme, text)
			: renderStyleForSourceOrFallback(uiTheme, colorSource, own, DETAIL_COLOR, text);
	};
	const detail = (
		key: DetailColor | undefined,
		value: string | undefined,
		fallback?: "success" | "error",
	) => {
		const plain = sanitizeEditorMetadataText(value ?? "");
		return { plain, styled: plain ? paint(key, plain, fallback) : "" };
	};
	const count = (value: number | undefined) =>
		value !== undefined && Number.isFinite(value) ? formatCount(value) : "";
	switch (name) {
		case "cwd":
			return detail(
				"cwd",
				values.cwd ? formatCwdLabel(values.cwd, "", { mode: "full", depth: 2 }) : "",
			);
		case "git_branch":
			return detail("gitBranch", values.branch);
		case "git_status": {
			const parts = [
				values.dirty ? detail("gitStatus", "*") : undefined,
				(values.ahead ?? 0) > 0 ? detail("gitStatus", `↑${values.ahead}`, "success") : undefined,
				(values.behind ?? 0) > 0 ? detail("gitStatus", `↓${values.behind}`, "error") : undefined,
			].filter((part) => part !== undefined);
			return {
				plain: parts.map((part) => part.plain).join(" "),
				styled: parts.map((part) => part.styled).join(" "),
			};
		}
		case "cost":
			return detail("cost", values.costLabel);
		case "turn_duration":
			return detail(
				"sessionDuration",
				values.agentDurationMs === undefined ? "" : formatElapsedDuration(values.agentDurationMs),
			);
		case "input_tokens":
			return detail(undefined, count(values.inputTokens));
		case "output_tokens":
			return detail(undefined, count(values.outputTokens));
		case "context_percent":
			return contextDetail(
				contextPercentLabel(values.contextPercent),
				values.contextPercent,
				uiTheme,
				config,
			);
		default:
			return { plain: "", styled: "" };
	}
}

/** Quiet until the window gets full, then in the warning and error colors, shared ones included. */
function contextDetail(
	plain: string,
	percent: number | undefined,
	uiTheme: Theme,
	config: ZentuiConfig,
): { plain: string; styled: string } {
	if (!plain) return { plain: "", styled: "" };
	const { colors, colorSource } = config.components.editor;
	const level = percent ?? 0;
	const [key, fallback]: [ComponentColorKey<"editor">, SourceStyleFallback | undefined] =
		level >= 90
			? ["contextError", { theme: "error", terminal: "red" }]
			: level >= 70
				? ["contextWarning", { theme: "warning", terminal: "yellow" }]
				: ["contextNormal", undefined];
	const own = fallback ? componentColor(config, "editor", key) : colors?.[key];
	return {
		plain,
		styled:
			own === undefined && !fallback
				? editorDetail(uiTheme, plain)
				: renderStyleForSourceOrFallback(
						uiTheme,
						colorSource,
						own,
						fallback ?? DETAIL_COLOR,
						plain,
					),
	};
}

function contextPercentLabel(percent: number | undefined): string {
	return percent !== undefined && Number.isFinite(percent)
		? `${Math.round(Math.max(0, Math.min(999, percent)))}%`
		: "";
}

function renderTokens(
	tokens: readonly ReadonlyFormatToken[],
	values: EditorMetadataValues,
	uiTheme: Theme,
	config: ZentuiConfig,
	shellMode = false,
): RenderedTokens {
	const hasJoin = tokens.some((token) => token.kind === "var" && token.name === "join_sep");
	let hasDynamic = false;
	let hasNonEmptyDynamic = false;
	const styled = renderJoinedTokenFields(
		tokens,
		(field) => {
			const rendered = renderTokenField(field, values, uiTheme, config, shellMode);
			hasDynamic ||= rendered.hasDynamic;
			if (!hasJoin || stripVTControlCharacters(rendered.styled).trim())
				hasNonEmptyDynamic ||= rendered.hasNonEmptyDynamic;
			return rendered.styled;
		},
		() => safeThemeFg(uiTheme, DETAIL_COLOR, " · "),
	);
	// An empty join cannot keep an enclosing optional group alive.
	if (hasJoin && !stripVTControlCharacters(styled).trim()) hasDynamic = true;
	return { styled, hasDynamic, hasNonEmptyDynamic };
}

function renderTokenField(
	tokens: readonly ReadonlyFormatToken[],
	values: EditorMetadataValues,
	uiTheme: Theme,
	config: ZentuiConfig,
	shellMode = false,
): RenderedTokens {
	let styled = "";
	let hasDynamic = false;
	let hasNonEmptyDynamic = false;

	for (const token of tokens) {
		if (token.kind === "text") {
			const plain = sanitizeEditorMetadataText(token.value);
			if (plain) styled += safeThemeFg(uiTheme, DETAIL_COLOR, plain);
			continue;
		}
		if (token.kind === "fill") {
			hasDynamic = true;
			continue;
		}
		if (token.kind === "var") {
			hasDynamic = true;
			const rendered = renderVariable(token.name, values, uiTheme, config, shellMode);
			styled += rendered.styled;
			if (rendered.plain) hasNonEmptyDynamic = true;
			continue;
		}

		const rendered = renderTokens(token.tokens, values, uiTheme, config, shellMode);
		const visible = !rendered.hasDynamic || rendered.hasNonEmptyDynamic;
		hasDynamic = true;
		if (visible) {
			styled += rendered.styled;
			hasNonEmptyDynamic = true;
		}
	}

	return { styled, hasDynamic, hasNonEmptyDynamic };
}

export function renderEditorMetadataTokens(
	tokens: readonly ReadonlyFormatToken[],
	values: EditorMetadataValues,
	uiTheme: Theme,
	config: ZentuiConfig,
	shellMode = false,
): string {
	return renderTokens(tokens, values, uiTheme, config, shellMode).styled;
}
