import type { Theme } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import type { ColorSource, ColorSpec } from "./config.ts";
import { formatTurnSummary, isTurnSummaryData } from "./interaction-summary.ts";
import { renderWorkingLineHigh } from "./working-line.ts";

const SGR_RESET = "\x1b[0m";

export function renderTurnSummaryEntry(
	entry: { data?: unknown },
	themeOptions: unknown,
	theme: Pick<Theme, "fg">,
): Text | undefined {
	if (!isTurnSummaryData(entry.data)) return undefined;
	const text = formatTurnSummary(entry.data);
	if (
		entry.data.version === 2 ||
		entry.data.version === 3 ||
		entry.data.version === 4 ||
		entry.data.version === 5
	) {
		return new Text(`${entry.data.stylePrefix}${text}${SGR_RESET}`, 0, 0);
	}
	const options = (themeOptions ?? {}) as {
		colorSource?: ColorSource;
		workingLineHigh?: ColorSpec;
	};
	return new Text(
		`${renderWorkingLineHigh(
			theme,
			options.colorSource === "theme" ? "theme" : "terminal",
			options.workingLineHigh,
			text,
		)}${SGR_RESET}`,
		0,
		0,
	);
}
