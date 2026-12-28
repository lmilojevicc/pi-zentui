import type { ThinkingStepsComponentConfig, ThinkingStepsMode } from "./config.ts";

export type ThinkingStatusState = Readonly<{
	active: boolean;
	activeMode?: ThinkingStepsMode;
	restartRequired: boolean;
	/** Whole private renderer capability, independent of mode-specific resources. */
	rendererAvailable?: boolean;
	/** Toggle key and clock capability for this session. */
	toggleAvailable?: boolean;
	/** Irreversible session-local acquisition/callback poison. */
	togglePoisoned?: boolean;
	/** Legacy whole-renderer capability accepted by settings adapters. */
	available?: boolean;
	reason?: string;
}>;

export type ThinkingStatusLabels = Readonly<{
	saved: ThinkingStepsMode | "disabled";
	active: ThinkingStepsMode | "native";
	rendererUnavailable: boolean;
	toggleUnavailable: boolean;
	togglePoisoned: boolean;
	restartRequired: boolean;
	reason?: string;
}>;

function cleanReason(value: string | undefined): string | undefined {
	const reason = value
		?.replace(/(?:[;,·]\s*)?restart required\b[.!]?/gi, "")
		.replace(/^restart pi to apply(?: saved thinking changes)?[.!]?$/i, "")
		.replace(/^[\s;,.·]+|[\s;,.·]+$/g, "")
		.trim();
	if (!reason || /^(?:renderer|toggle key) unavailable$/i.test(reason)) return undefined;
	return reason;
}

/** Builds independent status facts once so every consumer reports the same state. */
export function thinkingStatusLabels(
	config: ThinkingStepsComponentConfig,
	state: ThinkingStatusState,
): ThinkingStatusLabels {
	const rendererAvailable = state.rendererAvailable ?? state.available ?? true;
	const reason = cleanReason(state.reason);
	return {
		saved: config.enabled ? config.mode : "disabled",
		active: state.active && state.activeMode ? state.activeMode : "native",
		rendererUnavailable: !rendererAvailable,
		toggleUnavailable: state.toggleAvailable === false || state.togglePoisoned === true,
		togglePoisoned: state.togglePoisoned === true,
		restartRequired: state.restartRequired,
		...(reason ? { reason } : {}),
	};
}

export const thinkingModeLabels: Record<ThinkingStepsMode | "disabled" | "native", string> = {
	tail: "Calm tail",
	steps: "Steps",
	rail: "Rail",
	streaming: "Streaming",
	disabled: "Disabled",
	native: "Native",
};

/** Formats the canonical complete status line used by settings, previews, and apply failures. */
export function formatThinkingStatus(facts: ThinkingStatusLabels): string {
	return [
		`Saved: ${thinkingModeLabels[facts.saved]}`,
		`Active: ${thinkingModeLabels[facts.active]}`,
		...(facts.rendererUnavailable ? ["Renderer unavailable"] : []),
		...(facts.toggleUnavailable ? ["Toggle key unavailable"] : []),
		...(facts.restartRequired ? ["restart required"] : []),
		...(facts.reason ? [facts.reason] : []),
	].join(" · ");
}
