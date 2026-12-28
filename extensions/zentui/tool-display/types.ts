/*
 * Tool display modes/presentation adapted from pi-tool-display 0.5.0.
 * MIT License
 *
 * Copyright (c) 2026 MasuRii
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
// Visual modes adapted from pi-tool-display 0.5.0; see docs/tool-display-attribution.md.
export const BUILTIN_TOOL_NAMES = ["read", "write", "edit", "bash", "grep", "find", "ls"] as const;
export type BuiltinToolName = (typeof BUILTIN_TOOL_NAMES)[number];
export const TOOL_DISPLAY_PRESETS = ["cards", "blocks", "tidy"] as const;
export type ToolDisplayPreset = (typeof TOOL_DISPLAY_PRESETS)[number];
/** What a call does, which decides the look it gets. */
export const TOOL_KINDS = ["commands", "edits", "reads", "mcp", "codemode", "other"] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];
/** `pi` leaves the call to Pi, or to the extension that brought the tool. */
export const TOOL_LOOKS = ["card", "block", "tidy", "pi"] as const;
export type ToolLook = (typeof TOOL_LOOKS)[number];
export const CODEMODE_LOOKS = ["card", "block", "pi"] as const satisfies readonly ToolLook[];
export function looksForKind(kind: ToolKind): readonly ToolLook[] {
	return kind === "codemode" ? CODEMODE_LOOKS : TOOL_LOOKS;
}
export const BASH_SYNTAX_MODES = ["semantic", "pi"] as const;
export type BashSyntaxMode = (typeof BASH_SYNTAX_MODES)[number];
/** Which icons Cards, Blocks and Tidy put before finished, failed and running calls. */
export const STATUS_ICON_SETS = [
	"material",
	"omp",
	"codecompanion",
	"gh-dash",
	"kimi",
	"qwen",
] as const;
export type StatusIconSet = (typeof STATUS_ICON_SETS)[number];
/** What running calls show: the set's own icon, or a moving braille one. */
export const RUNNING_ICONS = ["icon", "braille"] as const;
export type RunningIcon = (typeof RUNNING_ICONS)[number];
export const DIFF_VIEW_MODES = ["auto", "split", "unified"] as const;
export const DIFF_INDICATOR_MODES = ["bars", "classic", "none"] as const;
export type DiffIndicatorMode = (typeof DIFF_INDICATOR_MODES)[number];
/** The user's key for the host's tool expansion action; empty when the action has no key. */
export interface ExpandKeyConfig {
	expandKey: string;
}
export interface CustomToolDisplayConfig {
	enabled: boolean;
	/** Exact-name rendering-only takeover consent; absent means false. */
	overrideExistingRenderers?: boolean;
}
export interface ToolDisplayConfig {
	enabled: boolean;
	style: ToolDisplayPreset;
	/** Sparse per-kind choices; a missing kind follows the preset. */
	looks: Partial<Record<ToolKind, ToolLook>>;
	registerToolOverrides: Record<BuiltinToolName, boolean>;
	/**
	 * Extensions whose replacement of a builtin tool keeps its contract (arguments and
	 * result shape), named by extension path or one of its path segments. Listing one is
	 * explicit consent to render that extension's tool like the native builtin.
	 */
	compatibleToolSources: Partial<Record<BuiltinToolName, string[]>>;
	/** Tools from other extensions, by exact name. */
	customToolOverrides: Record<string, CustomToolDisplayConfig>;
	/** Command-row syntax colors: semantic lexical palette or the host highlighter. */
	bashSyntax: BashSyntaxMode;
	statusIcons: StatusIconSet;
	runningIcon: RunningIcon;
	/** Opt-in: collapsed command lines to show. 0 (the default) always shows the full command. */
	bashCommandPreviewLines: number;
	previewLines: number;
	expandedPreviewMaxLines: number;
	bashCollapsedLines: number;
	diffViewMode: (typeof DIFF_VIEW_MODES)[number];
	diffIndicatorMode: (typeof DIFF_INDICATOR_MODES)[number];
	diffSplitMinWidth: number;
	diffCollapsedLines: number;
	diffWordWrap: boolean;
}
export const DEFAULT_TOOL_DISPLAY_CONFIG: ToolDisplayConfig = {
	enabled: false,
	style: "blocks",
	looks: {},
	registerToolOverrides: {
		read: true,
		write: true,
		edit: true,
		bash: true,
		grep: true,
		find: true,
		ls: true,
	},
	compatibleToolSources: {},
	customToolOverrides: {},
	bashSyntax: "semantic",
	statusIcons: "material",
	runningIcon: "icon",
	bashCommandPreviewLines: 0,
	previewLines: 8,
	expandedPreviewMaxLines: 4000,
	bashCollapsedLines: 10,
	diffViewMode: "auto",
	diffIndicatorMode: "bars",
	diffSplitMinWidth: 120,
	diffCollapsedLines: 24,
	diffWordWrap: true,
};
/** Most sources one builtin tool may list, and the longest source accepted. */
export const MAX_COMPATIBLE_TOOL_SOURCES = 20;
export const MAX_COMPATIBLE_TOOL_SOURCE_LENGTH = 400;
export function isBuiltinToolName(name: string): name is BuiltinToolName {
	return (BUILTIN_TOOL_NAMES as readonly string[]).includes(name);
}
