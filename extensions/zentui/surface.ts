import type { Theme } from "@earendil-works/pi-coding-agent";
import { applyOwnedSurfaceBackground, fillTerminalLine } from "./completion-menu.ts";
import { isSafeSgrStylePrefix } from "./style.ts";

/**
 * The fills of Zentui's panels. `message` is Pi's message background and `panel` the one it selects
 * list rows with. `raised` lies on a panel, for a strip, a chip or a selected row: no theme has a
 * color for that, so it is the panel's own, a little lighter or darker.
 */
export type Surface = "message" | "panel" | "raised";
const TOKENS = { message: "userMessageBg", panel: "selectedBg", raised: "selectedBg" } as const;

type Rgb = [number, number, number];
const CUBE = [0, 95, 135, 175, 215, 255];
/** How far a raised surface moves away from its panel. */
const LIFT = 0.09;

/** What a background sequence shows, or nothing for the 16 colors only the terminal knows. */
function backgroundRgb(prefix: string): { rgb: Rgb; indexed: boolean } | undefined {
	const direct = /^\x1b\[48;2;(\d+);(\d+);(\d+)m$/.exec(prefix);
	if (direct)
		return { rgb: [Number(direct[1]), Number(direct[2]), Number(direct[3])], indexed: false };
	const index = Number(/^\x1b\[48;5;(\d+)m$/.exec(prefix)?.[1] ?? 0);
	if (index < 16 || index > 255) return undefined;
	if (index > 231) {
		const gray = 8 + (index - 232) * 10;
		return { rgb: [gray, gray, gray], indexed: true };
	}
	const cube = index - 16;
	const level = (step: number) => CUBE[step % 6] ?? 0;
	return {
		rgb: [level(Math.floor(cube / 36)), level(Math.floor(cube / 6)), level(cube)],
		indexed: true,
	};
}

/** A neighbor of a background: lighter on a dark one, darker on a light one. */
function liftedBackground(prefix: string): string {
	const color = backgroundRgb(prefix);
	if (!color) return prefix;
	const [red, green, blue] = color.rgb;
	const brightness = 0.299 * red + 0.587 * green + 0.114 * blue;
	const target = brightness < 128 ? 255 : 0;
	const mix = (channel: number) => Math.round(channel + (target - channel) * LIFT);
	if (!color.indexed) return `\x1b[48;2;${mix(red)};${mix(green)};${mix(blue)}m`;
	// 256 colors are too far apart for a small step of the same hue, while the grays are not.
	const gray = Math.round((mix(brightness) - 8) / 10);
	return `\x1b[48;5;${232 + Math.max(0, Math.min(23, gray))}m`;
}

/** One row filled with a surface; resets inside the text do not end the fill. */
export function surfaceRow(
	theme: Theme | undefined,
	surface: Surface,
	content: string,
	width: number,
): string {
	const line = fillTerminalLine(content, width);
	if (!theme) return line;
	const background = surfaceBackground(theme, surface);
	return applyOwnedSurfaceBackground(
		theme,
		line,
		TOKENS[surface],
		isSafeSgrStylePrefix(background) ? background : undefined,
	);
}

function backgroundPrefix(theme: Theme, surface: Surface): string {
	const token = TOKENS[surface];
	try {
		return theme.getBgAnsi(token);
	} catch {
		try {
			return theme.bg(token, "x").split("x")[0] ?? "";
		} catch {
			return "";
		}
	}
}

function surfaceBackground(theme: Theme, surface: Surface): string {
	const background = backgroundPrefix(theme, surface);
	if (surface !== "raised") return background;
	const lifted = liftedBackground(background);
	if (lifted !== background) return lifted;
	// Only the terminal knows its 16 colors, so there the other surface has to do, if it has one.
	const message = backgroundPrefix(theme, "message");
	return backgroundAsForeground(message) ? message : background;
}

/** The surface that sets a selected row apart from the ones around it. */
export function selectedSurface(theme: Theme, around: Surface | null): Surface {
	const same = around && surfaceBackground(theme, "raised") === surfaceBackground(theme, around);
	return same ? "panel" : "raised";
}

/** The theme for text on a raised surface, where `dim` is hard to read: themes tune it for the panel. */
export function raisedTextTheme(theme: Theme): Theme {
	const fg: Theme["fg"] = (color, text) => theme.fg(color === "dim" ? "muted" : color, text);
	return Object.assign(Object.create(theme) as Theme, { fg });
}

/** Whether the theme draws a surface at all, or leaves the background to the terminal. */
export function hasSurface(theme: Theme | undefined, surface: Surface): boolean {
	return (
		theme !== undefined && backgroundAsForeground(surfaceBackground(theme, surface)) !== undefined
	);
}

/** The same color as text, or nothing when the theme leaves the background to the terminal. */
function backgroundAsForeground(prefix: string): string | undefined {
	const parameters = /^\x1b\[([0-9;:]+)m$/.exec(prefix)?.[1];
	if (!parameters) return undefined;
	if (/^48[;:]/.test(parameters)) return `\x1b[38${parameters.slice(2)}m`;
	const code = Number(parameters);
	return (code >= 40 && code <= 47) || (code >= 100 && code <= 107)
		? `\x1b[${code - 10}m`
		: undefined;
}

/**
 * Half a row of fill, so a panel ends between two text rows. Stays an empty row when the fill has no
 * color of its own, because a visible bar would then stand alone.
 */
export function surfaceEdge(
	theme: Theme | undefined,
	surface: Surface,
	glyph: "▀" | "▄",
	width: number,
): string {
	const cells = Math.max(0, width);
	const color = theme ? backgroundAsForeground(surfaceBackground(theme, surface)) : undefined;
	return color ? `${color}${glyph.repeat(cells)}\x1b[39m` : " ".repeat(cells);
}
