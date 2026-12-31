import type { Theme } from "@earendil-works/pi-coding-agent";
import { componentColor, editorShellColor } from "./component-colors.ts";
import type { ZentuiConfig } from "./config.ts";
import { sanitizeEditorMetadataText } from "./metadata-text.ts";
import {
	EDITOR_BORDER_FALLBACK,
	renderStyleForSource,
	renderStyleForSourceOrFallback,
} from "./style.ts";

/** Terminal palette for adaptive borders and thinking labels without a configured level style. */
const ADAPTIVE_TERMINAL_THINKING_FALLBACKS: Record<string, string> = {
	minimal: "bright-black",
	low: "blue",
	medium: "cyan",
	high: "yellow",
	xhigh: "red",
	max: "bright-red",
};

/** Fallback terminal style for active thinking levels without a level entry (such as OMP persistent). */
export const ADAPTIVE_TERMINAL_THINKING_FALLBACK = "bold yellow";

/** Resolve the configured Editor thinking style for a level, with Max compatibility fallbacks. */
export function editorThinkingStyle(config: ZentuiConfig, level: string): string | undefined {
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

export type EditorBorderState = {
	/** Pi's own border color, which follows the thinking level and shell mode. */
	borderColor?: (text: string) => string;
	thinkingLevel?: string;
	shellMode?: boolean;
};

function configuredBorder(config: ZentuiConfig, uiTheme: Theme): (text: string) => string {
	const color = componentColor(config, "editor", "border");
	const { colorSource } = config.components.editor;
	return (text) =>
		renderStyleForSourceOrFallback(uiTheme, colorSource, color, EDITOR_BORDER_FALLBACK, text);
}

/**
 * The editor's border color, or Pi's own when it should adapt, for both color sources. The filled
 * editors use it for their few lines, since their thinking label keeps a color of its own.
 */
export function hostBorderPainter(
	config: ZentuiConfig,
	uiTheme: Theme,
	borderColor: EditorBorderState["borderColor"],
): (text: string) => string {
	const configured = configuredBorder(config, uiTheme);
	if (config.components.editor.borderColorMode !== "adaptive" || typeof borderColor !== "function")
		return configured;
	return (text) => {
		try {
			const rendered = borderColor(text);
			return typeof rendered === "string" ? rendered : configured(text);
		} catch {
			return configured(text);
		}
	};
}

/**
 * The border color of the editors with a visible frame, which their thinking label shares when it
 * adapts: from Pi with the theme source, from the level palette with the terminal source.
 */
export function editorBorderPainter(
	config: ZentuiConfig,
	uiTheme: Theme,
	{ borderColor, thinkingLevel, shellMode = false }: EditorBorderState,
): (text: string) => string {
	const { borderColorMode, colorSource } = config.components.editor;
	if (borderColorMode !== "adaptive" || colorSource !== "terminal")
		return hostBorderPainter(config, uiTheme, borderColor);
	if (shellMode) {
		const { color, fallback } = editorShellColor(config);
		return (text) => renderStyleForSourceOrFallback(uiTheme, colorSource, color, fallback, text);
	}
	const level = sanitizeEditorMetadataText(thinkingLevel ?? "").toLowerCase();
	if (!level || level === "off") return configuredBorder(config, uiTheme);
	const style =
		editorThinkingStyle(config, level) ??
		ADAPTIVE_TERMINAL_THINKING_FALLBACKS[level] ??
		ADAPTIVE_TERMINAL_THINKING_FALLBACK;
	return (text) => renderStyleForSource(uiTheme, colorSource, style, text);
}
