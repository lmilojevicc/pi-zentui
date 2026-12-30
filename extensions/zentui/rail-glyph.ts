/**
 * Rail glyph resolution for the Editor and User messages components.
 *
 * Every style with a rail has an icon of its own (`railGlyph`). The older `rail` / `asciiRail` of a
 * component covers its styles without one, and never the other component. A glyph is validated to
 * exactly one terminal cell; anything wider, empty, or control-bearing falls back safely.
 */

import { visibleWidth } from "./text-width.ts";
import type { OpencodeRail, RailEditorStyle, RailMessageStyle, ZentuiConfig } from "./config.ts";
import { sanitizeEditorMetadataText } from "./metadata-text.ts";

/** Nerd-mode fallback used when a configured rail is missing or unusable. */
export const DEFAULT_RAIL_GLYPH = "│";
/** ASCII-mode fallback used when a configured rail is missing or unusable. */
export const DEFAULT_ASCII_RAIL_GLYPH = "|";
/** Accent Rail, Double rail and Compact. */
export const DEFAULT_ACCENT_RAIL_GLYPH = "▍";
/** Earlier versions stored this default with every editor setting, so it says nothing about a choice. */
const FORMER_ACCENT_RAIL_GLYPH = "▎";

/** Rail glyphs offered by the Editor and User messages settings panels. */
export const RAIL_GLYPH_CHOICES = ["│", "┃", "▎", "▍", "▌", "|"] as const;

/** Saved for a style that should ignore an older icon of its whole component. */
export const RAIL_GLYPH_RESET = "default";

/** Settings label for "inherit the shared/default glyph". */
export const RAIL_GLYPH_INHERIT = "Default";

/** Keep the first terminal cell of a sanitized value without adding escape codes. */
function firstCell(value: string): string {
	let result = "";
	for (const character of value) {
		const candidate = result + character;
		if (visibleWidth(candidate) > 1) break;
		result = candidate;
	}
	return result;
}

/**
 * Normalize a configured glyph to exactly one terminal cell.
 *
 * Returns undefined when the value cannot be used as a rail: control
 * sequences, empty strings, and wide characters all fail closed. Surrounding
 * whitespace is dropped so a padded value still selects its glyph instead of
 * degrading into an invisible blank rail cell.
 */
export function normalizeRailGlyph(value: string | undefined): string | undefined {
	if (typeof value !== "string") return undefined;
	const sanitized = sanitizeEditorMetadataText(value).trim();
	if (!sanitized) return undefined;
	const glyph = firstCell(sanitized);
	return visibleWidth(glyph) === 1 ? glyph : undefined;
}

function asciiIconMode(config: ZentuiConfig): boolean {
	return config.icons.effectiveMode === "ascii";
}

/**
 * The canonical owner glyph.
 *
 * `asciiRail` is the ASCII-icon-mode override of the same rail, so a
 * hand-written `rail` keeps working while the effective icon mode is `ascii`.
 * This mirrors `icons.rail`, where an explicit override wins in every mode and
 * only the built-in defaults are mode-specific.
 */
function canonicalEditorRail(config: ZentuiConfig): string | undefined {
	const editor = config.components.editor;
	return asciiIconMode(config) ? (editor.asciiRail ?? editor.rail) : editor.rail;
}

function canonicalUserMessageRail(config: ZentuiConfig): string | undefined {
	const messages = config.components.userMessages;
	return asciiIconMode(config) ? (messages.asciiRail ?? messages.rail) : messages.rail;
}

type RailStyle = RailEditorStyle | RailMessageStyle;

/** What a style draws when nothing was chosen for it: its own default, or the shared `icons.rail`. */
function defaultRailGlyph(config: ZentuiConfig, style: RailStyle): string {
	const ascii = asciiIconMode(config);
	const { rail } = config.icons;
	if (style === "opencode" || style === "framed") return rail;
	const usual = ascii ? DEFAULT_ASCII_RAIL_GLYPH : DEFAULT_ACCENT_RAIL_GLYPH;
	// Compact always followed the shared icon, so one the user set there keeps counting.
	if (style === "compact" && rail !== (ascii ? DEFAULT_ASCII_RAIL_GLYPH : DEFAULT_RAIL_GLYPH))
		return rail;
	return usual;
}

const NOT_CHOSEN: Record<"rail" | "asciiRail", readonly unknown[]> = {
	rail: [undefined, DEFAULT_ACCENT_RAIL_GLYPH, FORMER_ACCENT_RAIL_GLYPH],
	asciiRail: [undefined, DEFAULT_ASCII_RAIL_GLYPH],
};

/** Whether Accent Rail's older keys hold an icon someone chose, not a default that was saved along. */
export function hasSavedAccentRail(style: { rail?: unknown; asciiRail?: unknown }): boolean {
	return !NOT_CHOSEN.rail.includes(style.rail) || !NOT_CHOSEN.asciiRail.includes(style.asciiRail);
}

function savedAccentRail(config: ZentuiConfig): string | undefined {
	const key = asciiIconMode(config) ? "asciiRail" : "rail";
	const value = config.components.editor.styles["accent-rail"][key];
	if (NOT_CHOSEN[key].includes(value)) return undefined;
	// A blank has always hidden this rail.
	const glyph = firstCell(sanitizeEditorMetadataText(value));
	return visibleWidth(glyph) === 1 ? glyph : undefined;
}

/** The style's own icon, else the older one of its whole component. */
function chosenRailGlyph(
	own: string | undefined,
	component: string | undefined,
): string | undefined {
	if (own === RAIL_GLYPH_RESET) return undefined;
	return normalizeRailGlyph(own) ?? normalizeRailGlyph(component);
}

/** The icon someone chose for the style, or nothing while it follows its default. */
export function chosenEditorRailGlyph(
	config: ZentuiConfig,
	style: RailEditorStyle,
): string | undefined {
	const own = config.components.editor.styles[style].railGlyph;
	const chosen = chosenRailGlyph(own, canonicalEditorRail(config));
	if (chosen || style !== "accent-rail" || own === RAIL_GLYPH_RESET) return chosen;
	return savedAccentRail(config);
}

export function chosenMessageRailGlyph(
	config: ZentuiConfig,
	style: RailMessageStyle,
): string | undefined {
	const own = config.components.userMessages.styles[style].railGlyph;
	return chosenRailGlyph(own, canonicalUserMessageRail(config));
}

export function resolveEditorRailGlyph(config: ZentuiConfig, style: RailEditorStyle): string {
	return chosenEditorRailGlyph(config, style) ?? defaultRailGlyph(config, style);
}

export function resolveMessageRailGlyph(config: ZentuiConfig, style: RailMessageStyle): string {
	return chosenMessageRailGlyph(config, style) ?? defaultRailGlyph(config, style);
}

/**
 * The rail of the Outline frame. Frame provenance uses the same glyph the frame renders, so
 * ownership checks stay consistent.
 */
export function resolveEditorFrameRailGlyph(config: ZentuiConfig): string {
	return resolveEditorRailGlyph(config, "opencode");
}

const OPENCODE_RAIL_GLYPHS: Record<OpencodeRail, { rail: string; foot: string }> = {
	thin: { rail: "┃", foot: "╹" },
	solid: { rail: "▐", foot: "▝" },
};

/**
 * The rail of the filled OpenCode styles, with the half-height foot that ends it beside the panel's
 * lower edge. It belongs to the look, so the shared rail glyph never replaces it. The glyphs are
 * plain box characters, so only an explicit ASCII choice avoids them, not a missing Nerd Font.
 */
export function opencodeRailGlyphs(
	config: ZentuiConfig,
	rail: OpencodeRail,
): { rail: string; foot: string } {
	return config.icons.mode === "ascii"
		? { rail: DEFAULT_ASCII_RAIL_GLYPH, foot: " " }
		: OPENCODE_RAIL_GLYPHS[rail];
}
