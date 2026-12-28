import { componentColor } from "./component-colors.ts";
import type { ZentuiConfig } from "./config.ts";

/** Terminal palette for adaptive borders and thinking labels without a configured level style. */
export const ADAPTIVE_TERMINAL_THINKING_FALLBACKS: Record<string, string> = {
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
