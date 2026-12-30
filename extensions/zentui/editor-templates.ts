import type {
	EditorStyle,
	PanelEditorStyle,
	TemplateVariableConfig,
	ZentuiConfig,
} from "./config.ts";
import { DEFAULT_EDITOR_METADATA_FORMAT, OPENCODE_FORMAT_VARIABLES } from "./config.ts";
import { normalizeTemplateVariables } from "./custom-variable-format.ts";
import {
	compiledFooterFormat,
	parseFooterFormat,
	type ReadonlyFormatToken,
} from "./footer-format.ts";
import { sanitizeEditorMetadataText } from "./metadata-text.ts";
import type { MinimalistFormatSlot, MinimalistFormats } from "./minimalist-template.ts";

/** Editor styles whose metadata templates are positions, besides Minimalist with its own rules. */
export type PositionedEditorStyle = PanelEditorStyle | "opencode" | "opencode-copy-friendly";

export type EditorPositionTokens = Record<MinimalistFormatSlot, readonly ReadonlyFormatToken[]>;

const ALL_SLOTS: readonly MinimalistFormatSlot[] = [
	"topLeft",
	"topMiddle",
	"topRight",
	"bottomLeft",
	"bottomMiddle",
	"bottomRight",
];

const BOTTOM_SLOTS = ALL_SLOTS.slice(3);

const SLOTS: Record<PositionedEditorStyle, readonly MinimalistFormatSlot[]> = {
	"opencode-filled": ALL_SLOTS,
	slab: BOTTOM_SLOTS,
	flex: BOTTOM_SLOTS,
	chips: ALL_SLOTS,
	opencode: ALL_SLOTS,
	"opencode-copy-friendly": ALL_SLOTS,
};

/**
 * What a filled editor shows until the user saves a template for the position.
 * Functions, because `config.ts` can still be loading when this module runs.
 */
const PANEL_DEFAULTS: Record<PanelEditorStyle, () => MinimalistFormats> = {
	"opencode-filled": () => ({ bottomLeft: DEFAULT_EDITOR_METADATA_FORMAT }),
	slab: () => ({
		bottomLeft: "$model(  $thinking)(  $provider)(  $fast_mode)(  $codex_quota)",
		bottomRight: "$context(  $cost)",
	}),
	flex: () => ({
		bottomRight: "$model(  $thinking)(  $fast_mode)(  $codex_quota)(  $context_percent)",
	}),
	chips: () => ({
		bottomLeft: "$model $thinking $cwd ($git_branch $git_status) $fast_mode $codex_quota",
		bottomRight: "$context_percent $cost",
	}),
};

export function panelEditorStyle(style: EditorStyle): PanelEditorStyle | undefined {
	return Object.hasOwn(PANEL_DEFAULTS, style) ? (style as PanelEditorStyle) : undefined;
}

export function positionedEditorStyle(style: EditorStyle): PositionedEditorStyle | undefined {
	return Object.hasOwn(SLOTS, style) ? (style as PositionedEditorStyle) : undefined;
}

export function editorPositionSlots(style: PositionedEditorStyle): readonly MinimalistFormatSlot[] {
	return SLOTS[style];
}

/** The style whose saved templates `style` uses. Copy-friendly is a switch, so both variants share. */
export function editorTemplateOwner(
	style: PositionedEditorStyle,
): Exclude<PositionedEditorStyle, "opencode-copy-friendly"> {
	return style === "opencode-copy-friendly" ? "opencode" : style;
}

/** Only the positions the user saved; everything else keeps following the defaults. */
export function savedEditorFormats(
	config: ZentuiConfig,
	style: PositionedEditorStyle,
): MinimalistFormats {
	return config.components.editor.styles[editorTemplateOwner(style)].formats ?? {};
}

/** `metadataFormat` as three bottom positions, cut at its top-level `$fill` tokens. */
function metadataFormatPositions(format: string): Partial<EditorPositionTokens> {
	const tokens = parseFooterFormat(sanitizeEditorMetadataText(format));
	const fills = tokens.flatMap((token, index) => (token.kind === "fill" ? [index] : []));
	const [first, second] = fills;
	if (first === undefined) return { bottomLeft: tokens };
	if (second === undefined)
		return { bottomLeft: tokens.slice(0, first), bottomRight: tokens.slice(first + 1) };
	return {
		bottomLeft: tokens.slice(0, first),
		bottomMiddle: tokens.slice(first + 1, second),
		bottomRight: tokens.slice(second + 1),
	};
}

function outlineMetadataFormat(config: ZentuiConfig, style: PositionedEditorStyle): string {
	const { styles } = config.components.editor;
	const own =
		style === "opencode-copy-friendly"
			? styles["opencode-copy-friendly"].metadataFormat
			: styles.opencode.metadataFormat;
	return own === DEFAULT_EDITOR_METADATA_FORMAT ? styles.opencode.metadataFormat : own;
}

const formatTokens = (format: string) =>
	compiledFooterFormat(sanitizeEditorMetadataText(format)).tokens;

/** What the positions show while nothing is saved for them. */
function basePositions(
	config: ZentuiConfig,
	style: PositionedEditorStyle,
): Partial<EditorPositionTokens> {
	const panel = panelEditorStyle(style);
	if (!panel) return metadataFormatPositions(outlineMetadataFormat(config, style));
	return Object.fromEntries(
		Object.entries(PANEL_DEFAULTS[panel]()).map(([slot, format]) => [slot, formatTokens(format)]),
	);
}

/** What each position shows: the saved template, else `metadataFormat`, else the style's default. */
export function effectiveEditorPositions(
	config: ZentuiConfig,
	style: PositionedEditorStyle,
): EditorPositionTokens {
	const base = basePositions(config, style);
	const saved = savedEditorFormats(config, style);
	const slots = editorPositionSlots(style);
	return Object.fromEntries(
		ALL_SLOTS.map((slot) => {
			const format = slots.includes(slot) ? saved[slot] : "";
			return [slot, format === undefined ? (base[slot] ?? []) : formatTokens(format)];
		}),
	) as EditorPositionTokens;
}

function printTokens(tokens: readonly ReadonlyFormatToken[]): string {
	return tokens
		.map((token, index) => {
			if (token.kind === "text") return token.value;
			if (token.kind === "group") return `(${printTokens(token.tokens)})`;
			const name = token.kind === "fill" ? "fill" : token.name;
			const next = tokens[index + 1];
			// Braces keep following literal text out of the variable name.
			return next?.kind === "text" && /^\w/.test(next.value) ? `\${${name}}` : `$${name}`;
		})
		.join("");
}

/** The template text to start editing from when a position has no saved template. */
export function inheritedEditorFormat(
	config: ZentuiConfig,
	style: PositionedEditorStyle,
	slot: MinimalistFormatSlot,
): string {
	return printTokens(basePositions(config, style)[slot] ?? []);
}

/** Publisher aliases and their color mode; copy-friendly adds its own on top of the shared ones. */
export function editorTemplateVariables(
	config: ZentuiConfig,
	style: PositionedEditorStyle,
): Required<Pick<TemplateVariableConfig, "variables">> &
	Pick<TemplateVariableConfig, "extensionColorMode"> {
	const { styles } = config.components.editor;
	const own = styles[style];
	const shared = styles[editorTemplateOwner(style)];
	return {
		// Each style has its own alias limit, so the shared ones must not crowd out the variant's.
		variables: {
			...normalizeTemplateVariables(shared.variables, OPENCODE_FORMAT_VARIABLES),
			...normalizeTemplateVariables(own.variables, OPENCODE_FORMAT_VARIABLES),
		},
		extensionColorMode: own.extensionColorMode ?? shared.extensionColorMode,
	};
}

export function positionReferences(
	tokens: readonly ReadonlyFormatToken[],
	names = new Set<string>(),
): Set<string> {
	for (const token of tokens) {
		if (token.kind === "group") positionReferences(token.tokens, names);
		else if (token.kind === "var" && token.name !== "join_sep") names.add(token.name);
	}
	return names;
}

/** Variables the style can show at any width, in any position. */
export function editorPositionReferences(
	config: ZentuiConfig,
	style: PositionedEditorStyle,
): ReadonlySet<string> {
	const names = new Set<string>();
	for (const tokens of Object.values(effectiveEditorPositions(config, style)))
		positionReferences(tokens, names);
	return names;
}
