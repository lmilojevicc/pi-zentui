import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getSettingsListTheme } from "@earendil-works/pi-coding-agent";
import {
	type AutocompleteItem,
	Key,
	matchesKey,
	type SettingItem,
	SettingsList,
	type SettingsListTheme,
	truncateToWidth,
	visibleWidth,
} from "@earendil-works/pi-tui";
import { type ColorOwner, componentColor } from "./component-colors.ts";
import {
	type ComponentSettingsDeps,
	confirmComponentMigration,
	editComponentColors,
	editCustomValueColors,
	editTurnSummaryFormat,
} from "./component-settings.ts";
import {
	type AccentRailEditorStyleConfig,
	type ColorSource,
	type CompactFooterMaxLines,
	type CompletionMenuStyle,
	type ContextStyle,
	type EditorBorderColorMode,
	type EditorComponentConfig,
	type EditorStyle,
	isBorderedEditorStyle,
	isRailEditorStyle,
	OPENCODE_RAILS,
	type OpencodeRail,
	type PanelEditorStyle,
	type PanelEditorStylePatch,
	type ExtensionStatusChoice,
	type ExtensionStatusColorMode,
	type ExtensionStatusPlacement,
	type FooterComponentConfig,
	type FooterSegmentsConfig,
	type FooterStyle,
	type GitBranchConfig,
	type GitBranchMaxLength,
	type GitCommitConfig,
	type GitMetricsConfig,
	getExtensionStatusColorMode,
	getHiddenExtensionStatusColorMode,
	type IconMode,
	isExtensionStatusColorMode,
	isExtensionStatusPlacement,
	isSeparatorStyle,
	isValidWorkingLineIntervalMs,
	MAX_WORKING_LINE_INTERVAL_MS,
	MIN_WORKING_LINE_INTERVAL_MS,
	type MinimalistConfig,
	type MinimalistEditorSeparator,
	type MinimalistEditorStylePatch,
	type ModelLabelSource,
	type PathDisplayConfig,
	type PolishedCopyFriendlyEditorStyleConfig,
	type PolishedEditorStylePatch,
	type PolishedTuiConfig,
	type RailEditorStyle,
	type RailGlyphPatch,
	type RailMessageStyle,
	type SelectorBordersComponentConfig,
	type SeparatorStyle,
	type ThinkingStepsComponentConfig,
	THINKING_ICONS,
	THINKING_STEPS_MODES,
	type ThinkingIcon,
	type ThinkingStepsMode,
	type ToolDisplayComponentPatch,
	type UserMessageStyle,
	type UserMessagesComponentConfig,
	type UserMessagesComponentPatch,
	type WorkingLineComponentPatch,
	type WorkingLinePlacement,
	type WorkingLineSpinner,
	type WorkingLineTextAnimation,
} from "./config.ts";
import { prepareEditorTextForCustomUi } from "./editor-transfer.ts";
import { sanitizeExtensionStatusText } from "./extension-status.ts";
import {
	extensionStatusChoice,
	extensionStatusChoiceLabels,
	extensionStatusDefaultChoice,
} from "./extension-status-settings.ts";
import { isIconMode } from "./icons.ts";
import { editEditorTemplates, editMinimalistVariables } from "./minimalist-settings.ts";
import { panelEditorStyle } from "./editor-templates.ts";
import {
	componentPresets,
	getComponentPreset,
	matchingComponentPreset,
	type PresetId,
} from "./presets.ts";
import {
	chosenEditorRailGlyph,
	chosenMessageRailGlyph,
	RAIL_GLYPH_CHOICES,
	RAIL_GLYPH_INHERIT,
} from "./rail-glyph.ts";
import type { SessionLifecycle } from "./session-lifecycle.ts";
import { settingsKeys } from "./settings-keys.ts";
import { selectOwnedSetting } from "./settings-list-selection.ts";
import {
	renderEditorSettingsPreview,
	renderThinkingStepsSettingsPreview,
	renderUserMessageSettingsPreview,
	SETTINGS_PREVIEW_MAX_WIDTH,
} from "./settings-previews.ts";
import { EDITOR_BORDER_FALLBACK, renderStyleForSourceOrFallback, safeThemeFg } from "./style.ts";
import {
	formatThinkingStatus,
	thinkingModeLabels,
	thinkingStatusLabels,
} from "./thinking-status.ts";
import type { ToolDisplayStatus } from "./tool-display/controller.ts";
import { lookForKind, presetLook } from "./tool-display/presets.ts";
import {
	BASH_SYNTAX_MODES,
	RUNNING_ICONS,
	STATUS_ICON_SETS,
	BUILTIN_TOOL_NAMES,
	DEFAULT_TOOL_DISPLAY_CONFIG,
	DIFF_INDICATOR_MODES,
	DIFF_VIEW_MODES,
	looksForKind,
	TOOL_DISPLAY_PRESETS,
	TOOL_KINDS,
	type ToolDisplayConfig,
	type ToolKind,
	type ToolLook,
} from "./tool-display/types.ts";
import {
	buildWorkingLinePreviewFrames,
	normalizeWorkingLineMessages,
	remapWorkingLineTextTick,
	type WorkingLineFrames,
} from "./working-line.ts";

const colorSourceValues: ColorSource[] = ["theme", "terminal"];
const extensionStatusPlacementValues = ["Left", "Middle", "Right", "Off"];
const extensionStatusColorModeValues = ["Original", "Zentui"];
const contextStyleValues: ContextStyle[] = ["text", "gauge", "text+gauge"];
const separatorStyleValues: SeparatorStyle[] = ["pipe", "dot", "chevron", "none"];
const pathDisplayModeValues: PathDisplayConfig["mode"][] = ["basename", "repository", "full"];
const pathDepthValues = ["0", "1", "2", "3", "4", "5"];
const branchLengthPresetValues = ["full", "10", "20", "30", "40", "50"];
const iconModeValues: IconMode[] = ["auto", "nerd", "ascii"];
const modelLabelValues: ModelLabelSource[] = ["id", "name"];
/** Copy-friendly variants share a name; a switch below the style chooses between them. */
const editorStyleLabels: Record<EditorStyle, string> = {
	"opencode-filled": "OpenCode",
	opencode: "OpenCode Outline",
	"opencode-copy-friendly": "OpenCode Outline",
	slab: "Slab",
	flex: "Flex",
	chips: "Chips",
	"accent-rail": "Accent Rail",
	"double-rail": "Double rail",
	minimalist: "Minimalist",
};
const editorStyleValues = [...new Set(Object.values(editorStyleLabels))];
const userMessageStyleLabels: Record<UserMessageStyle, string> = {
	"opencode-filled": "OpenCode",
	framed: "OpenCode Outline",
	"framed-copy-friendly": "OpenCode Outline",
	slab: "Slab",
	folder: "Folder",
	hatched: "Hatched header",
	messenger: "Messenger",
	compact: "Compact",
	labeled: "Labeled",
};
const userMessageStyleValues = [...new Set(Object.values(userMessageStyleLabels))];
const opencodeRailLabels: Record<OpencodeRail, string> = { thin: "Thin ┃", solid: "Solid ▐" };
const opencodeRailValues = Object.values(opencodeRailLabels);
const footerStyleLabels: Record<FooterStyle, string> = {
	native: "Native",
	starship: "Starship",
	hidden: "Hidden",
};
const footerStyleValues = Object.values(footerStyleLabels);
const completionMenuValues: CompletionMenuStyle[] = ["palette", "native"];
const accentRailSurfaceValues = ["filled", "transparent"];
const railGlyphValues = [RAIL_GLYPH_INHERIT, ...RAIL_GLYPH_CHOICES];
const minimalistPathDisplayValues = ["compact", "project", "full"];
const minimalistContextFormatValues = ["percent", "percent-total"];
const minimalistSeparatorValues: MinimalistEditorSeparator[] = ["dash", "dot"];
const editorBorderColorModeValues: EditorBorderColorMode[] = ["static", "adaptive"];
const compactFooterMaxLineValues = ["1", "2", "3", "unlimited"];
const featureStateValues: FeatureState[] = ["enabled", "disabled"];
const workingLineSpinnerLabels: Record<WorkingLineSpinner, string> = {
	braille: "Braille Orbit",
	"star-bloom": "Star Bloom",
	pinwheel: "ASCII Pinwheel",
	"claude-inspired": "Claude-inspired",
	pulse: "Pulse",
};
const workingLineSpinnerValues = Object.values(workingLineSpinnerLabels);
const workingLineSpinnerSpeedPresets = [
	{ label: "Fast 60 ms", intervalMs: 60 },
	{ label: "Normal 100 ms", intervalMs: 100 },
	{ label: "Slow 160 ms", intervalMs: 160 },
] as const;
const workingLineTextSpeedPresets = [
	{ label: "Fast 40 ms", intervalMs: 40 },
	{ label: "Normal 60 ms", intervalMs: 60 },
	{ label: "Slow 100 ms", intervalMs: 100 },
] as const;
const speedValues = (presets: readonly { label: string }[]) => [
	...presets.map(({ label }) => label),
	"Custom…",
];
const workingLinePlacementLabels: Record<WorkingLinePlacement, string> = {
	above: "Above",
	border: "Border",
};
const workingLinePlacementValues = Object.values(workingLinePlacementLabels);
const workingLineTextAnimationValues: WorkingLineTextAnimation[] = ["classic", "kitt", "disabled"];
const thinkingIconLabels: Record<ThinkingIcon, string> = {
	none: "None",
	star: "✻",
	dot: "•",
	edge: "None, left edge",
};

const settingsSections = [
	"appearance",
	"editor",
	"userMessages",
	"thinkingSteps",
	"workingLine",
	"toolDisplay",
	"footer",
	"extensions",
] as const;
const skinSections: readonly TopLevelSection[] = ["editor", "userMessages", "footer"];
const footerPages = ["segments", "git"] as const;
type FooterPage = (typeof footerPages)[number];
type TopLevelSection = (typeof settingsSections)[number];
type FeatureState = "enabled" | "disabled";
type SettingsSection = TopLevelSection | FooterPage;

function isFooterPage(section: string): section is FooterPage {
	return footerPages.some((page) => page === section);
}
function topLevelSection(section: SettingsSection): TopLevelSection {
	return isFooterPage(section) ? "footer" : section;
}
function footerPageSettingId(page: FooterPage): string {
	return `footerPage:${page}`;
}
type FooterSegmentSettingId = keyof FooterSegmentsConfig;
type EditorPatch = Partial<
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
	/** null removes the rail override and resumes the style's own rail. */
	rail?: string | null;
	/** null removes the rail override and resumes the style's own rail. */
	asciiRail?: string | null;
	railGlyphs?: RailGlyphPatch<RailEditorStyle>;
};
type UserMessagesPatch = UserMessagesComponentPatch;
type FooterPatch = Partial<
	Pick<FooterComponentConfig, "style" | "colorSource" | "modelLabel" | "codexQuota">
>;
type ApplyResult = { applied: boolean; reason?: string };
type SettingsOutcome =
	| "close"
	| "migrate"
	| `edit-colors:${ColorOwner}`
	| `edit-custom-value-colors:${"editor" | "footer"}`
	| "edit-editor-templates"
	| "edit-minimalist-variables"
	| "edit-working-line-messages"
	| "edit-turn-summary-format"
	| "edit-working-line-spinner-speed"
	| "edit-working-line-text-speed";

type ThinkingControllerState = Readonly<{
	available: boolean;
	rendererAvailable?: boolean;
	toggleAvailable?: boolean;
	togglePoisoned?: boolean;
	active: boolean;
	activeMode?: ThinkingStepsMode;
	startup: Readonly<ThinkingStepsComponentConfig>;
	displaced: boolean;
	restartRequired: boolean;
	reason?: string;
}>;

type ThinkingStepsSettingsCapability =
	| Readonly<{ available: boolean }>
	| Readonly<{ readonly state: ThinkingControllerState }>;

function experimentalThinkingCapability(
	capability: ThinkingStepsSettingsCapability,
): ThinkingControllerState {
	return "state" in capability
		? capability.state
		: {
				available: capability.available,
				active: false,
				startup: { enabled: false, mode: "steps", icon: "none" },
				displaced: false,
				restartRequired: false,
			};
}

type SettingsCommandDeps = Omit<ComponentSettingsDeps, "getConfig"> & {
	skinOnly?: boolean;
	/** Persistence/reconciliation is integration-owned; the panel never mutates a renderer. */
	setToolDisplayComponent?: (
		patch: ToolDisplayComponentPatch,
		ctx: ExtensionContext,
	) => ApplyResult;
	getToolDisplayStatus?: () => ToolDisplayStatus;
	sessionLifecycle: SessionLifecycle;
	getConfig: () => PolishedTuiConfig;
	applyPreset: (
		id: PresetId,
		ctx: ExtensionContext,
		options?: { deferEditor?: boolean },
	) => ApplyResult;
	reconcilePresetEditor: (ctx: ExtensionContext) => ApplyResult;
	setEditorComponent: (
		patch: EditorPatch,
		ctx: ExtensionContext,
		options?: { deferEditor?: boolean },
	) => ApplyResult;
	setPolished: (patch: PolishedEditorStylePatch, ctx: ExtensionContext) => void;
	setPolishedCopyFriendly: (
		patch: Partial<PolishedCopyFriendlyEditorStyleConfig>,
		ctx: ExtensionContext,
	) => void;
	setPanelEditor: (
		style: PanelEditorStyle,
		patch: PanelEditorStylePatch,
		ctx: ExtensionContext,
	) => void;
	setAccentRail: (patch: Partial<AccentRailEditorStyleConfig>, ctx: ExtensionContext) => void;
	setMinimalist: (patch: MinimalistEditorStylePatch, ctx: ExtensionContext) => void;
	setUserMessagesComponent: (patch: UserMessagesPatch, ctx: ExtensionContext) => void;
	thinkingStepsCapability: ThinkingStepsSettingsCapability;
	setThinkingStepsComponent: (
		patch: Partial<ThinkingStepsComponentConfig>,
		ctx: ExtensionContext,
	) => ApplyResult;
	setWorkingLineComponent: (patch: WorkingLineComponentPatch, ctx: ExtensionContext) => ApplyResult;
	setSelectorBordersComponent: (
		patch: Partial<Omit<SelectorBordersComponentConfig, "colors">>,
		ctx: ExtensionContext,
	) => void;
	setFooterComponent: (patch: FooterPatch, ctx: ExtensionContext) => void;
	setFooterSegments: (patch: Partial<FooterSegmentsConfig>, ctx: ExtensionContext) => void;
	setFooterFormat: (value: string, ctx: ExtensionContext) => void;
	setResponsiveFooter: (
		patch: Partial<Pick<PolishedTuiConfig, "responsiveFooter" | "compactFooterMaxLines">>,
		ctx: ExtensionContext,
	) => void;
	setIconMode: (mode: IconMode) => void;
	setContextStyle: (style: ContextStyle) => void;
	setSeparator: (separator: SeparatorStyle) => void;
	setPathDisplay: (patch: Partial<PathDisplayConfig>) => void;
	setGitBranch: (patch: Partial<GitBranchConfig>) => void;
	setGitCommit: (
		patch: Partial<Pick<GitCommitConfig, "onlyDetached" | "showTag">>,
		ctx: ExtensionContext,
	) => void;
	setGitMetrics: (patch: Partial<GitMetricsConfig>, ctx: ExtensionContext) => void;
	getActiveExtensionStatuses: () => ReadonlyMap<string, string>;
	setExtensionStatusDefaultChoice: (placement: ExtensionStatusPlacement) => void;
	setExtensionStatusChoice: (key: string, choice: ExtensionStatusChoice) => void;
	setHiddenExtensionStatusColorMode: (key: string, colorMode: ExtensionStatusColorMode) => void;
	setExtensionStatusColorMode: (key: string, colorMode: ExtensionStatusColorMode) => void;
	requestRender: () => void;
	settingsListTheme?: SettingsListTheme;
};

const sectionLabels: Record<SettingsSection, string> = {
	appearance: "Appearance",
	editor: "Editor",
	userMessages: "User messages",
	thinkingSteps: "Thinking",
	workingLine: "Working line",
	toolDisplay: "Tool display",
	footer: "Footer",
	segments: "Segments",
	git: "Git",
	extensions: "Extension statuses",
};

const footerSegmentSettingLabels: Record<FooterSegmentSettingId, string> = {
	cwd: "Current directory",
	sessionName: "Session name",
	gitBranch: "Git branch",
	gitStatus: "Git status",
	gitCounts: "Git counts",
	sessionDuration: "Session duration",
	username: "Username@host",
	time: "Current time",
	os: "OS icon",
	runtime: "Runtime",
	modelInfo: "Model info",
	context: "Context usage",
	tokens: "Token counts",
	cost: "Session cost",
	packageVersion: "Package version",
	gitCommit: "Git commit",
	gitMetrics: "Git line metrics",
};

const footerSegmentSettingDescriptions: Record<FooterSegmentSettingId, string> = {
	cwd: "Show or hide the current working directory segment on the left.",
	sessionName: "Show or hide the current Pi session name on the left.",
	gitBranch: "Show or hide the git branch name on the left.",
	gitStatus: "Show or hide git status icons and ahead/behind markers.",
	gitCounts: "Show numeric ahead/behind and stash counts.",
	sessionDuration: "Show session running time on the left.",
	username: "Show user@hostname on the left.",
	time: "Show the current time (HH:MM) on the right.",
	os: "Show an operating-system icon on the left.",
	runtime: "Show or hide the detected runtime/language segment.",
	modelInfo: "Show the selected model and non-duplicate provider.",
	context: "Show or hide context usage on the right.",
	tokens: "Show or hide input/output token counts on the right.",
	cost: "Show or hide session cost on the right.",
	packageVersion: "Show the project manifest version.",
	gitCommit: "Show the current commit hash and optional exact-match tag.",
	gitMetrics: "Show aggregate added/deleted line counts.",
};

function footerSegmentDescription(key: FooterSegmentSettingId): string {
	if (key === "gitCounts")
		return "Show numeric ahead/behind and stash counts in built-in segments and template git-status variables.";
	return `Built-in layout: ${footerSegmentSettingDescriptions[key]} Explicit wide format and compactFormat templates choose their own segments, independent of these toggles.`;
}

const sectionRoutes: Record<string, SettingsSection> = {
	appearance: "appearance",
	editor: "editor",
	messages: "userMessages",
	"user-messages": "userMessages",
	thinking: "thinkingSteps",
	"thinking-steps": "thinkingSteps",
	"working-line": "workingLine",
	"tool-display": "toolDisplay",
	footer: "footer",
	statusline: "footer",
	status: "footer",
	"status-line": "footer",
	segments: "segments",
	git: "git",
	extensions: "extensions",
};

const directCommandSuggestions = [
	...Object.keys(sectionRoutes),
	"migrate",
	...componentPresets.map(({ id }) => `preset ${id}`),
	"editor enable",
	"editor disable",
	"editor toggle",
	"messages enable",
	"messages disable",
	"messages toggle",
	"statusline enable",
	"statusline disable",
	"statusline toggle",
	"viewport-indicators enable",
	"viewport-indicators disable",
	"viewport-indicators toggle",
	"format clear",
	"format $cwd on $git_branch $fill $context",
];

const thirdPartyStatusSettingPrefix = "thirdPartyStatus:";
const footerSegmentSettingPrefix = "footerSegment:";
type ThirdPartyStatusSettingKind = "placement" | "colorMode";

function featureValue(enabled: boolean): FeatureState {
	return enabled ? "enabled" : "disabled";
}
function editorStyleLabel(style: EditorStyle): string {
	return editorStyleLabels[style];
}
function editorStyleId(label: string): EditorStyle | undefined {
	return (Object.entries(editorStyleLabels) as Array<[EditorStyle, string]>).find(
		([, value]) => value === label,
	)?.[0];
}
function opencodeRailId(label: string): OpencodeRail | undefined {
	return OPENCODE_RAILS.find((rail) => opencodeRailLabels[rail] === label);
}
function footerStyleLabel(style: FooterStyle): string {
	return footerStyleLabels[style];
}
function footerStyleId(label: string): FooterStyle | undefined {
	return (Object.entries(footerStyleLabels) as Array<[FooterStyle, string]>).find(
		([, value]) => value === label,
	)?.[0];
}
function userMessageStyleLabel(style: UserMessageStyle): string {
	return userMessageStyleLabels[style];
}
function userMessageStyleId(label: string): UserMessageStyle | undefined {
	return (Object.entries(userMessageStyleLabels) as Array<[UserMessageStyle, string]>).find(
		([, value]) => value === label,
	)?.[0];
}
function thinkingStepsModeId(label: string): ThinkingStepsMode | undefined {
	return THINKING_STEPS_MODES.find((mode) => thinkingModeLabels[mode] === label);
}
function workingLineSpinnerId(label: string): WorkingLineSpinner | undefined {
	return (Object.entries(workingLineSpinnerLabels) as Array<[WorkingLineSpinner, string]>).find(
		([, value]) => value === label,
	)?.[0];
}
function workingLineSpeedLabel(
	intervalMs: number,
	presets: readonly { label: string; intervalMs: number }[],
): string {
	return (
		presets.find((preset) => preset.intervalMs === intervalMs)?.label ?? `Custom ${intervalMs} ms`
	);
}
function isFeatureState(value: string): value is FeatureState {
	return value === "enabled" || value === "disabled";
}
function isColorSource(value: string): value is ColorSource {
	return value === "theme" || value === "terminal";
}
function parseAction(words: string[]): "enable" | "disable" | "toggle" | undefined {
	if (words.includes("toggle")) return "toggle";
	if (words.some((word) => ["enable", "enabled", "on"].includes(word))) return "enable";
	if (words.some((word) => ["disable", "disabled", "off"].includes(word))) return "disable";
	return undefined;
}
function actionValue(action: "enable" | "disable" | "toggle", current: boolean): boolean {
	return action === "toggle" ? !current : action === "enable";
}
function normalizedWords(args: string): string[] {
	return args.trim().toLowerCase().replaceAll(/[_-]+/g, " ").split(/\s+/g).filter(Boolean);
}

type DirectOperation = {
	kind: "editor" | "messages" | "footer" | "viewport";
	enabled: boolean;
};

function parseDirectOperation(
	args: string,
	config: PolishedTuiConfig,
): DirectOperation | undefined {
	const words = normalizedWords(args);
	const action = parseAction(words);
	if (!action) return undefined;
	const actionWords = new Set(["enable", "enabled", "on", "disable", "disabled", "off", "toggle"]);
	const target = words.filter((word) => !actionWords.has(word)).join(" ");
	if (target === "viewportindicators" || target === "viewport indicators") {
		return {
			kind: "viewport",
			enabled: actionValue(action, config.components.editor.viewportIndicators),
		};
	}
	if (target === "messages" || target === "user messages") {
		return {
			kind: "messages",
			enabled: actionValue(action, config.components.userMessages.enabled),
		};
	}
	if (target === "editor") {
		return {
			kind: "editor",
			enabled: actionValue(action, config.components.editor.enabled),
		};
	}
	if (["footer", "statusline", "status", "status line"].includes(target)) {
		return {
			kind: "footer",
			enabled: actionValue(action, config.components.footer.style === "starship"),
		};
	}
	return undefined;
}

function parseFormatCommand(args: string): { value: string | undefined } | undefined {
	const trimmed = args.trim();
	if (!trimmed.toLowerCase().startsWith("format")) return undefined;
	const rest = trimmed.slice("format".length).trim();
	if (!rest || rest.toLowerCase() === "clear") return { value: undefined };
	return {
		value:
			rest.startsWith('"') && rest.endsWith('"') && rest.length >= 2 ? rest.slice(1, -1) : rest,
	};
}

function directSection(args: string): SettingsSection | undefined {
	return sectionRoutes[args.trim().toLowerCase().replaceAll(/[_ ]+/g, "-")];
}

function argumentCompletions(prefix: string, skinOnly = false): AutocompleteItem[] | null {
	const normalized = prefix.trimStart().toLowerCase();
	const suggestions = skinOnly
		? directCommandSuggestions.filter((value) => {
				const section = directSection(value);
				return section
					? skinSections.includes(topLevelSection(section))
					: /^(editor|messages|statusline|viewport-indicators|format|preset) /.test(value);
			})
		: directCommandSuggestions;
	const matches = suggestions
		.map((value) => ({
			value,
			label: isFooterPage(value)
				? `${value} — ${skinOnly ? "Statusline" : "Footer"} > ${sectionLabels[value]}`
				: value,
		}))
		.filter((item) => item.value.startsWith(normalized));
	return matches.length ? matches : null;
}

const presetIds = componentPresets.map(({ id }) => id).join("|");

function usageText(): string {
	return `Usage: /zentui [editor|messages|statusline|viewport-indicators] [enable|disable|toggle], /zentui [appearance|editor|user-messages|thinking|working-line|tool-display|footer|segments|git|extensions], /zentui preset <${presetIds}>, or /zentui format <template>`;
}

function buildAppearanceItems(config: PolishedTuiConfig): SettingItem[] {
	const component = config.components.selectorBorders;
	return [
		{
			id: "preset",
			label: "Preset",
			description:
				"Apply Editor, Footer, and User messages together once. Preserves colors and other settings; editor installation waits until this panel closes. Custom means no matching combination.",
			currentValue: matchingComponentPreset(config)?.label ?? "Custom",
			values: componentPresets.map(({ label }) => label),
		},
		{
			id: "selectorBordersEnabled",
			label: "Selector borders",
			description: "Disable to leave selector borders native or predecessor-controlled.",
			currentValue: featureValue(component.enabled),
			values: featureStateValues,
		},
		{
			id: "selectorBordersStyle",
			label: "Selector border style",
			description: "Zentui is the only selector-border treatment. Informational, not a choice.",
			currentValue: component.style,
		},
		{
			id: "selectorBordersColorSource",
			label: "Selector border colors",
			description: "Use Pi theme colors or terminal palette styles.",
			currentValue: component.colorSource,
			values: colorSourceValues,
		},
		{
			id: "iconMode",
			label: "Icon mode",
			description:
				"Auto uses conservative signals: TERM_PROGRAM=iTerm.app|WezTerm|ghostty (case-insensitive), nonempty KITTY_WINDOW_ID or ALACRITTY_SOCKET, and exact ZENTUI_NERD_FONTS=1|0; otherwise ASCII. Environment heuristics cannot detect whether a Nerd Font is installed/configured.",
			currentValue: config.icons.mode,
			values: iconModeValues,
		},
	];
}

const codexQuotaDescription =
	"Remaining ChatGPT account quota for active openai-codex (authenticated background refresh roughly every minute) or official openai sign-in (passive, from response headers; no extra requests). Custom templates require $codex_quota; the toggle always gates access.";

/** The style's own rail icon, for the styles that draw one. */
function editorRailStyle(style: EditorStyle): RailEditorStyle | undefined {
	return style === "opencode" || isRailEditorStyle(style) ? style : undefined;
}

function messageRailStyle(style: UserMessageStyle): RailMessageStyle | undefined {
	return style === "framed" || style === "hatched" || style === "compact" ? style : undefined;
}

function railGlyphItem(id: string, glyph: string | undefined): SettingItem {
	return {
		id,
		label: "Rail icon",
		description: "The line beside the text. Each style keeps its own.",
		// Only an older Accent Rail icon can be blank, which hides the rail.
		currentValue: glyph?.trim() === "" ? "Blank" : (glyph ?? RAIL_GLYPH_INHERIT),
		values: railGlyphValues,
	};
}

/** Whether the style is in its copy-friendly form, or nothing for a style without one. */
function editorCopyFriendly({ style, styles }: EditorComponentConfig): boolean | undefined {
	if (style === "opencode-filled") return styles[style].copyFriendly;
	if (style === "opencode" || style === "opencode-copy-friendly")
		return style === "opencode-copy-friendly";
	return undefined;
}

function messagesCopyFriendly({ style, styles }: UserMessagesComponentConfig): boolean | undefined {
	if (style === "opencode-filled") return styles[style].copyFriendly;
	if (style === "framed" || style === "framed-copy-friendly")
		return style === "framed-copy-friendly";
	return undefined;
}

function copyFriendlyItems(
	owner: "editor" | "userMessages",
	copyFriendly: boolean | undefined,
): SettingItem[] {
	if (copyFriendly === undefined) return [];
	return [
		{
			id: `${owner}CopyFriendly`,
			label: "Copy-friendly",
			description: "Leaves out the rail, so selecting text with the mouse copies nothing else.",
			currentValue: featureValue(copyFriendly),
			values: featureStateValues,
		},
	];
}

function opencodeRailItem(owner: "editor" | "userMessages", rail: OpencodeRail): SettingItem {
	return {
		id: `${owner}OpencodeRail`,
		label: "Rail",
		description:
			"Thin is OpenCode's own rail. Solid is thicker and touches the panel, which some terminal fonts draw more cleanly.",
		currentValue: opencodeRailLabels[rail],
		values: opencodeRailValues,
	};
}

/** The rail choice of a style that draws one. */
function editorRailItems(config: PolishedTuiConfig): SettingItem[] {
	const editor = config.components.editor;
	if (editor.style === "opencode-filled")
		return [opencodeRailItem("editor", editor.styles[editor.style].rail)];
	const style = editorRailStyle(editor.style);
	return style ? [railGlyphItem("editorRailGlyph", chosenEditorRailGlyph(config, style))] : [];
}

function buildEditorItems(config: PolishedTuiConfig): SettingItem[] {
	const editor = config.components.editor;
	return [
		{
			id: "editorEnabled",
			label: "Editor",
			description:
				"Disable to leave the editor native or predecessor-controlled; saved preferences are retained.",
			currentValue: featureValue(editor.enabled),
			values: featureStateValues,
		},
		{
			id: "editorStyle",
			label: "Editor style",
			description:
				"OpenCode is a filled panel; OpenCode Outline draws lines instead. Slab puts the details in a strip, Flex beside a short draft, Chips on small labels. Accent Rail, Double rail and Minimalist are the compact ones.",
			currentValue: editorStyleLabel(editor.style),
			values: editorStyleValues,
		},
		...copyFriendlyItems("editor", editorCopyFriendly(editor)),
		...editorRailItems(config),
		...(editor.style === "accent-rail" ? buildAccentRailEditorStyleItems(config) : []),
		{
			id: "editorColorSource",
			label: "Editor colors",
			description: "Use Pi theme colors or terminal palette styles.",
			currentValue: editor.colorSource,
			values: colorSourceValues,
		},
		{
			id: "editorCodexQuota",
			label: "Codex quota",
			description: codexQuotaDescription,
			currentValue: featureValue(editor.codexQuota),
			values: featureStateValues,
		},
		{
			id: "editorModelLabel",
			label: "Editor model label",
			description: "Show the model id or display name in the editor frame.",
			currentValue: editor.modelLabel,
			values: modelLabelValues,
		},
		{
			id: "editorBorderColorMode",
			label: "Editor border color",
			description:
				"Keep configured color, or adapt to thinking and shell state (theme callback or terminal palette).",
			currentValue: editor.borderColorMode,
			values: editorBorderColorModeValues,
		},
		{
			id: "editorViewportIndicators",
			label: "Editor viewport indicators",
			description: "Show Pi's native wrapped-row counts when editor content is clipped.",
			currentValue: featureValue(editor.viewportIndicators),
			values: featureStateValues,
		},
		{
			id: "editorLiveMarkdown",
			label: "Live Markdown",
			description:
				"Color headings, code, lists, bold and italic text and @files while you type, in every editor style. The text itself never changes.",
			currentValue: featureValue(editor.liveMarkdown),
			values: featureStateValues,
		},
	];
}

function buildPolishedEditorStyleItems(config: PolishedTuiConfig): SettingItem[] {
	const editor = config.components.editor;
	const style =
		editor.style === "opencode-copy-friendly"
			? editor.styles["opencode-copy-friendly"]
			: editor.styles.opencode;
	return [
		{
			id: "opencodeCompletionMenu",
			label: "Completion menu",
			description: "Use Pi's native list or Zentui's full-width palette.",
			currentValue: style.completionMenu,
			values: completionMenuValues,
		},
		{
			id: "edit-editor-templates",
			label: "Metadata templates",
			description:
				"Edit or reset six positions: three in the top border, three in the metadata row. The Working line takes the top left and middle while it runs there.",
			currentValue: "Edit…",
			values: ["Edit…"],
		},
	];
}

const panelTemplateHelp: Record<PanelEditorStyle, string> = {
	"opencode-filled":
		"Edit or reset six positions: three in the row below the draft, three in one above it that shows only when filled.",
	slab: "Edit or reset the three positions in the strip below the draft.",
	flex: "Edit or reset three positions. The right one sits beside a draft that fits on one line; the other two show once the strip opens below a longer one.",
	chips:
		"Edit or reset six positions: three below the draft, three above it that show only when filled. Each variable is a chip; a ( ) group is one chip.",
};

function buildPanelEditorStyleItems(style: PanelEditorStyle): SettingItem[] {
	return [
		{
			id: "edit-editor-templates",
			label: "Metadata templates",
			description: panelTemplateHelp[style],
			currentValue: "Edit…",
			values: ["Edit…"],
		},
	];
}

function buildAccentRailEditorStyleItems(config: PolishedTuiConfig): SettingItem[] {
	const accentRail = config.components.editor.styles["accent-rail"];
	return [
		{
			id: "accentRailSurface",
			label: "Editor background",
			description:
				"Filled adds the rail's background; transparent lets the terminal background show through. Native selection highlights are preserved.",
			currentValue: accentRail.transparent ? "transparent" : "filled",
			values: accentRailSurfaceValues,
		},
	];
}

function buildMinimalistEditorStyleItems(config: PolishedTuiConfig): SettingItem[] {
	const minimalist = config.components.editor.styles.minimalist;
	return [
		{
			id: "minimalistPathDisplay",
			label: "Path",
			description: "Show compact, project-relative, or full path.",
			currentValue: minimalist.pathDisplay,
			values: minimalistPathDisplayValues,
		},
		{
			id: "minimalistContextFormat",
			label: "Context text",
			description: "Show percent alone or with total context.",
			currentValue: minimalist.contextFormat,
			values: minimalistContextFormatValues,
		},
		{
			id: "minimalistContextGauge",
			label: "Context gauge",
			description: "Add a compact context gauge.",
			currentValue: featureValue(minimalist.contextGauge),
			values: featureStateValues,
		},
		{
			id: "minimalistShowSessionName",
			label: "Session name",
			description: "Show the explicit Pi session name.",
			currentValue: featureValue(minimalist.showSessionName),
			values: featureStateValues,
		},
		{
			id: "minimalistShowTimer",
			label: "Timer",
			description: "Show current or completed turn duration.",
			currentValue: featureValue(minimalist.showTimer),
			values: featureStateValues,
		},
		{
			id: "minimalistShowCost",
			label: "Cost",
			description: "Show session cost in the top border.",
			currentValue: featureValue(minimalist.showCost),
			values: featureStateValues,
		},
		{
			id: "minimalistShowCacheHit",
			label: "Cache hit rate",
			description: "Show the latest prompt cache hit rate.",
			currentValue: featureValue(minimalist.showCacheHit),
			values: featureStateValues,
		},
		{
			id: "minimalistShowGit",
			label: "Git",
			description: "Show branch and working-tree state.",
			currentValue: featureValue(minimalist.showGit),
			values: featureStateValues,
		},
		{
			id: "minimalistSeparator",
			label: "Separator",
			description: "Choose dash (–) or dot (·) between editor metadata items.",
			currentValue: minimalist.separator,
			values: minimalistSeparatorValues,
		},
		{
			id: "minimalistExtensionColorMode",
			label: "Custom value colors",
			description:
				"Original preserves safe publisher styling; Zentui uses the Editor's color source.",
			currentValue: minimalist.extensionColorMode === "zentui" ? "Zentui" : "Original",
			values: extensionStatusColorModeValues,
		},
		{
			id: "edit-editor-templates",
			label: "Metadata templates",
			description:
				"Edit or reset six border slots. Explicit templates override metadata visibility toggles, never quota consent or operational indicators.",
			currentValue: "Edit…",
			values: ["Edit…"],
		},
		{
			id: "edit-minimalist-variables",
			label: "Custom variable aliases",
			description:
				"Map template variables to extension publisher keys; edit JSON or reset aliases.",
			currentValue: "Edit…",
			values: ["Edit…"],
		},
	];
}

function buildUserMessagesItems(config: PolishedTuiConfig): SettingItem[] {
	const messages = config.components.userMessages;
	const railStyle = messageRailStyle(messages.style);
	return [
		{
			id: "userMessagesEnabled",
			label: "User messages",
			description:
				"Disable to leave previous messages native or predecessor-controlled; saved preferences are retained.",
			currentValue: featureValue(messages.enabled),
			values: featureStateValues,
		},
		{
			id: "userMessagesStyle",
			label: "Message style",
			description:
				"OpenCode, Slab and Folder are filled panels, Messenger is a bubble on the right. OpenCode Outline and Labeled draw lines; Hatched header and Compact have a rail.",
			currentValue: userMessageStyleLabel(messages.style),
			values: userMessageStyleValues,
		},
		...copyFriendlyItems("userMessages", messagesCopyFriendly(messages)),
		{
			id: "userMessagesColorSource",
			label: "Message colors",
			description: "Use Pi theme colors or terminal palette styles.",
			currentValue: messages.colorSource,
			values: colorSourceValues,
		},
		...(messages.style === "opencode-filled"
			? [opencodeRailItem("userMessages", messages.styles[messages.style].rail)]
			: messages.style === "slab"
				? [
						{
							id: "userMessagesSlabPadded",
							label: "Padding",
							description:
								"An empty row above and below the text, as in Pi's own messages, instead of half ones.",
							currentValue: featureValue(messages.styles.slab.padded),
							values: featureStateValues,
						},
					]
				: railStyle
					? [railGlyphItem("userMessagesRailGlyph", chosenMessageRailGlyph(config, railStyle))]
					: []),
	];
}
function buildThinkingStepsItems(
	config: PolishedTuiConfig,
	capability: ThinkingStepsSettingsCapability,
): SettingItem[] {
	const thinkingSteps = config.components.thinkingSteps;
	const controller = experimentalThinkingCapability(capability);
	const status = formatThinkingStatus(thinkingStatusLabels(thinkingSteps, controller));
	const enabledDescription = `${status} Turning it on needs a restart; styles and icons change live. Pi updates may break this private renderer, and then Pi's own thinking shows.`;
	return [
		{
			id: "thinkingStepsEnabled",
			label: "Enabled",
			description: enabledDescription,
			currentValue: featureValue(thinkingSteps.enabled),
			values: featureStateValues,
		},
		{
			id: "thinkingStepsMode",
			label: "Mode",
			description: `${status} Calm tail keeps a title and three rows. Steps lists the headings. Rail adds a rail with a moving light. Streaming shows Pi's last five rows. Finished thinking folds to one row; Pi's thinking key opens it.`,
			currentValue: thinkingModeLabels[thinkingSteps.mode],
			values: THINKING_STEPS_MODES.map((mode) => thinkingModeLabels[mode]),
		},
		{
			id: "thinkingStepsIcon",
			label: "Icon",
			description:
				"The mark before the title in Calm tail, Steps and Rail. None lines the text up with tool rows; left edge lines it up with the answer.",
			currentValue: thinkingIconLabels[thinkingSteps.icon],
			values: THINKING_ICONS.map((icon) => thinkingIconLabels[icon]),
		},
	];
}

function buildWorkingLineItems(config: PolishedTuiConfig): SettingItem[] {
	const workingLine = config.components.workingLine;
	const staticText = workingLine.textAnimation === "disabled";
	const staticNote = staticText ? " Inactive in Static mode; saved for animated modes." : "";
	return [
		{
			id: "workingLineEnabled",
			label: "Enabled",
			description: "Own and stylize Pi's complete working row.",
			currentValue: featureValue(workingLine.enabled),
			values: featureStateValues,
		},
		...(config.components.editor.enabled && isBorderedEditorStyle(config.components.editor.style)
			? [
					{
						id: "workingLinePlacement",
						label: "Placement",
						currentValue: workingLinePlacementLabels[workingLine.placement],
						values: workingLinePlacementValues,
					},
				]
			: []),
		{
			id: "workingLineTurnSummary",
			label: "Turn summary",
			description: workingLine.enabled
				? "Append `Turn took …` after each fully settled interaction."
				: "Append `Turn took …` after each fully settled interaction; inactive while Working line disabled.",
			currentValue: featureValue(workingLine.turnSummary),
			values: featureStateValues,
		},
		{
			id: "workingLineTurnSummaryFormat",
			label: "Turn summary format",
			description: "Edit/reset the template for new summaries only.",
			currentValue: "Edit / Reset…",
			values: ["Edit / Reset…"],
		},
		{
			id: "workingLineSpinner",
			label: "Spinner",
			description: "Choose the fixed-width spinner preset; glyph motion is always active.",
			currentValue: workingLineSpinnerLabels[workingLine.spinner],
			values: workingLineSpinnerValues,
		},
		{
			id: "workingLineSpinnerSpeed",
			label: "Spinner speed",
			description: `Set glyph cadence (${MIN_WORKING_LINE_INTERVAL_MS}–${MAX_WORKING_LINE_INTERVAL_MS} ms).`,
			currentValue: workingLineSpeedLabel(
				workingLine.spinnerIntervalMs,
				workingLineSpinnerSpeedPresets,
			),
			values: speedValues(workingLineSpinnerSpeedPresets),
		},
		{
			id: "workingLineAnimateSpinnerColor",
			label: "Animate spinner color",
			description: `Include spinner cells and separator in Classic/KITT color motion; glyph motion remains active.${staticNote}`,
			currentValue: featureValue(workingLine.animateSpinnerColor),
			values: featureStateValues,
		},
		{
			id: "workingLineTextAnimation",
			label: "Text animation",
			description:
				"Classic/KITT animate every segment, including Token rate; Static uses mid with optional Token rate override.",
			currentValue: workingLine.textAnimation,
			values: workingLineTextAnimationValues,
		},
		{
			id: "workingLineTextSpeed",
			label: "Text motion speed",
			description: `Set Classic/KITT color cadence (${MIN_WORKING_LINE_INTERVAL_MS}–${MAX_WORKING_LINE_INTERVAL_MS} ms).${staticNote}`,
			currentValue: workingLineSpeedLabel(workingLine.textIntervalMs, workingLineTextSpeedPresets),
			values: speedValues(workingLineTextSpeedPresets),
		},
		{
			id: "workingLineColorSource",
			label: "Color source",
			description: "Use Pi theme colors or independent terminal palette styles.",
			currentValue: workingLine.colorSource,
			values: colorSourceValues,
		},
		{
			id: "workingLineCustomMessages",
			label: "Custom messages",
			description:
				"Select from the editable list once per turn; off uses styled Working… without RNG.",
			currentValue: featureValue(workingLine.messages.custom),
			values: featureStateValues,
		},
		{
			id: "workingLineTool",
			label: "Tool",
			description: "Show the latest active tool.",
			currentValue: featureValue(workingLine.segments.tool),
			values: featureStateValues,
		},
		{
			id: "workingLineElapsed",
			label: "Elapsed",
			description: "Show whole-interaction elapsed time.",
			currentValue: featureValue(workingLine.segments.elapsed),
			values: featureStateValues,
		},
		{
			id: "workingLineThought",
			label: "Thinking time",
			description: "Show cumulative wall-clock thinking time and active updates.",
			currentValue: featureValue(workingLine.segments.thought),
			values: featureStateValues,
		},
		{
			id: "workingLineTokenRate",
			label: "Token rate",
			description:
				"Recent generated output per second; ~ marks an estimate. Hidden during tools, idle, compaction, or stale/unsupported output.",
			currentValue: featureValue(workingLine.segments.tokenRate ?? false),
			values: featureStateValues,
		},
		{
			id: "workingLineTokens",
			label: "Tokens",
			description:
				"Show whole-interaction tokens as ↑input ↓output; live output may be estimated until final usage reconciles.",
			currentValue: featureValue(workingLine.segments.tokens),
			values: featureStateValues,
		},
		{
			id: "workingLineMessageList",
			label: "Message list",
			description:
				"Edit one message per line; line order is preserved even while custom messages are off.",
			currentValue: "Edit…",
			values: ["Edit…"],
		},
	];
}

type ToolDisplayOptionKey = Exclude<
	keyof ToolDisplayConfig,
	"enabled" | "style" | "looks" | "registerToolOverrides" | "customToolOverrides"
>;
const bashSyntaxLabels = { semantic: "Semantic", pi: "Host" } as const;
const statusIconLabels = {
	material: "Material bold",
	omp: "OMP",
	codecompanion: "CodeCompanion",
	"gh-dash": "gh-dash",
	kimi: "Kimi Code",
	qwen: "Qwen Code",
} as const;
const runningIconLabels = { icon: "From the icon set", braille: "Braille animation" } as const;
const hasLook = (
	config: ToolDisplayConfig,
	kinds: readonly ToolKind[],
	...looks: readonly ToolLook[]
) => kinds.some((kind) => looks.includes(lookForKind(config, kind)));
const toolDisplayOptions: Array<{
	key: ToolDisplayOptionKey;
	label: string;
	description: string;
	values: readonly string[];
	/** Left out while nothing in the current setup uses it. */
	when?: (config: ToolDisplayConfig) => boolean;
	/** Fine-tuning that lives in zentui.json; listed only once it differs from its default. */
	fileOnly?: true;
}> = [
	{
		key: "bashSyntax",
		label: "Bash syntax",
		description:
			"Command colors: Semantic paints each kind of word in theme colors, Host uses Pi's own Bash highlighter.",
		values: BASH_SYNTAX_MODES.map((mode) => bashSyntaxLabels[mode]),
	},
	{
		key: "statusIcons",
		when: (config) => hasLook(config, TOOL_KINDS, "card", "tidy", "block"),
		label: "Status icons",
		description:
			"The marks for finished, failed and running calls in Cards, Blocks and Tidy. Kimi Code and Qwen Code use plain text; the others need a Nerd Font and otherwise show ✓, × and •.",
		values: STATUS_ICON_SETS.map((set) => statusIconLabels[set]),
	},
	{
		key: "runningIcon",
		when: (config) => hasLook(config, TOOL_KINDS, "card", "tidy", "block"),
		label: "Running icon",
		description:
			"What running calls show in Cards, Blocks and Tidy: the icon from the set above, or a moving braille one. Works with every icon set and needs no Nerd Font.",
		values: RUNNING_ICONS.map((icon) => runningIconLabels[icon]),
	},
	{
		key: "previewLines",
		when: (config) => hasLook(config, ["mcp", "other"], "card"),
		label: "Preview lines",
		description: "Collapsed output lines of MCP and other tools (1–80).",
		values: ["4", "8", "12", "16", "24", "32", "80"],
	},
	{
		key: "bashCommandPreviewLines",
		label: "Bash command preview",
		description:
			"Opt-in: collapsed command lines, each cut at the pane width. Zero (default) shows the full command.",
		values: ["0", "1", "2", "3", "5", "10"],
	},
	{
		key: "bashCollapsedLines",
		when: (config) =>
			hasLook(config, ["commands"], "card", "block") || hasLook(config, ["codemode"], "card"),
		label: "Bash collapsed lines",
		description: "Collapsed output lines of commands and scripts (0–80).",
		values: ["0", "5", "10", "15", "20", "30", "80"],
	},
	{
		key: "expandedPreviewMaxLines",
		fileOnly: true,
		label: "Expanded preview limit",
		description: "Expanded text lines (0–20000); zero uses the renderer safety cap.",
		values: ["0", "1000", "4000", "10000", "20000"],
	},
	{
		key: "diffViewMode",
		label: "Diff layout",
		description: "Auto selects by width; narrow panes remain clamped.",
		values: DIFF_VIEW_MODES,
	},
	{
		key: "diffIndicatorMode",
		fileOnly: true,
		label: "Diff indicators",
		description: "Bars, classic +/− markers, or none.",
		values: DIFF_INDICATOR_MODES,
	},
	{
		key: "diffSplitMinWidth",
		fileOnly: true,
		label: "Split minimum width",
		description: "Auto split threshold (70–240 columns).",
		values: ["70", "100", "120", "160", "200", "240"],
	},
	{
		key: "diffCollapsedLines",
		label: "Diff collapsed lines",
		description: "Collapsed visual rows (4–240).",
		values: ["4", "12", "24", "48", "120", "240"],
	},
	{
		key: "diffWordWrap",
		fileOnly: true,
		label: "Diff word wrap",
		description: "Wrap rather than clip long diff lines.",
		values: featureStateValues,
	},
];
const toolDisplayPresetLabels = {
	cards: "Cards",
	blocks: "Blocks",
	tidy: "Tidy",
} as const;
const toolLookLabels: Record<ToolLook, string> = {
	card: "Slim card",
	block: "Block",
	tidy: "Tidy",
	pi: "Leave to Pi",
};
const toolKindSettings: Record<ToolKind, { label: string; description: string }> = {
	commands: { label: "Commands look", description: "Bash commands and their output." },
	edits: { label: "Edits look", description: "Edits and writes. Every look shows the same diff." },
	reads: { label: "Reads look", description: "Read, grep, find and ls." },
	mcp: { label: "MCP look", description: "MCP tools." },
	codemode: { label: "Codemode look", description: "Scripts and the calls they make." },
	other: {
		label: "Other tools look",
		description:
			"Tools that have no look of their own, removed ones included. A tool that brings its own look keeps it.",
	},
};
const toolLookFromPreset = (look: ToolLook) => `Preset (${toolLookLabels[look]})`;
function buildToolDisplayItems(
	config: PolishedTuiConfig,
	status: ToolDisplayStatus,
	focusId?: string,
): SettingItem[] {
	const owner = config.components.toolDisplay;
	const statusText = !status.available
		? "Renderer API unavailable; native retained."
		: status.active
			? "Renderer available; active for eligible tools."
			: "Renderer available; native retained.";
	return [
		{
			id: "toolDisplayEnabled",
			label: "Enabled",
			description: `${statusText}${status.reason ? ` ${status.reason}` : ""} Saves only Zentui Tool display; other surfaces are unchanged. Reload to rebuild existing cards after ownership changes.`,
			currentValue: featureValue(owner.enabled),
			values: featureStateValues,
		},
		{
			id: "toolDisplayPreset",
			label: "Preset",
			description:
				"Cards is close to OMP, Blocks to OpenCode, Tidy to pi-tidy. Custom means a kind of tool has a look of its own.",
			currentValue: Object.keys(owner.looks).length
				? "Custom"
				: toolDisplayPresetLabels[owner.style],
			values: Object.values(toolDisplayPresetLabels),
		},
		...TOOL_KINDS.map((kind) => {
			const fromPreset = toolLookFromPreset(presetLook(owner.style, kind));
			const chosen = owner.looks[kind];
			return {
				id: `toolDisplayLook:${kind}`,
				label: toolKindSettings[kind].label,
				description: toolKindSettings[kind].description,
				currentValue: chosen ? toolLookLabels[chosen] : fromPreset,
				values: [fromPreset, ...looksForKind(kind).map((look) => toolLookLabels[look])],
			};
		}),
		...toolDisplayOptions.flatMap(({ key, label, description, values, when, fileOnly }) => {
			const value = owner[key];
			// The row being changed stays, even when its new value would hide it.
			if (
				`toolDisplayOption:${key}` !== focusId &&
				(when?.(owner) === false || (fileOnly && value === DEFAULT_TOOL_DISPLAY_CONFIG[key]))
			)
				return [];
			const currentValue =
				key === "bashSyntax"
					? bashSyntaxLabels[owner.bashSyntax]
					: key === "statusIcons"
						? statusIconLabels[owner.statusIcons]
						: key === "runningIcon"
							? runningIconLabels[owner.runningIcon]
							: typeof value === "boolean"
								? featureValue(value)
								: String(value);
			return [
				{
					id: `toolDisplayOption:${key}`,
					label,
					description,
					currentValue,
					values: values.includes(currentValue) ? [...values] : [currentValue, ...values],
				},
			];
		}),
		...BUILTIN_TOOL_NAMES.filter(
			(name) => !owner.registerToolOverrides[name] || focusId === `toolDisplayBuiltin:${name}`,
		).map((name) => ({
			id: `toolDisplayBuiltin:${name}`,
			label: `${name} renderer`,
			description: `Off leaves ${name} to Pi. How the tool runs never changes.`,
			currentValue: featureValue(owner.registerToolOverrides[name]),
			values: featureStateValues,
		})),
	];
}

function buildFooterItems(config: PolishedTuiConfig): SettingItem[] {
	const footer = config.components.footer;
	const items: SettingItem[] = [
		{
			id: "footerStyle",
			label: "Footer style",
			description:
				"Native leaves Pi or a predecessor unowned; Starship installs Zentui; Hidden keeps only allowed extension statuses.",
			currentValue: footerStyleLabel(footer.style),
			values: footerStyleValues,
		},
	];
	if (footer.style === "starship") {
		items.push(
			{
				id: "footerColorSource",
				label: "Footer colors",
				description: "Use Pi theme colors or terminal palette styles.",
				currentValue: footer.colorSource,
				values: colorSourceValues,
			},
			{
				id: "footerCodexQuota",
				label: "Codex quota",
				description: codexQuotaDescription,
				currentValue: featureValue(footer.codexQuota),
				values: featureStateValues,
			},
			{
				id: "footerModelLabel",
				label: "Footer model label",
				description:
					"Choose the label when built-in Model info or a template's $model is shown; this does not enable that segment.",
				currentValue: footer.modelLabel,
				values: modelLabelValues,
			},
		);
	}
	return items;
}
function buildStarshipFooterStyleItems(config: PolishedTuiConfig): SettingItem[] {
	const footer = config.components.footer.styles.starship;
	return [
		{
			id: "responsiveFooter",
			label: "Responsive footer",
			description:
				"Reflow the wide layout, then use compactFormat when it cannot fit. An explicit wide format and the compact template choose segments independently of segment toggles.",
			currentValue: featureValue(footer.responsive),
			values: featureStateValues,
		},
		{
			id: "compactFooterMaxLines",
			label: "Compact footer rows",
			description:
				"Maximum compactFormat template rows before cropping; does not change template segments.",
			currentValue: String(footer.compactMaxLines),
			values: compactFooterMaxLineValues,
		},
		{
			id: "contextStyle",
			label: "Context style",
			description: "Render context as text, gauge, or both.",
			currentValue: footer.contextStyle,
			values: contextStyleValues,
		},
		{
			id: "separator",
			label: "Separator",
			description:
				"Choose built-in/layout separators, including extension-status joins. Their width can affect when the layout switches to compact. Does not change $sep (fixed pipe) or literal template separators.",
			currentValue: footer.separator,
			values: separatorStyleValues,
		},
		{
			id: "pathDisplay",
			label: "Path display",
			description: "Show cwd as basename, repository-relative, or full path.",
			currentValue: footer.pathDisplay.mode,
			values: pathDisplayModeValues,
		},
		{
			id: "pathDepth",
			label: "Path depth",
			description: "Final component count for Full and Repository (0 = unlimited).",
			currentValue: String(footer.pathDisplay.depth),
			values: pathDepthValues,
		},
	];
}

const nonGitSegmentKeys: FooterSegmentSettingId[] = [
	"cwd",
	"sessionName",
	"runtime",
	"modelInfo",
	"context",
	"tokens",
	"cost",
	"sessionDuration",
	"username",
	"time",
	"os",
	"packageVersion",
];
function footerSegmentSettingId(key: FooterSegmentSettingId): string {
	return `${footerSegmentSettingPrefix}${key}`;
}
function isFooterSegmentSettingId(value: string): value is FooterSegmentSettingId {
	return value in footerSegmentSettingLabels;
}
function footerSegmentSettingFromId(id: string): FooterSegmentSettingId | undefined {
	if (!id.startsWith(footerSegmentSettingPrefix)) return undefined;
	const key = id.slice(footerSegmentSettingPrefix.length);
	return isFooterSegmentSettingId(key) ? key : undefined;
}
function buildSegmentsItems(config: PolishedTuiConfig): SettingItem[] {
	const segments = config.components.footer.styles.starship.segments;
	return nonGitSegmentKeys.map((key) => ({
		id: footerSegmentSettingId(key),
		label: footerSegmentSettingLabels[key],
		description: footerSegmentDescription(key),
		currentValue: featureValue(segments[key]),
		values: featureStateValues,
	}));
}
function branchLengthValues(maxLength: GitBranchMaxLength): string[] {
	const current = String(maxLength);
	return branchLengthPresetValues.includes(current as never)
		? [...branchLengthPresetValues]
		: [current, ...branchLengthPresetValues];
}
function buildGitItems(config: PolishedTuiConfig): SettingItem[] {
	const starship = config.components.footer.styles.starship;
	const segment = (key: FooterSegmentSettingId): SettingItem => ({
		id: footerSegmentSettingId(key),
		label: footerSegmentSettingLabels[key],
		description: footerSegmentDescription(key),
		currentValue: featureValue(starship.segments[key]),
		values: featureStateValues,
	});
	return [
		segment("gitBranch"),
		{
			id: "branchLength",
			label: "Branch length",
			description: "Full branch name or a visible-width limit.",
			currentValue: String(starship.gitBranch.maxLength),
			values: branchLengthValues(starship.gitBranch.maxLength),
		},
		segment("gitStatus"),
		segment("gitCounts"),
		segment("gitCommit"),
		{
			id: "gitCommitOnlyDetached",
			label: "Commit only on detached HEAD",
			description: "Only show commit when HEAD is detached.",
			currentValue: featureValue(starship.gitCommit.onlyDetached),
			values: featureStateValues,
		},
		{
			id: "gitCommitShowTag",
			label: "Show exact-match tag",
			description: "Append an exact-match tag.",
			currentValue: featureValue(starship.gitCommit.showTag),
			values: featureStateValues,
		},
		segment("gitMetrics"),
		{
			id: "gitMetricsOnlyNonzero",
			label: "Hide zero metrics",
			description: "Hide zero added/deleted values.",
			currentValue: featureValue(starship.gitMetrics.onlyNonzero),
			values: featureStateValues,
		},
		{
			id: "gitMetricsIgnoreSubmodules",
			label: "Ignore submodules",
			description: "Exclude submodule changes.",
			currentValue: featureValue(starship.gitMetrics.ignoreSubmodules),
			values: featureStateValues,
		},
	];
}
function thirdPartyStatusSettingId(key: string, kind: ThirdPartyStatusSettingKind): string {
	return `${thirdPartyStatusSettingPrefix}${kind}:${key}`;
}
function thirdPartyStatusSettingFromId(
	id: string,
): { kind: ThirdPartyStatusSettingKind; key: string } | undefined {
	if (!id.startsWith(thirdPartyStatusSettingPrefix)) return undefined;
	const [kind, ...key] = id.slice(thirdPartyStatusSettingPrefix.length).split(":");
	return kind === "placement" || kind === "colorMode" ? { kind, key: key.join(":") } : undefined;
}
function buildExtensionsItems(
	config: PolishedTuiConfig,
	active: ReadonlyMap<string, string>,
): SettingItem[] {
	const local = config.components.footer.styles.starship.extensionStatuses;
	const visibility = config.components.extensionStatuses;
	const hidden = config.components.footer.style === "hidden";
	const hiddenPlacement = visibility.hidden;
	const keys = [
		...new Set([
			...active.keys(),
			...Object.keys(visibility.visibility),
			...Object.keys(hiddenPlacement?.placements ?? {}),
			...Object.keys(hiddenPlacement?.colorModes ?? {}),
			...Object.keys(local.placements),
			...Object.keys(local.colorModes),
		]),
	].sort((a, b) => a.localeCompare(b));
	const nativeNote =
		"Native uses Pi's layout; positioning and color are saved for Starship, not applied to Native.";
	const placementNote = hidden
		? "Off hides statuses. Hidden places visible statuses."
		: config.components.footer.style === "native"
			? `Off hides statuses. ${nativeNote}`
			: "Off hides statuses. Starship positions visible statuses.";
	return [
		{
			id: "extensionStatusDefaultPlacement",
			label: "Default placement",
			description: hidden
				? "Off hides statuses by default; Hidden places visible statuses."
				: config.components.footer.style === "native"
					? `Off hides statuses by default. ${nativeNote}`
					: "Off hides statuses by default; Starship places visible statuses.",
			currentValue: extensionStatusChoiceLabels[extensionStatusDefaultChoice(config)],
			values: extensionStatusPlacementValues,
		},
		...(!keys.length
			? [{ id: "noThirdPartyStatuses", label: "No observed statuses", currentValue: "—" }]
			: []),
		...keys.flatMap((key) => {
			const sanitized = sanitizeExtensionStatusText(active.get(key) ?? "");
			return [
				{
					id: thirdPartyStatusSettingId(key, "placement"),
					label: `${key} placement`,
					description: `${placementNote}${sanitized ? ` Current status: ${sanitized}` : ""}`,
					currentValue: extensionStatusChoiceLabels[extensionStatusChoice(config, key)],
					values: extensionStatusPlacementValues,
				},
				{
					id: thirdPartyStatusSettingId(key, "colorMode"),
					label: `${key} color`,
					description: hidden
						? "Original keeps extension styling; Zentui uses the theme's muted color."
						: config.components.footer.style === "native"
							? `Original keeps extension styling in Starship; Zentui uses its palette. ${nativeNote}`
							: "Original keeps extension styling; Zentui uses Starship's palette.",
					currentValue: hidden
						? getHiddenExtensionStatusColorMode(visibility, key) === "zentui"
							? "Zentui"
							: "Original"
						: getExtensionStatusColorMode(config, key) === "zentui"
							? "Zentui"
							: "Original",
					values: extensionStatusColorModeValues,
				},
			];
		}),
	];
}

function buildSectionItems(
	section: SettingsSection,
	config: PolishedTuiConfig,
	active: ReadonlyMap<string, string>,
	thinkingStepsCapability: ThinkingStepsSettingsCapability,
	toolDisplayStatus: ToolDisplayStatus,
	focusId?: string,
): SettingItem[] {
	switch (section) {
		case "appearance":
			return buildAppearanceItems(config);
		case "editor": {
			const panel = panelEditorStyle(config.components.editor.style);
			return [
				...buildEditorItems(config),
				...(panel ? buildPanelEditorStyleItems(panel) : []),
				...(config.components.editor.style === "opencode" ||
				config.components.editor.style === "opencode-copy-friendly"
					? buildPolishedEditorStyleItems(config)
					: []),
				...(config.components.editor.style === "minimalist"
					? buildMinimalistEditorStyleItems(config)
					: []),
			];
		}
		case "userMessages":
			return buildUserMessagesItems(config);
		case "thinkingSteps":
			return buildThinkingStepsItems(config, thinkingStepsCapability);
		case "workingLine":
			return buildWorkingLineItems(config);
		case "toolDisplay":
			return buildToolDisplayItems(config, toolDisplayStatus, focusId);
		case "footer":
			return [
				...buildFooterItems(config),
				...(config.components.footer.style === "starship"
					? [
							...buildStarshipFooterStyleItems(config),
							...footerPages.map((page) => ({
								id: footerPageSettingId(page),
								label: sectionLabels[page],
								description: `Configure Starship Footer ${sectionLabels[page]}; other components are unchanged.`,
								currentValue: "->",
								values: ["->"],
							})),
						]
					: []),
			];
		case "segments":
			return buildSegmentsItems(config);
		case "git":
			return buildGitItems(config);
		case "extensions":
			return buildExtensionsItems(config, active);
	}
}

function nextSection(
	section: SettingsSection,
	sections: readonly TopLevelSection[] = settingsSections,
): SettingsSection {
	return (
		sections[(sections.indexOf(topLevelSection(section)) + 1) % sections.length] ??
		sections[0] ??
		"editor"
	);
}
function previousSection(
	section: SettingsSection,
	sections: readonly TopLevelSection[] = settingsSections,
): SettingsSection {
	return (
		sections[
			(sections.indexOf(topLevelSection(section)) - 1 + sections.length) % sections.length
		] ??
		sections[0] ??
		"editor"
	);
}
function formatSectionTabs(
	active: SettingsSection,
	theme: ExtensionContext["ui"]["theme"],
	width: number,
	sections: readonly TopLevelSection[] = settingsSections,
	skinOnly = false,
): string {
	const label = (section: SettingsSection) =>
		skinOnly && section === "footer" ? "Statusline" : sectionLabels[section];
	if (isFooterPage(active)) return `  ${theme.bold(`${label("footer")} > ${label(active)}`)}`;
	const rendered = sections.map((section) =>
		section === active ? theme.bold(label(section)) : safeThemeFg(theme, "muted", label(section)),
	);
	const full = `  ${rendered.join(safeThemeFg(theme, "muted", " / "))}`;
	if (visibleWidth(full) <= width) return full;
	return `  ${theme.bold(label(active))} (${sections.indexOf(topLevelSection(active)) + 1}/${sections.length})`;
}
function markDormantItems(
	items: SettingItem[],
	section: SettingsSection,
	config: PolishedTuiConfig,
): void {
	const editor = config.components.editor;
	const footer = config.components.footer;
	for (const item of items) {
		let reason = "";
		if (
			section === "toolDisplay" &&
			item.id !== "toolDisplayEnabled" &&
			!config.components.toolDisplay.enabled
		)
			reason = "Tool display disabled";
		if (section === "editor" && item.id !== "editorEnabled" && !editor.enabled)
			reason = "Editor disabled";
		else if (
			section === "editor" &&
			isRailEditorStyle(editor.style) &&
			["editorModelLabel", "editorBorderColorMode"].includes(item.id)
		)
			reason = `other editor styles; ${editorStyleLabel(editor.style)} has no model label or enclosing border`;
		else if (
			item.id === "editorBorderColorMode" &&
			panelEditorStyle(editor.style) &&
			(editor.style !== "opencode-filled" || editor.styles["opencode-filled"].copyFriendly)
		)
			reason = "styles that draw a border";
		else if (
			(item.id === "editorOpencodeRail" && editor.styles["opencode-filled"].copyFriendly) ||
			(item.id === "userMessagesOpencodeRail" &&
				config.components.userMessages.styles["opencode-filled"].copyFriendly)
		)
			reason = "the rail; Copy-friendly leaves it out";
		else if (
			section === "userMessages" &&
			item.id !== "userMessagesEnabled" &&
			!config.components.userMessages.enabled
		)
			reason = "User messages disabled";
		else if (
			item.id === "userMessagesColorSource" &&
			config.components.userMessages.style === "slab"
		)
			reason = "other message styles; Slab takes all its colors from Pi's theme";
		else if (
			section === "workingLine" &&
			item.id !== "workingLineEnabled" &&
			!config.components.workingLine.enabled
		)
			reason = "Working line disabled";
		else if (
			section === "workingLine" &&
			config.components.workingLine.textAnimation === "disabled" &&
			["workingLineTextSpeed", "workingLineAnimateSpinnerColor"].includes(item.id)
		)
			reason = "animated modes; Static ignores color motion";
		else if (
			["footer", "segments", "git"].includes(section) &&
			item.id !== "footerStyle" &&
			footer.style !== "starship"
		)
			reason = `Starship; current Footer is ${footerStyleLabel(footer.style)}`;
		else if (item.id === "compactFooterMaxLines" && !footer.styles.starship.responsive)
			reason = "responsive mode";
		else if (item.id === "pathDepth" && footer.styles.starship.pathDisplay.mode === "basename")
			reason = "Full or Repository paths; Basename ignores depth";
		else if (
			["selectorBordersColorSource", "edit-colors:selectorBorders"].includes(item.id) &&
			!config.components.selectorBorders.enabled
		)
			reason = "selector borders disabled";
		if (reason) item.description = `Saved for ${reason}. Inactive now. ${item.description ?? ""}`;
	}
}

export function registerZentuiSettingsCommand(pi: ExtensionAPI, deps: SettingsCommandDeps): void {
	const sections = deps.skinOnly ? skinSections : settingsSections;
	const scopeWarning =
		"OMP Zentui skins only Editor, User messages, and Statusline. Working, thinking, selectors, and all-owner migration remain host-owned.";
	const usage = deps.skinOnly
		? `Usage: /zentui [editor|user-messages|statusline|segments|git], /zentui [editor|messages|statusline|viewport-indicators] [enable|disable|toggle], /zentui preset <${presetIds}>, or /zentui format <template>`
		: usageText();
	const setEditor = (patch: EditorPatch, ctx: ExtensionContext): ApplyResult =>
		deps.setEditorComponent(patch, ctx);
	const setMessages = (patch: UserMessagesPatch, ctx: ExtensionContext) => {
		deps.setUserMessagesComponent(patch, ctx);
	};
	const setFooter = (patch: FooterPatch, ctx: ExtensionContext) => {
		deps.setFooterComponent(patch, ctx);
	};

	const applyPreset = (id: PresetId, ctx: ExtensionContext) => {
		try {
			const result = deps.applyPreset(id, ctx);
			deps.requestRender();
			if (ctx.hasUI) {
				const detail = result.reason?.trim();
				ctx.ui.notify(
					`Preset saved: ${getComponentPreset(id)?.label}${detail ? ` (${detail})` : !result.applied ? " (reload Pi to apply this change)" : ""}`,
					!result.applied || detail ? "warning" : "info",
				);
			}
		} catch (error) {
			if (ctx.hasUI)
				ctx.ui.notify(
					`Could not update Zentui settings: ${error instanceof Error ? error.message : String(error)}`,
					"error",
				);
		}
	};

	pi.registerCommand("zentui", {
		description: "Configure Zentui",
		getArgumentCompletions: (prefix) => argumentCompletions(prefix, deps.skinOnly),
		handler: async (_args, ctx) => {
			const args = typeof _args === "string" ? _args : "";
			const words = args.trim().split(/\s+/);
			if (deps.skinOnly && args.trim().toLowerCase() === "migrate") {
				if (ctx.hasUI) ctx.ui.notify(scopeWarning, "warning");
				return;
			}
			if (args.trim().toLowerCase() === "migrate") {
				await confirmComponentMigration(ctx, deps);
				return;
			}
			if (words[0]?.toLowerCase() === "preset") {
				const preset = words.length === 2 ? getComponentPreset(words[1] ?? "") : undefined;
				if (
					preset &&
					deps.skinOnly &&
					(Object.keys(preset.components).length !== 3 ||
						Object.keys(preset.components).some(
							(owner) => !skinSections.includes(owner as TopLevelSection),
						))
				) {
					if (ctx.hasUI)
						ctx.ui.notify(
							"This preset changes owners outside OMP's Editor, User messages, and Statusline skin scope.",
							"warning",
						);
				} else if (preset) applyPreset(preset.id, ctx);
				else if (ctx.hasUI) ctx.ui.notify(usage, "warning");
				return;
			}
			const format = parseFormatCommand(args);
			if (format) {
				try {
					deps.setFooterFormat(format.value ?? "", ctx);
					deps.requestRender();
					if (ctx.hasUI)
						ctx.ui.notify(
							format.value === undefined
								? "Footer wide format cleared (using built-in segments; compactFormat unchanged)"
								: `Footer format: ${format.value}`,
							"info",
						);
				} catch (error) {
					if (ctx.hasUI)
						ctx.ui.notify(
							`Could not update footer format: ${error instanceof Error ? error.message : String(error)}`,
							"error",
						);
				}
				return;
			}

			const direct = parseDirectOperation(args, deps.getConfig());
			if (direct) {
				try {
					let result: ApplyResult = { applied: true };
					let label = "";
					switch (direct.kind) {
						case "editor":
							result = setEditor({ enabled: direct.enabled }, ctx);
							label = "Editor";
							break;
						case "messages":
							setMessages({ enabled: direct.enabled }, ctx);
							label = "User messages";
							break;
						case "footer":
							setFooter({ style: direct.enabled ? "starship" : "native" }, ctx);
							label = "Footer";
							break;
						case "viewport":
							result = setEditor({ viewportIndicators: direct.enabled }, ctx);
							label = "Editor viewport indicators";
							break;
					}
					deps.requestRender();
					if (ctx.hasUI)
						ctx.ui.notify(
							`${label}: ${featureValue(direct.enabled)}${result.applied ? "" : ` (${result.reason ?? "reload Pi to apply this change"})`}`,
							"info",
						);
				} catch (error) {
					if (ctx.hasUI)
						ctx.ui.notify(
							`Could not update Zentui settings: ${error instanceof Error ? error.message : String(error)}`,
							"error",
						);
				}
				return;
			}

			const initialSection = directSection(args);
			if (
				deps.skinOnly &&
				initialSection &&
				!skinSections.includes(topLevelSection(initialSection))
			) {
				if (ctx.hasUI) ctx.ui.notify(scopeWarning, "warning");
				return;
			}
			if (args.trim() && !initialSection) {
				if (ctx.hasUI) ctx.ui.notify(usage, "warning");
				return;
			}
			const mode = (ctx as typeof ctx & { mode?: string }).mode;
			if (!ctx.hasUI || (mode !== undefined && mode !== "tui")) return;

			let requestedSection = initialSection ?? (deps.skinOnly ? "editor" : "appearance");
			let requestedFocusId: string | undefined;
			// Going through the styles and back must not lose the Outline's Copy-friendly switch.
			let editorOutline: EditorStyle = "opencode";
			let messageOutline: UserMessageStyle = "framed";
			while (true) {
				if (!deps.sessionLifecycle.isCurrent()) return;
				try {
					prepareEditorTextForCustomUi(ctx.ui);
				} catch (error) {
					ctx.ui.notify(
						`Could not open Zentui settings safely: ${error instanceof Error ? error.message : String(error)}`,
						"error",
					);
					return;
				}
				const initialFocusId = requestedFocusId;
				requestedFocusId = undefined;
				const generation = deps.sessionLifecycle.currentGeneration();
				let pendingPresetEditor = false;
				let outcome: SettingsOutcome | undefined;
				try {
					outcome = await ctx.ui.custom<SettingsOutcome>((tui, theme, keybindings, done) => {
						const keys = settingsKeys(keybindings);
						let selectedIndex = 0;
						let currentItems: SettingItem[] = [];
						let listVisible = 8;
						const listTheme = deps.settingsListTheme ?? getSettingsListTheme();
						let activeSection = requestedSection;
						let settingsList: SettingsList;
						let activateSelectedSetting = () => {};
						let preview: WorkingLineFrames | undefined;
						let previewFrameIndex = 0;
						let cancelPreview = () => {};
						const stopPreview = (reset = true) => {
							cancelPreview();
							cancelPreview = () => {};
							if (reset) {
								preview = undefined;
								previewFrameIndex = 0;
							}
						};
						const startPreview = () => {
							const previous = preview;
							const previousState = previous?.frameStates[previewFrameIndex];
							stopPreview(false);
							if (activeSection !== "workingLine") return;
							try {
								const config = deps.getConfig();
								const spinnerTick = previousState?.spinnerTick ?? 0;
								let textTick = previousState?.textTick ?? 0;
								let generated = buildWorkingLinePreviewFrames(
									config.components.workingLine,
									config.colors,
									theme,
									spinnerTick,
									textTick,
								);
								if (previous && previousState) {
									textTick = remapWorkingLineTextTick(
										previous.textAnimation,
										previous.textWidth,
										previousState.textTick,
										generated.textAnimation,
										generated.textWidth,
										previous.textOrigin,
										generated.textOrigin,
									);
									generated = buildWorkingLinePreviewFrames(
										config.components.workingLine,
										config.colors,
										theme,
										spinnerTick,
										textTick,
									);
								}
								preview = generated;
								previewFrameIndex = 0;
								const advance = () => {
									if (activeSection !== "workingLine" || !preview || preview.frames.length === 0)
										return;
									previewFrameIndex = (previewFrameIndex + 1) % preview.frames.length;
									tui.requestRender();
									cancelPreview = deps.sessionLifecycle.defer(advance, preview.intervalMs);
								};
								cancelPreview = deps.sessionLifecycle.defer(advance, generated.intervalMs);
							} catch {
								stopPreview();
							}
						};
						const finishSettings = (result: SettingsOutcome) => {
							stopPreview();
							done(result);
						};
						const notifyChange = (label: string, value: string, result?: ApplyResult) => {
							if (
								["User messages", "Selector borders", "Responsive footer", "Path display"].includes(
									label,
								)
							)
								settingsList = makeSettingsList(currentItems[selectedIndex]?.id);
							deps.requestRender();
							const detail = result?.reason?.trim();
							ctx.ui.notify(
								`${label}: ${value}${detail ? ` (${detail})` : result && !result.applied ? " (reload Pi to apply this change)" : ""}`,
								result && (!result.applied || detail) ? "warning" : "info",
							);
							startPreview();
							tui.requestRender();
						};
						const notifyWorkingLineChange = (
							label: string,
							value: string,
							result: ApplyResult,
							previewChanged = true,
						) => {
							if (label === "Working line" || label === "Text animation")
								settingsList = makeSettingsList(currentItems[selectedIndex]?.id);
							ctx.ui.notify(
								`${label}: ${value}${result.applied ? "" : ` (${result.reason ?? "reload Pi to apply this change"})`}`,
								"info",
							);
							if (previewChanged) startPreview();
							tui.requestRender();
						};
						const backOrClose = () => {
							if (isFooterPage(activeSection) && deps.sessionLifecycle.isCurrent(generation)) {
								const focusId = footerPageSettingId(activeSection);
								activeSection = "footer";
								settingsList = makeSettingsList(focusId);
								tui.requestRender();
							} else finishSettings("close");
						};
						const makeSettingsList = (focusId?: string): SettingsList => {
							if (
								isFooterPage(activeSection) &&
								deps.getConfig().components.footer.style !== "starship"
							) {
								ctx.ui.notify(
									`Footer > ${sectionLabels[activeSection]} requires Starship. Current Footer is ${footerStyleLabel(deps.getConfig().components.footer.style)}; saved settings are unchanged.`,
									"info",
								);
								activeSection = "footer";
								focusId = "footerStyle";
							}
							const items = buildSectionItems(
								activeSection,
								deps.getConfig(),
								deps.getActiveExtensionStatuses(),
								deps.thinkingStepsCapability,
								deps.getToolDisplayStatus?.() ?? {
									available: false,
									active: false,
								},
								focusId,
							);
							if (deps.skinOnly && activeSection === "footer") {
								for (const item of items) {
									item.label = item.label.replaceAll("Footer", "Statusline");
									item.description = item.description?.replaceAll("Pi", "OMP");
								}
							}
							const colorOwner =
								activeSection === "appearance"
									? "selectorBorders"
									: activeSection === "editor" ||
										  activeSection === "userMessages" ||
										  activeSection === "workingLine" ||
										  activeSection === "footer"
										? activeSection
										: undefined;
							if (colorOwner)
								items.push({
									id: `edit-colors:${colorOwner}`,
									label: "Color overrides",
									description:
										"Edit only this component's raw styles. Roles unused by the selected style stay saved for other styles; Static Working line uses mid with optional Token rate override; Classic/KITT animate every segment; Turn summaries use high. Reset resumes inheritance; empty means unstyled.",
									currentValue: "Edit…",
									values: ["Edit…"],
								});
							if (
								activeSection === "editor" ||
								(activeSection === "footer" &&
									deps.getConfig().components.footer.style === "starship")
							)
								items.push({
									id: `edit-custom-value-colors:${activeSection}`,
									label: "Individual custom value colors",
									description:
										"Style one publisher key across aliases in this owner. Original/Zentui remains the fallback; Reset inherits, empty is unstyled.",
									currentValue: "Edit…",
									values: ["Edit…"],
								});
							if (activeSection === "appearance")
								items.push({
									id: "migrate",
									label: "Migrate component selections",
									description:
										"Explicit, confirmed snapshot of all current selections. Shared color fallbacks remain active.",
									currentValue: "Confirm…",
									values: ["Confirm…"],
								});
							markDormantItems(items, activeSection, deps.getConfig());
							currentItems = items;
							selectedIndex = Math.max(
								0,
								items.findIndex((item) => item.id === focusId),
							);
							const actions = {
								change(id: string, newValue: string) {
									try {
										if (!deps.sessionLifecycle.isCurrent(generation)) return;
										const footerPage = footerPages.find((page) => footerPageSettingId(page) === id);
										if (footerPage) {
											activeSection = footerPage;
											settingsList = makeSettingsList();
											tui.requestRender();
											return;
										}
										if (
											isFooterPage(activeSection) &&
											deps.getConfig().components.footer.style !== "starship"
										) {
											settingsList = makeSettingsList();
											tui.requestRender();
											return;
										}
										if (
											id === "migrate" ||
											id.startsWith("edit-colors:") ||
											id.startsWith("edit-custom-value-colors:") ||
											id === "edit-editor-templates" ||
											id === "edit-minimalist-variables"
										) {
											requestedSection = activeSection;
											requestedFocusId = id;
											finishSettings(id as SettingsOutcome);
											return;
										}
										if (id === "preset") {
											const preset = componentPresets.find(({ label }) => label === newValue);
											if (!preset) return;
											if (!deps.sessionLifecycle.isCurrent(generation)) return;
											const result = deps.applyPreset(preset.id, ctx, { deferEditor: true });
											pendingPresetEditor = true;
											settingsList = makeSettingsList("preset");
											notifyChange("Preset saved", preset.label, result);
											return;
										}
										const enabled = isFeatureState(newValue) ? newValue === "enabled" : undefined;
										if (
											(id === "editorCodexQuota" || id === "footerCodexQuota") &&
											enabled !== undefined
										) {
											if (id === "editorCodexQuota") setEditor({ codexQuota: enabled }, ctx);
											else setFooter({ codexQuota: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Codex quota", newValue);
											return;
										}
										if (id === "editorEnabled" && enabled !== undefined) {
											if (pendingPresetEditor) {
												const result = deps.setEditorComponent({ enabled }, ctx, {
													deferEditor: true,
												});
												notifyChange("Editor", newValue, result);
												finishSettings("close");
												return;
											}
											finishSettings("close");
											deps.sessionLifecycle.defer(() => {
												try {
													const result = setEditor({ enabled }, ctx);
													deps.requestRender();
													ctx.ui.notify(
														`Editor: ${newValue}${result.applied ? "" : ` (${result.reason ?? "reload Pi to apply this change"})`}`,
														"info",
													);
												} catch (error) {
													ctx.ui.notify(
														`Could not update Zentui settings: ${error instanceof Error ? error.message : String(error)}`,
														"error",
													);
												}
											});
											return;
										}
										const selectedEditorStyle =
											id === "editorStyle" ? editorStyleId(newValue) : undefined;
										if (selectedEditorStyle) {
											const { style } = deps.getConfig().components.editor;
											if (editorStyleLabel(style) === editorStyleLabel("opencode"))
												editorOutline = style;
											setEditor(
												{
													style:
														selectedEditorStyle === "opencode"
															? editorOutline
															: selectedEditorStyle,
												},
												ctx,
											);
											settingsList = makeSettingsList("editorStyle");
											notifyChange("Editor style", newValue);
											return;
										}
										if (id === "editorCopyFriendly" && enabled !== undefined) {
											const { style } = deps.getConfig().components.editor;
											if (style === "opencode-filled")
												deps.setPanelEditor(style, { copyFriendly: enabled }, ctx);
											else if (style === "opencode" || style === "opencode-copy-friendly")
												setEditor({ style: enabled ? "opencode-copy-friendly" : "opencode" }, ctx);
											else return;
											settingsList = makeSettingsList(id);
											notifyChange("Copy-friendly editor", newValue);
											return;
										}
										if (id === "editorOpencodeRail") {
											const rail = opencodeRailId(newValue);
											if (!rail) return;
											deps.setPanelEditor("opencode-filled", { rail }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Editor rail", newValue);
											return;
										}
										if (id === "editorColorSource" && isColorSource(newValue)) {
											setEditor({ colorSource: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Editor colors", newValue);
											return;
										}
										if (id === "editorModelLabel" && (newValue === "id" || newValue === "name")) {
											setEditor({ modelLabel: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Editor model label", newValue);
											return;
										}
										if (
											id === "editorBorderColorMode" &&
											(newValue === "static" || newValue === "adaptive")
										) {
											setEditor({ borderColorMode: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Editor border color", newValue);
											return;
										}
										if (id === "editorViewportIndicators" && enabled !== undefined) {
											setEditor({ viewportIndicators: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Editor viewport indicators", newValue);
											return;
										}
										if (id === "editorLiveMarkdown" && enabled !== undefined) {
											setEditor({ liveMarkdown: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Live Markdown", newValue);
											return;
										}
										if (id === "editorRailGlyph" && railGlyphValues.includes(newValue)) {
											const style = editorRailStyle(deps.getConfig().components.editor.style);
											if (!style) return;
											const glyph = newValue === RAIL_GLYPH_INHERIT ? null : newValue;
											setEditor({ railGlyphs: { [style]: glyph } }, ctx);
											settingsList.updateValue(id, glyph ?? RAIL_GLYPH_INHERIT);
											notifyChange("Editor rail", newValue);
											return;
										}
										if (
											id === "opencodeCompletionMenu" &&
											(newValue === "native" || newValue === "palette")
										) {
											const style = deps.getConfig().components.editor.style;
											if (style === "opencode") deps.setPolished({ completionMenu: newValue }, ctx);
											else if (style === "opencode-copy-friendly")
												deps.setPolishedCopyFriendly({ completionMenu: newValue }, ctx);
											else return;
											settingsList.updateValue(id, newValue);
											notifyChange("Completion menu", newValue);
											return;
										}
										if (
											id === "accentRailSurface" &&
											(newValue === "filled" || newValue === "transparent")
										) {
											deps.setAccentRail({ transparent: newValue === "transparent" }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Editor background", newValue);
											return;
										}
										if (id.startsWith("minimalist")) {
											if (
												id === "minimalistExtensionColorMode" &&
												(newValue === "Original" || newValue === "Zentui")
											)
												deps.setMinimalist(
													{ extensionColorMode: newValue === "Original" ? null : "zentui" },
													ctx,
												);
											else if (
												id === "minimalistPathDisplay" &&
												["compact", "project", "full"].includes(newValue)
											)
												deps.setMinimalist(
													{ pathDisplay: newValue as MinimalistConfig["pathDisplay"] },
													ctx,
												);
											else if (
												id === "minimalistContextFormat" &&
												["percent", "percent-total"].includes(newValue)
											)
												deps.setMinimalist(
													{ contextFormat: newValue as MinimalistConfig["contextFormat"] },
													ctx,
												);
											else if (
												id === "minimalistSeparator" &&
												(newValue === "dash" || newValue === "dot")
											)
												deps.setMinimalist(
													{ separator: newValue as MinimalistEditorSeparator },
													ctx,
												);
											else if (enabled !== undefined) {
												const key =
													id === "minimalistContextGauge"
														? "contextGauge"
														: id === "minimalistShowSessionName"
															? "showSessionName"
															: id === "minimalistShowTimer"
																? "showTimer"
																: id === "minimalistShowCost"
																	? "showCost"
																	: id === "minimalistShowCacheHit"
																		? "showCacheHit"
																		: id === "minimalistShowGit"
																			? "showGit"
																			: undefined;
												if (!key) return;
												deps.setMinimalist({ [key]: enabled }, ctx);
											} else return;
											settingsList.updateValue(id, newValue);
											notifyChange(id, newValue);
											return;
										}

										if (id === "userMessagesEnabled" && enabled !== undefined) {
											setMessages({ enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("User messages", newValue);
											return;
										}
										const selectedMessageStyle =
											id === "userMessagesStyle" ? userMessageStyleId(newValue) : undefined;
										if (selectedMessageStyle) {
											const { style } = deps.getConfig().components.userMessages;
											if (userMessageStyleLabel(style) === userMessageStyleLabel("framed"))
												messageOutline = style;
											setMessages(
												{
													style:
														selectedMessageStyle === "framed"
															? messageOutline
															: selectedMessageStyle,
												},
												ctx,
											);
											settingsList = makeSettingsList("userMessagesStyle");
											notifyChange("Message style", newValue);
											return;
										}
										if (id === "userMessagesCopyFriendly" && enabled !== undefined) {
											const { style } = deps.getConfig().components.userMessages;
											if (style === "opencode-filled")
												setMessages({ opencodeFilled: { copyFriendly: enabled } }, ctx);
											else if (style === "framed" || style === "framed-copy-friendly")
												setMessages({ style: enabled ? "framed-copy-friendly" : "framed" }, ctx);
											else return;
											settingsList = makeSettingsList(id);
											notifyChange("Copy-friendly messages", newValue);
											return;
										}
										if (id === "userMessagesSlabPadded" && enabled !== undefined) {
											setMessages({ slab: { padded: enabled } }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Message padding", newValue);
											return;
										}
										if (id === "userMessagesOpencodeRail") {
											const rail = opencodeRailId(newValue);
											if (!rail) return;
											setMessages({ opencodeFilled: { rail } }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Message rail", newValue);
											return;
										}
										if (id === "userMessagesColorSource" && isColorSource(newValue)) {
											setMessages({ colorSource: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Message colors", newValue);
											return;
										}
										if (id === "userMessagesRailGlyph" && railGlyphValues.includes(newValue)) {
											const { style: messageStyle } = deps.getConfig().components.userMessages;
											const style = messageRailStyle(messageStyle);
											if (!style) return;
											const glyph = newValue === RAIL_GLYPH_INHERIT ? null : newValue;
											setMessages({ railGlyphs: { [style]: glyph } }, ctx);
											settingsList.updateValue(id, glyph ?? RAIL_GLYPH_INHERIT);
											notifyChange("Message rail", newValue);
											return;
										}
										if (id.startsWith("toolDisplay")) {
											if (!deps.setToolDisplayComponent)
												throw new Error("Tool display settings integration unavailable");
											let patch: ToolDisplayComponentPatch;
											if (id === "toolDisplayEnabled" && enabled !== undefined) patch = { enabled };
											else if (id === "toolDisplayPreset") {
												const style = TOOL_DISPLAY_PRESETS.find(
													(preset) => toolDisplayPresetLabels[preset] === newValue,
												);
												if (!style) return;
												// A preset is a fresh start for every kind of tool.
												patch = {
													style,
													looks: Object.fromEntries(TOOL_KINDS.map((kind) => [kind, null])),
												};
											} else if (id.startsWith("toolDisplayLook:")) {
												const kind = TOOL_KINDS.find((kind) => id === `toolDisplayLook:${kind}`);
												if (!kind) return;
												const look = looksForKind(kind).find(
													(look) => toolLookLabels[look] === newValue,
												);
												patch = { looks: { [kind]: look ?? null } };
											} else if (id.startsWith("toolDisplayBuiltin:")) {
												const name = BUILTIN_TOOL_NAMES.find(
													(name) => id === `toolDisplayBuiltin:${name}`,
												);
												if (!name || enabled === undefined) return;
												patch = { registerToolOverrides: { [name]: enabled } };
											} else {
												const option = toolDisplayOptions.find(
													({ key }) => id === `toolDisplayOption:${key}`,
												);
												if (!option) return;
												if (option.key === "bashSyntax") {
													const selected = BASH_SYNTAX_MODES.find(
														(mode) => bashSyntaxLabels[mode] === newValue,
													);
													if (!selected) return;
													patch = { bashSyntax: selected };
												} else if (option.key === "statusIcons") {
													const selected = STATUS_ICON_SETS.find(
														(set) => statusIconLabels[set] === newValue,
													);
													if (!selected) return;
													patch = { statusIcons: selected };
												} else if (option.key === "runningIcon") {
													const selected = RUNNING_ICONS.find(
														(icon) => runningIconLabels[icon] === newValue,
													);
													if (!selected) return;
													patch = { runningIcon: selected };
												} else {
													const current = deps.getConfig().components.toolDisplay[option.key];
													const validValues =
														typeof current === "number"
															? [...option.values, String(current)]
															: option.values;
													if (!validValues.includes(newValue)) return;
													patch = {
														[option.key]:
															typeof current === "boolean"
																? enabled
																: typeof current === "number"
																	? Number(newValue)
																	: newValue,
													};
												}
											}
											const result = deps.setToolDisplayComponent(patch, ctx);
											settingsList = makeSettingsList(id);
											const detail = result.reason?.trim();
											ctx.ui.notify(
												`Tool display: ${newValue}${detail ? ` (${detail})` : !result.applied ? " (native rendering retained)" : ""}`,
												!result.applied || detail ? "warning" : "info",
											);
											tui.requestRender();
											return;
										}
										if (id === "thinkingStepsEnabled" && enabled !== undefined) {
											const result = deps.setThinkingStepsComponent({ enabled }, ctx);
											settingsList = makeSettingsList("thinkingStepsEnabled");
											notifyChange("Thinking", newValue, result);
											return;
										}
										const selectedThinkingStepsMode =
											id === "thinkingStepsMode" ? thinkingStepsModeId(newValue) : undefined;
										if (selectedThinkingStepsMode) {
											const result = deps.setThinkingStepsComponent(
												{ mode: selectedThinkingStepsMode },
												ctx,
											);
											settingsList = makeSettingsList("thinkingStepsMode");
											notifyChange("Thinking", newValue, result);
											return;
										}
										if (id === "thinkingStepsIcon") {
											const icon = THINKING_ICONS.find(
												(icon) => thinkingIconLabels[icon] === newValue,
											);
											if (!icon) return;
											const result = deps.setThinkingStepsComponent({ icon }, ctx);
											settingsList = makeSettingsList("thinkingStepsIcon");
											notifyChange("Thinking icon", newValue, result);
											return;
										}
										if (id === "workingLineEnabled" && enabled !== undefined) {
											const result = deps.setWorkingLineComponent({ enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange("Working line", newValue, result);
											return;
										}
										if (id === "workingLineTurnSummary" && enabled !== undefined) {
											const result = deps.setWorkingLineComponent({ turnSummary: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange("Turn summary", newValue, result, false);
											return;
										}
										if (id === "workingLinePlacement") {
											const editor = deps.getConfig().components.editor;
											if (!editor.enabled || !isBorderedEditorStyle(editor.style)) return;
											const placement = (
												Object.entries(workingLinePlacementLabels) as Array<
													[WorkingLinePlacement, string]
												>
											).find(([, label]) => label === newValue)?.[0];
											if (placement) {
												const result = deps.setWorkingLineComponent({ placement }, ctx);
												settingsList.updateValue(id, newValue);
												notifyWorkingLineChange("Placement", newValue, result);
												return;
											}
										}
										const selectedWorkingLineSpinner =
											id === "workingLineSpinner" ? workingLineSpinnerId(newValue) : undefined;
										if (selectedWorkingLineSpinner) {
											const result = deps.setWorkingLineComponent(
												{ spinner: selectedWorkingLineSpinner },
												ctx,
											);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange("Spinner", newValue, result);
											return;
										}
										if (id === "workingLineSpinnerSpeed" || id === "workingLineTextSpeed") {
											const spinnerSpeed = id === "workingLineSpinnerSpeed";
											if (newValue === "Custom…") {
												finishSettings(
													spinnerSpeed
														? "edit-working-line-spinner-speed"
														: "edit-working-line-text-speed",
												);
												return;
											}
											const presets = spinnerSpeed
												? workingLineSpinnerSpeedPresets
												: workingLineTextSpeedPresets;
											const intervalMs = presets.find(
												(preset) => preset.label === newValue,
											)?.intervalMs;
											if (intervalMs !== undefined) {
												const result = deps.setWorkingLineComponent(
													spinnerSpeed
														? { spinnerIntervalMs: intervalMs }
														: { textIntervalMs: intervalMs },
													ctx,
												);
												settingsList.updateValue(id, newValue);
												notifyWorkingLineChange(
													spinnerSpeed ? "Spinner speed" : "Text motion speed",
													`${intervalMs} ms`,
													result,
												);
											}
											return;
										}
										if (
											id === "workingLineTextAnimation" &&
											workingLineTextAnimationValues.includes(newValue as WorkingLineTextAnimation)
										) {
											const result = deps.setWorkingLineComponent(
												{ textAnimation: newValue as WorkingLineTextAnimation },
												ctx,
											);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange("Text animation", newValue, result);
											return;
										}
										if (id === "workingLineColorSource" && isColorSource(newValue)) {
											const result = deps.setWorkingLineComponent({ colorSource: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange("Color source", newValue, result);
											return;
										}
										if (id === "workingLineAnimateSpinnerColor" && enabled !== undefined) {
											const result = deps.setWorkingLineComponent(
												{ animateSpinnerColor: enabled },
												ctx,
											);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange("Animate spinner color", newValue, result);
											return;
										}
										if (id === "workingLineCustomMessages" && enabled !== undefined) {
											const result = deps.setWorkingLineComponent(
												{ messages: { custom: enabled } },
												ctx,
											);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange("Custom messages", newValue, result);
											return;
										}
										if (
											(id === "workingLineTool" ||
												id === "workingLineElapsed" ||
												id === "workingLineThought" ||
												id === "workingLineTokens" ||
												id === "workingLineTokenRate") &&
											enabled !== undefined
										) {
											const key =
												id === "workingLineTool"
													? "tool"
													: id === "workingLineElapsed"
														? "elapsed"
														: id === "workingLineThought"
															? "thought"
															: id === "workingLineTokenRate"
																? "tokenRate"
																: "tokens";
											const result = deps.setWorkingLineComponent(
												{ segments: { [key]: enabled } },
												ctx,
											);
											settingsList.updateValue(id, newValue);
											notifyWorkingLineChange(id.slice("workingLine".length), newValue, result);
											return;
										}
										if (id === "workingLineTurnSummaryFormat") {
											finishSettings("edit-turn-summary-format");
											return;
										}
										if (id === "workingLineMessageList") {
											finishSettings("edit-working-line-messages");
											return;
										}
										if (id === "selectorBordersEnabled" && enabled !== undefined) {
											deps.setSelectorBordersComponent({ enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Selector borders", newValue);
											return;
										}
										if (id === "selectorBordersStyle" && newValue === "zentui") {
											deps.setSelectorBordersComponent({ style: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Selector border style", newValue);
											return;
										}
										if (id === "selectorBordersColorSource" && isColorSource(newValue)) {
											deps.setSelectorBordersComponent({ colorSource: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Selector border colors", newValue);
											return;
										}
										if (id === "iconMode" && isIconMode(newValue)) {
											deps.setIconMode(newValue);
											settingsList.updateValue(id, newValue);
											notifyChange("Icon mode", newValue);
											return;
										}

										const selectedFooterStyle =
											id === "footerStyle" ? footerStyleId(newValue) : undefined;
										if (selectedFooterStyle) {
											setFooter({ style: selectedFooterStyle }, ctx);
											settingsList = makeSettingsList("footerStyle");
											notifyChange("Footer style", newValue);
											return;
										}
										if (id === "footerColorSource" && isColorSource(newValue)) {
											setFooter({ colorSource: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Footer colors", newValue);
											return;
										}
										if (id === "footerModelLabel" && (newValue === "id" || newValue === "name")) {
											setFooter({ modelLabel: newValue }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Footer model label", newValue);
											return;
										}

										if (id === "responsiveFooter" && enabled !== undefined) {
											deps.setResponsiveFooter({ responsiveFooter: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Responsive footer", newValue);
											return;
										}
										if (
											id === "compactFooterMaxLines" &&
											compactFooterMaxLineValues.includes(newValue as never)
										) {
											const value: CompactFooterMaxLines =
												newValue === "unlimited" ? "unlimited" : (Number(newValue) as 1 | 2 | 3);
											deps.setResponsiveFooter({ compactFooterMaxLines: value }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Compact footer rows", newValue);
											return;
										}
										if (
											id === "contextStyle" &&
											contextStyleValues.includes(newValue as ContextStyle)
										) {
											deps.setContextStyle(newValue as ContextStyle);
											settingsList.updateValue(id, newValue);
											notifyChange("Context style", newValue);
											return;
										}
										if (id === "separator" && isSeparatorStyle(newValue)) {
											deps.setSeparator(newValue);
											settingsList.updateValue(id, newValue);
											notifyChange("Separator", newValue);
											return;
										}
										if (
											id === "pathDisplay" &&
											pathDisplayModeValues.includes(newValue as PathDisplayConfig["mode"])
										) {
											deps.setPathDisplay({ mode: newValue as PathDisplayConfig["mode"] });
											settingsList.updateValue(id, newValue);
											notifyChange("Path display", newValue);
											return;
										}
										if (id === "pathDepth" && pathDepthValues.includes(newValue as never)) {
											deps.setPathDisplay({ depth: Number(newValue) });
											settingsList.updateValue(id, newValue);
											notifyChange("Path depth", newValue);
											return;
										}

										const segment = footerSegmentSettingFromId(id);
										if (segment && enabled !== undefined) {
											deps.setFooterSegments({ [segment]: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange(footerSegmentSettingLabels[segment], newValue);
											return;
										}
										if (id === "branchLength") {
											const value = newValue === "full" ? "full" : Number(newValue);
											if (value !== "full" && (!Number.isInteger(value) || value <= 0)) return;
											deps.setGitBranch({ maxLength: value });
											settingsList.updateValue(id, newValue);
											notifyChange("Branch length", newValue);
											return;
										}
										if (id === "gitCommitOnlyDetached" && enabled !== undefined) {
											deps.setGitCommit({ onlyDetached: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Commit only on detached HEAD", newValue);
											return;
										}
										if (id === "gitCommitShowTag" && enabled !== undefined) {
											deps.setGitCommit({ showTag: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Show exact-match tag", newValue);
											return;
										}
										if (id === "gitMetricsOnlyNonzero" && enabled !== undefined) {
											deps.setGitMetrics({ onlyNonzero: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Hide zero metrics", newValue);
											return;
										}
										if (id === "gitMetricsIgnoreSubmodules" && enabled !== undefined) {
											deps.setGitMetrics({ ignoreSubmodules: enabled }, ctx);
											settingsList.updateValue(id, newValue);
											notifyChange("Ignore submodules", newValue);
											return;
										}

										const choice = newValue.toLowerCase();
										if (
											id === "extensionStatusDefaultPlacement" &&
											isExtensionStatusPlacement(choice)
										) {
											deps.setExtensionStatusDefaultChoice(choice);
											settingsList = makeSettingsList(id);
											notifyChange("Default placement", newValue);
											return;
										}
										const thirdParty = thirdPartyStatusSettingFromId(id);
										if (
											thirdParty?.kind === "placement" &&
											(choice === "default" || isExtensionStatusPlacement(choice))
										) {
											deps.setExtensionStatusChoice(thirdParty.key, choice);
											settingsList = makeSettingsList(id);
											notifyChange(`${thirdParty.key} placement`, newValue);
											return;
										}
										if (thirdParty?.kind === "colorMode" && isExtensionStatusColorMode(choice)) {
											if (deps.getConfig().components.footer.style === "hidden")
												deps.setHiddenExtensionStatusColorMode(thirdParty.key, choice);
											else deps.setExtensionStatusColorMode(thirdParty.key, choice);
											settingsList = makeSettingsList(id);
											notifyChange(`${thirdParty.key} color`, newValue);
										}
									} catch (error) {
										stopPreview();
										settingsList = makeSettingsList(id);
										tui.requestRender();
										ctx.ui.notify(
											`Could not update Zentui settings: ${error instanceof Error ? error.message : String(error)}`,
											"error",
										);
									}
								},
								activate() {
									// Panel rows use value cycles (including one-value dialog actions).
									// Share the native onChange route, not a synthetic key that native
									// navigation bindings could consume before activation.
									const item = items[selectedIndex];
									if (!item?.values?.length) return;
									const next = (item.values.indexOf(item.currentValue) + 1) % item.values.length;
									actions.change(item.id, item.values[next]);
								},
							};
							const list = new SettingsList(
								items,
								listVisible,
								// Native hint text is not binding-aware. Own the hint surface via its supported theme callback.
								{ ...listTheme, hint: () => "" },
								actions.change,
								backOrClose,
							);
							activateSelectedSetting = actions.activate;
							if (focusId && !selectOwnedSetting(list, items, focusId)) selectedIndex = 0;
							return list;
						};
						settingsList = makeSettingsList(initialFocusId);
						startPreview();
						const renderPreviewRows = (previewWidth: number): string[] => {
							if (previewWidth <= 0) return [];
							if (activeSection === "editor")
								return renderEditorSettingsPreview(deps.getConfig(), theme, previewWidth);
							if (activeSection === "userMessages")
								return renderUserMessageSettingsPreview(deps.getConfig(), theme, previewWidth);
							if (activeSection === "thinkingSteps")
								return renderThinkingStepsSettingsPreview(
									deps.getConfig(),
									theme,
									previewWidth,
									deps.thinkingStepsCapability,
								);
							if (activeSection === "workingLine" && preview && preview.frames.length > 0)
								return [
									truncateToWidth(
										preview.frames[previewFrameIndex] ?? preview.frames[0],
										Math.min(SETTINGS_PREVIEW_MAX_WIDTH, previewWidth),
										"",
									),
								];
							return [];
						};
						return {
							render(width: number) {
								if (width <= 0) return [];
								const border = renderStyleForSourceOrFallback(
									theme,
									deps.getConfig().components.selectorBorders.colorSource,
									componentColor(deps.getConfig(), "selectorBorders", "border"),
									EDITOR_BORDER_FALLBACK,
									"─".repeat(Math.max(0, width)),
								);
								const height = tui.terminal?.rows ?? 80;
								const help = keys
									.help(width, isFooterPage(activeSection) ? "Back" : "Close")
									.map((line) => safeThemeFg(theme, "muted", line));
								const nextVisible = Math.max(1, Math.min(8, height - help.length - 8));
								if (nextVisible !== listVisible) {
									listVisible = nextVisible;
									settingsList = makeSettingsList(currentItems[selectedIndex]?.id);
								}
								const settingsRows = settingsList
									.render(Math.max(5, width))
									.map((line) => truncateToWidth(line, width, ""));
								while (settingsRows.length && visibleWidth(settingsRows.at(-1) ?? "") === 0)
									settingsRows.pop();
								const bodyBudget = Math.max(1, height - 4 - help.length);
								const previewRows = renderPreviewRows(Math.max(0, width - 4));
								while (previewRows.length > 0 && visibleWidth(previewRows.at(-1) ?? "") === 0)
									previewRows.pop();
								const indentedPreviewRows = previewRows.map((line) =>
									truncateToWidth(`  ${line}`, width, ""),
								);
								const showPreview =
									indentedPreviewRows.length + 2 + settingsRows.length <= bodyBudget;
								const bodyRows =
									showPreview && indentedPreviewRows.some((line) => visibleWidth(line) > 0)
										? ["", ...indentedPreviewRows, "", ...settingsRows]
										: settingsRows.slice(0, bodyBudget);
								bodyRows.push(...help);
								return [
									truncateToWidth(border, width, ""),
									truncateToWidth(
										formatSectionTabs(activeSection, theme, width, sections, deps.skinOnly),
										width,
										"",
									),
									truncateToWidth(border, width, ""),
									...bodyRows,
									truncateToWidth(border, width, ""),
								];
							},
							invalidate() {
								settingsList.invalidate();
							},
							handleInput(data: string) {
								// Closing is safe even after shutdown: let Pi restore its saved editor draft.
								if (keys.matches(data, "cancel")) {
									backOrClose();
									return;
								}
								if (!deps.sessionLifecycle.isCurrent(generation)) return;
								if (matchesKey(data, Key.tab)) {
									stopPreview();
									activeSection = nextSection(activeSection, sections);
									settingsList = makeSettingsList();
									startPreview();
									tui.requestRender();
									return;
								}
								if (matchesKey(data, Key.shift("tab"))) {
									stopPreview();
									activeSection = previousSection(activeSection, sections);
									settingsList = makeSettingsList();
									startPreview();
									tui.requestRender();
									return;
								}
								if (keys.matches(data, "up") || keys.matches(data, "down")) {
									const delta = keys.matches(data, "up") ? -1 : 1;
									const next = (selectedIndex + delta + currentItems.length) % currentItems.length;
									const id = currentItems[next]?.id;
									if (id && selectOwnedSetting(settingsList, currentItems, id))
										selectedIndex = next;
								} else if (keys.matches(data, "confirm") || data === " ") activateSelectedSetting();
								tui.requestRender();
							},
							dispose() {
								stopPreview();
							},
						};
					});
				} catch (error) {
					if (deps.sessionLifecycle.isCurrent(generation))
						ctx.ui.notify(
							`Could not open Zentui settings: ${error instanceof Error ? error.message : String(error)}`,
							"error",
						);
					return;
				}
				// Pi restores its saved editor text before custom() resolves. Reconcile only
				// now, using the latest config and observed factory, never a captured factory.
				if (!deps.sessionLifecycle.isCurrent(generation)) return;
				if (pendingPresetEditor) {
					try {
						const result = deps.reconcilePresetEditor(ctx);
						if (!result.applied || result.reason) {
							ctx.ui.notify(
								`Preset saved: editor (${result.reason ?? "reload Pi to apply this change"})`,
								"warning",
							);
						}
					} catch (error) {
						if (!deps.sessionLifecycle.isCurrent(generation)) return;
						ctx.ui.notify(
							`Could not apply preset editor; reload Pi: ${error instanceof Error ? error.message : String(error)}`,
							"error",
						);
					}
				}
				if (outcome === "close" || outcome === undefined) return;
				if (outcome.startsWith("edit-custom-value-colors:")) {
					await editCustomValueColors(
						ctx,
						deps,
						outcome.slice("edit-custom-value-colors:".length) as "editor" | "footer",
					);
					if (!deps.sessionLifecycle.isCurrent(generation)) return;
					continue;
				}
				if (outcome === "edit-turn-summary-format") {
					await editTurnSummaryFormat(ctx, deps);
					if (!deps.sessionLifecycle.isCurrent(generation)) return;
					continue;
				}
				if (outcome === "migrate" || outcome.startsWith("edit-colors:")) {
					if (outcome === "migrate") await confirmComponentMigration(ctx, deps);
					else
						await editComponentColors(
							ctx,
							deps,
							outcome.slice("edit-colors:".length) as ColorOwner,
						);
					if (!deps.sessionLifecycle.isCurrent(generation)) return;
					continue;
				}
				if (outcome === "edit-editor-templates" || outcome === "edit-minimalist-variables") {
					if (outcome === "edit-editor-templates") await editEditorTemplates(ctx, deps);
					else await editMinimalistVariables(ctx, deps);
					if (!deps.sessionLifecycle.isCurrent(generation)) return;
					continue;
				}
				if (
					outcome === "edit-working-line-spinner-speed" ||
					outcome === "edit-working-line-text-speed"
				) {
					const spinnerSpeed = outcome === "edit-working-line-spinner-speed";
					const workingLine = deps.getConfig().components.workingLine;
					const before = spinnerSpeed ? workingLine.spinnerIntervalMs : workingLine.textIntervalMs;
					const label = spinnerSpeed ? "Spinner speed" : "Text motion speed";
					try {
						prepareEditorTextForCustomUi(ctx.ui);
						const edited = await ctx.ui.input(
							`${label} (${MIN_WORKING_LINE_INTERVAL_MS}–${MAX_WORKING_LINE_INTERVAL_MS} ms)`,
							String(before),
						);
						if (!deps.sessionLifecycle.isCurrent(generation)) return;
						if (edited === undefined) {
							ctx.ui.notify(`${label} unchanged (input canceled)`, "info");
						} else {
							const trimmed = edited.trim();
							const intervalMs = /^[+-]?\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
							if (!isValidWorkingLineIntervalMs(intervalMs)) {
								ctx.ui.notify(
									`${label} must be a whole number from ${MIN_WORKING_LINE_INTERVAL_MS} to ${MAX_WORKING_LINE_INTERVAL_MS} ms; unchanged.`,
									"warning",
								);
							} else {
								const result = deps.setWorkingLineComponent(
									spinnerSpeed ? { spinnerIntervalMs: intervalMs } : { textIntervalMs: intervalMs },
									ctx,
								);
								ctx.ui.notify(
									`${label}: ${intervalMs} ms${result.applied ? "" : ` (${result.reason ?? "reload Pi to apply this change"})`}`,
									"info",
								);
							}
						}
					} catch (error) {
						if (!deps.sessionLifecycle.isCurrent(generation)) return;
						ctx.ui.notify(
							`Could not update Zentui settings: ${error instanceof Error ? error.message : String(error)}`,
							"error",
						);
					}
					if (!deps.sessionLifecycle.isCurrent(generation)) return;
					requestedSection = "workingLine";
					requestedFocusId = spinnerSpeed ? "workingLineSpinnerSpeed" : "workingLineTextSpeed";
					continue;
				}
				try {
					const before = deps.getConfig().components.workingLine.messages.values.join("\n");
					prepareEditorTextForCustomUi(ctx.ui);
					const edited = await ctx.ui.editor("Working line message list", before);
					if (!deps.sessionLifecycle.isCurrent(generation)) return;
					if (edited !== undefined) {
						const values = normalizeWorkingLineMessages(edited.split(/\r?\n/));
						const result = deps.setWorkingLineComponent({ messages: { values } }, ctx);
						ctx.ui.notify(
							`Message list: ${values.length}${values.length === 0 ? " (using styled Working…)" : ""}${result.applied ? "" : ` (${result.reason ?? "reload Pi to apply this change"})`}`,
							"info",
						);
					}
				} catch (error) {
					if (!deps.sessionLifecycle.isCurrent(generation)) return;
					ctx.ui.notify(
						`Could not update Zentui settings: ${error instanceof Error ? error.message : String(error)}`,
						"error",
					);
				}
				if (!deps.sessionLifecycle.isCurrent(generation)) return;
				requestedSection = "workingLine";
				requestedFocusId = "workingLineMessageList";
			}
		},
	});
}
