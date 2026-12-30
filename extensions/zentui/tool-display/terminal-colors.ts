import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";

export interface RgbColor {
	r: number;
	g: number;
	b: number;
}
export interface TerminalColors {
	background?: RgbColor;
	/** ANSI colors 0-15, only set when the terminal reported all of them. */
	palette?: RgbColor[];
}

const WIDGET_KEY = "zentui-terminal-colors";
const QUERY_TIMEOUT_MS = 1000;

let colors: TerminalColors = {};
let revision = 0;

/** The colors the terminal last reported; empty until then. */
export function terminalColors(): TerminalColors {
	return colors;
}

/** Changes whenever `terminalColors()` does, so rendered rows know when to redraw. */
export function terminalColorsRevision(): number {
	return revision;
}

export function setTerminalColors(next: TerminalColors): boolean {
	const merged = {
		background: next.background ?? colors.background,
		palette: next.palette ?? colors.palette,
	};
	if (JSON.stringify(merged) === JSON.stringify(colors)) return false;
	colors = merged;
	revision += 1;
	return true;
}

export function resetTerminalColors(): void {
	colors = {};
	revision += 1;
}

/**
 * Asks the terminal for its colors and redraws when they changed. Theme tokens can be palette
 * indexes, whose real color only the terminal knows. Fails open: without an answer, diffs use
 * the standard xterm colors.
 */
export function createTerminalColorQuery() {
	let tui: TUI | undefined;
	const apply = (next: TerminalColors) => {
		if (!setTerminalColors(next)) return;
		tui?.invalidate();
		tui?.requestRender();
	};
	return {
		refresh(ctx: ExtensionContext): void {
			try {
				if (!tui) {
					// A widget factory is the public way to reach the TUI; nothing is left on screen.
					ctx.ui.setWidget(WIDGET_KEY, (host) => {
						tui = host;
						return { render: () => [], invalidate: () => {} };
					});
					ctx.ui.setWidget(WIDGET_KEY, undefined);
				}
				if (typeof tui?.queryTerminalColors !== "function") return;
				void tui
					.queryTerminalColors({ timeoutMs: QUERY_TIMEOUT_MS, onLateReply: apply })
					.then(apply, () => {});
			} catch {
				// Diffs keep the standard colors.
			}
		},
		dispose(): void {
			tui = undefined;
		},
	};
}
