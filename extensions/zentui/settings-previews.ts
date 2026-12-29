import type { Theme } from "@earendil-works/pi-coding-agent";
import { Markdown, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { renderAccentRailEditorFrame } from "./accent-rail-editor.ts";
import type {
	PolishedTuiConfig,
	ThinkingStepsComponentConfig,
	ThinkingStepsMode,
} from "./config.ts";
import { sanitizeEditorMetadataText } from "./editor-metadata-format.ts";
import { paintDraft } from "./live-markdown.ts";
import { renderMinimalistFrame } from "./minimalist-editor.ts";
import { isPanelStyle, panelEditorRows, renderPanelEditor } from "./panel-editor.ts";
import { safeThemeFg } from "./style.ts";
import { ThinkingLook } from "./thinking-looks.ts";
import { formatThinkingStatus, thinkingStatusLabels } from "./thinking-status.ts";
import { renderPolishedEditorFrame } from "./ui.ts";
import { makeMarkdownTheme, renderUserMessageStyle } from "./user-message-styles.ts";

export const SETTINGS_PREVIEW_MAX_WIDTH = 72;
export const SETTINGS_PREVIEW_MAX_ROWS = 10;
export const EDITOR_PREVIEW_INPUT = "Explain this change safely.";
export const LIVE_MARKDOWN_PREVIEW_INPUT = "Explain **this change** in `session.ts`.";
export const USER_MESSAGE_PREVIEW_MARKDOWN = "Please review **this change** safely.";
export const THINKING_STEPS_PREVIEW_MARKDOWN = [
	"**Finding the session loader**",
	"Expired sessions still load, so the check is missing or never reached.",
	"**Checking who else reads sessions**",
	"The server and the admin pages may read the files directly. If they do, a check in the loader alone won't be enough.",
].join("\n\n");
type ThinkingPreviewState = Readonly<{
	available: boolean;
	rendererAvailable?: boolean;
	toggleAvailable?: boolean;
	togglePoisoned?: boolean;
	active: boolean;
	activeMode?: ThinkingStepsMode;
	startup: Readonly<ThinkingStepsComponentConfig>;
	restartRequired: boolean;
	reason?: string;
}>;

type ThinkingPreviewCapability =
	| boolean
	| Readonly<{ available: boolean }>
	| Readonly<{ readonly state: ThinkingPreviewState }>;

function wrapPreviewText(text: string, width: number): string[] {
	if (width <= 0) return [];
	const rows: string[] = [];
	for (const fact of text.split(" · ")) {
		const candidate = rows.length > 0 ? `${rows.at(-1)} · ${fact}` : fact;
		if (visibleWidth(candidate) <= width) {
			if (rows.length > 0) rows[rows.length - 1] = candidate;
			else rows.push(candidate);
			continue;
		}
		if (rows.length === 0 || rows.at(-1) !== fact) rows.push(fact);
	}
	return rows.flatMap((row) =>
		visibleWidth(row) <= width ? [row] : [truncateToWidth(row, width, "")],
	);
}

function boundedRows(rows: string[], width: number): string[] {
	const safeWidth = Math.max(0, Math.min(SETTINGS_PREVIEW_MAX_WIDTH, width));
	if (safeWidth <= 0) return [];
	const bounded = rows
		.slice(0, SETTINGS_PREVIEW_MAX_ROWS)
		.map((line) => truncateToWidth(line, safeWidth, ""));
	while (bounded.length > 0 && visibleWidth(bounded.at(-1) ?? "") === 0) bounded.pop();
	return bounded;
}

function previewConfig(config: PolishedTuiConfig): PolishedTuiConfig {
	const derived = structuredClone(config);
	derived.icons = Object.fromEntries(
		Object.entries(derived.icons).map(([key, value]) => [
			key,
			typeof value === "string" ? sanitizeEditorMetadataText(value) : value,
		]),
	) as typeof derived.icons;
	return derived;
}

function adaptiveBorder(theme: Theme): (text: string) => string {
	return (text) => safeThemeFg(theme, "thinkingHigh", text);
}

export function renderEditorSettingsPreview(
	config: PolishedTuiConfig,
	theme: Theme,
	width: number,
): string[] {
	const previewWidth = Math.max(0, Math.min(SETTINGS_PREVIEW_MAX_WIDTH, width));
	if (previewWidth <= 0) return [];
	const safeConfig = previewConfig(config);
	const editor = safeConfig.components.editor;
	const borderColor = adaptiveBorder(theme);
	const modelId = editor.codexQuota ? "gpt-5.4" : "sonnet-4";
	const modelName = editor.codexQuota ? "GPT-5.4" : "Sonnet 4";
	const modelLabel = editor.modelLabel === "name" ? modelName : modelId;
	const codexQuota = editor.codexQuota ? { fiveHour: 80, week: 60 } : undefined;
	const input = editor.liveMarkdown ? LIVE_MARKDOWN_PREVIEW_INPUT : EDITOR_PREVIEW_INPUT;
	const editorLines = editor.liveMarkdown
		? [...paintDraft([input], { getText: () => input }, theme)]
		: [input];
	const autocompleteLines = [
		safeThemeFg(theme, "accent", "→ settings     Open settings"),
		"  files        Search files",
		safeThemeFg(theme, "muted", "  (1/47)"),
	];
	// Hidden rows would open Flex's strip, and its one-line form is what sets it apart.
	const viewport =
		editor.viewportIndicators && editor.style !== "flex" ? { above: "2", below: "3" } : undefined;
	let frame: string[];
	if (editor.style === "accent-rail") {
		frame = renderAccentRailEditorFrame({
			codexQuota,
			width: previewWidth,
			editorLines,
			autocompleteLines,
			viewport,
			uiTheme: theme,
			config: safeConfig,
		});
	} else if (editor.style === "minimalist") {
		frame = renderMinimalistFrame({
			width: previewWidth,
			editorLines,
			viewport,
			inputText: input,
			metadata: {
				codexQuota,
				cwd: "/workspace/zentui/src",
				projectRoot: "/workspace/zentui",
				branch: "feat/settings-previews",
				dirty: true,
				ahead: 2,
				behind: 1,
				costLabel: "$.12",
				modelLabel,
				thinkingLevel: "high",
				contextPercent: 75,
				contextWindow: 372_000,
				cacheHitRate: 98.2,
				sessionName: "Preview",
				agentDurationMs: 12_000,
				agentActive: true,
			},
			uiTheme: theme,
			config: safeConfig,
			borderColor,
		});
	} else {
		const options = {
			width: previewWidth,
			editorLines,
			viewport,
			uiTheme: theme,
			config: safeConfig,
			modelMeta: {
				codexQuota,
				modelLabel,
				modelId,
				modelName,
				providerLabel: editor.codexQuota ? "OpenAI Codex" : "Anthropic",
				sessionName: "Preview",
				cwd: "/workspace/zentui/src",
				branch: "feat/settings-previews",
				dirty: true,
				ahead: 2,
				behind: 1,
				costLabel: "$.12",
				contextPercent: 75,
				contextWindow: 372_000,
				agentDurationMs: 12_000,
			},
			thinkingLevel: "high",
			borderColor,
		};
		if (isPanelStyle(editor.style)) {
			// The menu would push the panel out of the preview.
			frame = panelEditorRows(renderPanelEditor(options)).lines;
		} else {
			frame = renderPolishedEditorFrame({ ...options, autocompleteLines });
		}
	}
	return boundedRows(frame, previewWidth);
}

export function renderUserMessageSettingsPreview(
	config: PolishedTuiConfig,
	theme: Theme,
	width: number,
	text = USER_MESSAGE_PREVIEW_MARKDOWN,
): string[] {
	const previewWidth = Math.max(0, Math.min(SETTINGS_PREVIEW_MAX_WIDTH, width));
	if (previewWidth <= 0) return [];
	const safeConfig = previewConfig(config);
	const frame = renderUserMessageStyle({
		text,
		width: previewWidth,
		theme,
		config: safeConfig,
		time: "14:32",
	});
	return boundedRows(frame, previewWidth);
}

export function renderThinkingStepsSettingsPreview(
	config: PolishedTuiConfig,
	theme: Theme,
	width: number,
	capability: ThinkingPreviewCapability = true,
): string[] {
	const previewWidth = Math.max(0, Math.min(SETTINGS_PREVIEW_MAX_WIDTH, width));
	if (previewWidth <= 0) return [];
	const thinkingSteps = config.components.thinkingSteps;
	const state: ThinkingPreviewState =
		typeof capability === "boolean"
			? {
					available: capability,
					active: false,
					startup: { enabled: false, mode: "steps", icon: "none" },
					restartRequired: capability,
				}
			: "state" in capability
				? capability.state
				: {
						available: capability.available,
						active: false,
						startup: { enabled: false, mode: "steps", icon: "none" },
						restartRequired: false,
					};
	const status = formatThinkingStatus(thinkingStatusLabels(thinkingSteps, state));
	const statusRows = wrapPreviewText(status, previewWidth).map((row) =>
		safeThemeFg(theme, "muted", row),
	);
	if (thinkingSteps.mode === "streaming") {
		return boundedRows(
			[
				...statusRows,
				safeThemeFg(theme, "thinkingText", "Thinking 7.1s  (configured thinking toggle to expand)"),
				safeThemeFg(theme, "thinkingText", "Inspect the host-rendered reasoning tail."),
				safeThemeFg(theme, "thinkingText", "Preserve native Markdown and wrapping."),
			],
			previewWidth,
		);
	}
	const { mode, icon } = thinkingSteps;
	const markdownTheme = makeMarkdownTheme(theme);
	const rows = [true, false].flatMap((live) => {
		const look = new ThinkingLook(
			() => ({ mode, icon, opened: false, quiet: false, elapsed: 7_100 }),
			() => theme,
		);
		const native = new Markdown(THINKING_STEPS_PREVIEW_MARKDOWN, 0, 0, markdownTheme);
		const shape = { paddingX: 1, theme: markdownTheme };
		return look.update(native, shape, THINKING_STEPS_PREVIEW_MARKDOWN, live).render(previewWidth);
	});
	return boundedRows([...statusRows, ...rows], previewWidth);
}
