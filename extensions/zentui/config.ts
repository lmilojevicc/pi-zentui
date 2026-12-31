import { randomUUID } from "node:crypto";
import {
	closeSync,
	existsSync,
	fchmodSync,
	fsyncSync,
	lstatSync,
	openSync,
	readFileSync,
	realpathSync,
	renameSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import {
	type ColorOwner,
	type ComponentColorKey,
	type ComponentColors,
	componentColorKeys,
	normalizeComponentColors,
} from "./component-colors.ts";
import {
	type CustomValueColors,
	customValueColor,
	normalizeCustomValueColors,
} from "./custom-value-colors.ts";
import { normalizeTemplateVariables } from "./custom-variable-format.ts";
import { MAX_CUSTOM_VARIABLES } from "./custom-variables.ts";
import { HOST_TEMPLATE_VARIABLES } from "./host-template-values.ts";
import {
	ICON_GLYPH_KEYS,
	type IconEnvironment,
	type IconGlyphs,
	type IconMode,
	normalizeIconMode,
	type ResolvedIcons,
	resolveConfiguredIcons,
} from "./icons.ts";
import {
	MINIMALIST_FORMAT_SLOTS,
	type MinimalistFormats,
	normalizeMinimalistFormats,
	normalizeMinimalistVariables,
} from "./minimalist-template.ts";
import type { ComponentPreset } from "./presets.ts";
import { hasSavedAccentRail } from "./rail-glyph.ts";
import { isSupportedColorSpec } from "./style.ts";
import { normalizeToolDisplayConfig } from "./tool-display/presets.ts";
import type {
	BuiltinToolName,
	CustomToolDisplayConfig,
	ToolDisplayConfig,
	ToolKind,
	ToolLook,
} from "./tool-display/types.ts";
import { DEFAULT_TURN_SUMMARY_FORMAT, normalizeTurnSummaryFormat } from "./turn-summary-format.ts";
import { normalizeWorkingLineMessages } from "./working-line.ts";
import { PI_WORKING_LINE_MESSAGES } from "./working-line-messages.ts";

export type ColorSpec = string;
export type ColorSource = "theme" | "terminal";
export type { IconMode } from "./icons.ts";

export type ContextStyle = "text" | "gauge" | "text+gauge";
export type SeparatorStyle = "pipe" | "dot" | "chevron" | "none";
export type ModelLabelSource = "id" | "name";
export const EDITOR_STYLES = [
	"opencode-filled",
	"opencode",
	"opencode-copy-friendly",
	"slab",
	"flex",
	"chips",
	"accent-rail",
	"double-rail",
	"minimalist",
] as const;
export type EditorStyle = (typeof EDITOR_STYLES)[number];
/** Filled editors with metadata positions, drawn by `panel-editor.ts`. */
export const PANEL_EDITOR_STYLES = ["opencode-filled", "slab", "flex", "chips"] as const;
export type PanelEditorStyle = (typeof PANEL_EDITOR_STYLES)[number];
/** Compact rows beside a rail, without positions for metadata. */
export function isRailEditorStyle(style: EditorStyle): style is "accent-rail" | "double-rail" {
	return style === "accent-rail" || style === "double-rail";
}
/** Editors with a top border the Working line can sit in. The others are filled. */
export function isBorderedEditorStyle(style: EditorStyle): boolean {
	return style === "opencode" || style === "opencode-copy-friendly" || style === "minimalist";
}
export const USER_MESSAGE_STYLES = [
	"opencode-filled",
	"framed",
	"framed-copy-friendly",
	"slab",
	"folder",
	"hatched",
	"messenger",
	"compact",
	"labeled",
] as const;
export type UserMessageStyle = (typeof USER_MESSAGE_STYLES)[number];
/** `thin` is OpenCode's own rail; `solid` touches the panel. */
export const OPENCODE_RAILS = ["thin", "solid"] as const;
export type OpencodeRail = (typeof OPENCODE_RAILS)[number];
export type SelectorBorderStyle = "zentui";
export type FooterStyle = "native" | "starship" | "hidden";
export type WorkingLineSpinner =
	| "braille"
	| "star-bloom"
	| "pinwheel"
	| "claude-inspired"
	| "pulse";
export type WorkingLineTextAnimation = "classic" | "kitt" | "disabled";
export type WorkingLinePlacement = "above" | "border";
export const THINKING_STEPS_MODES = ["tail", "steps", "rail", "streaming"] as const;
export type ThinkingStepsMode = (typeof THINKING_STEPS_MODES)[number];
/** The mark before a thinking title. `edge` has none and starts where Pi's answers start. */
export const THINKING_ICONS = ["none", "star", "dot", "edge"] as const;
export type ThinkingIcon = (typeof THINKING_ICONS)[number];
export type ComponentStyleOwner = "editor" | "userMessages" | "selectorBorders" | "footer";
export type MinimalistPathDisplayMode = "compact" | "project" | "full";
export type MinimalistContextFormat = "percent" | "percent-total";
export type MinimalistEditorSeparator = "dash" | "dot";
export type EditorBorderColorMode = "static" | "adaptive";
export type CompletionMenuStyle = "native" | "palette";
export type CompactFooterMaxLines = 1 | 2 | 3 | "unlimited";

export const DEFAULT_COMPACT_FOOTER_FORMAT =
	"$cwd$wrap(in $session_name)$wrap(on $git_branch) $git_status$wrap$context$wrap_sep$tokens$wrap_sep($codex_quota)";

export type ContextThresholds = {
	warning: number;
	error: number;
};

export type PathDisplayMode = "basename" | "full" | "repository";

export type PathDisplayConfig = {
	mode: PathDisplayMode;
	/** Final components to show in full/repository mode. 0 = unlimited; clamped to 0..5. */
	depth: number;
};

export type GitBranchMaxLength = "full" | number;

export type GitBranchConfig = {
	maxLength: GitBranchMaxLength;
};

export type ColorSourcesConfig = {
	starship: ColorSource;
	editor: ColorSource;
	userMessages: ColorSource;
};

export type UiFeaturesConfig = {
	editor: boolean;
	statusLine: boolean;
	viewportIndicators: boolean;
};

export type FooterSegmentsConfig = {
	cwd: boolean;
	sessionName: boolean;
	gitBranch: boolean;
	gitStatus: boolean;
	gitCounts: boolean;
	gitCommit: boolean;
	gitMetrics: boolean;
	runtime: boolean;
	modelInfo: boolean;
	context: boolean;
	tokens: boolean;
	cost: boolean;
	sessionDuration: boolean;
	username: boolean;
	time: boolean;
	os: boolean;
	packageVersion: boolean;
};

export type TemplateVariableConfig = {
	variables?: Record<string, string>;
	extensionColorMode?: ExtensionStatusColorMode;
};
export const OPENCODE_FORMAT_VARIABLES = [
	"model",
	"model_id",
	"model_name",
	"provider",
	"thinking",
	"fast_mode",
	"session_name",
	"context",
	"tokens",
	"cache_hit",
	"codex_quota",
	"sep",
	"join_sep",
	"separator",
	...HOST_TEMPLATE_VARIABLES,
] as const;

export type PolishedEditorStyleConfig = TemplateVariableConfig &
	RailStyleConfig & {
		metadataFormat: string;
		/** Only saved positions; they win over `metadataFormat`. Shared with copy-friendly. */
		formats?: MinimalistFormats;
		completionMenu: CompletionMenuStyle;
	};

export type PolishedCopyFriendlyEditorStyleConfig = TemplateVariableConfig & {
	metadataFormat: string;
	completionMenu: CompletionMenuStyle;
};

export type FilledOpencodeOptions = {
	/** Leaves out the rail, so selecting text copies nothing else. */
	copyFriendly: boolean;
	rail: OpencodeRail;
};

export type PanelEditorStyleConfig = TemplateVariableConfig & {
	/** Only saved positions; the others follow the style's defaults. */
	formats?: MinimalistFormats;
};
export type FilledOpencodeEditorStyleConfig = PanelEditorStyleConfig & FilledOpencodeOptions;

/** Styles with an icon of their own beside the text, unlike the filled OpenCode ones. */
export type RailEditorStyle = "opencode" | "accent-rail" | "double-rail";
export type RailMessageStyle = "framed" | "hatched" | "compact";
export type RailStyleConfig = {
	/** This style's rail icon in every icon mode. `default` ignores an older one of the whole component. */
	railGlyph?: string;
};
/** null returns the style to its default. */
export type RailGlyphPatch<Style extends string> = Partial<Record<Style, string | null>>;

export type AccentRailEditorStyleConfig = RailStyleConfig & {
	rail: string;
	asciiRail: string;
	transparent: boolean;
};

export type MinimalistEditorStyleConfig = {
	formats?: MinimalistFormats;
	variables?: Record<string, string>;
	/** Missing means Original, keeping publisher SGR rather than recoloring it. */
	extensionColorMode?: ExtensionStatusColorMode;
	pathDisplay: MinimalistPathDisplayMode;
	contextFormat: MinimalistContextFormat;
	contextGauge: boolean;
	showSessionName: boolean;
	showTimer: boolean;
	showCost: boolean;
	showCacheHit: boolean;
	showGit: boolean;
	contextThresholds: ContextThresholds;
	separator: MinimalistEditorSeparator;
};

/** Temporary name retained for existing settings consumers. */
export type MinimalistConfig = MinimalistEditorStyleConfig;

export type EditorStylesConfig = {
	minimalist: MinimalistEditorStyleConfig;
};

export type EditorComponentConfig = {
	codexQuota: boolean;
	colors?: ComponentColors<"editor">;
	customValueColors?: CustomValueColors;
	enabled: boolean;
	/** Canonical editor rail glyph; unset inherits the style's own rail. */
	rail?: string;
	/** ASCII-mode editor rail glyph; unset inherits the style's own rail. */
	asciiRail?: string;
	style: EditorStyle;
	colorSource: ColorSource;
	borderColorMode: EditorBorderColorMode;
	modelLabel: ModelLabelSource;
	viewportIndicators: boolean;
	/** Colors the Markdown of the draft while it is typed, in every style. */
	liveMarkdown: boolean;
	styles: {
		"opencode-filled": FilledOpencodeEditorStyleConfig;
		slab: PanelEditorStyleConfig;
		flex: PanelEditorStyleConfig;
		chips: PanelEditorStyleConfig;
		opencode: PolishedEditorStyleConfig;
		"opencode-copy-friendly": PolishedCopyFriendlyEditorStyleConfig;
		"accent-rail": AccentRailEditorStyleConfig;
		"double-rail": RailStyleConfig;
		minimalist: MinimalistEditorStyleConfig;
	};
};

export type SlabMessageOptions = {
	/** An empty row above and below the text, as in Pi's own messages, instead of half ones. */
	padded: boolean;
};

export type FramedUserMessageStyleConfig = RailStyleConfig;
export type FramedCopyFriendlyUserMessageStyleConfig = Record<string, never>;
export type CompactUserMessageStyleConfig = RailStyleConfig;
export type LabeledUserMessageStyleConfig = Record<string, never>;

export type UserMessagesComponentConfig = {
	colors?: ComponentColors<"userMessages">;
	enabled: boolean;
	/** Canonical user-message rail glyph; unset inherits the shared icon rail. */
	rail?: string;
	/** ASCII-mode user-message rail glyph; unset inherits the shared icon rail. */
	asciiRail?: string;
	style: UserMessageStyle;
	colorSource: ColorSource;
	styles: {
		"opencode-filled": FilledOpencodeOptions;
		framed: FramedUserMessageStyleConfig;
		"framed-copy-friendly": FramedCopyFriendlyUserMessageStyleConfig;
		slab: SlabMessageOptions;
		folder: Record<string, never>;
		hatched: RailStyleConfig;
		messenger: Record<string, never>;
		compact: CompactUserMessageStyleConfig;
		labeled: LabeledUserMessageStyleConfig;
	};
};

export type SelectorBordersComponentConfig = {
	colors?: ComponentColors<"selectorBorders">;
	enabled: boolean;
	style: SelectorBorderStyle;
	colorSource: ColorSource;
};

export type StarshipFooterStyleConfig = TemplateVariableConfig & {
	format: string;
	responsive: boolean;
	compactFormat: string;
	compactMaxLines: CompactFooterMaxLines;
	separator: SeparatorStyle;
	contextStyle: ContextStyle;
	contextThresholds: ContextThresholds;
	pathDisplay: PathDisplayConfig;
	segments: FooterSegmentsConfig;
	gitBranch: GitBranchConfig;
	gitCommit: GitCommitConfig;
	gitMetrics: GitMetricsConfig;
	extensionStatuses: ExtensionStatusesConfig;
};

export type FooterComponentConfig = {
	codexQuota: boolean;
	colors?: ComponentColors<"footer">;
	customValueColors?: CustomValueColors;
	style: FooterStyle;
	colorSource: ColorSource;
	modelLabel: ModelLabelSource;
	styles: {
		starship: StarshipFooterStyleConfig;
	};
};

export type WorkingLineMessagesConfig = {
	custom: boolean;
	values: string[];
};

export type WorkingLineSegmentsConfig = {
	tool: boolean;
	elapsed: boolean;
	thought: boolean;
	tokens: boolean;
	tokenRate?: boolean;
};

export const DEFAULT_WORKING_LINE_SPINNER_INTERVAL_MS = 100;
export const DEFAULT_WORKING_LINE_TEXT_INTERVAL_MS = 60;
export const MIN_WORKING_LINE_INTERVAL_MS = 30;
export const MAX_WORKING_LINE_INTERVAL_MS = 1000;

export function isValidWorkingLineIntervalMs(value: unknown): value is number {
	return (
		typeof value === "number" &&
		Number.isSafeInteger(value) &&
		value >= MIN_WORKING_LINE_INTERVAL_MS &&
		value <= MAX_WORKING_LINE_INTERVAL_MS
	);
}

export type WorkingLineComponentConfig = {
	colors?: ComponentColors<"workingLine">;
	enabled: boolean;
	turnSummary: boolean;
	turnSummaryFormat: string;
	spinner: WorkingLineSpinner;
	spinnerIntervalMs: number;
	animateSpinnerColor: boolean;
	textIntervalMs: number;
	textAnimation: WorkingLineTextAnimation;
	colorSource: ColorSource;
	messages: WorkingLineMessagesConfig;
	segments: WorkingLineSegmentsConfig;
	placement: WorkingLinePlacement;
};

export type WorkingLineComponentPatch = Partial<
	Omit<WorkingLineComponentConfig, "messages" | "segments" | "colors">
> & {
	messages?: Partial<WorkingLineMessagesConfig>;
	segments?: Partial<WorkingLineSegmentsConfig>;
};

export type ThinkingStepsComponentConfig = {
	enabled: boolean;
	mode: ThinkingStepsMode;
	/** Used by Calm tail, Steps and Rail. */
	icon: ThinkingIcon;
};

export type ExtensionStatusVisibility = "show" | "hide";
export type ExtensionStatusVisibilityConfig = {
	defaultVisibility: ExtensionStatusVisibility;
	visibility: Record<string, ExtensionStatusVisibility>;
};

export type HiddenExtensionStatusPlacement = "left" | "middle" | "right";
export type ExtensionStatusComponentConfig = ExtensionStatusVisibilityConfig & {
	hidden?: {
		defaultPlacement?: HiddenExtensionStatusPlacement;
		placements?: Record<string, HiddenExtensionStatusPlacement>;
		colorModes?: Record<string, ExtensionStatusColorMode>;
	};
};

export type ToolDisplayComponentPatch = Partial<
	Omit<ToolDisplayConfig, "looks" | "registerToolOverrides" | "customToolOverrides">
> & {
	/** Null removes the choice, so that kind follows the preset again. */
	looks?: Partial<Record<ToolKind, ToolLook | null>>;
	registerToolOverrides?: Partial<Record<BuiltinToolName, boolean>>;
	customToolOverrides?: Record<string, Partial<CustomToolDisplayConfig> | null>;
};

export type ComponentsConfig = {
	toolDisplay: ToolDisplayConfig;
	extensionStatuses: ExtensionStatusComponentConfig;
	editor: EditorComponentConfig;
	userMessages: UserMessagesComponentConfig;
	thinkingSteps: ThinkingStepsComponentConfig;
	workingLine: WorkingLineComponentConfig;
	selectorBorders: SelectorBordersComponentConfig;
	footer: FooterComponentConfig;
};

export type ExtensionStatusPlacement = "off" | "left" | "middle" | "right";
export type ExtensionStatusColorMode = "zentui" | "original";

/**
 * Starship `git_commit`-style options.
 * See https://starship.rs/config/#git-commit
 */
export type GitCommitConfig = {
	hashLength: number;
	onlyDetached: boolean;
	showTag: boolean;
};

/**
 * Starship `git_metrics`-style options.
 * See https://starship.rs/config/#git-metrics
 */
export type GitMetricsConfig = {
	onlyNonzero: boolean;
	ignoreSubmodules: boolean;
};

const DEFAULT_EXTENSION_STATUS_PLACEMENT: ExtensionStatusPlacement = "right";
const DEFAULT_EXTENSION_STATUS_COLOR_MODE: ExtensionStatusColorMode = "zentui";

export type ExtensionStatusesConfig = {
	defaultPlacement: ExtensionStatusPlacement;
	placements: Record<string, ExtensionStatusPlacement>;
	colorModes: Record<string, ExtensionStatusColorMode>;
};

const DEFAULT_PROJECT_REFRESH_INTERVAL_MS = 30_000;
const MIN_PROJECT_REFRESH_INTERVAL_MS = 5_000;
export const DEFAULT_EDITOR_METADATA_FORMAT =
	"$model( $provider)( · $thinking)( · $fast_mode)( · $codex_quota)";
/** Saving any editor setting stores the format, so a copy of a past default is not a choice. */
const PREVIOUS_EDITOR_METADATA_FORMATS = new Set([
	"$model  $provider(  $thinking)",
	"$model  $provider(  $thinking)(  $codex_quota)",
	"$model  $provider(  $thinking)(  $fast_mode)(  $codex_quota)",
]);

export type ZentuiConfig = {
	projectRefreshIntervalMs: number;
	icons: ResolvedIcons;
	colors: PolishedTuiColors;
	components: ComponentsConfig;
};

export type PolishedTuiColors = {
	cwd: ColorSpec;
	sessionName: ColorSpec;
	gitBranch: ColorSpec;
	gitStatus: ColorSpec;
	contextNormal: ColorSpec;
	contextWarning: ColorSpec;
	contextError: ColorSpec;
	tokens: ColorSpec;
	cacheHit?: ColorSpec;
	cost: ColorSpec;
	separator: ColorSpec;
	runtimePrefix: ColorSpec;
	extensionStatus: ColorSpec;
	sessionDuration: ColorSpec;
	packageVersion: ColorSpec;
	gitCommit: ColorSpec;
	gitMetricsAdded: ColorSpec;
	gitMetricsDeleted: ColorSpec;
	username: ColorSpec;
	time: ColorSpec;
	os: ColorSpec;
	editorAccent?: ColorSpec;
	editorShellRail?: ColorSpec;
	editorRail?: ColorSpec;
	editorPrompt?: ColorSpec;
	editorBorder?: ColorSpec;
	editorGitBranch?: ColorSpec;
	editorModel?: ColorSpec;
	editorProvider?: ColorSpec;
	editorThinking?: ColorSpec;
	editorThinkingMinimal?: ColorSpec;
	editorThinkingLow?: ColorSpec;
	editorThinkingMedium?: ColorSpec;
	editorThinkingHigh?: ColorSpec;
	editorThinkingXhigh?: ColorSpec;
	editorThinkingMax?: ColorSpec;
	workingLineLow?: ColorSpec;
	workingLineMid?: ColorSpec;
	workingLineHigh?: ColorSpec;
};

/**
 * Canonical configuration plus a temporary flat compatibility projection used
 * by production consumers while they migrate to `components`.
 */
export type PolishedTuiConfig = ZentuiConfig & {
	footerFormat: string;
	responsiveFooter: boolean;
	compactFooterFormat: string;
	compactFooterMaxLines: CompactFooterMaxLines;
	editorMetadataFormat: string;
	separator: SeparatorStyle;
	contextStyle: ContextStyle;
	editorModelLabel: ModelLabelSource;
	editorStyle: EditorStyle;
	editorStyles: EditorStylesConfig;
	editorBorderColorMode: EditorBorderColorMode;
	contextThresholds: ContextThresholds;
	pathDisplay: PathDisplayConfig;
	gitBranch: GitBranchConfig;
	colorSources: ColorSourcesConfig;
	features: UiFeaturesConfig;
	footerSegments: FooterSegmentsConfig;
	gitCommit: GitCommitConfig;
	gitMetrics: GitMetricsConfig;
	extensionStatuses: ExtensionStatusesConfig;
};

/**
 * Canonical footer format variable names. In a `footerFormat` string these
 * are written as `$name` or `${name}`.
 */
export const FOOTER_FORMAT_VARIABLES = [
	"cwd",
	"session_name",
	"git_branch",
	"git_status",
	"git_state",
	"runtime",
	"model",
	"provider",
	"thinkingLevel",
	"fast_mode",
	"session_duration",
	"username",
	"os",
	"time",
	"context",
	"codex_quota",
	"tokens",
	"cache_read",
	"cache_write",
	"cost",
	"subscription",
	"auto_compaction",
	"package",
	"package_version",
	"git_commit",
	"git_tag",
	"git_metrics",
	"git_added",
	"git_deleted",
	"sep",
	"join_sep",
	...HOST_TEMPLATE_VARIABLES,
] as const;

/**
 * Alias → canonical variable name mapping for `footerFormat`.
 * `$fill` is special (not a variable) and handled by the parser.
 */
export const FOOTER_FORMAT_ALIASES: Record<string, string> = {
	directory: "cwd",
	branch: "git_branch",
	status: "git_status",
	state: "git_state",
	commit: "git_commit",
	tag: "git_tag",
	duration: "session_duration",
	separator: "sep",
};

export const configPath = join(getAgentDir(), "zentui.json");

const defaultFooterSegments: FooterSegmentsConfig = {
	cwd: true,
	sessionName: true,
	gitBranch: true,
	gitStatus: true,
	gitCounts: false,
	gitCommit: false,
	gitMetrics: false,
	runtime: true,
	modelInfo: false,
	context: true,
	tokens: true,
	cost: true,
	sessionDuration: false,
	username: false,
	time: false,
	os: false,
	packageVersion: false,
};

const DEFAULT_COMPLETION_MENU: CompletionMenuStyle = "palette";

const defaultAccentRailStyle: AccentRailEditorStyleConfig = {
	rail: "▍",
	asciiRail: "|",
	transparent: false,
};

const defaultMinimalistStyle: MinimalistEditorStyleConfig = {
	formats: { bottomLeft: "$session_name$join_sep($git_branch)" },
	pathDisplay: "compact",
	contextFormat: "percent-total",
	contextGauge: false,
	showSessionName: false,
	showTimer: false,
	showCost: true,
	showCacheHit: false,
	showGit: true,
	contextThresholds: { warning: 70, error: 90 },
	separator: "dash",
};

const defaultFilledOpencodeOptions: FilledOpencodeOptions = { copyFriendly: false, rail: "thin" };

const defaultStarshipStyle: StarshipFooterStyleConfig = {
	format: "",
	responsive: true,
	compactFormat: DEFAULT_COMPACT_FOOTER_FORMAT,
	compactMaxLines: 2,
	separator: "pipe",
	contextStyle: "text",
	contextThresholds: { warning: 70, error: 90 },
	pathDisplay: { mode: "basename", depth: 0 },
	segments: defaultFooterSegments,
	gitBranch: { maxLength: "full" },
	gitCommit: { hashLength: 7, onlyDetached: true, showTag: true },
	gitMetrics: { onlyNonzero: true, ignoreSubmodules: false },
	extensionStatuses: { defaultPlacement: "right", placements: {}, colorModes: {} },
};

const defaultComponents: ComponentsConfig = {
	toolDisplay: normalizeToolDisplayConfig({}),
	extensionStatuses: { defaultVisibility: "show", visibility: {} },
	editor: {
		codexQuota: false,
		enabled: true,
		style: "opencode",
		colorSource: "terminal",
		borderColorMode: "static",
		modelLabel: "id",
		viewportIndicators: true,
		liveMarkdown: false,
		styles: {
			"opencode-filled": { ...defaultFilledOpencodeOptions },
			opencode: {
				metadataFormat: DEFAULT_EDITOR_METADATA_FORMAT,
				completionMenu: DEFAULT_COMPLETION_MENU,
			},
			"opencode-copy-friendly": {
				metadataFormat: DEFAULT_EDITOR_METADATA_FORMAT,
				completionMenu: DEFAULT_COMPLETION_MENU,
			},
			slab: {},
			flex: {},
			chips: {},
			"accent-rail": defaultAccentRailStyle,
			"double-rail": {},
			minimalist: defaultMinimalistStyle,
		},
	},
	userMessages: {
		enabled: true,
		style: "framed",
		colorSource: "terminal",
		styles: {
			"opencode-filled": { ...defaultFilledOpencodeOptions },
			framed: {},
			"framed-copy-friendly": {},
			slab: { padded: false },
			folder: {},
			hatched: {},
			messenger: {},
			compact: {},
			labeled: {},
		},
	},
	thinkingSteps: { enabled: false, mode: "steps", icon: "none" },
	workingLine: {
		enabled: true,
		turnSummary: true,
		turnSummaryFormat: DEFAULT_TURN_SUMMARY_FORMAT,
		spinner: "star-bloom",
		spinnerIntervalMs: DEFAULT_WORKING_LINE_SPINNER_INTERVAL_MS,
		animateSpinnerColor: false,
		textIntervalMs: DEFAULT_WORKING_LINE_TEXT_INTERVAL_MS,
		textAnimation: "classic",
		colorSource: "terminal",
		messages: { custom: true, values: [...PI_WORKING_LINE_MESSAGES] },
		segments: { tool: true, elapsed: true, thought: true, tokens: true, tokenRate: true },
		placement: "border",
	},
	selectorBorders: { enabled: true, style: "zentui", colorSource: "terminal" },
	footer: {
		codexQuota: false,
		style: "starship",
		colorSource: "terminal",
		modelLabel: "id",
		styles: { starship: defaultStarshipStyle },
	},
};

export const defaultConfig: PolishedTuiConfig = {
	projectRefreshIntervalMs: DEFAULT_PROJECT_REFRESH_INTERVAL_MS,
	icons: resolveConfiguredIcons("auto"),
	colors: {
		cwd: "bold cyan",
		sessionName: "bold green",
		gitBranch: "bold purple",
		gitStatus: "bold red",
		contextNormal: "bright-black",
		contextWarning: "bold yellow",
		contextError: "bold red",
		tokens: "bright-black",
		cost: "bold green",
		separator: "bright-black",
		runtimePrefix: "",
		extensionStatus: "bright-black",
		sessionDuration: "yellow",
		packageVersion: "208",
		gitCommit: "bold green",
		gitMetricsAdded: "bold green",
		gitMetricsDeleted: "bold red",
		username: "bold yellow",
		time: "bold yellow",
		os: "bold white",
	},
	components: defaultComponents,
	footerFormat: defaultStarshipStyle.format,
	responsiveFooter: defaultStarshipStyle.responsive,
	compactFooterFormat: defaultStarshipStyle.compactFormat,
	compactFooterMaxLines: defaultStarshipStyle.compactMaxLines,
	editorMetadataFormat: DEFAULT_EDITOR_METADATA_FORMAT,
	separator: defaultStarshipStyle.separator,
	contextStyle: defaultStarshipStyle.contextStyle,
	editorModelLabel: defaultComponents.editor.modelLabel,
	editorStyle: defaultComponents.editor.style,
	editorStyles: { minimalist: defaultMinimalistStyle },
	editorBorderColorMode: defaultComponents.editor.borderColorMode,
	contextThresholds: defaultStarshipStyle.contextThresholds,
	pathDisplay: defaultStarshipStyle.pathDisplay,
	gitBranch: defaultStarshipStyle.gitBranch,
	colorSources: { starship: "terminal", editor: "terminal", userMessages: "terminal" },
	features: {
		editor: true,
		statusLine: true,
		viewportIndicators: true,
	},
	footerSegments: defaultFooterSegments,
	gitCommit: defaultStarshipStyle.gitCommit,
	gitMetrics: defaultStarshipStyle.gitMetrics,
	extensionStatuses: defaultStarshipStyle.extensionStatuses,
};

type ConfigRecord = Record<string, unknown>;

function isRecord(value: unknown): value is ConfigRecord {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseProjectRefreshIntervalMs(value: unknown): number {
	if (value === 0) return 0;
	if (typeof value !== "number" || !Number.isFinite(value)) {
		return DEFAULT_PROJECT_REFRESH_INTERVAL_MS;
	}

	const interval = Math.round(value);
	if (interval <= 0) return 0;
	return Math.max(MIN_PROJECT_REFRESH_INTERVAL_MS, interval);
}

function clampPercent(value: number): number {
	return Math.max(0, Math.min(100, value));
}

function parseContextStyle(value: unknown): ContextStyle {
	if (value === "text" || value === "gauge" || value === "text+gauge") return value;
	return defaultConfig.contextStyle;
}

function parseEditorModelLabel(
	value: unknown,
	fallback: ModelLabelSource = defaultComponents.editor.modelLabel,
): ModelLabelSource {
	if (value === "id" || value === "name") return value;
	return fallback;
}

function knownEditorStyle(value: unknown): EditorStyle | undefined {
	return EDITOR_STYLES.find((style) => style === value);
}

function parseEditorStyle(value: unknown): EditorStyle {
	const known = knownEditorStyle(value);
	if (known) return known;
	if (value === "polished") return "opencode";
	if (value === "polished-copy-friendly") return "opencode-copy-friendly";
	return defaultConfig.editorStyle;
}

function parseEditorBorderColorMode(value: unknown): EditorBorderColorMode {
	if (value === "static" || value === "adaptive") return value;
	return defaultConfig.editorBorderColorMode;
}

function parseCompletionMenuStyle(value: unknown): CompletionMenuStyle {
	return value === "native" || value === "palette" ? value : DEFAULT_COMPLETION_MENU;
}

export function isSeparatorStyle(value: unknown): value is SeparatorStyle {
	return value === "pipe" || value === "dot" || value === "chevron" || value === "none";
}

function parseSeparatorStyle(value: unknown): SeparatorStyle {
	return isSeparatorStyle(value) ? value : defaultConfig.separator;
}

function parseContextThresholds(
	value: unknown,
	defaults: ContextThresholds = defaultStarshipStyle.contextThresholds,
): ContextThresholds {
	if (!isRecord(value)) return { ...defaults };

	const warningRaw = value.warning;
	const errorRaw = value.error;
	let warning =
		typeof warningRaw === "number" && Number.isFinite(warningRaw)
			? clampPercent(Math.round(warningRaw))
			: defaults.warning;
	let error =
		typeof errorRaw === "number" && Number.isFinite(errorRaw)
			? clampPercent(Math.round(errorRaw))
			: defaults.error;
	if (error < warning) {
		const swapped = warning;
		warning = error;
		error = swapped;
	}
	return { warning, error };
}

function parsePathDisplay(value: unknown): PathDisplayConfig {
	const defaults = defaultConfig.pathDisplay;
	if (!isRecord(value)) return { ...defaults };
	const mode =
		value.mode === "full" || value.mode === "basename" || value.mode === "repository"
			? value.mode
			: defaults.mode;
	const rawDepth = value.depth;
	const depth =
		typeof rawDepth === "number" && Number.isFinite(rawDepth) && rawDepth >= 0
			? Math.min(5, Math.floor(rawDepth))
			: defaults.depth;
	return { mode, depth };
}

function normalizeGitBranchMaxLength(value: unknown): GitBranchMaxLength {
	if (value === "full") return value;
	if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
	return defaultConfig.gitBranch.maxLength;
}

function parseGitBranchConfig(value: unknown): GitBranchConfig {
	const defaults = defaultConfig.gitBranch;
	if (!isRecord(value)) return { ...defaults };
	return {
		maxLength: normalizeGitBranchMaxLength(value.maxLength),
	};
}

function stringValue(record: Record<string, unknown>, key: string): string | undefined {
	const value = record[key];
	return typeof value === "string" ? value : undefined;
}

function parseCompactFooterMaxLines(value: unknown): CompactFooterMaxLines {
	return value === 1 || value === 2 || value === 3 || value === "unlimited" ? value : 2;
}

function colorValue(record: Record<string, unknown>, key: string): string | undefined {
	const value = stringValue(record, key);
	return value !== undefined && isSupportedColorSpec(value) ? value : undefined;
}

function definedColors(
	colors: Partial<Record<keyof PolishedTuiConfig["colors"], string | undefined>>,
): Partial<PolishedTuiConfig["colors"]> {
	return Object.fromEntries(
		Object.entries(colors).filter(
			(entry): entry is [keyof PolishedTuiConfig["colors"], string] => typeof entry[1] === "string",
		),
	) as Partial<PolishedTuiConfig["colors"]>;
}

function normalizeIconOverrides(record: Record<string, unknown>): Partial<IconGlyphs> {
	return Object.fromEntries(
		ICON_GLYPH_KEYS.flatMap((key) => {
			const value = stringValue(record, key);
			return value === undefined ? [] : [[key, value]];
		}),
	) as Partial<IconGlyphs>;
}

function normalizeColors(record: Record<string, unknown>): Partial<PolishedTuiConfig["colors"]> {
	return definedColors({
		cwd: colorValue(record, "cwd") ?? colorValue(record, "cwdText"),
		sessionName: colorValue(record, "sessionName"),
		gitBranch: colorValue(record, "gitBranch") ?? colorValue(record, "git"),
		gitStatus: colorValue(record, "gitStatus"),
		contextNormal: colorValue(record, "contextNormal"),
		contextWarning: colorValue(record, "contextWarning"),
		contextError: colorValue(record, "contextError"),
		tokens: colorValue(record, "tokens"),
		cacheHit: colorValue(record, "cacheHit"),
		cost: colorValue(record, "cost"),
		separator: colorValue(record, "separator"),
		runtimePrefix: colorValue(record, "runtimePrefix"),
		extensionStatus: colorValue(record, "extensionStatus"),
		sessionDuration: colorValue(record, "sessionDuration"),
		packageVersion: colorValue(record, "packageVersion"),
		gitCommit: colorValue(record, "gitCommit"),
		gitMetricsAdded: colorValue(record, "gitMetricsAdded"),
		gitMetricsDeleted: colorValue(record, "gitMetricsDeleted"),
		username: colorValue(record, "username"),
		time: colorValue(record, "time"),
		os: colorValue(record, "os"),
		editorAccent: colorValue(record, "editorAccent"),
		editorShellRail: colorValue(record, "editorShellRail"),
		editorRail: colorValue(record, "editorRail"),
		editorPrompt: colorValue(record, "editorPrompt"),
		editorBorder: colorValue(record, "editorBorder"),
		editorGitBranch: colorValue(record, "editorGitBranch"),
		editorModel: colorValue(record, "editorModel"),
		editorProvider: colorValue(record, "editorProvider"),
		editorThinking: colorValue(record, "editorThinking"),
		editorThinkingMinimal: colorValue(record, "editorThinkingMinimal"),
		editorThinkingLow: colorValue(record, "editorThinkingLow"),
		editorThinkingMedium: colorValue(record, "editorThinkingMedium"),
		editorThinkingHigh: colorValue(record, "editorThinkingHigh"),
		editorThinkingXhigh: colorValue(record, "editorThinkingXhigh"),
		editorThinkingMax: colorValue(record, "editorThinkingMax"),
		workingLineLow: colorValue(record, "workingLineLow"),
		workingLineMid: colorValue(record, "workingLineMid"),
		workingLineHigh: colorValue(record, "workingLineHigh"),
	});
}

/** Clamp hashLength to Git's valid abbreviation range [4, 40]. */
function normalizeGitHashLength(value: unknown): number {
	const parsed = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(parsed)) return defaultConfig.gitCommit.hashLength;
	const rounded = Math.round(parsed);
	return Math.min(40, Math.max(4, rounded));
}

function normalizeGitCommitConfig(record: Record<string, unknown>): GitCommitConfig {
	return {
		hashLength: normalizeGitHashLength(record.hashLength),
		onlyDetached:
			typeof record.onlyDetached === "boolean"
				? record.onlyDetached
				: defaultConfig.gitCommit.onlyDetached,
		showTag: typeof record.showTag === "boolean" ? record.showTag : defaultConfig.gitCommit.showTag,
	};
}

function normalizeGitMetricsConfig(record: Record<string, unknown>): GitMetricsConfig {
	return {
		onlyNonzero:
			typeof record.onlyNonzero === "boolean"
				? record.onlyNonzero
				: defaultConfig.gitMetrics.onlyNonzero,
		ignoreSubmodules:
			typeof record.ignoreSubmodules === "boolean"
				? record.ignoreSubmodules
				: defaultConfig.gitMetrics.ignoreSubmodules,
	};
}

export function isExtensionStatusPlacement(value: unknown): value is ExtensionStatusPlacement {
	return value === "off" || value === "left" || value === "middle" || value === "right";
}

export function isExtensionStatusColorMode(value: unknown): value is ExtensionStatusColorMode {
	return value === "zentui" || value === "original";
}

function normalizeExtensionStatuses(record: Record<string, unknown>): ExtensionStatusesConfig {
	const defaultPlacement = isExtensionStatusPlacement(record.defaultPlacement)
		? record.defaultPlacement
		: defaultConfig.extensionStatuses.defaultPlacement;
	const placements = isRecord(record.placements)
		? Object.fromEntries(
				Object.entries(record.placements).filter(
					(entry): entry is [string, ExtensionStatusPlacement] =>
						isExtensionStatusPlacement(entry[1]),
				),
			)
		: {};
	const colorModes = isRecord(record.colorModes)
		? Object.fromEntries(
				Object.entries(record.colorModes).filter(
					(entry): entry is [string, ExtensionStatusColorMode] =>
						isExtensionStatusColorMode(entry[1]),
				),
			)
		: {};

	return {
		defaultPlacement,
		placements,
		colorModes,
	};
}

function isColorSourceKey(value: string): value is keyof ColorSourcesConfig {
	return value === "starship" || value === "editor" || value === "userMessages";
}

function isUiFeatureKey(value: string): value is keyof UiFeaturesConfig {
	return value === "editor" || value === "statusLine" || value === "viewportIndicators";
}

function isFooterSegmentKey(value: string): value is keyof FooterSegmentsConfig {
	return (
		value === "cwd" ||
		value === "sessionName" ||
		value === "gitBranch" ||
		value === "gitStatus" ||
		value === "gitCounts" ||
		value === "runtime" ||
		value === "modelInfo" ||
		value === "context" ||
		value === "tokens" ||
		value === "cost" ||
		value === "sessionDuration" ||
		value === "username" ||
		value === "time" ||
		value === "os" ||
		value === "packageVersion" ||
		value === "gitCommit" ||
		value === "gitMetrics"
	);
}

function validColorSourceEntries(record: Record<string, unknown>): Partial<ColorSourcesConfig> {
	return Object.fromEntries(
		Object.entries(record).filter((entry): entry is [keyof ColorSourcesConfig, ColorSource] => {
			const [key, value] = entry;
			return isColorSourceKey(key) && (value === "theme" || value === "terminal");
		}),
	) as Partial<ColorSourcesConfig>;
}

function validUiFeatureEntries(record: Record<string, unknown>): Partial<UiFeaturesConfig> {
	return Object.fromEntries(
		Object.entries(record).filter((entry): entry is [keyof UiFeaturesConfig, boolean] => {
			const [key, value] = entry;
			return isUiFeatureKey(key) && typeof value === "boolean";
		}),
	) as Partial<UiFeaturesConfig>;
}

function validFooterSegmentEntries(record: Record<string, unknown>): Partial<FooterSegmentsConfig> {
	return Object.fromEntries(
		Object.entries(record).filter((entry): entry is [keyof FooterSegmentsConfig, boolean] => {
			const [key, value] = entry;
			return isFooterSegmentKey(key) && typeof value === "boolean";
		}),
	) as Partial<FooterSegmentsConfig>;
}

type ConfigFileState =
	| { kind: "missing"; record: ConfigRecord; writePath: string }
	| { kind: "valid"; record: ConfigRecord; writePath: string; mode: number }
	| { kind: "corrupt"; error: unknown };

function errorCode(error: unknown): string | undefined {
	return typeof error === "object" && error !== null && "code" in error
		? String(error.code)
		: undefined;
}

function readConfigFileState(path: string): ConfigFileState {
	let writePath = path;
	try {
		const pathStat = lstatSync(path);
		if (pathStat.isSymbolicLink()) writePath = realpathSync(path);
		const targetStat = statSync(writePath);
		const parsed = JSON.parse(readFileSync(writePath, "utf8"));
		return isRecord(parsed)
			? { kind: "valid", record: parsed, writePath, mode: targetStat.mode & 0o7777 }
			: { kind: "corrupt", error: new Error("top-level value must be a JSON object") };
	} catch (error) {
		if (errorCode(error) === "ENOENT") {
			try {
				lstatSync(path);
			} catch (pathError) {
				if (errorCode(pathError) === "ENOENT")
					return { kind: "missing", record: {}, writePath: path };
			}
		}
		return { kind: "corrupt", error };
	}
}

function writeConfigAtomically(path: string, record: ConfigRecord, mode?: number): void {
	const tempPath = join(dirname(path), `.${basename(path)}.${process.pid}.${randomUUID()}.tmp`);
	let file: number | undefined;
	try {
		file = openSync(tempPath, "wx", mode ?? 0o666);
		if (mode !== undefined) fchmodSync(file, mode);
		writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, "utf8");
		fsyncSync(file);
		closeSync(file);
		file = undefined;
		renameSync(tempPath, path);
	} catch (error) {
		if (file !== undefined) {
			try {
				closeSync(file);
			} catch {}
		}
		try {
			unlinkSync(tempPath);
		} catch (cleanupError) {
			if (errorCode(cleanupError) !== "ENOENT") {
				// Preserve the persistence failure; the best-effort cleanup error is secondary.
			}
		}
		throw error;
	}
}

function mutateConfig(path: string, mutate: (record: ConfigRecord) => void): PolishedTuiConfig {
	const state = readConfigFileState(path);
	if (state.kind === "corrupt") {
		const detail = state.error instanceof Error ? ` (${state.error.message})` : "";
		throw new Error(
			`Refusing to save Zentui config because ${path} is corrupt or unreadable; fix or remove it first.${detail}`,
		);
	}
	mutate(state.record);
	writeConfigAtomically(
		state.writePath,
		state.record,
		state.kind === "valid" ? state.mode : undefined,
	);
	return mergeConfig(state.record);
}

export function ensureConfigExists(_path = configPath): void {
	// Intentionally left as a no-op. Zentui config is user-owned and
	// compatibility-sensitive: runtime defaults come from `mergeConfig({})`, and
	// the extension should not persist opinionated defaults unless the user
	// explicitly changes a setting.
}

function hasOwn(record: ConfigRecord, key: string): boolean {
	return Object.hasOwn(record, key);
}

function recordValue(value: unknown): ConfigRecord {
	return isRecord(value) ? value : {};
}

function templateVariableOptions(
	record: ConfigRecord,
	reserved: readonly string[],
): TemplateVariableConfig {
	return {
		...(isRecord(record.variables)
			? { variables: normalizeTemplateVariables(record.variables, reserved) }
			: {}),
		...(isExtensionStatusColorMode(record.extensionColorMode)
			? { extensionColorMode: record.extensionColorMode }
			: {}),
	};
}

function editorFormatOptions(record: ConfigRecord): { formats?: MinimalistFormats } {
	const formats = normalizeMinimalistFormats(record.formats);
	return Object.keys(formats).length ? { formats } : {};
}

function filledOpencodeOptions(record: ConfigRecord): FilledOpencodeOptions {
	return {
		copyFriendly: parseBoolean(record.copyFriendly, defaultFilledOpencodeOptions.copyFriendly),
		rail: OPENCODE_RAILS.find((rail) => rail === record.rail) ?? defaultFilledOpencodeOptions.rail,
	};
}

function parseEditorMetadataFormat(value: unknown): string {
	const format = parseNonEmptyString(value, DEFAULT_EDITOR_METADATA_FORMAT);
	return PREVIOUS_EDITOR_METADATA_FORMATS.has(format) ? DEFAULT_EDITOR_METADATA_FORMAT : format;
}

function resolvedValue(
	canonical: ConfigRecord,
	canonicalKey: string,
	legacy?: ConfigRecord,
	legacyKey = canonicalKey,
): unknown {
	if (hasOwn(canonical, canonicalKey)) return canonical[canonicalKey];
	if (legacy && hasOwn(legacy, legacyKey)) return legacy[legacyKey];
	return undefined;
}

function parseBoolean(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

function parseColorSource(value: unknown, fallback: ColorSource): ColorSource {
	return value === "theme" || value === "terminal" ? value : fallback;
}

function parseSelectorBorderStyle(value: unknown): SelectorBorderStyle {
	return value === "zentui" ? value : "zentui";
}

function parseFooterStyle(value: unknown): FooterStyle | undefined {
	return value === "native" || value === "starship" || value === "hidden" ? value : undefined;
}

function parseNonEmptyString(value: unknown, fallback: string): string {
	return typeof value === "string" && value.length > 0 ? value : fallback;
}

/** Optional single-cell glyph; unset means "inherit the owner's fallback". */
function parseOptionalGlyph(value: unknown): string | undefined {
	return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function resolveContextThresholds(
	canonical: unknown,
	legacy: unknown,
	defaults: ContextThresholds,
): ContextThresholds {
	const canonicalRecord = recordValue(canonical);
	const legacyRecord = recordValue(legacy);
	return parseContextThresholds(
		{
			warning: resolvedValue(canonicalRecord, "warning", legacyRecord),
			error: resolvedValue(canonicalRecord, "error", legacyRecord),
		},
		defaults,
	);
}

function resolvePathDisplay(canonical: unknown, legacy: unknown): PathDisplayConfig {
	const canonicalRecord = recordValue(canonical);
	const legacyRecord = recordValue(legacy);
	return parsePathDisplay({
		mode: resolvedValue(canonicalRecord, "mode", legacyRecord),
		depth: resolvedValue(canonicalRecord, "depth", legacyRecord),
	});
}

function resolveGitBranch(canonical: unknown, legacy: unknown): GitBranchConfig {
	const canonicalRecord = recordValue(canonical);
	const legacyRecord = recordValue(legacy);
	return parseGitBranchConfig({
		maxLength: resolvedValue(canonicalRecord, "maxLength", legacyRecord),
	});
}

function resolveGitCommit(canonical: unknown, legacy: unknown): GitCommitConfig {
	const canonicalRecord = recordValue(canonical);
	const legacyRecord = recordValue(legacy);
	return normalizeGitCommitConfig({
		hashLength: resolvedValue(canonicalRecord, "hashLength", legacyRecord),
		onlyDetached: resolvedValue(canonicalRecord, "onlyDetached", legacyRecord),
		showTag: resolvedValue(canonicalRecord, "showTag", legacyRecord),
	});
}

function resolveGitMetrics(canonical: unknown, legacy: unknown): GitMetricsConfig {
	const canonicalRecord = recordValue(canonical);
	const legacyRecord = recordValue(legacy);
	return normalizeGitMetricsConfig({
		onlyNonzero: resolvedValue(canonicalRecord, "onlyNonzero", legacyRecord),
		ignoreSubmodules: resolvedValue(canonicalRecord, "ignoreSubmodules", legacyRecord),
	});
}

function resolveExtensionStatuses(canonical: unknown, legacy: unknown): ExtensionStatusesConfig {
	const canonicalRecord = recordValue(canonical);
	const legacyRecord = recordValue(legacy);
	return normalizeExtensionStatuses({
		defaultPlacement: resolvedValue(canonicalRecord, "defaultPlacement", legacyRecord),
		placements: resolvedValue(canonicalRecord, "placements", legacyRecord),
		colorModes: resolvedValue(canonicalRecord, "colorModes", legacyRecord),
	});
}

const FOOTER_SEGMENT_KEYS = Object.keys(defaultFooterSegments) as Array<keyof FooterSegmentsConfig>;

function resolveFooterSegments(canonical: unknown, legacy: unknown): FooterSegmentsConfig {
	const canonicalRecord = recordValue(canonical);
	const legacyRecord = recordValue(legacy);
	return Object.fromEntries(
		FOOTER_SEGMENT_KEYS.map((key) => [
			key,
			parseBoolean(resolvedValue(canonicalRecord, key, legacyRecord), defaultFooterSegments[key]),
		]),
	) as FooterSegmentsConfig;
}

function legacyCopyFriendly(record: ConfigRecord): boolean {
	return record.copyFriendly === true;
}

function resolveEditorStyle(
	editor: ConfigRecord,
	polished: ConfigRecord,
	features: ConfigRecord,
): EditorStyle {
	const rawStyle = editor.style;
	const known = knownEditorStyle(rawStyle);
	if (known) return known;
	if (rawStyle === "polished-copy-friendly") return "opencode-copy-friendly";
	if (rawStyle === "polished") {
		return hasOwn(polished, "copyFriendly") && legacyCopyFriendly(polished)
			? "opencode-copy-friendly"
			: "opencode";
	}
	if (hasOwn(polished, "copyFriendly")) {
		return legacyCopyFriendly(polished) ? "opencode-copy-friendly" : "opencode";
	}
	return legacyCopyFriendly(features) ? "opencode-copy-friendly" : "opencode";
}

function resolveFooterStyle(footer: ConfigRecord, features: ConfigRecord): FooterStyle {
	const explicit = parseFooterStyle(footer.style);
	if (explicit) return explicit;
	if (typeof footer.enabled === "boolean") return footer.enabled ? "starship" : "native";
	if (typeof features.statusLine === "boolean") {
		return features.statusLine ? "starship" : "native";
	}
	return defaultComponents.footer.style;
}

function resolveUserMessagesSelection(
	userMessages: ConfigRecord,
	framed: ConfigRecord,
	features: ConfigRecord,
): Pick<UserMessagesComponentConfig, "enabled" | "style"> {
	const normalEnabled = parseBoolean(
		resolvedValue(userMessages, "enabled", features, "editor"),
		defaultComponents.userMessages.enabled,
	);
	const rawStyle = userMessages.style;
	const known = USER_MESSAGE_STYLES.find((style) => style === rawStyle);
	if (known && known !== "framed") return { style: known, enabled: normalEnabled };
	if (known || hasOwn(framed, "copyFriendly")) {
		return {
			style: legacyCopyFriendly(framed) ? "framed-copy-friendly" : "framed",
			enabled: normalEnabled,
		};
	}
	return {
		style: legacyCopyFriendly(features) ? "framed-copy-friendly" : "framed",
		enabled: normalEnabled,
	};
}

function resolveWorkingLineMessages(messages: ConfigRecord): WorkingLineMessagesConfig {
	const preset = () => [...PI_WORKING_LINE_MESSAGES];
	const hasCanonicalCustom = hasOwn(messages, "custom");
	const custom = hasCanonicalCustom
		? parseBoolean(messages.custom, true)
		: messages.mode !== "native";
	if (hasCanonicalCustom) {
		return {
			custom,
			values: hasOwn(messages, "values") ? normalizeWorkingLineMessages(messages.values) : preset(),
		};
	}
	const legacyValues = normalizeWorkingLineMessages(messages.values);
	if (messages.mode === "append") {
		return { custom, values: normalizeWorkingLineMessages([...preset(), ...legacyValues]) };
	}
	if (messages.mode === "replace" || messages.mode === "native") {
		return { custom, values: legacyValues.length > 0 ? legacyValues : preset() };
	}
	return { custom, values: hasOwn(messages, "values") ? legacyValues : preset() };
}

export function isHiddenExtensionStatusPlacement(
	value: unknown,
): value is HiddenExtensionStatusPlacement {
	return value === "left" || value === "middle" || value === "right";
}

export function getHiddenExtensionStatusPlacement(
	config: ExtensionStatusComponentConfig,
	key: string,
): HiddenExtensionStatusPlacement {
	const placements = config.hidden?.placements;
	return (
		(placements && Object.hasOwn(placements, key) ? placements[key] : undefined) ??
		config.hidden?.defaultPlacement ??
		"left"
	);
}

export function getHiddenExtensionStatusColorMode(
	config: ExtensionStatusComponentConfig,
	key: string,
): ExtensionStatusColorMode {
	const modes = config.hidden?.colorModes;
	return modes && Object.hasOwn(modes, key) && modes[key] === "zentui" ? "zentui" : "original";
}

function resolveExtensionStatusComponent(raw: unknown): ExtensionStatusComponentConfig {
	const owner = recordValue(raw);
	const hidden = recordValue(owner.hidden);
	return {
		...(isRecord(owner.hidden)
			? {
					hidden: {
						...(isHiddenExtensionStatusPlacement(hidden.defaultPlacement)
							? { defaultPlacement: hidden.defaultPlacement }
							: {}),
						...(isRecord(hidden.colorModes)
							? {
									colorModes: Object.fromEntries(
										Object.entries(hidden.colorModes).filter(
											(entry): entry is [string, ExtensionStatusColorMode] =>
												isExtensionStatusColorMode(entry[1]),
										),
									),
								}
							: {}),
						...(isRecord(hidden.placements)
							? {
									placements: Object.fromEntries(
										Object.entries(hidden.placements).filter(
											(entry): entry is [string, HiddenExtensionStatusPlacement] =>
												isHiddenExtensionStatusPlacement(entry[1]),
										),
									),
								}
							: {}),
					},
				}
			: {}),
		defaultVisibility: owner.defaultVisibility === "hide" ? "hide" : "show",
		visibility: Object.fromEntries(
			Object.entries(recordValue(owner.visibility)).filter(
				(entry): entry is [string, ExtensionStatusVisibility] =>
					entry[1] === "show" || entry[1] === "hide",
			),
		),
	};
}

function resolveComponents(config: ConfigRecord): ComponentsConfig {
	const components = recordValue(config.components);
	const editor = recordValue(components.editor);
	const editorStyles = recordValue(editor.styles);
	const opencode = recordValue(editorStyles.opencode);
	const polished = recordValue(editorStyles.polished);
	const opencodeCopyFriendly = recordValue(editorStyles["opencode-copy-friendly"]);
	const polishedCopyFriendly = recordValue(editorStyles["polished-copy-friendly"]);
	const panelStyle = (id: PanelEditorStyle): PanelEditorStyleConfig => {
		const record = recordValue(editorStyles[id]);
		return {
			...templateVariableOptions(record, OPENCODE_FORMAT_VARIABLES),
			...editorFormatOptions(record),
		};
	};
	const railStyle = (record: ConfigRecord): RailStyleConfig => {
		const railGlyph = parseOptionalGlyph(record.railGlyph);
		return railGlyph === undefined ? {} : { railGlyph };
	};
	const accentRail = recordValue(editorStyles["accent-rail"]);
	const minimalist = recordValue(editorStyles.minimalist);
	const userMessages = recordValue(components.userMessages);
	const userMessageStyles = recordValue(userMessages.styles);
	const framed = recordValue(userMessageStyles.framed);
	const thinkingSteps = recordValue(components.thinkingSteps);
	const workingLine = recordValue(components.workingLine);
	const workingLineMessages = recordValue(workingLine.messages);
	const workingLineSegments = recordValue(workingLine.segments);
	const selectorBorders = recordValue(components.selectorBorders);
	const footer = recordValue(components.footer);
	const footerStyles = recordValue(footer.styles);
	const starship = recordValue(footerStyles.starship);
	const features = recordValue(config.features);
	const colorSources = recordValue(config.colorSources);

	const minimalistThresholds = resolveContextThresholds(
		minimalist.contextThresholds,
		config.contextThresholds,
		defaultMinimalistStyle.contextThresholds,
	);
	const footerThresholds = resolveContextThresholds(
		starship.contextThresholds,
		config.contextThresholds,
		defaultStarshipStyle.contextThresholds,
	);
	const compactFormat = resolvedValue(starship, "compactFormat", config, "compactFooterFormat");
	const metadataFormat = hasOwn(opencode, "metadataFormat")
		? opencode.metadataFormat
		: resolvedValue(polished, "metadataFormat", config, "editorMetadataFormat");
	// Left at the default when absent: it then follows `opencode` without a save freezing the copy.
	const lowRailMetadataFormat = resolvedValue(
		opencodeCopyFriendly,
		"metadataFormat",
		polishedCopyFriendly,
	);
	const userMessagesSelection = resolveUserMessagesSelection(userMessages, framed, features);

	return {
		toolDisplay: normalizeToolDisplayConfig(components.toolDisplay),
		extensionStatuses: resolveExtensionStatusComponent(components.extensionStatuses),
		editor: {
			codexQuota: parseBoolean(editor.codexQuota, false),
			...(isRecord(editor.customValueColors)
				? { customValueColors: normalizeCustomValueColors(editor.customValueColors) }
				: {}),
			...(isRecord(editor.colors)
				? { colors: normalizeComponentColors("editor", editor.colors) }
				: {}),
			enabled: parseBoolean(
				resolvedValue(editor, "enabled", features, "editor"),
				defaultComponents.editor.enabled,
			),
			rail: parseOptionalGlyph(editor.rail),
			asciiRail: parseOptionalGlyph(editor.asciiRail),
			style: resolveEditorStyle(editor, polished, features),
			colorSource: parseColorSource(
				resolvedValue(editor, "colorSource", colorSources, "editor"),
				defaultComponents.editor.colorSource,
			),
			borderColorMode: parseEditorBorderColorMode(
				resolvedValue(editor, "borderColorMode", config, "editorBorderColorMode"),
			),
			modelLabel: parseEditorModelLabel(
				resolvedValue(editor, "modelLabel", config, "editorModelLabel"),
				defaultComponents.editor.modelLabel,
			),
			viewportIndicators: parseBoolean(
				resolvedValue(editor, "viewportIndicators", features, "viewportIndicators"),
				defaultComponents.editor.viewportIndicators,
			),
			liveMarkdown: parseBoolean(editor.liveMarkdown, defaultComponents.editor.liveMarkdown),
			styles: {
				"opencode-filled": {
					...panelStyle("opencode-filled"),
					...filledOpencodeOptions(recordValue(editorStyles["opencode-filled"])),
				},
				slab: panelStyle("slab"),
				flex: panelStyle("flex"),
				chips: panelStyle("chips"),
				opencode: {
					...templateVariableOptions(opencode, OPENCODE_FORMAT_VARIABLES),
					...editorFormatOptions(opencode),
					...railStyle(opencode),
					metadataFormat: parseEditorMetadataFormat(metadataFormat),
					completionMenu: parseCompletionMenuStyle(opencode.completionMenu),
				},
				"opencode-copy-friendly": {
					...templateVariableOptions(opencodeCopyFriendly, OPENCODE_FORMAT_VARIABLES),
					metadataFormat: parseEditorMetadataFormat(lowRailMetadataFormat),
					completionMenu: parseCompletionMenuStyle(opencodeCopyFriendly.completionMenu),
				},
				"accent-rail": {
					rail: parseNonEmptyString(accentRail.rail, defaultAccentRailStyle.rail),
					asciiRail: parseNonEmptyString(accentRail.asciiRail, defaultAccentRailStyle.asciiRail),
					transparent: parseBoolean(accentRail.transparent, defaultAccentRailStyle.transparent),
					...railStyle(accentRail),
				},
				"double-rail": railStyle(recordValue(editorStyles["double-rail"])),
				minimalist: {
					formats: {
						...defaultMinimalistStyle.formats,
						...normalizeMinimalistFormats(minimalist.formats),
					},
					...(isRecord(minimalist.variables)
						? { variables: normalizeMinimalistVariables(minimalist.variables) }
						: {}),
					...(isExtensionStatusColorMode(minimalist.extensionColorMode)
						? { extensionColorMode: minimalist.extensionColorMode }
						: {}),
					pathDisplay:
						minimalist.pathDisplay === "compact" ||
						minimalist.pathDisplay === "project" ||
						minimalist.pathDisplay === "full"
							? minimalist.pathDisplay
							: defaultMinimalistStyle.pathDisplay,
					contextFormat:
						minimalist.contextFormat === "percent" || minimalist.contextFormat === "percent-total"
							? minimalist.contextFormat
							: defaultMinimalistStyle.contextFormat,
					contextGauge: parseBoolean(minimalist.contextGauge, defaultMinimalistStyle.contextGauge),
					showSessionName: parseBoolean(
						minimalist.showSessionName,
						defaultMinimalistStyle.showSessionName,
					),
					showTimer: parseBoolean(minimalist.showTimer, defaultMinimalistStyle.showTimer),
					showCost: parseBoolean(minimalist.showCost, defaultMinimalistStyle.showCost),
					showCacheHit: parseBoolean(minimalist.showCacheHit, defaultMinimalistStyle.showCacheHit),
					showGit: parseBoolean(minimalist.showGit, defaultMinimalistStyle.showGit),
					contextThresholds: minimalistThresholds,
					separator:
						minimalist.separator === "dash" || minimalist.separator === "dot"
							? minimalist.separator
							: defaultMinimalistStyle.separator,
				},
			},
		},
		userMessages: {
			...(isRecord(userMessages.colors)
				? { colors: normalizeComponentColors("userMessages", userMessages.colors) }
				: {}),
			enabled: userMessagesSelection.enabled,
			style: userMessagesSelection.style,
			rail: parseOptionalGlyph(userMessages.rail),
			asciiRail: parseOptionalGlyph(userMessages.asciiRail),
			colorSource: parseColorSource(
				resolvedValue(userMessages, "colorSource", colorSources, "userMessages"),
				defaultComponents.userMessages.colorSource,
			),
			styles: {
				"opencode-filled": filledOpencodeOptions(recordValue(userMessageStyles["opencode-filled"])),
				framed: railStyle(framed),
				"framed-copy-friendly": {},
				slab: { padded: parseBoolean(recordValue(userMessageStyles.slab).padded, false) },
				folder: {},
				hatched: railStyle(recordValue(userMessageStyles.hatched)),
				messenger: {},
				compact: railStyle(recordValue(userMessageStyles.compact)),
				labeled: {},
			},
		},
		thinkingSteps: {
			enabled: parseBoolean(thinkingSteps.enabled, defaultComponents.thinkingSteps.enabled),
			mode:
				THINKING_STEPS_MODES.find((mode) => mode === thinkingSteps.mode) ??
				// Names from earlier versions. Steps took the place of Tree.
				(thinkingSteps.mode === "streaming-experimental"
					? "streaming"
					: thinkingSteps.mode === "tree"
						? "steps"
						: defaultComponents.thinkingSteps.mode),
			icon:
				THINKING_ICONS.find((icon) => icon === thinkingSteps.icon) ??
				defaultComponents.thinkingSteps.icon,
		},
		workingLine: {
			...(isRecord(workingLine.colors)
				? { colors: normalizeComponentColors("workingLine", workingLine.colors) }
				: {}),
			enabled: parseBoolean(workingLine.enabled, defaultComponents.workingLine.enabled),
			turnSummary: parseBoolean(workingLine.turnSummary, defaultComponents.workingLine.turnSummary),
			turnSummaryFormat: normalizeTurnSummaryFormat(workingLine.turnSummaryFormat),
			spinner:
				workingLine.spinner === "braille" ||
				workingLine.spinner === "star-bloom" ||
				workingLine.spinner === "pinwheel" ||
				workingLine.spinner === "claude-inspired" ||
				workingLine.spinner === "pulse"
					? workingLine.spinner
					: defaultComponents.workingLine.spinner,
			spinnerIntervalMs: isValidWorkingLineIntervalMs(
				resolvedValue(workingLine, "spinnerIntervalMs", workingLine, "intervalMs"),
			)
				? (resolvedValue(workingLine, "spinnerIntervalMs", workingLine, "intervalMs") as number)
				: defaultComponents.workingLine.spinnerIntervalMs,
			animateSpinnerColor: parseBoolean(
				workingLine.animateSpinnerColor,
				defaultComponents.workingLine.animateSpinnerColor,
			),
			textIntervalMs: isValidWorkingLineIntervalMs(workingLine.textIntervalMs)
				? workingLine.textIntervalMs
				: defaultComponents.workingLine.textIntervalMs,
			textAnimation:
				workingLine.textAnimation === "classic" ||
				workingLine.textAnimation === "kitt" ||
				workingLine.textAnimation === "disabled"
					? workingLine.textAnimation
					: defaultComponents.workingLine.textAnimation,
			placement:
				workingLine.placement === "above" || workingLine.placement === "input"
					? "above"
					: workingLine.placement === "border"
						? "border"
						: defaultComponents.workingLine.placement,
			colorSource: parseColorSource(
				workingLine.colorSource,
				defaultComponents.workingLine.colorSource,
			),
			messages: resolveWorkingLineMessages(workingLineMessages),
			segments: {
				tokenRate: parseBoolean(
					workingLineSegments.tokenRate,
					defaultComponents.workingLine.segments.tokenRate ?? false,
				),
				tool: parseBoolean(workingLineSegments.tool, defaultComponents.workingLine.segments.tool),
				elapsed: parseBoolean(
					workingLineSegments.elapsed,
					defaultComponents.workingLine.segments.elapsed,
				),
				thought: parseBoolean(
					workingLineSegments.thought,
					defaultComponents.workingLine.segments.thought,
				),
				tokens: parseBoolean(
					workingLineSegments.tokens,
					defaultComponents.workingLine.segments.tokens,
				),
			},
		},
		selectorBorders: {
			...(isRecord(selectorBorders.colors)
				? { colors: normalizeComponentColors("selectorBorders", selectorBorders.colors) }
				: {}),
			enabled: parseBoolean(
				resolvedValue(selectorBorders, "enabled", features, "editor"),
				defaultComponents.selectorBorders.enabled,
			),
			style: parseSelectorBorderStyle(resolvedValue(selectorBorders, "style")),
			colorSource: parseColorSource(
				resolvedValue(selectorBorders, "colorSource", colorSources, "editor"),
				defaultComponents.selectorBorders.colorSource,
			),
		},
		footer: {
			codexQuota: parseBoolean(footer.codexQuota, false),
			...(isRecord(footer.customValueColors)
				? { customValueColors: normalizeCustomValueColors(footer.customValueColors) }
				: {}),
			...(isRecord(footer.colors)
				? { colors: normalizeComponentColors("footer", footer.colors) }
				: {}),
			style: resolveFooterStyle(footer, features),
			colorSource: parseColorSource(
				resolvedValue(footer, "colorSource", colorSources, "starship"),
				defaultComponents.footer.colorSource,
			),
			modelLabel: parseEditorModelLabel(
				resolvedValue(footer, "modelLabel", config, "editorModelLabel"),
				defaultComponents.footer.modelLabel,
			),
			styles: {
				starship: {
					...templateVariableOptions(starship, [
						...FOOTER_FORMAT_VARIABLES,
						...Object.keys(FOOTER_FORMAT_ALIASES),
					]),
					format:
						typeof resolvedValue(starship, "format", config, "footerFormat") === "string"
							? (resolvedValue(starship, "format", config, "footerFormat") as string)
							: defaultStarshipStyle.format,
					responsive: parseBoolean(
						resolvedValue(starship, "responsive", config, "responsiveFooter"),
						defaultStarshipStyle.responsive,
					),
					compactFormat: parseNonEmptyString(compactFormat, defaultStarshipStyle.compactFormat),
					compactMaxLines: parseCompactFooterMaxLines(
						resolvedValue(starship, "compactMaxLines", config, "compactFooterMaxLines"),
					),
					separator: parseSeparatorStyle(resolvedValue(starship, "separator", config, "separator")),
					contextStyle: parseContextStyle(
						resolvedValue(starship, "contextStyle", config, "contextStyle"),
					),
					contextThresholds: footerThresholds,
					pathDisplay: resolvePathDisplay(starship.pathDisplay, config.pathDisplay),
					segments: resolveFooterSegments(starship.segments, config.footerSegments),
					gitBranch: resolveGitBranch(starship.gitBranch, config.gitBranch),
					gitCommit: resolveGitCommit(starship.gitCommit, config.gitCommit),
					gitMetrics: resolveGitMetrics(starship.gitMetrics, config.gitMetrics),
					extensionStatuses: resolveExtensionStatuses(
						starship.extensionStatuses,
						config.extensionStatuses,
					),
				},
			},
		},
	};
}

function compatibilityView(config: ZentuiConfig): PolishedTuiConfig {
	const starship = config.components.footer.styles.starship;
	const minimalist = config.components.editor.styles.minimalist;
	return {
		...config,
		footerFormat: starship.format,
		responsiveFooter: starship.responsive,
		compactFooterFormat: starship.compactFormat,
		compactFooterMaxLines: starship.compactMaxLines,
		separator: starship.separator,
		contextStyle: starship.contextStyle,
		contextThresholds: starship.contextThresholds,
		pathDisplay: starship.pathDisplay,
		gitBranch: starship.gitBranch,
		footerSegments: starship.segments,
		gitCommit: starship.gitCommit,
		gitMetrics: starship.gitMetrics,
		extensionStatuses: starship.extensionStatuses,
		editorStyle: config.components.editor.style,
		editorStyles: { minimalist },
		editorMetadataFormat: config.components.editor.styles.opencode.metadataFormat,
		editorBorderColorMode: config.components.editor.borderColorMode,
		editorModelLabel: config.components.editor.modelLabel,
		colorSources: {
			starship: config.components.footer.colorSource,
			editor: config.components.editor.colorSource,
			userMessages: config.components.userMessages.colorSource,
		},
		features: {
			editor: config.components.editor.enabled,
			statusLine: config.components.footer.style === "starship",
			viewportIndicators: config.components.editor.viewportIndicators,
		},
	};
}

const unsupportedComponentStyles = new WeakMap<ZentuiConfig, ReadonlySet<ComponentStyleOwner>>();

const knownComponentStyleIds: Record<ComponentStyleOwner, ReadonlySet<string>> = {
	editor: new Set([...EDITOR_STYLES, "polished", "polished-copy-friendly"]),
	userMessages: new Set(USER_MESSAGE_STYLES),
	selectorBorders: new Set(["zentui"]),
	footer: new Set(["native", "starship", "hidden"]),
};

function unsupportedSelectedStyleId(
	record: ConfigRecord,
	owner: ComponentStyleOwner,
): string | undefined {
	const component = recordValue(recordValue(record.components)[owner]);
	if (!hasOwn(component, "style")) return undefined;
	const style = component.style;
	return typeof style === "string" && style.trim() && !knownComponentStyleIds[owner].has(style)
		? style
		: undefined;
}

export function hasUnsupportedComponentStyle(
	config: ZentuiConfig,
	owner: ComponentStyleOwner,
): boolean {
	return unsupportedComponentStyles.get(config)?.has(owner) ?? false;
}

export function mergeConfig(
	parsed: unknown,
	iconEnvironment: IconEnvironment = process.env,
): PolishedTuiConfig {
	const config = isRecord(parsed) ? parsed : {};
	const iconsRecord = recordValue(config.icons);
	const colorsRecord = recordValue(config.colors);
	const colors = normalizeColors(colorsRecord);
	const canonical: ZentuiConfig = {
		projectRefreshIntervalMs: parseProjectRefreshIntervalMs(config.projectRefreshIntervalMs),
		icons: resolveConfiguredIcons(
			normalizeIconMode(iconsRecord.mode),
			normalizeIconOverrides(iconsRecord),
			iconEnvironment,
		),
		colors: {
			...defaultConfig.colors,
			...colors,
			...(colors.editorGitBranch === undefined && colors.gitBranch !== undefined
				? { editorGitBranch: colors.gitBranch }
				: {}),
		},
		components: resolveComponents(config),
	};
	const view = compatibilityView(canonical);
	const unsupported = new Set<ComponentStyleOwner>();
	for (const owner of ["editor", "userMessages", "selectorBorders", "footer"] as const) {
		if (unsupportedSelectedStyleId(config, owner) !== undefined) unsupported.add(owner);
	}
	if (unsupported.size > 0) unsupportedComponentStyles.set(view, unsupported);
	return view;
}

/**
 * Starship placement for one status key. Per-key visibility owns the outcome:
 * a hidden key is off regardless of its placement, an explicit show wins over the
 * global default, and a global Hide hides inherited keys. Mirrors the
 * `/zentui extensions` panel read path so the panel never claims a choice the
 * Starship footer does not render.
 */
export function getExtensionStatusPlacement(
	config: ZentuiConfig,
	key: string,
): ExtensionStatusPlacement {
	const policy = config.components.extensionStatuses;
	const visibility = Object.hasOwn(policy.visibility, key) ? policy.visibility[key] : undefined;
	const statuses = config.components.footer.styles.starship.extensionStatuses;
	const placed = Object.hasOwn(statuses.placements, key) ? statuses.placements[key] : undefined;
	const fallback = isExtensionStatusPlacement(statuses.defaultPlacement)
		? statuses.defaultPlacement
		: DEFAULT_EXTENSION_STATUS_PLACEMENT;
	if (visibility === "hide") return "off";
	if (placed === "off") return "off";
	const position = isExtensionStatusPlacement(placed) ? placed : undefined;
	if (visibility === "show") return position ?? fallback;
	if (policy.defaultVisibility === "hide") return "off";
	return position ?? fallback;
}

export function getExtensionStatusColorMode(
	config: ZentuiConfig,
	key: string,
): ExtensionStatusColorMode {
	const colorModes = config.components.footer.styles.starship.extensionStatuses.colorModes;
	if (Object.hasOwn(colorModes, key)) {
		const colorMode = colorModes[key];
		if (isExtensionStatusColorMode(colorMode)) return colorMode;
	}
	return DEFAULT_EXTENSION_STATUS_COLOR_MODE;
}

export function loadConfig(): PolishedTuiConfig {
	try {
		if (!existsSync(configPath)) return mergeConfig({});
		return mergeConfig(JSON.parse(readFileSync(configPath, "utf8")));
	} catch {
		return mergeConfig({});
	}
}

function overlayKnown(raw: unknown, known: unknown): unknown {
	if (!isRecord(known)) return known;
	const output: ConfigRecord = isRecord(raw) ? { ...raw } : {};
	for (const [key, value] of Object.entries(known)) {
		Object.defineProperty(output, key, {
			value: overlayKnown(output[key], value),
			enumerable: true,
			configurable: true,
			writable: true,
		});
	}
	return output;
}

type PreservedStyleIds = Partial<Record<ComponentStyleOwner, string>>;

function unknownSelectedStyleIds(record: ConfigRecord): PreservedStyleIds {
	return {
		editor: unsupportedSelectedStyleId(record, "editor"),
		userMessages: unsupportedSelectedStyleId(record, "userMessages"),
		selectorBorders: unsupportedSelectedStyleId(record, "selectorBorders"),
		footer: unsupportedSelectedStyleId(record, "footer"),
	};
}

function restoreUnknownSelectedStyleIds(
	record: ConfigRecord,
	preserved: PreservedStyleIds,
	replacedStyle?: ComponentStyleOwner,
): void {
	const components = recordValue(record.components);
	for (const [owner, style] of Object.entries(preserved) as [ComponentStyleOwner, string][]) {
		if (style === undefined || owner === replacedStyle) continue;
		const component = recordValue(components[owner]);
		component.style = style;
		components[owner] = component;
	}
	record.components = components;
}

function saveComponentsMutation(
	owners: readonly (keyof ComponentsConfig)[],
	update: (components: ComponentsConfig) => void,
	path: string,
	cleanupRaw?: (record: ConfigRecord) => void,
	replacedStyle?: ComponentStyleOwner,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		const preservedStyles = unknownSelectedStyleIds(record);
		const inheritsMetadata = inheritsCopyFriendlyMetadata(record);
		const components = mergeConfig(record).components;
		update(components);
		const normalized = resolveComponents({ components });
		const rawComponents = { ...recordValue(record.components) };
		for (const owner of owners) {
			const {
				colors: _colors,
				customValueColors: _customValueColors,
				...selection
			} = normalized[owner] as (typeof normalized)[typeof owner] & {
				colors?: unknown;
				customValueColors?: unknown;
			};
			rawComponents[owner] = overlayKnown(rawComponents[owner], selection);
		}
		record.components = rawComponents;
		restoreUnknownSelectedStyleIds(record, preservedStyles, replacedStyle);
		if (owners.includes("editor")) {
			deleteLegacyEditorCopyFriendly(record);
			if (inheritsMetadata) deleteDefaultCopyFriendlyMetadata(record);
		}
		if (owners.includes("userMessages")) deleteLegacyMessageCopyFriendly(record);
		if (owners.includes("footer")) deleteLegacyFooterEnabled(record);
		cleanupRaw?.(record);
	});
}

function editorStyleRecords(record: ConfigRecord): ConfigRecord {
	return recordValue(recordValue(recordValue(record.components).editor).styles);
}

function inheritsCopyFriendlyMetadata(record: ConfigRecord): boolean {
	const styles = editorStyleRecords(record);
	return !["opencode-copy-friendly", "polished-copy-friendly"].some((style) =>
		hasOwn(recordValue(styles[style]), "metadataFormat"),
	);
}

/** Saved, the default would keep earlier versions from following `opencode`. */
function deleteDefaultCopyFriendlyMetadata(record: ConfigRecord): void {
	const style = editorStyleRecords(record)["opencode-copy-friendly"];
	if (isRecord(style) && style.metadataFormat === DEFAULT_EDITOR_METADATA_FORMAT)
		delete style.metadataFormat;
}

function deleteLegacyEditorCopyFriendly(record: ConfigRecord): void {
	const components = record.components;
	if (!isRecord(components)) return;
	const editor = components.editor;
	if (!isRecord(editor)) return;
	const styles = editor.styles;
	if (!isRecord(styles)) return;
	const polished = styles.polished;
	if (isRecord(polished)) delete polished.copyFriendly;
}

function deleteLegacyFooterEnabled(record: ConfigRecord): void {
	const components = record.components;
	if (!isRecord(components)) return;
	const footer = components.footer;
	if (isRecord(footer)) delete footer.enabled;
}

function deleteLegacyMessageCopyFriendly(record: ConfigRecord): void {
	const components = record.components;
	if (!isRecord(components)) return;
	const userMessages = components.userMessages;
	if (!isRecord(userMessages)) return;
	const styles = userMessages.styles;
	if (!isRecord(styles)) return;
	const framed = styles.framed;
	if (isRecord(framed)) delete framed.copyFriendly;
}

/** A preset is a one-time, selection-only transaction; do not normalize unrelated leaves. */
export function saveComponentPreset(preset: ComponentPreset, path = configPath): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		record.components = overlayKnown(record.components, preset.components);
		deleteLegacyEditorCopyFriendly(record);
		deleteLegacyFooterEnabled(record);
		deleteLegacyMessageCopyFriendly(record);
	});
}

export type EditorComponentPatch = Partial<
	Pick<
		EditorComponentConfig,
		| "enabled"
		| "style"
		| "colorSource"
		| "borderColorMode"
		| "modelLabel"
		| "viewportIndicators"
		| "liveMarkdown"
		| "codexQuota"
	>
> & {
	/** null removes the override and resumes the style's own rail. */
	rail?: string | null;
	/** null removes the override and resumes the style's own rail. */
	asciiRail?: string | null;
	/** The icon of single styles; the others keep theirs. */
	railGlyphs?: RailGlyphPatch<RailEditorStyle>;
};

/** Written after the snapshot, so the icon of a style nobody chose never lands in the file. */
function applyRailGlyphPatch(
	record: ConfigRecord,
	owner: "editor" | "userMessages",
	patch: RailGlyphPatch<string> | undefined,
): void {
	if (!patch) return;
	const component = recordValue(recordValue(record.components)[owner]);
	const styles = { ...recordValue(component.styles) };
	// An older icon of the component or the style would come back through a deleted key.
	const shared = component.rail !== undefined || component.asciiRail !== undefined;
	for (const [style, glyph] of Object.entries(patch)) {
		const next = { ...recordValue(styles[style]) };
		if (glyph) next.railGlyph = glyph;
		else if (shared || (style === "accent-rail" && hasSavedAccentRail(next)))
			next.railGlyph = "default";
		else delete next.railGlyph;
		styles[style] = next;
	}
	record.components = {
		...recordValue(record.components),
		[owner]: { ...component, styles },
	};
}

function applyEditorComponentPatch(
	component: EditorComponentConfig,
	patch: EditorComponentPatch,
): void {
	if (patch.codexQuota !== undefined) component.codexQuota = patch.codexQuota;
	if (patch.enabled !== undefined) component.enabled = patch.enabled;
	if (patch.style !== undefined) component.style = patch.style;
	if (patch.colorSource !== undefined) component.colorSource = patch.colorSource;
	if (patch.borderColorMode !== undefined) component.borderColorMode = patch.borderColorMode;
	if (patch.modelLabel !== undefined) component.modelLabel = patch.modelLabel;
	if (patch.liveMarkdown !== undefined) component.liveMarkdown = patch.liveMarkdown;
	if (patch.viewportIndicators !== undefined) {
		component.viewportIndicators = patch.viewportIndicators;
	}
	if (patch.rail !== undefined) {
		if (patch.rail === null) delete component.rail;
		else component.rail = patch.rail;
	}
	if (patch.asciiRail !== undefined) {
		if (patch.asciiRail === null) delete component.asciiRail;
		else component.asciiRail = patch.asciiRail;
	}
}

export function saveEditorComponentPatch(
	patch: EditorComponentPatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["editor"],
		(components) => applyEditorComponentPatch(components.editor, patch),
		path,
		(record) => {
			if (patch.style !== undefined) deleteLegacyEditorCopyFriendly(record);
			applyRailGlyphPatch(record, "editor", patch.railGlyphs);
		},
		patch.style !== undefined ? "editor" : undefined,
	);
}

export type TemplateVariablePatch = {
	variables?: Record<string, string | null>;
	extensionColorMode?: ExtensionStatusColorMode | null;
};
/** null removes a position's template; an empty string deliberately hides it. */
export type EditorFormatsPatch = {
	formats?: Partial<Record<keyof MinimalistFormats, string | null>>;
};
export type PolishedEditorStylePatch = Partial<
	Omit<PolishedEditorStyleConfig, keyof TemplateVariableConfig | "formats">
> &
	TemplateVariablePatch &
	EditorFormatsPatch;
export type PolishedCopyFriendlyEditorStylePatch = Partial<
	Omit<PolishedCopyFriendlyEditorStyleConfig, keyof TemplateVariableConfig>
> &
	TemplateVariablePatch;
export type StarshipFooterStylePatch = Partial<
	Omit<StarshipFooterStyleConfig, keyof TemplateVariableConfig>
> &
	TemplateVariablePatch;

function applyTemplateVariablePatch(
	record: ConfigRecord,
	owner: "editor" | "footer",
	id: string,
	patch: TemplateVariablePatch,
	reserved: readonly string[],
): void {
	const style = recordValue(
		recordValue(recordValue(recordValue(record.components)[owner]).styles)[id],
	);
	if (patch.variables !== undefined) {
		const saved = { ...recordValue(style.variables) };
		for (const [name, key] of Object.entries(patch.variables)) {
			if (key === null) delete saved[name];
			else if (
				Object.hasOwn(normalizeTemplateVariables({ [name]: key }, reserved), name) &&
				(Object.hasOwn(saved, name) ||
					Object.keys(normalizeTemplateVariables(saved, reserved)).length < MAX_CUSTOM_VARIABLES)
			)
				saved[name] = key;
		}
		if (Object.keys(saved).length) style.variables = saved;
		else delete style.variables;
	}
	if (patch.extensionColorMode === null) delete style.extensionColorMode;
	else if (isExtensionStatusColorMode(patch.extensionColorMode))
		style.extensionColorMode = patch.extensionColorMode;
}

function applyEditorFormatsPatch(
	record: ConfigRecord,
	id: string,
	patch: EditorFormatsPatch,
): void {
	if (patch.formats === undefined) return;
	const style = recordValue(
		recordValue(recordValue(recordValue(record.components).editor).styles)[id],
	);
	const saved = patchedFormats(style.formats, patch.formats);
	if (Object.keys(saved).length) style.formats = saved;
	else delete style.formats;
}

function patchedFormats(
	raw: unknown,
	patch: NonNullable<EditorFormatsPatch["formats"]>,
): ConfigRecord {
	const saved = { ...recordValue(raw) };
	for (const slot of MINIMALIST_FORMAT_SLOTS) {
		if (patch[slot] === null) delete saved[slot];
		else if (typeof patch[slot] === "string") saved[slot] = patch[slot];
	}
	return saved;
}

export function savePolishedEditorStylePatch(
	patch: PolishedEditorStylePatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["editor"],
		(components) => {
			const style = components.editor.styles.opencode;
			if (patch.metadataFormat !== undefined) style.metadataFormat = patch.metadataFormat;
			if (patch.completionMenu !== undefined) style.completionMenu = patch.completionMenu;
		},
		path,
		(record) => {
			applyTemplateVariablePatch(record, "editor", "opencode", patch, OPENCODE_FORMAT_VARIABLES);
			applyEditorFormatsPatch(record, "opencode", patch);
		},
	);
}

export function savePolishedCopyFriendlyEditorStylePatch(
	patch: PolishedCopyFriendlyEditorStylePatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["editor"],
		(components) => {
			const style = components.editor.styles["opencode-copy-friendly"];
			if (patch.metadataFormat !== undefined) style.metadataFormat = patch.metadataFormat;
			if (patch.completionMenu !== undefined) style.completionMenu = patch.completionMenu;
		},
		path,
		(record) =>
			applyTemplateVariablePatch(
				record,
				"editor",
				"opencode-copy-friendly",
				patch,
				OPENCODE_FORMAT_VARIABLES,
			),
	);
}

/** `copyFriendly` and `rail` exist only for `opencode-filled`; other styles ignore them. */
export type PanelEditorStylePatch = Partial<FilledOpencodeOptions> &
	TemplateVariablePatch &
	EditorFormatsPatch;

/** One filled editor's own options and saved positions; no other style changes. */
export function savePanelEditorStylePatch(
	id: PanelEditorStyle,
	patch: PanelEditorStylePatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["editor"],
		(components) => {
			if (id !== "opencode-filled") return;
			const style = components.editor.styles[id];
			if (patch.copyFriendly !== undefined) style.copyFriendly = patch.copyFriendly;
			if (patch.rail !== undefined) style.rail = patch.rail;
		},
		path,
		(record) => {
			applyTemplateVariablePatch(record, "editor", id, patch, OPENCODE_FORMAT_VARIABLES);
			applyEditorFormatsPatch(record, id, patch);
		},
	);
}

export function saveAccentRailEditorStylePatch(
	patch: Partial<AccentRailEditorStyleConfig>,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["editor"],
		(components) => {
			const style = components.editor.styles["accent-rail"];
			if (patch.rail !== undefined) style.rail = patch.rail;
			if (patch.asciiRail !== undefined) style.asciiRail = patch.asciiRail;
			if (patch.transparent !== undefined) style.transparent = patch.transparent;
		},
		path,
	);
}

function applyMinimalistStylePatch(
	style: MinimalistEditorStyleConfig,
	patch: Partial<Omit<MinimalistEditorStyleConfig, "formats" | "variables" | "extensionColorMode">>,
): void {
	if (patch.pathDisplay !== undefined) style.pathDisplay = patch.pathDisplay;
	if (patch.contextFormat !== undefined) style.contextFormat = patch.contextFormat;
	if (patch.contextGauge !== undefined) style.contextGauge = patch.contextGauge;
	if (patch.showSessionName !== undefined) style.showSessionName = patch.showSessionName;
	if (patch.showTimer !== undefined) style.showTimer = patch.showTimer;
	if (patch.showCost !== undefined) style.showCost = patch.showCost;
	if (patch.showCacheHit !== undefined) style.showCacheHit = patch.showCacheHit;
	if (patch.showGit !== undefined) style.showGit = patch.showGit;
	if (patch.separator !== undefined) style.separator = patch.separator;
	if (patch.contextThresholds !== undefined) {
		style.contextThresholds = { ...style.contextThresholds, ...patch.contextThresholds };
	}
}

export type MinimalistEditorStylePatch = Partial<
	Omit<MinimalistEditorStyleConfig, "formats" | "variables" | "extensionColorMode">
> & {
	/** null removes an override; empty strings deliberately hide a slot. */
	formats?: Partial<Record<keyof MinimalistFormats, string | null>>;
	variables?: Record<string, string | null>;
	extensionColorMode?: ExtensionStatusColorMode | null;
};

/** Sparse template transaction: never snapshot another style or component. */
export function saveMinimalistTemplatePatch(
	patch: MinimalistEditorStylePatch,
	path = configPath,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		const rawStyle = recordValue(
			recordValue(recordValue(recordValue(record.components).editor).styles).minimalist,
		);
		const style = { ...rawStyle };
		const { formats, variables, extensionColorMode, ...ordinary } = patch;
		const updated = mergeConfig(record).components.editor.styles.minimalist;
		applyMinimalistStylePatch(updated, ordinary);
		const normalized = mergeConfig({ components: { editor: { styles: { minimalist: updated } } } })
			.components.editor.styles.minimalist;
		for (const key of Object.keys(ordinary) as Array<keyof typeof ordinary>) {
			if (ordinary[key] !== undefined)
				style[key] =
					key === "contextThresholds"
						? { ...recordValue(style[key]), ...normalized.contextThresholds }
						: normalized[key];
		}
		if (formats !== undefined) {
			const saved = patchedFormats(style.formats, formats);
			if (Object.keys(saved).length) style.formats = saved;
			else delete style.formats;
		}
		if (variables !== undefined) {
			const saved = { ...recordValue(style.variables) };
			for (const [name, key] of Object.entries(variables)) {
				if (key === null) delete saved[name];
				else if (Object.hasOwn(normalizeMinimalistVariables({ [name]: key }), name)) {
					if (
						Object.hasOwn(saved, name) ||
						Object.keys(normalizeMinimalistVariables(saved)).length < MAX_CUSTOM_VARIABLES
					)
						saved[name] = key;
				}
			}
			if (Object.keys(saved).length) style.variables = saved;
			else delete style.variables;
		}
		if (extensionColorMode === null) delete style.extensionColorMode;
		else if (isExtensionStatusColorMode(extensionColorMode))
			style.extensionColorMode = extensionColorMode;
		record.components = overlayKnown(record.components, { editor: { styles: { minimalist: {} } } });
		const styles = recordValue(recordValue(recordValue(record.components).editor).styles);
		styles.minimalist = style;
	});
}

export function saveMinimalistEditorStylePatch(
	patch: MinimalistEditorStylePatch,
	path = configPath,
): PolishedTuiConfig {
	if (
		patch.formats !== undefined ||
		patch.variables !== undefined ||
		patch.extensionColorMode !== undefined
	)
		return saveMinimalistTemplatePatch(patch, path);
	return saveComponentsMutation(
		["editor"],
		(components) => applyMinimalistStylePatch(components.editor.styles.minimalist, patch),
		path,
	);
}

export type UserMessagesComponentPatch = Partial<
	Pick<UserMessagesComponentConfig, "enabled" | "style" | "colorSource">
> & {
	/** null removes the override and resumes the shared icon rail. */
	rail?: string | null;
	/** null removes the override and resumes the shared icon rail. */
	asciiRail?: string | null;
	/** The icon of single styles; the others keep theirs. */
	railGlyphs?: RailGlyphPatch<RailMessageStyle>;
	opencodeFilled?: Partial<FilledOpencodeOptions>;
	slab?: Partial<SlabMessageOptions>;
};

export function saveUserMessagesComponentPatch(
	patch: UserMessagesComponentPatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["userMessages"],
		(components) => {
			const component = components.userMessages;
			if (patch.enabled !== undefined) component.enabled = patch.enabled;
			if (patch.style !== undefined) component.style = patch.style;
			if (patch.colorSource !== undefined) component.colorSource = patch.colorSource;
			if (patch.rail !== undefined) {
				if (patch.rail === null) delete component.rail;
				else component.rail = patch.rail;
			}
			if (patch.asciiRail !== undefined) {
				if (patch.asciiRail === null) delete component.asciiRail;
				else component.asciiRail = patch.asciiRail;
			}
			component.styles["opencode-filled"] = {
				...component.styles["opencode-filled"],
				...patch.opencodeFilled,
			};
			component.styles.slab = { ...component.styles.slab, ...patch.slab };
		},
		path,
		(record) => {
			if (patch.style !== undefined) deleteLegacyMessageCopyFriendly(record);
			applyRailGlyphPatch(record, "userMessages", patch.railGlyphs);
		},
		patch.style !== undefined ? "userMessages" : undefined,
	);
}

/** Saves only Tool display; advanced null leaves resume defaults. No host/config bridge. */
export function saveToolDisplayComponentPatch(
	patch: ToolDisplayComponentPatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["toolDisplay"],
		(components) => {
			const current = components.toolDisplay;
			const { looks, registerToolOverrides, customToolOverrides, ...ordinary } = patch;
			const next = {
				...current,
				...ordinary,
				looks: { ...current.looks },
				registerToolOverrides: { ...current.registerToolOverrides, ...registerToolOverrides },
				customToolOverrides: { ...current.customToolOverrides },
			};
			for (const [kind, look] of Object.entries(looks ?? {})) {
				if (look === null) delete next.looks[kind as ToolKind];
				else if (look !== undefined) next.looks[kind as ToolKind] = look;
			}
			for (const [name, value] of Object.entries(customToolOverrides ?? {})) {
				if (value === null) delete next.customToolOverrides[name];
				else
					next.customToolOverrides[name] = {
						...next.customToolOverrides[name],
						...value,
					} as CustomToolDisplayConfig;
			}
			components.toolDisplay = normalizeToolDisplayConfig(next);
		},
		path,
		(record) => {
			const owner = recordValue(recordValue(record.components).toolDisplay);
			const custom = recordValue(owner.customToolOverrides);
			const looks = recordValue(owner.looks);
			for (const [kind, look] of Object.entries(patch.looks ?? {}))
				if (look === null) delete looks[kind];
			for (const [name, value] of Object.entries(patch.customToolOverrides ?? {}))
				if (value === null) delete custom[name];
		},
	);
}

export function saveThinkingStepsComponentPatch(
	patch: Partial<ThinkingStepsComponentConfig>,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["thinkingSteps"],
		(components) => {
			const component = components.thinkingSteps;
			if (patch.enabled !== undefined) component.enabled = patch.enabled;
			if (patch.mode !== undefined) component.mode = patch.mode;
			if (patch.icon !== undefined) component.icon = patch.icon;
		},
		path,
	);
}

export function saveWorkingLineComponentPatch(
	patch: WorkingLineComponentPatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["workingLine"],
		(components) => {
			const component = components.workingLine;
			if (patch.enabled !== undefined) component.enabled = patch.enabled;
			if (patch.turnSummary !== undefined) component.turnSummary = patch.turnSummary;
			if (patch.turnSummaryFormat !== undefined)
				component.turnSummaryFormat = normalizeTurnSummaryFormat(patch.turnSummaryFormat);
			if (patch.spinner !== undefined) component.spinner = patch.spinner;
			if (patch.spinnerIntervalMs !== undefined)
				component.spinnerIntervalMs = patch.spinnerIntervalMs;
			if (patch.animateSpinnerColor !== undefined)
				component.animateSpinnerColor = patch.animateSpinnerColor;
			if (patch.textIntervalMs !== undefined) component.textIntervalMs = patch.textIntervalMs;
			if (patch.textAnimation !== undefined) component.textAnimation = patch.textAnimation;
			if (patch.colorSource !== undefined) component.colorSource = patch.colorSource;
			if (patch.placement !== undefined) component.placement = patch.placement;
			if (patch.messages?.custom !== undefined) component.messages.custom = patch.messages.custom;
			if (patch.messages?.values !== undefined) {
				component.messages.values = normalizeWorkingLineMessages([...patch.messages.values]);
			}
			if (patch.segments?.tool !== undefined) component.segments.tool = patch.segments.tool;
			if (patch.segments?.elapsed !== undefined)
				component.segments.elapsed = patch.segments.elapsed;
			if (patch.segments?.thought !== undefined)
				component.segments.thought = patch.segments.thought;
			if (patch.segments?.tokens !== undefined) component.segments.tokens = patch.segments.tokens;
			if (patch.segments?.tokenRate !== undefined)
				component.segments.tokenRate = patch.segments.tokenRate;
		},
		path,
		(record) => {
			const workingLine = recordValue(recordValue(record.components).workingLine);
			delete workingLine.intervalMs;
			if (typeof patch.turnSummaryFormat === "string" && !patch.turnSummaryFormat.trim())
				delete workingLine.turnSummaryFormat;
			const messages = recordValue(workingLine.messages);
			delete messages.mode;
		},
	);
}

export function saveSelectorBordersComponentPatch(
	patch: Partial<Omit<SelectorBordersComponentConfig, "colors">>,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["selectorBorders"],
		(components) => {
			const component = components.selectorBorders;
			if (patch.enabled !== undefined) component.enabled = patch.enabled;
			if (patch.style !== undefined) component.style = patch.style;
			if (patch.colorSource !== undefined) component.colorSource = patch.colorSource;
		},
		path,
		undefined,
		patch.style !== undefined ? "selectorBorders" : undefined,
	);
}

export function saveFooterComponentPatch(
	patch: Partial<
		Pick<FooterComponentConfig, "style" | "colorSource" | "modelLabel" | "codexQuota">
	>,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["footer"],
		(components) => {
			const component = components.footer;
			if (patch.codexQuota !== undefined) component.codexQuota = patch.codexQuota;
			if (patch.style !== undefined) component.style = patch.style;
			if (patch.colorSource !== undefined) component.colorSource = patch.colorSource;
			if (patch.modelLabel !== undefined) component.modelLabel = patch.modelLabel;
		},
		path,
		patch.style !== undefined ? deleteLegacyFooterEnabled : undefined,
		patch.style !== undefined ? "footer" : undefined,
	);
}

function applyStarshipStylePatch(
	style: StarshipFooterStyleConfig,
	patch: StarshipFooterStylePatch,
): void {
	if (patch.format !== undefined) style.format = patch.format;
	if (patch.responsive !== undefined) style.responsive = patch.responsive;
	if (patch.compactFormat !== undefined) style.compactFormat = patch.compactFormat;
	if (patch.compactMaxLines !== undefined) style.compactMaxLines = patch.compactMaxLines;
	if (patch.separator !== undefined) style.separator = patch.separator;
	if (patch.contextStyle !== undefined) style.contextStyle = patch.contextStyle;
	if (patch.contextThresholds !== undefined) {
		style.contextThresholds = { ...style.contextThresholds, ...patch.contextThresholds };
	}
	if (patch.pathDisplay !== undefined) {
		style.pathDisplay = { ...style.pathDisplay, ...patch.pathDisplay };
	}
	if (patch.segments !== undefined) style.segments = { ...style.segments, ...patch.segments };
	if (patch.gitBranch !== undefined) style.gitBranch = { ...style.gitBranch, ...patch.gitBranch };
	if (patch.gitCommit !== undefined) style.gitCommit = { ...style.gitCommit, ...patch.gitCommit };
	if (patch.gitMetrics !== undefined)
		style.gitMetrics = { ...style.gitMetrics, ...patch.gitMetrics };
	if (patch.extensionStatuses !== undefined) {
		style.extensionStatuses = {
			...style.extensionStatuses,
			...patch.extensionStatuses,
			placements: {
				...style.extensionStatuses.placements,
				...patch.extensionStatuses.placements,
			},
			colorModes: {
				...style.extensionStatuses.colorModes,
				...patch.extensionStatuses.colorModes,
			},
		};
	}
}

export function saveStarshipFooterStylePatch(
	patch: StarshipFooterStylePatch,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["footer"],
		(components) => applyStarshipStylePatch(components.footer.styles.starship, patch),
		path,
		(record) =>
			applyTemplateVariablePatch(record, "footer", "starship", patch, [
				...FOOTER_FORMAT_VARIABLES,
				...Object.keys(FOOTER_FORMAT_ALIASES),
			]),
	);
}

export function saveColorSourcesPatch(
	patch: Partial<ColorSourcesConfig>,
	path = configPath,
): PolishedTuiConfig {
	const valid = validColorSourceEntries(patch);
	return saveComponentsMutation(
		[
			...(valid.editor !== undefined ? (["editor", "selectorBorders"] as const) : []),
			...(valid.userMessages !== undefined ? (["userMessages"] as const) : []),
			...(valid.starship !== undefined ? (["footer"] as const) : []),
		],
		(components) => {
			if (valid.starship !== undefined) components.footer.colorSource = valid.starship;
			if (valid.editor !== undefined) {
				components.editor.colorSource = valid.editor;
				components.selectorBorders.colorSource = valid.editor;
			}
			if (valid.userMessages !== undefined) {
				components.userMessages.colorSource = valid.userMessages;
			}
		},
		path,
	);
}

export function saveUiFeaturesPatch(
	patch: Partial<UiFeaturesConfig>,
	path = configPath,
): PolishedTuiConfig {
	const valid = validUiFeatureEntries(patch);
	return saveComponentsMutation(
		[
			...(valid.editor !== undefined
				? (["editor", "userMessages", "selectorBorders"] as const)
				: valid.viewportIndicators !== undefined
					? (["editor"] as const)
					: []),
			...(valid.statusLine !== undefined ? (["footer"] as const) : []),
		],
		(components) => {
			if (valid.editor !== undefined) {
				components.editor.enabled = valid.editor;
				components.userMessages.enabled = valid.editor;
				components.selectorBorders.enabled = valid.editor;
			}
			if (valid.statusLine !== undefined) {
				components.footer.style = valid.statusLine ? "starship" : "native";
			}
			if (valid.viewportIndicators !== undefined) {
				components.editor.viewportIndicators = valid.viewportIndicators;
			}
		},
		path,
		valid.statusLine !== undefined ? deleteLegacyFooterEnabled : undefined,
		valid.statusLine !== undefined ? "footer" : undefined,
	);
}

export function saveFooterSegmentsPatch(
	patch: Partial<FooterSegmentsConfig>,
	path = configPath,
): PolishedTuiConfig {
	return saveStarshipFooterStylePatch(
		{ segments: validFooterSegmentEntries(patch) as FooterSegmentsConfig },
		path,
	);
}

export function saveFooterFormatPatch(value: string, path = configPath): PolishedTuiConfig {
	return saveStarshipFooterStylePatch({ format: typeof value === "string" ? value : "" }, path);
}

export function saveResponsiveFooterPatch(
	patch: Partial<
		Pick<PolishedTuiConfig, "responsiveFooter" | "compactFooterFormat" | "compactFooterMaxLines">
	>,
	path = configPath,
): PolishedTuiConfig {
	const canonical: Partial<StarshipFooterStyleConfig> = {};
	if (typeof patch.responsiveFooter === "boolean") canonical.responsive = patch.responsiveFooter;
	if (typeof patch.compactFooterFormat === "string")
		canonical.compactFormat = patch.compactFooterFormat;
	if (patch.compactFooterMaxLines !== undefined) {
		canonical.compactMaxLines = parseCompactFooterMaxLines(patch.compactFooterMaxLines);
	}
	return saveStarshipFooterStylePatch(canonical, path);
}

export function saveIconsModePatch(mode: IconMode, path = configPath): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		const existing = isRecord(record.icons) ? { ...record.icons } : {};
		record.icons = { ...existing, mode: normalizeIconMode(mode) };
	});
}

export function saveContextStylePatch(style: ContextStyle, path = configPath): PolishedTuiConfig {
	return saveStarshipFooterStylePatch({ contextStyle: parseContextStyle(style) }, path);
}

export function saveSeparatorPatch(
	separator: SeparatorStyle,
	path = configPath,
): PolishedTuiConfig {
	return saveStarshipFooterStylePatch({ separator: parseSeparatorStyle(separator) }, path);
}

export function saveContextThresholdsPatch(
	thresholds: Partial<ContextThresholds>,
	path = configPath,
): PolishedTuiConfig {
	if (typeof thresholds.warning === "bigint" || typeof thresholds.error === "bigint") {
		throw new TypeError("Context thresholds must be JSON-serializable numbers");
	}
	return saveComponentsMutation(
		["editor", "footer"],
		(components) => {
			components.editor.styles.minimalist.contextThresholds = {
				...components.editor.styles.minimalist.contextThresholds,
				...thresholds,
			};
			components.footer.styles.starship.contextThresholds = {
				...components.footer.styles.starship.contextThresholds,
				...thresholds,
			};
		},
		path,
	);
}

export function savePathDisplayPatch(
	patch: Partial<PathDisplayConfig>,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["footer"],
		(components) => {
			components.footer.styles.starship.pathDisplay = {
				...components.footer.styles.starship.pathDisplay,
				...patch,
			};
		},
		path,
	);
}

export function saveGitBranchPatch(
	patch: Partial<GitBranchConfig>,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["footer"],
		(components) => {
			components.footer.styles.starship.gitBranch = {
				...components.footer.styles.starship.gitBranch,
				...patch,
			};
		},
		path,
	);
}

export function saveEditorModelLabel(
	value: ModelLabelSource,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["editor", "footer"],
		(components) => {
			const normalized = parseEditorModelLabel(value);
			components.editor.modelLabel = normalized;
			components.footer.modelLabel = normalized;
		},
		path,
	);
}

export function saveEditorStyle(value: EditorStyle, path = configPath): PolishedTuiConfig {
	return saveEditorComponentPatch({ style: parseEditorStyle(value) }, path);
}

export function saveMinimalistPatch(
	patch: MinimalistEditorStylePatch,
	path = configPath,
): PolishedTuiConfig {
	return saveMinimalistEditorStylePatch(patch, path);
}

export function saveEditorBorderColorMode(
	value: EditorBorderColorMode,
	path = configPath,
): PolishedTuiConfig {
	return saveEditorComponentPatch({ borderColorMode: parseEditorBorderColorMode(value) }, path);
}

export function saveGitCommitPatch(
	patch: Partial<Pick<GitCommitConfig, "onlyDetached" | "showTag">>,
	path = configPath,
): PolishedTuiConfig {
	const valid: Partial<GitCommitConfig> = {};
	if (typeof patch.onlyDetached === "boolean") valid.onlyDetached = patch.onlyDetached;
	if (typeof patch.showTag === "boolean") valid.showTag = patch.showTag;
	return saveComponentsMutation(
		["footer"],
		(components) => {
			components.footer.styles.starship.gitCommit = {
				...components.footer.styles.starship.gitCommit,
				...valid,
			};
		},
		path,
	);
}

export function saveGitMetricsPatch(
	patch: Partial<GitMetricsConfig>,
	path = configPath,
): PolishedTuiConfig {
	const valid: Partial<GitMetricsConfig> = {};
	if (typeof patch.onlyNonzero === "boolean") valid.onlyNonzero = patch.onlyNonzero;
	if (typeof patch.ignoreSubmodules === "boolean") valid.ignoreSubmodules = patch.ignoreSubmodules;
	return saveComponentsMutation(
		["footer"],
		(components) => {
			components.footer.styles.starship.gitMetrics = {
				...components.footer.styles.starship.gitMetrics,
				...valid,
			};
		},
		path,
	);
}

export function saveExtensionStatusDefaultPlacement(
	placement: ExtensionStatusPlacement,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["footer"],
		(components) => {
			components.footer.styles.starship.extensionStatuses.defaultPlacement =
				isExtensionStatusPlacement(placement)
					? placement
					: defaultConfig.extensionStatuses.defaultPlacement;
		},
		path,
	);
}

export function saveExtensionStatusPlacement(
	key: string,
	placement: ExtensionStatusPlacement,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["footer"],
		(components) => {
			Object.defineProperty(components.footer.styles.starship.extensionStatuses.placements, key, {
				value: placement,
				enumerable: true,
				configurable: true,
				writable: true,
			});
		},
		path,
	);
}

export function saveExtensionStatusColorMode(
	key: string,
	colorMode: ExtensionStatusColorMode,
	path = configPath,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		const footer = recordValue(recordValue(record.components).footer);
		const starship = recordValue(recordValue(footer.styles).starship);
		const statuses = recordValue(starship.extensionStatuses);
		const colorModes = Object.hasOwn(statuses, "colorModes")
			? recordValue(statuses.colorModes)
			: recordValue(recordValue(record.extensionStatuses).colorModes);
		record.components = overlayKnown(record.components, {
			footer: {
				styles: {
					starship: { extensionStatuses: { colorModes: { ...colorModes, [key]: colorMode } } },
				},
			},
		});
	});
}

/** Hidden placement edits remain sparse and never snapshot another owner's preferences. */
export function saveHiddenExtensionStatusDefaultPlacement(
	placement: HiddenExtensionStatusPlacement,
	path = configPath,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		record.components = overlayKnown(record.components, {
			extensionStatuses: { hidden: { defaultPlacement: placement } },
		});
	});
}

export function saveHiddenExtensionStatusPlacement(
	key: string,
	placement: HiddenExtensionStatusPlacement | undefined,
	path = configPath,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		if (placement === undefined) {
			const owner = recordValue(recordValue(record.components).extensionStatuses);
			delete recordValue(recordValue(owner.hidden).placements)[key];
		} else {
			record.components = overlayKnown(record.components, {
				extensionStatuses: { hidden: { placements: { [key]: placement } } },
			});
		}
	});
}

/** Original is Hidden's default; choosing it removes only this color override. */
export function saveHiddenExtensionStatusColorMode(
	key: string,
	colorMode: ExtensionStatusColorMode,
	path = configPath,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		if (colorMode === "original") {
			const owner = recordValue(recordValue(record.components).extensionStatuses);
			delete recordValue(recordValue(owner.hidden).colorModes)[key];
		} else {
			record.components = overlayKnown(record.components, {
				extensionStatuses: { hidden: { colorModes: { [key]: colorMode } } },
			});
		}
	});
}

export function saveExtensionStatusDefaultVisibility(
	visibility: ExtensionStatusVisibility,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["extensionStatuses"],
		(components) => {
			components.extensionStatuses.defaultVisibility = visibility;
		},
		path,
	);
}

/** Undefined resumes the independent default, without changing Starship presentation. */
export function saveExtensionStatusVisibility(
	key: string,
	visibility: ExtensionStatusVisibility | undefined,
	path = configPath,
): PolishedTuiConfig {
	return saveComponentsMutation(
		["extensionStatuses"],
		(components) => {
			if (visibility === undefined) delete components.extensionStatuses.visibility[key];
			else
				Object.defineProperty(components.extensionStatuses.visibility, key, {
					value: visibility,
					enumerable: true,
					configurable: true,
					writable: true,
				});
		},
		path,
		(record) => {
			// overlayKnown preserves unknown leaves; explicitly remove a reset override.
			if (visibility === undefined) {
				const owner = recordValue(recordValue(record.components).extensionStatuses);
				delete recordValue(owner.visibility)[key];
			}
		},
	);
}

export type ExtensionStatusChoice = "default" | ExtensionStatusPlacement;

/** Save one menu choice in a single atomic write, without snapshotting other components. */
export function saveExtensionStatusDefaultChoice(
	placement: ExtensionStatusPlacement,
	style: FooterStyle,
	path = configPath,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		record.components = overlayKnown(record.components, {
			extensionStatuses: { defaultVisibility: placement === "off" ? "hide" : "show" },
		});
		if (placement === "off") return;
		if (style === "hidden") {
			record.components = overlayKnown(record.components, {
				extensionStatuses: { hidden: { defaultPlacement: placement } },
			});
		} else {
			// Native retains Starship positioning as a dormant preference; Pi owns its layout.
			record.components = overlayKnown(record.components, {
				footer: { styles: { starship: { extensionStatuses: { defaultPlacement: placement } } } },
			});
		}
	});
}

/**
 * Default removes both visibility and current-mode placement, shadowing legacy Starship maps.
 * Off removes the current-mode placement as well: a hidden key never renders, so a stale
 * positive placement would only mask the choice later. Every other mode keeps its own
 * saved placement, so one mode's choice never rewrites another mode's preferences.
 */
export function saveExtensionStatusChoice(
	key: string,
	choice: ExtensionStatusChoice,
	style: FooterStyle,
	path = configPath,
): PolishedTuiConfig {
	return mutateConfig(path, (record) => {
		const components = recordValue(record.components);
		const owner = recordValue(components.extensionStatuses);
		const hidden = recordValue(owner.hidden);
		const starship = recordValue(recordValue(recordValue(components.footer).styles).starship);
		const canonicalStatuses = recordValue(starship.extensionStatuses);
		const removeHiddenPlacement = () => {
			delete recordValue(hidden.placements)[key];
		};
		const removeStarshipPlacement = () => {
			// An empty canonical map must remain to prevent top-level legacy fallback.
			const placements = {
				...recordValue(
					Object.hasOwn(canonicalStatuses, "placements")
						? canonicalStatuses.placements
						: recordValue(record.extensionStatuses).placements,
				),
			};
			delete placements[key];
			record.components = overlayKnown(record.components, {
				footer: { styles: { starship: { extensionStatuses: { placements: {} } } } },
			});
			const footer = recordValue(recordValue(record.components).footer);
			const savedStarship = recordValue(recordValue(footer.styles).starship);
			recordValue(savedStarship.extensionStatuses).placements = placements;
		};
		if (choice === "default") {
			delete recordValue(owner.visibility)[key];
			// Default resumes inheritance in the current mode; Native also drops the dormant
			// Starship map so a legacy top-level map cannot leak back in.
			if (style === "hidden") removeHiddenPlacement();
			else removeStarshipPlacement();
			return;
		}
		record.components = overlayKnown(record.components, {
			extensionStatuses: { visibility: { [key]: choice === "off" ? "hide" : "show" } },
		});
		if (choice === "off") {
			// Off clears only the current mode's placement. The per-key Hide already wins at
			// render time, so another mode's saved placement stays untouched.
			if (style === "hidden") removeHiddenPlacement();
			else if (style === "starship") removeStarshipPlacement();
			return;
		}
		if (style === "hidden") {
			record.components = overlayKnown(record.components, {
				extensionStatuses: { hidden: { placements: { [key]: choice } } },
			});
		} else {
			const placements = Object.hasOwn(canonicalStatuses, "placements")
				? recordValue(canonicalStatuses.placements)
				: recordValue(recordValue(record.extensionStatuses).placements);
			record.components = overlayKnown(record.components, {
				footer: {
					styles: {
						starship: { extensionStatuses: { placements: { ...placements, [key]: choice } } },
					},
				},
			});
		}
	});
}

/** Explicit all-owner migration; callers must obtain confirmation before invoking. */
export function migrateComponentSelections(path = configPath): PolishedTuiConfig {
	return saveComponentsMutation(
		[
			"editor",
			"userMessages",
			"thinkingSteps",
			"toolDisplay",
			"workingLine",
			"selectorBorders",
			"footer",
			"extensionStatuses",
		],
		() => {},
		path,
	);
}

/** Undefined deletes the local key: empty and whitespace strings are deliberate unstyled overrides. */
export function saveComponentColor<O extends ColorOwner>(
	owner: O,
	key: ComponentColorKey<O>,
	value: string | undefined,
	path = configPath,
): PolishedTuiConfig {
	if (!(componentColorKeys[owner] as readonly string[]).includes(key))
		throw new Error("Unknown component color role");
	if (value !== undefined && !isSupportedColorSpec(value))
		throw new Error("Unsupported color style");
	return saveComponentsMutation(
		[owner],
		() => {},
		path,
		(record) => {
			const component = recordValue(recordValue(record.components)[owner]);
			const colors = { ...recordValue(component.colors) };
			if (value === undefined) delete colors[key];
			else
				Object.defineProperty(colors, key, {
					value,
					enumerable: true,
					configurable: true,
					writable: true,
				});
			component.colors = colors;
		},
	);
}

/** One sparse publisher leaf; selection snapshots exclude the entire map. */
export function saveCustomValueColor(
	owner: "editor" | "footer",
	key: string,
	value: string | undefined,
	path = configPath,
): PolishedTuiConfig {
	if (customValueColor({ [key]: value ?? "" }, key) === undefined)
		throw new Error("Unsupported publisher key or color style");
	return saveComponentsMutation(
		[owner],
		() => {},
		path,
		(record) => {
			const component = recordValue(recordValue(record.components)[owner]);
			const colors = { ...recordValue(component.customValueColors) };
			if (value === undefined) delete colors[key];
			else
				Object.defineProperty(colors, key, {
					value,
					enumerable: true,
					configurable: true,
					writable: true,
				});
			component.customValueColors = colors;
		},
	);
}
