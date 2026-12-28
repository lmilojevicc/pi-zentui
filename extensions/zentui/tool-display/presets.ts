import {
	BASH_SYNTAX_MODES,
	BUILTIN_TOOL_NAMES,
	DEFAULT_TOOL_DISPLAY_CONFIG,
	DIFF_INDICATOR_MODES,
	DIFF_VIEW_MODES,
	isBuiltinToolName,
	looksForKind,
	MAX_COMPATIBLE_TOOL_SOURCE_LENGTH,
	MAX_COMPATIBLE_TOOL_SOURCES,
	RUNNING_ICONS,
	STATUS_ICON_SETS,
	TOOL_DISPLAY_PRESETS,
	TOOL_KINDS,
	type ToolDisplayConfig,
	type ToolDisplayPreset,
	type ToolKind,
	type ToolLook,
} from "./types.ts";

const PRESET_LOOKS: Record<ToolDisplayPreset, Record<ToolKind, ToolLook>> = {
	cards: {
		commands: "card",
		edits: "card",
		reads: "card",
		mcp: "card",
		codemode: "card",
		other: "card",
	},
	blocks: {
		commands: "block",
		edits: "block",
		reads: "block",
		mcp: "block",
		codemode: "block",
		other: "block",
	},
	tidy: {
		commands: "tidy",
		edits: "tidy",
		reads: "tidy",
		mcp: "tidy",
		codemode: "block",
		other: "tidy",
	},
};
/** Presets up to 0.36, and the one that took over from each. */
const FORMER_PRESETS: Record<string, ToolDisplayPreset | undefined> = {
	opencode: "blocks",
	balanced: "cards",
	verbose: "cards",
};
/** The look the preset alone gives a kind of tool. */
export function presetLook(style: ToolDisplayPreset, kind: ToolKind): ToolLook {
	return PRESET_LOOKS[style][kind];
}
export function lookForKind(
	config: Pick<ToolDisplayConfig, "style" | "looks">,
	kind: ToolKind,
): ToolLook {
	return config.looks[kind] ?? presetLook(config.style, kind);
}

export function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}
function choice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
	return choices.includes(value as T) ? (value as T) : fallback;
}
function integer(value: unknown, fallback: number, min: number, max: number): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(max, Math.max(min, Math.floor(value)))
		: fallback;
}
/** Distinct non-empty source strings; synthetic `builtin:` paths are never extensions. */
function compatibleSources(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const sources = new Set<string>();
	for (const entry of value) {
		if (typeof entry !== "string") continue;
		const source = entry.trim();
		if (
			!source ||
			source.length > MAX_COMPATIBLE_TOOL_SOURCE_LENGTH ||
			source.startsWith("builtin:")
		)
			continue;
		sources.add(source);
		if (sources.size === MAX_COMPATIBLE_TOOL_SOURCES) break;
	}
	return [...sources];
}
/** Normalize owner-local input only. Presets never toggle ownership or other surfaces. */
export function normalizeToolDisplayConfig(value: unknown): ToolDisplayConfig {
	const raw = record(value);
	const d = DEFAULT_TOOL_DISPLAY_CONFIG;
	const owned = record(raw.registerToolOverrides);
	const compatible = record(raw.compatibleToolSources);
	const config: ToolDisplayConfig = {
		// Up to 0.36 "native" meant drawing nothing while switched on.
		enabled: raw.enabled === true && raw.style !== "native",
		style: choice(FORMER_PRESETS[String(raw.style)] ?? raw.style, TOOL_DISPLAY_PRESETS, d.style),
		looks: {},
		registerToolOverrides: { ...d.registerToolOverrides },
		compatibleToolSources: {},
		customToolOverrides: {},
		// Unknown values fall back to semantic; presets never change this choice.
		bashSyntax: choice(raw.bashSyntax, BASH_SYNTAX_MODES, "semantic"),
		statusIcons: choice(raw.statusIcons, STATUS_ICON_SETS, d.statusIcons),
		runningIcon: choice(raw.runningIcon, RUNNING_ICONS, d.runningIcon),
		bashCommandPreviewLines: integer(raw.bashCommandPreviewLines, d.bashCommandPreviewLines, 0, 80),
		previewLines: integer(raw.previewLines, d.previewLines, 1, 80),
		expandedPreviewMaxLines: integer(
			raw.expandedPreviewMaxLines,
			d.expandedPreviewMaxLines,
			0,
			20_000,
		),
		bashCollapsedLines: integer(raw.bashCollapsedLines, d.bashCollapsedLines, 0, 80),
		diffViewMode: choice(raw.diffViewMode, DIFF_VIEW_MODES, d.diffViewMode),
		diffIndicatorMode: choice(raw.diffIndicatorMode, DIFF_INDICATOR_MODES, d.diffIndicatorMode),
		diffSplitMinWidth: integer(raw.diffSplitMinWidth, d.diffSplitMinWidth, 70, 240),
		diffCollapsedLines: integer(raw.diffCollapsedLines, d.diffCollapsedLines, 4, 240),
		diffWordWrap: typeof raw.diffWordWrap === "boolean" ? raw.diffWordWrap : d.diffWordWrap,
	};
	const looks = record(raw.looks);
	for (const kind of TOOL_KINDS)
		if (looksForKind(kind).includes(looks[kind] as ToolLook))
			config.looks[kind] = looks[kind] as ToolLook;
	for (const name of BUILTIN_TOOL_NAMES) {
		if (typeof owned[name] === "boolean") config.registerToolOverrides[name] = owned[name];
		const sources = compatibleSources(compatible[name]);
		if (sources.length > 0) config.compatibleToolSources[name] = sources;
	}
	for (const [name, value] of Object.entries(record(raw.customToolOverrides)).slice(0, 100)) {
		if (
			!name ||
			name.length > 200 ||
			isBuiltinToolName(name) ||
			["__proto__", "constructor", "prototype"].includes(name)
		)
			continue;
		if (typeof value !== "boolean" && (!value || typeof value !== "object" || Array.isArray(value)))
			continue;
		const entry = record(value);
		config.customToolOverrides[name] = {
			enabled: typeof value === "boolean" ? value : entry.enabled !== false,
			overrideExistingRenderers: entry.overrideExistingRenderers === true,
		};
	}
	return config;
}
