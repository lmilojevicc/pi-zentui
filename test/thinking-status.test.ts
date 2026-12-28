import { describe, expect, it } from "vitest";
import type { ThinkingStepsComponentConfig } from "../extensions/zentui/config";
import {
	formatThinkingStatus,
	type ThinkingStatusState,
	thinkingStatusLabels,
} from "../extensions/zentui/thinking-status";

const config = (mode: ThinkingStepsComponentConfig["mode"]): ThinkingStepsComponentConfig => ({
	enabled: true,
	mode,
	icon: "none",
});

const status = (mode: ThinkingStepsComponentConfig["mode"], state: ThinkingStatusState) =>
	formatThinkingStatus(thinkingStatusLabels(config(mode), state));

describe("Thinking status", () => {
	it("reports displaced whole-renderer availability independently", () => {
		expect(
			status("steps", {
				active: false,
				rendererAvailable: false,
				toggleAvailable: true,
				restartRequired: true,
				reason: "Private renderer patch ownership was displaced",
			}),
		).toBe(
			"Saved: Steps · Active: Native · Renderer unavailable · restart required · Private renderer patch ownership was displaced",
		);
	});

	it("reports a matcher runtime failure as a missing key", () => {
		expect(
			status("streaming", {
				active: false,
				rendererAvailable: true,
				toggleAvailable: false,
				restartRequired: true,
				reason: "Pi's thinking-toggle matcher failed at runtime",
			}),
		).toBe(
			"Saved: Streaming · Active: Native · Toggle key unavailable · restart required · Pi's thinking-toggle matcher failed at runtime",
		);
	});

	it("keeps a lost key visible while the renderer is healthy", () => {
		expect(
			status("rail", {
				active: true,
				activeMode: "rail",
				rendererAvailable: true,
				toggleAvailable: false,
				togglePoisoned: true,
				restartRequired: false,
				reason: "Pi's thinking timer is unavailable",
			}),
		).toBe(
			"Saved: Rail · Active: Rail · Toggle key unavailable · Pi's thinking timer is unavailable",
		);
	});

	it("reports an enabled startup fallback as active native", () => {
		expect(
			status("steps", {
				active: false,
				rendererAvailable: true,
				toggleAvailable: true,
				restartRequired: true,
			}),
		).toBe("Saved: Steps · Active: Native · restart required");
	});

	it("does not duplicate availability or restart text from a reason", () => {
		expect(
			status("streaming", {
				active: true,
				activeMode: "rail",
				rendererAvailable: true,
				toggleAvailable: false,
				restartRequired: true,
				reason: "Toggle key unavailable; restart required",
			}),
		).toBe("Saved: Streaming · Active: Rail · Toggle key unavailable · restart required");
	});
});
