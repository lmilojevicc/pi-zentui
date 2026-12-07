import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import * as PiCodingAgent from "@earendil-works/pi-coding-agent";
import * as PiTui from "@earendil-works/pi-tui";
import {
	type Component,
	getKeybindings,
	Markdown,
	Spacer,
	Text,
	truncateToWidth,
	visibleWidth,
} from "@earendil-works/pi-tui";
import type { ThinkingStepsComponentConfig, ThinkingStepsMode } from "./config.ts";
import {
	installPrototypePatch,
	isPrototypePatchCurrent,
	type PrototypePatchRegistration,
} from "./prototype-patch-registry.ts";
import { formatThinkingStatus, thinkingStatusLabels } from "./thinking-status.ts";
import {
	THINKING_STEPS_MAX_RETAINED_SOURCE_LENGTH,
	type ThinkingStep,
	type ThinkingStepsParseResult,
	ThinkingStepsParser,
	type ThinkingStepsRejection,
} from "./thinking-steps.ts";

/*
 * The rendered-row folding and lifecycle below are adapted from
 * @99percentpeople/pi-thinking-fold 0.1.9 at commit 555160c.
 *
 * MIT License
 *
 * Copyright (c) 2026 Zach Yuen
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

export const THINKING_EXPERIMENTAL_TAIL_ROWS = 5;
/** Bounds expand/refold ownership to the most recent retained session components. */
export const THINKING_EXPERIMENTAL_MAX_TRACKED_COMPONENTS = 256;
const PATCH_ADAPTER = "thinking-experimental-update-content" as const;
const MAX_TIMINGS = 256;

type PatchableAssistant = {
	contentContainer?: { children?: Component[] };
	hideThinkingBlock?: boolean;
	thinkingVisibilityOverrides?: Map<number, boolean>;
	isStreaming?: boolean;
};

type PrivateAssistantConstructor = {
	prototype: PatchableAssistant & {
		render?: unknown;
		updateContent?: (this: unknown, ...args: unknown[]) => unknown;
	};
};

// This renderer is private and has disappeared from published entrypoints before.
// Resolve it as optional data so a missing/renamed export cannot reject ESM linking.
const AssistantMessageComponent = (
	PiCodingAgent as unknown as { AssistantMessageComponent?: PrivateAssistantConstructor }
).AssistantMessageComponent;
const keyText = PiCodingAgent.keyText;

function requestTerminalRender(): void {
	try {
		// Pi has no public transcript-redraw method. Its TUI owns resize as a full redraw.
		process.stdout.emit("resize");
	} catch {
		// The next native host update will render the already-reconciled children.
	}
}

type HiddenState = { own: boolean; value: boolean | undefined };

type TrackedState = {
	message: AssistantMessage;
	timestamp: number | undefined;
	args: unknown[];
	predecessor: (this: unknown, ...args: unknown[]) => unknown;
	incomplete: boolean;
	nativeHidden: HiddenState;
	folded: boolean;
	structuralCache: ThinkingRunParseCache;
};

type Timing = { startedAt?: number; completedAt?: number };

type KeybindingsShape = {
	getDefinition(action: string): unknown;
	getKeys?(action: string): string[];
	matches(data: string, action: string): boolean;
};

type ToggleInput = Readonly<{
	label: string;
	keys: readonly string[];
	matches: (data: string) => boolean;
	rawFallback: boolean;
}>;

export type ThinkingExperimentalDiagnostics = Readonly<
	{
		trackedComponents: number;
		activeComponents: number;
		lastTimerWork: number;
	} & ThinkingStructuralDegradation
>;

export type ThinkingExperimentalState = Readonly<{
	/** Backward-compatible alias for whole renderer availability. */
	available: boolean;
	rendererAvailable: boolean;
	streamingAvailable: boolean;
	streamingPoisoned: boolean;
	active: boolean;
	activeMode?: ThinkingStepsMode;
	startup: Readonly<ThinkingStepsComponentConfig>;
	displaced: boolean;
	restartRequired: boolean;
	reason?: string;
}>;

export type ThinkingExperimentalApplyResult = Readonly<{
	applied: boolean;
	reason?: string;
}>;

function messageTimestamp(message: AssistantMessage): number | undefined {
	return Number.isFinite(message.timestamp) ? message.timestamp : undefined;
}

function hasThinking(message: AssistantMessage): boolean {
	return message.content.some(
		(content) => content.type === "thinking" && Boolean(content.thinking.trim()),
	);
}

function formatSeconds(milliseconds: number): string {
	return `${(Math.max(0, milliseconds) / 1000).toFixed(1)}s`;
}

type NativeMarkdownShape = {
	text: string;
	paddingX: number;
	paddingY: number;
	theme: ConstructorParameters<typeof Markdown>[3];
	defaultTextStyle?: ConstructorParameters<typeof Markdown>[4];
	options?: ConstructorParameters<typeof Markdown>[5];
};

type AccentTheme = { fg(color: "accent", text: string): string };
type StructuralThinkingMode = Exclude<ThinkingStepsMode, "streaming">;

/*
 * The visual title/connector language below is adapted from pi-thinking-steps d0a59a4.
 *
 * MIT License
 *
 * Copyright (c) 2026 Marc Mironescu / FluxGear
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

const IMAGE_SOURCE_PATTERN = /!\[[^\]]*\]\(/;

function unsafeRenderedRow(source: string, row: string): boolean {
	return (
		IMAGE_SOURCE_PATTERN.test(source) ||
		row.includes("\x1b_G") ||
		/\x1b\]1337;File=/.test(row) ||
		visibleWidth(row) === 0
	);
}

function croppedMarkdownRow(markdown: Markdown, source: string, width: number): string | undefined {
	if (width <= 0) return undefined;
	const rows = markdown.render(width);
	const first = rows[0];
	if (!first || unsafeRenderedRow(source, first)) return undefined;
	if (rows.length > 1) {
		if (width === 1) return "…";
		return `${truncateToWidth(first, width - 1, "")}…`;
	}
	return visibleWidth(first) <= width ? first : truncateToWidth(first, width, "…");
}

/** A width-bounded private replacement for one native contiguous thinking run. */
export class ThinkingStepsRows implements Component {
	private readonly title: Markdown;
	// Content and presentation are constructor-fixed; retain only the last successful layout.
	private renderedCache: { width: number; theme: AccentTheme; rows: string[] } | undefined;
	private readonly labels: Array<
		{ source: string; markdown: Markdown } | { omitted: number; markdown?: undefined }
	>;

	constructor(
		private readonly native: Component,
		private readonly shape: NativeMarkdownShape,
		steps: readonly ThinkingStep[],
		private readonly mode: StructuralThinkingMode,
		private readonly incomplete: boolean,
		private readonly getTheme: () => AccentTheme,
		private readonly onPresentation?: (visible: boolean) => void,
		private readonly onInvalidate?: () => void,
	) {
		const selected = mode === "rail" ? steps : steps.slice(-5);
		this.title = new Markdown(
			"**Thinking**",
			0,
			0,
			shape.theme,
			shape.defaultTextStyle,
			shape.options,
		);
		this.labels = selected.flatMap((step, index) => {
			const omitted = index > 0 ? step.number - (selected[index - 1]?.number ?? 0) - 1 : 0;
			return [
				...(omitted > 0 ? [{ omitted }] : []),
				{
					source: step.label,
					markdown: new Markdown(
						step.label,
						0,
						0,
						shape.theme,
						shape.defaultTextStyle,
						shape.options,
					),
				},
			];
		});
	}

	private renderNative(width: number): string[] {
		this.renderedCache = undefined;
		this.onPresentation?.(false);
		// Hosts may return a read-only view; callers may mutate the returned array.
		return [...this.native.render(width)];
	}

	render(width: number): string[] {
		try {
			let theme: AccentTheme | undefined;
			const cached = this.renderedCache;
			if (cached?.width === width) {
				// The host theme getter is a read-only lookup, including on cache hits.
				theme = this.getTheme();
				if (cached.theme === theme) {
					this.onPresentation?.(true);
					return [...cached.rows];
				}
			}
			const outer = this.shape.paddingX;
			const innerWidth = Math.floor(width) - outer * 2;
			const titleConnector = this.mode === "rail" ? "│ " : "┆ ";
			const titleBudget = innerWidth - visibleWidth(titleConnector);
			const title = croppedMarkdownRow(this.title, "**Thinking**", titleBudget);
			if (!title) return this.renderNative(width);
			const renderedLabels: Array<{ connector: string; label: string }> = [];
			for (const [index, value] of this.labels.entries()) {
				const final = index === this.labels.length - 1;
				const connector =
					this.mode === "rail"
						? final && this.incomplete
							? "│ • "
							: "│ "
						: final
							? this.incomplete
								? "└─ • "
								: "└─ · "
							: "├─ · ";
				const budget = innerWidth - visibleWidth(connector);
				if (!value.markdown) {
					if (budget <= 0) return this.renderNative(width);
					const marker = `… ${value.omitted} ${value.omitted === 1 ? "step" : "steps"} omitted`;
					renderedLabels.push({ connector, label: truncateToWidth(marker, budget, "…") });
					continue;
				}
				const label = croppedMarkdownRow(value.markdown, value.source, budget);
				if (!label) return this.renderNative(width);
				renderedLabels.push({ connector, label });
			}
			theme ??= this.getTheme();
			const left = " ".repeat(outer);
			const right = " ".repeat(outer);
			const rows = [
				`${left}${theme.fg("accent", titleConnector)}${title}${right}`,
				...renderedLabels.map(
					({ connector, label }) => `${left}${theme.fg("accent", connector)}${label}${right}`,
				),
			];
			if (!rows.every((row) => visibleWidth(row) <= width)) return this.renderNative(width);
			this.renderedCache = { width, theme, rows };
			this.onPresentation?.(true);
			// Containers and decorators may mutate their returned array.
			return [...rows];
		} catch {
			return this.renderNative(width);
		}
	}

	invalidate(): void {
		this.renderedCache = undefined;
		this.onInvalidate?.();
		this.native.invalidate();
		this.title.invalidate();
		for (const label of this.labels) label.markdown?.invalidate();
	}
}

/** Pure factory shared by settings previews and the private assistant wrapper. */
export function createThinkingStepsRows(
	native: Component,
	shape: NativeMarkdownShape,
	steps: readonly ThinkingStep[],
	mode: StructuralThinkingMode,
	incomplete: boolean,
	getTheme: () => AccentTheme,
): ThinkingStepsRows {
	return new ThinkingStepsRows(native, shape, steps, mode, incomplete, getTheme);
}

class FoldContext {
	readonly sections: FoldedThinkingSection[] = [];
	private preparedWidth: number | undefined;
	private allocations = new Map<FoldedThinkingSection, string[]>();
	private hidden = false;
	private headerMarkdown: Markdown | undefined;
	private headerText: string | undefined;

	constructor(
		readonly incomplete: boolean,
		readonly header: (hidden: boolean) => string,
		private readonly template: NativeMarkdownShape,
	) {}

	add(section: FoldedThinkingSection): void {
		this.sections.push(section);
	}

	prepare(width: number): void {
		if (this.preparedWidth === width) return;
		const rendered = this.sections.map((section) => section.renderNative(width));
		const total = rendered.reduce((count, rows) => count + rows.length, 0);
		this.hidden = !this.incomplete || total > THINKING_EXPERIMENTAL_TAIL_ROWS;
		let remaining = this.incomplete ? Math.min(total, THINKING_EXPERIMENTAL_TAIL_ROWS) : 0;
		this.allocations = new Map();
		for (let index = rendered.length - 1; index >= 0; index -= 1) {
			const rows = rendered[index] ?? [];
			const take = Math.min(remaining, rows.length);
			this.allocations.set(
				this.sections[index] as FoldedThinkingSection,
				take > 0 ? rows.slice(-take) : [],
			);
			remaining -= take;
		}
		this.preparedWidth = width;
	}

	rowsFor(section: FoldedThinkingSection, width: number): string[] {
		this.prepare(width);
		return this.allocations.get(section) ?? [];
	}

	headerRows(width: number): readonly string[] {
		this.prepare(width);
		const text = this.header(this.hidden);
		if (!this.headerMarkdown) {
			this.headerMarkdown = new Markdown(
				text,
				this.template.paddingX,
				this.template.paddingY,
				this.template.theme,
				this.template.defaultTextStyle,
				this.template.options,
			);
		} else if (text !== this.headerText) {
			this.headerMarkdown.setText(text);
		}
		this.headerText = text;
		return this.headerMarkdown.render(width);
	}

	invalidate(): void {
		this.preparedWidth = undefined;
		this.allocations.clear();
		this.headerMarkdown = undefined;
		this.headerText = undefined;
	}
}

class FoldedThinkingSection implements Component {
	private nativeRows: readonly string[] = [];
	private preparedWidth: number | undefined;

	constructor(
		private readonly native: Markdown,
		private readonly context: FoldContext,
		private readonly first: boolean,
	) {
		context.add(this);
	}

	renderNative(width: number): readonly string[] {
		if (this.preparedWidth !== width) {
			this.nativeRows = this.native.render(width);
			this.preparedWidth = width;
		}
		return this.nativeRows;
	}

	render(width: number): string[] {
		const rows = this.context.rowsFor(this, width);
		return this.first ? [...this.context.headerRows(width), ...rows] : rows;
	}

	invalidate(): void {
		this.native.invalidate();
		this.preparedWidth = undefined;
		this.context.invalidate();
	}
}

function markdownShape(component: Markdown): NativeMarkdownShape | undefined {
	const value = component as unknown as Record<string, unknown>;
	if (
		typeof value.text !== "string" ||
		typeof value.paddingX !== "number" ||
		typeof value.paddingY !== "number" ||
		!value.theme
	)
		return undefined;
	return value as unknown as NativeMarkdownShape;
}

type NativeChildDescriptor =
	| Readonly<{ kind: "markdown"; source: string; thinkingRun?: number }>
	| Readonly<{ kind: "spacer" }>
	| Readonly<{ kind: "text"; markers: readonly string[] }>;

type ThinkingMarkdownMatch = Readonly<{
	index: number;
	markdown: Markdown;
	shape: NativeMarkdownShape;
	run: number;
}>;

type ThinkingMarkdownLayout = Readonly<{
	matches: readonly ThinkingMarkdownMatch[];
	descriptors: readonly NativeChildDescriptor[];
}>;

class NativeThinkingRun implements Component {
	constructor(private readonly children: readonly Component[]) {}

	render(width: number): string[] {
		return this.children.flatMap((child) => child.render(width));
	}

	invalidate(): void {
		for (const child of this.children) child.invalidate();
	}
}

const legacyLengthMarkers = [
	"Error: Model stopped because it reached the maximum output token limit. The response may be incomplete.",
	"Response was truncated before completion.",
] as const;

function hasVisibleContentAfter(message: AssistantMessage, start: number): boolean {
	return message.content
		.slice(start)
		.some(
			(content) =>
				(content.type === "text" && Boolean(content.text.trim())) ||
				(content.type === "thinking" && Boolean(content.thinking.trim())),
		);
}

function trailingDescriptors(message: AssistantMessage): NativeChildDescriptor[] {
	if (message.stopReason === "length") {
		return [{ kind: "spacer" }, { kind: "text", markers: legacyLengthMarkers }];
	}
	if (message.content.some((content) => content.type === "toolCall")) return [];
	if (message.stopReason === "aborted") {
		const marker =
			message.errorMessage && message.errorMessage !== "Request was aborted"
				? message.errorMessage
				: "Operation aborted";
		return [{ kind: "spacer" }, { kind: "text", markers: [marker] }];
	}
	if (message.stopReason === "error") {
		return [
			{ kind: "spacer" },
			{ kind: "text", markers: [`Error: ${message.errorMessage || "Unknown error"}`] },
		];
	}
	return [];
}

/**
 * Mirrors the supported Pi child layout, which coalesces contiguous thinking runs.
 * Tool calls emit no child here, but still terminate a thinking run and suppress
 * trailing errors, so iteration over the original ordered content is required.
 */
function nativeChildLayouts(message: AssistantMessage): NativeChildDescriptor[][] {
	const build = (): NativeChildDescriptor[] => {
		const descriptors: NativeChildDescriptor[] = [];
		let nextRun = 0;
		let contiguousRun: number | undefined;
		if (hasVisibleContentAfter(message, 0)) descriptors.push({ kind: "spacer" });
		for (let index = 0; index < message.content.length; index += 1) {
			const content = message.content[index];
			if (content?.type === "text") {
				contiguousRun = undefined;
				const source = content.text.trim();
				if (source) descriptors.push({ kind: "markdown", source });
				continue;
			}
			if (content?.type !== "thinking") {
				contiguousRun = undefined;
				continue;
			}
			const run = contiguousRun ?? nextRun++;
			contiguousRun = run;
			const blocks: string[] = [];
			for (; index < message.content.length; index += 1) {
				const next = message.content[index];
				if (next?.type !== "thinking") break;
				const source = next.thinking.trim();
				if (source) blocks.push(source);
			}
			index -= 1;
			if (!blocks.length) continue;
			descriptors.push({ kind: "markdown", source: blocks.join("\n\n"), thinkingRun: run });
			if (hasVisibleContentAfter(message, index + 1)) descriptors.push({ kind: "spacer" });
		}
		return [...descriptors, ...trailingDescriptors(message)];
	};
	return [build()];
}

function plainTextMarker(text: string): string {
	return text.replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
}

function exactConstructor(component: Component, expected: { prototype: object }): boolean {
	return Object.getPrototypeOf(component) === expected.prototype;
}

/**
 * Pi 0.85 wraps each thinking run in MouseRegion for click-to-toggle.
 * Duck-type so we do not depend on MouseRegion being a public export.
 */
function unwrapMouseRegion(component: Component): Component {
	const outer = component as unknown as { child?: unknown; onMouse?: unknown };
	const inner = outer.child;
	if (
		typeof outer.onMouse !== "function" ||
		!inner ||
		typeof inner !== "object" ||
		typeof (inner as Component).render !== "function"
	) {
		return component;
	}
	return inner as Component;
}

function matchNativeLayout(
	children: Component[],
	descriptors: NativeChildDescriptor[],
	hiddenRuns?: Map<number, boolean>,
): ThinkingMarkdownLayout | undefined {
	if (children.length !== descriptors.length) return undefined;
	const thinking: ThinkingMarkdownMatch[] = [];
	let nativeThinkingRun = -1;
	let previousThinkingRun: number | undefined;
	for (let index = 0; index < descriptors.length; index += 1) {
		const child = children[index];
		const descriptor = descriptors[index];
		if (!child || !descriptor) return undefined;
		const visible = unwrapMouseRegion(child);
		if (descriptor.kind === "spacer") {
			if (
				!exactConstructor(visible, Spacer) ||
				(visible as unknown as { lines?: unknown }).lines !== 1
			) {
				return undefined;
			}
			continue;
		}
		if (descriptor.kind === "text") {
			if (!exactConstructor(visible, Text)) return undefined;
			const text = (visible as unknown as { text?: unknown }).text;
			if (typeof text !== "string") return undefined;
			const marker = plainTextMarker(text);
			if (!descriptor.markers.includes(marker)) return undefined;
			continue;
		}
		// Pi numbers only rendered runs; structural IDs also count empty runs.
		if (descriptor.thinkingRun !== undefined && descriptor.thinkingRun !== previousThinkingRun) {
			nativeThinkingRun += 1;
			previousThinkingRun = descriptor.thinkingRun;
		}
		// A native per-run click can hide one section while others remain decorated.
		if (
			descriptor.thinkingRun !== undefined &&
			hiddenRuns?.get(nativeThinkingRun) === true &&
			visible !== child &&
			exactConstructor(visible, Text)
		)
			continue;
		if (!exactConstructor(visible, Markdown)) return undefined;
		const shape = markdownShape(visible as Markdown);
		if (!shape || shape.text !== descriptor.source) return undefined;
		if (descriptor.thinkingRun !== undefined) {
			thinking.push({
				index,
				markdown: visible as Markdown,
				shape,
				run: descriptor.thinkingRun,
			});
		}
	}
	return { matches: thinking, descriptors };
}

function thinkingMarkdownLayout(
	children: Component[],
	message: AssistantMessage,
	hiddenRuns?: Map<number, boolean>,
): ThinkingMarkdownLayout | undefined {
	for (const descriptors of nativeChildLayouts(message)) {
		const layout = matchNativeLayout(children, descriptors, hiddenRuns);
		if (layout) return layout;
	}
	return undefined;
}

function writableOwnChildren(
	instance: PatchableAssistant,
): { container: { children?: Component[] }; children: Component[] } | undefined {
	const container = instance.contentContainer;
	if (!container) return undefined;
	const descriptor = Object.getOwnPropertyDescriptor(container, "children");
	if (
		!descriptor ||
		!("value" in descriptor) ||
		descriptor.writable !== true ||
		!Array.isArray(descriptor.value)
	)
		return undefined;
	return { container, children: descriptor.value };
}

export function hasThinkingExperimentalMarkdownIdentity(
	instance: object,
	message: AssistantMessage,
): boolean {
	const owned = writableOwnChildren(instance as PatchableAssistant);
	return Boolean(owned && thinkingMarkdownLayout(owned.children, message) !== undefined);
}

function activeThinkingRun(message: AssistantMessage, incomplete: boolean): number | undefined {
	if (!incomplete || message.content.at(-1)?.type !== "thinking") return undefined;
	let nextRun = 0;
	let contiguousRun: number | undefined;
	for (const content of message.content) {
		if (content.type !== "thinking") {
			contiguousRun = undefined;
			continue;
		}
		contiguousRun ??= nextRun++;
	}
	return contiguousRun;
}

type ThinkingRunParseEntry = {
	/** Trailing window of the parsed source (the whole source while it fits the budget). */
	source: string;
	sourceStart: number;
	sourceLength: number;
	head: string;
	parser: ThinkingStepsParser;
	/** Absent while the latest source is rejected; the parser may still resume from a longer one. */
	result: ThinkingStepsParseResult | undefined;
	rejection: ThinkingStepsRejection | undefined;
	active: boolean;
	token: symbol;
	presented: boolean;
	steps: readonly ThinkingStep[];
};

/**
 * Shown labels must persist, except that the last may finish streaming. Labels appended in the
 * same frame that opens a fence are accepted only when an image cannot hide behind them.
 */
function continuesShownSteps(
	shown: readonly ThinkingStep[],
	next: readonly ThinkingStep[],
): boolean {
	const last = shown.at(-1)?.number;
	if (last === undefined) return false;
	const labels = new Map(shown.map((step) => [step.number, step.label]));
	return next.every((step) => {
		if (step.number > last) return !IMAGE_SOURCE_PATTERN.test(step.label);
		const label = labels.get(step.number);
		if (label === undefined) return false;
		return step.number === last ? step.label.startsWith(label) : step.label === label;
	});
}

type ParsedThinkingRun = ThinkingRunParseEntry & { result: ThinkingStepsParseResult };

export type ThinkingStructuralDegradation = Readonly<{
	/** Runs currently rendered natively because their structure could not be parsed. */
	fallbackRuns: number;
	lastFallbackReason?: ThinkingStepsRejection;
	/** Steps parsed but not shown, and labels shortened, across the cached runs. */
	omittedSteps: number;
	clampedLabels: number;
}>;

const SOURCE_HEAD_LENGTH = 128;

/**
 * Per-component parse state, shared source budget across runs; never retains rendered/theme-colored
 * rows. Longer sources keep only a verification window: the settled prefix lives in the parser.
 */
class ThinkingRunParseCache {
	private entries = new Map<number, ThinkingRunParseEntry>();
	private fallbacks = new Map<number, ThinkingStepsRejection>();

	clear(): void {
		this.entries.clear();
		this.fallbacks.clear();
	}

	retainRuns(runs: ReadonlySet<number>): void {
		for (const run of this.entries.keys()) if (!runs.has(run)) this.entries.delete(run);
		for (const run of this.fallbacks.keys()) if (!runs.has(run)) this.fallbacks.delete(run);
	}

	degradation(): ThinkingStructuralDegradation {
		let omittedSteps = 0;
		let clampedLabels = 0;
		for (const entry of this.entries.values()) {
			omittedSteps += entry.result?.omittedSteps ?? 0;
			clampedLabels += entry.result?.clampedLabels ?? 0;
		}
		const lastFallbackReason = [...this.fallbacks.values()].at(-1);
		return {
			fallbackRuns: this.fallbacks.size,
			...(lastFallbackReason ? { lastFallbackReason } : {}),
			omittedSteps,
			clampedLabels,
		};
	}

	presentationListener(run: number, token: symbol): (visible: boolean) => void {
		return (visible) => {
			const entry = this.entries.get(run);
			if (entry?.token === token) entry.presented = visible;
		};
	}

	/** True when `source` only appends to the text the entry was parsed from. */
	private static extends(entry: ThinkingRunParseEntry, source: string): boolean {
		return (
			source.length >= entry.sourceLength &&
			source.startsWith(entry.head) &&
			source.startsWith(entry.source, entry.sourceStart)
		);
	}

	parse(run: number, source: string, active: boolean): ParsedThinkingRun | undefined {
		const previous = this.entries.get(run);
		const appendOnly = previous !== undefined && ThinkingRunParseCache.extends(previous, source);
		const unchanged = appendOnly && previous.sourceLength === source.length;
		if (unchanged && previous.active === active) return this.settle(run, previous);
		const parser = appendOnly ? previous.parser : new ThinkingStepsParser();
		let result: ThinkingStepsParseResult | undefined;
		let rejection: ThinkingStepsRejection | undefined;
		if (unchanged) {
			({ result, rejection } = previous);
		} else {
			const advance = parser.advance(source);
			if ("result" in advance) result = advance.result;
			else rejection = advance.rejection;
		}
		this.entries.delete(run);
		const sourceStart = Math.max(0, source.length - THINKING_STEPS_MAX_RETAINED_SOURCE_LENGTH);
		const entry: ThinkingRunParseEntry = {
			source: source.slice(sourceStart),
			sourceStart,
			sourceLength: source.length,
			head: source.slice(0, SOURCE_HEAD_LENGTH),
			parser,
			result,
			rejection,
			active,
			token: Symbol(),
			presented: false,
			steps: result?.steps ?? [],
		};
		// Only an already displayed, append-only active run may survive unfinished syntax.
		if (
			result &&
			active &&
			previous?.active &&
			previous.presented &&
			appendOnly &&
			continuesShownSteps(previous.steps, entry.steps)
		)
			entry.presented = true;
		this.entries.set(run, entry);
		let size = 0;
		for (const value of this.entries.values()) size += value.source.length;
		while (size > THINKING_STEPS_MAX_RETAINED_SOURCE_LENGTH) {
			const oldest = this.entries.entries().next().value;
			if (!oldest) break;
			size -= oldest[1].source.length;
			this.entries.delete(oldest[0]);
		}
		return this.settle(run, entry);
	}

	private settle(run: number, entry: ThinkingRunParseEntry): ParsedThinkingRun | undefined {
		if (entry.result) {
			this.fallbacks.delete(run);
			return entry as ParsedThinkingRun;
		}
		this.fallbacks.set(run, entry.rejection ?? "empty");
		return undefined;
	}
}

function replaceThinkingChildren(
	instance: PatchableAssistant,
	message: AssistantMessage,
	mode: ThinkingStepsMode,
	incomplete: boolean,
	header: (hidden: boolean) => string,
	getTheme: () => AccentTheme,
	structuralCache: ThinkingRunParseCache,
): boolean {
	const owned = writableOwnChildren(instance);
	if (!owned) return false;
	const { container, children } = owned;
	const layout = thinkingMarkdownLayout(children, message, instance.thinkingVisibilityOverrides);
	if (!layout) return false;
	structuralCache.retainRuns(new Set(layout.matches.map((match) => match.run)));
	if (layout.matches.length === 0) return true;
	const replacements = new Map<number, Component>();
	const removals = new Set<number>();
	if (mode === "streaming") {
		structuralCache.clear();
		const template = layout.matches[0]?.shape;
		if (!template) return false;
		const context = new FoldContext(incomplete, header, template);
		for (const [position, match] of layout.matches.entries()) {
			replacements.set(
				match.index,
				new FoldedThinkingSection(match.markdown, context, position === 0),
			);
		}
	} else {
		const runs = new Map<number, ThinkingMarkdownMatch[]>();
		for (const match of layout.matches) {
			const matches = runs.get(match.run) ?? [];
			matches.push(match);
			runs.set(match.run, matches);
		}
		const activeRun = activeThinkingRun(message, incomplete);
		for (const [run, matches] of runs) {
			const first = matches[0];
			const last = matches.at(-1);
			if (!first || !last) continue;
			const source = matches.map((match) => match.shape.text).join("\n\n");
			const entry = structuralCache.parse(run, source, run === activeRun);
			if (!entry || (entry.result.unfinished && (!entry.active || !entry.presented))) continue;
			const steps = entry.result.steps;
			const nativeChildren = children.slice(first.index, last.index + 1);
			const native =
				nativeChildren.length === 1 ? first.markdown : new NativeThinkingRun(nativeChildren);
			replacements.set(
				first.index,
				new ThinkingStepsRows(
					native,
					{ ...first.shape, text: source },
					steps,
					mode,
					run === activeRun,
					getTheme,
					structuralCache.presentationListener(run, entry.token),
					() => structuralCache.clear(),
				),
			);
			for (let index = first.index + 1; index <= last.index; index += 1) removals.add(index);
		}
	}
	if (replacements.size === 0) return true;
	const nextChildren = children.flatMap((child, index) => {
		const replacement = replacements.get(index);
		if (replacement) {
			// Keep the native callback and child-first mouse dispatch. The replacement
			// retains the inner Markdown, not this wrapper, so no render cycle forms.
			if (unwrapMouseRegion(child) !== child) {
				const slot = Object.getOwnPropertyDescriptor(child, "child");
				if (!slot || !("value" in slot) || !slot.writable) return [child];
				(child as unknown as { child: Component }).child = replacement;
				return [child];
			}
			return [replacement];
		}
		return removals.has(index) ? [] : [child];
	});
	container.children = nextChildren;
	return true;
}

function eventType(event: unknown): string | undefined {
	if (!event || typeof event !== "object") return undefined;
	const nested = (event as { assistantMessageEvent?: unknown }).assistantMessageEvent;
	if (!nested || typeof nested !== "object") return undefined;
	const type = (nested as { type?: unknown }).type;
	return typeof type === "string" ? type : undefined;
}

function assistantMessage(event: unknown): AssistantMessage | undefined {
	if (!event || typeof event !== "object") return undefined;
	const message = (event as { message?: unknown }).message;
	if (
		!message ||
		typeof message !== "object" ||
		(message as { role?: unknown }).role !== "assistant"
	)
		return undefined;
	return message as AssistantMessage;
}

function beginsThinkingPhase(type: string | undefined): boolean {
	return type === "thinking_start" || type === "thinking_delta";
}

function endsThinkingPhase(type: string | undefined): boolean {
	return (
		type === "thinking_end" ||
		type === "text_start" ||
		type === "text_delta" ||
		type === "toolcall_start" ||
		type === "toolcall_delta"
	);
}

function hiddenState(instance: PatchableAssistant): HiddenState {
	return {
		own: Object.hasOwn(instance, "hideThinkingBlock"),
		value: typeof instance.hideThinkingBlock === "boolean" ? instance.hideThinkingBlock : undefined,
	};
}

function setHiddenState(instance: PatchableAssistant, state: HiddenState): void {
	if (state.own) instance.hideThinkingBlock = state.value;
	else delete instance.hideThinkingBlock;
}

function renderWithHiddenState(
	instance: PatchableAssistant,
	predecessor: (this: unknown, ...args: unknown[]) => unknown,
	args: unknown[],
	hidden: HiddenState,
): unknown {
	const current = hiddenState(instance);
	try {
		instance.hideThinkingBlock = hidden.value;
		return Reflect.apply(predecessor, instance, args);
	} finally {
		setHiddenState(instance, current);
	}
}

function isKeyRelease(data: string): boolean {
	const publicCheck = (PiTui as unknown as { isKeyRelease?: (value: string) => boolean })
		.isKeyRelease;
	if (typeof publicCheck === "function") {
		try {
			if (publicCheck(data)) return true;
		} catch {
			// Continue with the protocol's structural event marker.
		}
	}
	return /^\x1b\[[0-9]+(?:;[0-9]+)?(?::3)?u$/.test(data) && /:3u$/.test(data);
}

/** Owns the opt-in private renderer wrapper for one Zentui extension/session lifecycle. */
export class ThinkingExperimentalController {
	private installed = false;
	private active = false;
	private displaced = false;
	private restartRequired = false;
	private unavailableReason: string | undefined;
	private streamingUnavailableReason: string | undefined;
	private streamingListenerPoisoned = false;
	private disposed = false;
	private resourceToken = 0;
	private timerToken = 0;
	private patchRegistration: PrototypePatchRegistration | undefined;
	private context: ExtensionContext | undefined;
	private stopInput: (() => void) | undefined;
	private interval: ReturnType<typeof setInterval> | undefined;
	private expanded = false;
	private toggleInput: ToggleInput | undefined;
	private tracked = new Set<WeakRef<object>>();
	private activeComponents = new Set<WeakRef<object>>();
	private references = new WeakMap<object, WeakRef<object>>();
	private states = new WeakMap<object, TrackedState>();
	private timings = new Map<number, Timing>();
	private lastTimerWork = 0;
	private currentMessage: AssistantMessage | undefined;
	private rerendering = false;
	private shapeFailureDuringRerender: string | undefined;
	private startup: ThinkingStepsComponentConfig = { enabled: false, mode: "tree" };
	private activeMode: ThinkingStepsMode | undefined;

	constructor(
		private readonly getConfig: () => ThinkingStepsComponentConfig,
		private readonly requestRender: () => void = requestTerminalRender,
		private readonly now: () => number = Date.now,
		private readonly getHostKeybindings:
			| (() => KeybindingsShape | undefined)
			| undefined = typeof getKeybindings === "function" ? getKeybindings : undefined,
		private readonly getHostKeyText: ((action: string) => string) | undefined = typeof keyText ===
		"function"
			? (action) => keyText(action as never)
			: undefined,
	) {
		const prototype = AssistantMessageComponent?.prototype;
		if (
			!prototype ||
			typeof (prototype as { updateContent?: unknown }).updateContent !== "function" ||
			typeof (prototype as { render?: unknown }).render !== "function"
		) {
			this.unavailableReason = "Pi's private AssistantMessageComponent renderer is unavailable";
		}
	}

	get state(): ThinkingExperimentalState {
		this.checkDisplacement();
		const rendererAvailable = !this.unavailableReason && !this.displaced;
		const reason = this.displaced
			? "Private renderer patch ownership was displaced"
			: (this.unavailableReason ?? this.streamingUnavailableReason);
		return Object.freeze({
			available: rendererAvailable,
			rendererAvailable,
			streamingAvailable: !this.streamingUnavailableReason,
			streamingPoisoned: this.streamingListenerPoisoned,
			active: this.active && !this.displaced,
			...(this.activeMode ? { activeMode: this.activeMode } : {}),
			startup: Object.freeze({ ...this.startup }),
			displaced: this.displaced,
			restartRequired: this.restartRequired,
			...(reason ? { reason } : {}),
		});
	}

	private failureResult(): ThinkingExperimentalApplyResult {
		return {
			applied: false,
			reason: formatThinkingStatus(thinkingStatusLabels(this.getConfig(), this.state)),
		};
	}

	get diagnostics(): ThinkingExperimentalDiagnostics {
		const tracked = this.trackedEntries();
		let fallbackRuns = 0;
		let omittedSteps = 0;
		let clampedLabels = 0;
		let lastFallbackReason: ThinkingStepsRejection | undefined;
		for (const [, state] of tracked) {
			const degradation = state.structuralCache.degradation();
			fallbackRuns += degradation.fallbackRuns;
			omittedSteps += degradation.omittedSteps;
			clampedLabels += degradation.clampedLabels;
			lastFallbackReason = degradation.lastFallbackReason ?? lastFallbackReason;
		}
		return Object.freeze({
			trackedComponents: tracked.length,
			activeComponents: this.activeEntries().length,
			lastTimerWork: this.lastTimerWork,
			fallbackRuns,
			...(lastFallbackReason ? { lastFallbackReason } : {}),
			omittedSteps,
			clampedLabels,
		});
	}

	/** Activates the private renderer during session startup, before transcript restoration. */
	startSession(ctx: ExtensionContext): ThinkingExperimentalApplyResult {
		this.disposed = false;
		this.resourceToken += 1;
		this.streamingUnavailableReason = undefined;
		this.streamingListenerPoisoned = false;
		if (ctx.hasUI && (ctx.mode === undefined || ctx.mode === "tui")) this.context = ctx;
		this.startup = { ...this.getConfig() };
		this.restartRequired = false;
		this.activeMode = undefined;
		if (!this.startup.enabled) return { applied: true };
		if (!this.context) {
			this.unavailableReason = "Thinking (Experimental) requires a TUI session";
			this.restartRequired = true;
			return this.failureResult();
		}
		if (this.unavailableReason) {
			this.restartRequired = true;
			return this.failureResult();
		}
		if (this.startup.mode === "streaming" && !this.resolveToggleInput()) {
			this.restartRequired = true;
			return this.failureResult();
		}
		if (!this.install()) {
			this.unavailableReason ??= "Experimental renderer unavailable; using native thinking";
			this.restartRequired = true;
			return this.failureResult();
		}
		if (this.checkDisplacement()) {
			this.restartRequired = true;
			return this.failureResult();
		}
		if (this.startup.mode === "streaming") {
			const acquired = this.acquireStreamingResources();
			if (!acquired.applied) {
				this.restartRequired = true;
				return this.failureResult();
			}
		}
		this.active = true;
		this.activeMode = this.startup.mode;
		return { applied: true };
	}

	/** Applies healthy installed transitions while preserving persistence as the authority. */
	reconcile(): ThinkingExperimentalApplyResult {
		const desired = this.getConfig();
		if (!desired.enabled) {
			this.restartRequired = false;
			return this.active ? this.deactivate() : { applied: true };
		}
		if (this.active && this.activeMode === desired.mode) {
			this.restartRequired = false;
			return { applied: true };
		}
		if (
			!this.active ||
			!this.installed ||
			this.displaced ||
			this.unavailableReason ||
			this.checkDisplacement()
		) {
			this.restartRequired = true;
			return this.failureResult();
		}
		const previousMode = this.activeMode;
		if (!previousMode) {
			this.restartRequired = true;
			return this.failureResult();
		}
		if (desired.mode === "streaming") {
			// Streaming owns terminal input and a timer. Never acquire either from a
			// settings callback: entering Streaming is an explicit restart boundary.
			this.restartRequired = true;
			return this.failureResult();
		}
		const streamingCleanupSucceeded =
			previousMode !== "streaming" || this.releaseStreamingResources();
		this.expanded = false;
		this.activeMode = desired.mode;
		this.restartRequired = false;
		for (const [, state] of this.trackedEntries()) state.structuralCache.clear();
		this.rerenderTracked();
		const result = this.liveTransitionResult(desired.mode);
		if (!result.applied || streamingCleanupSucceeded) return result;
		return {
			applied: true,
			reason: formatThinkingStatus(thinkingStatusLabels(this.getConfig(), this.state)),
		};
	}

	private liveTransitionResult(mode: ThinkingStepsMode): ThinkingExperimentalApplyResult {
		if (this.active && this.activeMode === mode && !this.displaced && !this.unavailableReason) {
			return { applied: true };
		}
		this.restartRequired = true;
		if (!this.unavailableReason && !this.streamingUnavailableReason) {
			this.unavailableReason = "Experimental renderer failed during the live transition";
		}
		return this.failureResult();
	}

	private install(): boolean {
		if (this.unavailableReason) return false;
		if (this.installed) return !this.displaced;
		if (this.displaced) return false;
		const prototype = AssistantMessageComponent?.prototype;
		if (!prototype) {
			this.unavailableReason = "Pi's private AssistantMessageComponent renderer is unavailable";
			return false;
		}
		try {
			this.patchRegistration = installPrototypePatch(
				prototype,
				"updateContent",
				PATCH_ADAPTER,
				({ predecessor, receiver, args }) => {
					const component = receiver as object;
					const dropFailedPredecessor = () => {
						try {
							this.dropComponent(component, true);
						} catch {
							// Preserve the predecessor's exact thrown value over bookkeeping failures.
						}
					};
					const renderNative = () => {
						try {
							return Reflect.apply(predecessor, receiver, args);
						} catch (error) {
							dropFailedPredecessor();
							throw error;
						}
					};
					const renderNativeWithHiddenState = (
						instance: PatchableAssistant,
						hidden: HiddenState,
					) => {
						try {
							return renderWithHiddenState(instance, predecessor, args, hidden);
						} catch (error) {
							dropFailedPredecessor();
							throw error;
						}
					};
					if (!this.active || this.checkDisplacement()) return renderNative();
					const instance = receiver as PatchableAssistant;
					const message = args[0] as AssistantMessage | undefined;
					if (!message || !Array.isArray(message.content) || !hasThinking(message)) {
						const nativeResult = renderNative();
						this.declineOwnership(component);
						return nativeResult;
					}
					// Host-driven calls are the authority for Pi's latest hidden preference.
					// Controller rerenders bypass this wrapper and therefore cannot overwrite it.
					const nativeHidden = hiddenState(instance);
					const mode = this.activeMode;
					if (!mode) {
						const nativeResult = renderNative();
						this.declineOwnership(component);
						return nativeResult;
					}
					// The predecessor is outside decoration error containment. Its exact exception,
					// including object identity, remains authoritative to the host.
					const nativeResult =
						mode === "streaming"
							? renderNativeWithHiddenState(instance, {
									own: true,
									value: false,
								})
							: renderNative();
					if (mode !== "streaming" && nativeHidden.value === true) {
						this.declineOwnership(component);
						return nativeResult;
					}
					try {
						const timestamp = messageTimestamp(message);
						const timing = timestamp === undefined ? undefined : this.timings.get(timestamp);
						const streamingArgument = args[1];
						const streaming =
							typeof streamingArgument === "boolean"
								? streamingArgument
								: instance.isStreaming === true ||
									message.stopReason === undefined ||
									(message.stopReason as string) === "pending" ||
									(timing?.startedAt !== undefined && timing.completedAt === undefined);
						const incomplete = streaming && timing?.completedAt === undefined;
						if (!writableOwnChildren(instance)) {
							this.failShape("Pi's private assistant renderer shape is incompatible");
							return nativeResult;
						}
						const trackedState = this.track(
							component,
							message,
							args,
							predecessor,
							incomplete,
							nativeHidden,
						);
						// Tracking can synchronously acquire the first Streaming timer. If that
						// transaction fails, failActiveStreaming has already restored native UI.
						if (
							!this.active ||
							this.activeMode !== mode ||
							this.displaced ||
							this.unavailableReason ||
							this.states.get(component) !== trackedState ||
							(mode === "streaming" && (this.streamingListenerPoisoned || !this.stopInput))
						)
							return nativeResult;
						if (mode === "streaming" && this.expanded) return nativeResult;
						if (
							!replaceThinkingChildren(
								instance,
								message,
								mode,
								incomplete,
								(hidden) => this.headerFor(message, incomplete, hidden),
								() => {
									const theme = this.context?.ui.theme as unknown as AccentTheme | undefined;
									if (!theme || typeof theme.fg !== "function")
										throw new Error("theme unavailable");
									return theme;
								},
								trackedState.structuralCache,
							)
						) {
							this.failShape("Pi's private assistant renderer shape is incompatible");
							return nativeResult;
						}
						const state = this.states.get(component);
						if (state) state.folded = true;
						return nativeResult;
					} catch {
						this.declineOwnership(component);
						return nativeResult;
					}
				},
				() => {
					this.checkDisplacement();
				},
			);
			this.installed = true;
			return true;
		} catch (error) {
			this.unavailableReason =
				error instanceof Error ? error.message : "Private renderer patch installation failed";
			return false;
		}
	}

	private track(
		component: object,
		message: AssistantMessage,
		args: unknown[],
		predecessor: (this: unknown, ...args: unknown[]) => unknown,
		incomplete: boolean,
		nativeHidden: HiddenState,
	): TrackedState {
		const previous = this.states.get(component);
		const structuralCache =
			previous &&
			(previous.timestamp !== undefined
				? previous.timestamp === messageTimestamp(message)
				: previous.message === message) &&
			previous.incomplete === incomplete
				? previous.structuralCache
				: new ThinkingRunParseCache();
		const trackedState: TrackedState = {
			message,
			timestamp: messageTimestamp(message),
			args: [...args],
			predecessor,
			incomplete,
			nativeHidden,
			folded: false,
			structuralCache,
		};
		this.states.set(component, trackedState);
		let reference = this.references.get(component);
		if (!reference) {
			reference = new WeakRef(component);
			this.references.set(component, reference);
			this.tracked.add(reference);
		}
		if (incomplete) this.activeComponents.add(reference);
		else this.activeComponents.delete(reference);
		this.enforceTrackedCapacity();
		const timestamp = messageTimestamp(message);
		if (timestamp !== undefined) {
			const timing = this.timings.get(timestamp);
			if (timing?.completedAt !== undefined) {
				const state = this.states.get(component);
				if (state) state.incomplete = false;
			}
			if (incomplete && timing?.completedAt === undefined && !timing?.startedAt) {
				this.setTiming(timestamp, { ...timing, startedAt: this.now() });
			}
			if (!incomplete && timing?.startedAt !== undefined && timing.completedAt === undefined) {
				this.setTiming(timestamp, { ...timing, completedAt: this.now() });
			}
		}
		this.pruneTimings();
		this.reconcileTimer();
		return trackedState;
	}

	private headerFor(message: AssistantMessage, incomplete: boolean, hidden: boolean): string {
		const timestamp = messageTimestamp(message);
		const timing = timestamp === undefined ? undefined : this.timings.get(timestamp);
		const hint = hidden ? `  (${this.toggleKey()} to expand)` : "";
		if (incomplete) {
			const duration = timing?.startedAt === undefined ? 0 : this.now() - timing.startedAt;
			return `Thinking ${formatSeconds(duration)}${hint}`;
		}
		if (timing?.startedAt !== undefined && timing.completedAt !== undefined) {
			return `Thought for ${formatSeconds(timing.completedAt - timing.startedAt)}${hint}`;
		}
		return `Thought${hint}`;
	}

	private toggleKey(): string {
		return this.toggleInput?.label ?? "configured thinking toggle";
	}

	private resolveToggleInput(): boolean {
		if (this.streamingListenerPoisoned) return false;
		if (this.toggleInput) return true;
		const action = "app.thinking.toggle";
		if (!this.getHostKeybindings) {
			this.toggleInput = {
				label: "ctrl+t",
				keys: ["ctrl+t"],
				matches: (data) => {
					const parseKey = (PiTui as unknown as { parseKey?: (value: string) => string }).parseKey;
					return data === "\x14" || (typeof parseKey === "function" && parseKey(data) === "ctrl+t");
				},
				rawFallback: true,
			};
			return true;
		}
		let keybindings: KeybindingsShape | undefined;
		try {
			keybindings = this.getHostKeybindings();
		} catch {
			return this.failToggleCapability("Pi's thinking-toggle keybinding discovery failed");
		}
		if (!keybindings) {
			this.toggleInput = {
				label: "ctrl+t",
				keys: ["ctrl+t"],
				matches: (data) => data === "\x14",
				rawFallback: true,
			};
			return true;
		}
		if (
			typeof keybindings.getDefinition !== "function" ||
			typeof keybindings.matches !== "function"
		)
			return this.failToggleCapability("Pi's thinking-toggle keybinding APIs are incompatible");
		let definition: unknown;
		try {
			definition = keybindings.getDefinition(action);
		} catch {
			return this.failToggleCapability("Pi's thinking-toggle action discovery failed");
		}
		// Hosts predating the action have no discoverable action API, so retain their raw default.
		if (definition === undefined || definition === null) {
			this.toggleInput = {
				label: "ctrl+t",
				keys: ["ctrl+t"],
				matches: (data) => data === "\x14",
				rawFallback: true,
			};
			return true;
		}
		if (typeof keybindings.getKeys !== "function")
			return this.failToggleCapability("Pi's thinking-toggle configured bindings are unavailable");
		let keys: string[];
		let label: string;
		try {
			keys = keybindings.getKeys(action);
			label = this.getHostKeyText?.(action) ?? "";
		} catch {
			return this.failToggleCapability("Pi's thinking-toggle binding discovery failed");
		}
		if (
			!Array.isArray(keys) ||
			keys.length === 0 ||
			keys.some((key) => typeof key !== "string" || key.length === 0)
		)
			return this.failToggleCapability("Pi's thinking-toggle has no usable configured binding");
		this.toggleInput = {
			label: label.trim() || keys.join("/"),
			keys: [...keys],
			matches: (data) => keybindings?.matches(data, action) === true,
			rawFallback: false,
		};
		return true;
	}

	private failToggleCapability(reason: string): false {
		this.poisonStreamingListener(reason);
		return false;
	}

	private poisonStreamingListener(
		reason = "Pi's terminal input listener cleanup is unavailable",
	): void {
		this.streamingListenerPoisoned = true;
		this.streamingUnavailableReason = reason;
		this.toggleInput = undefined;
	}

	private cleanupInput(stopInput: (() => void) | undefined): boolean {
		if (!stopInput) return true;
		try {
			stopInput();
			return true;
		} catch {
			this.poisonStreamingListener();
			return false;
		}
	}

	private failActiveStreaming(reason: string): void {
		// Invalidate first so a retained or currently executing callback can never act again.
		this.resourceToken += 1;
		this.releaseStreamingResources();
		this.poisonStreamingListener(reason);
		this.active = false;
		this.activeMode = undefined;
		this.restartRequired = true;
		this.rerenderTracked(true, true);
		this.clearTrackedSnapshots();
		this.clearLiveState();
	}

	private acquireStreamingResources(): { applied: boolean; reason?: string } {
		if (this.stopInput || this.interval) {
			return { applied: false, reason: "Experimental input resources are already owned" };
		}
		if (this.streamingListenerPoisoned) {
			return {
				applied: false,
				reason:
					this.streamingUnavailableReason ?? "Pi's terminal input listener cleanup is unavailable",
			};
		}
		if (!this.context || !this.toggleInput) {
			return { applied: false, reason: "Experimental input handling is unavailable" };
		}
		const token = ++this.resourceToken;
		let stopInput: unknown;
		try {
			stopInput = this.context.ui.onTerminalInput((data) => {
				if (
					this.disposed ||
					token !== this.resourceToken ||
					!this.active ||
					this.activeMode !== "streaming" ||
					this.checkDisplacement()
				)
					return;
				const input = this.toggleInput;
				if (!input) return;
				let matches = false;
				try {
					matches = input.matches(data);
					if (!matches && !input.rawFallback && isKeyRelease(data)) {
						const parseKey = (PiTui as unknown as { parseKey?: (value: string) => string })
							.parseKey;
						const parsed = typeof parseKey === "function" ? parseKey(data) : undefined;
						matches = parsed !== undefined && input.keys.includes(parsed);
					}
				} catch {
					this.failActiveStreaming("Pi's thinking-toggle matcher failed at runtime");
					return;
				}
				if (!matches) return;
				if (!isKeyRelease(data)) {
					this.expanded = !this.expanded;
					this.rerenderTracked();
				}
				return { consume: true };
			});
		} catch {
			// Registration may retain the callback before throwing. Invalidate it and never
			// attempt another registration in this session because ownership is unknowable.
			this.resourceToken += 1;
			this.poisonStreamingListener("Pi's terminal input listener registration is unavailable");
			return { applied: false, reason: this.streamingUnavailableReason };
		}
		if (typeof stopInput !== "function") {
			// The host may have retained the callback without giving us a release mechanism.
			// Poison Streaming for this session and leave that callback permanently inert.
			this.resourceToken += 1;
			this.poisonStreamingListener();
			return { applied: false, reason: this.streamingUnavailableReason };
		}
		const releaseInput = stopInput as () => void;
		let interval: ReturnType<typeof setInterval> | undefined;
		try {
			if (this.activeEntries().length > 0) interval = this.createStreamingTimer(token);
		} catch {
			// Registration succeeded but the acquisition transaction did not. Invalidate the
			// candidate callback before cleanup and poison Streaming even when cleanup succeeds.
			this.resourceToken += 1;
			this.cleanupInput(releaseInput);
			this.poisonStreamingListener("Pi's thinking timer is unavailable");
			return { applied: false, reason: this.streamingUnavailableReason };
		}
		this.stopInput = releaseInput;
		this.interval = interval;
		return { applied: true };
	}

	private createStreamingTimer(resourceToken = this.resourceToken): ReturnType<typeof setInterval> {
		const timerToken = ++this.timerToken;
		return setInterval(() => {
			// Timer/resource release invalidates callbacks before attempting host cleanup.
			// A host that throws from clearInterval may retain this callback, so stale
			// callbacks must be wholly inert while a later release retries the same handle.
			if (
				this.disposed ||
				resourceToken !== this.resourceToken ||
				timerToken !== this.timerToken ||
				!this.active ||
				this.activeMode !== "streaming"
			)
				return;
			if (this.checkDisplacement()) return;
			this.refreshActiveHeaders();
			this.reconcileTimer();
		}, 1000);
	}

	private releaseStreamingResources(): boolean {
		this.resourceToken += 1;
		const timerCleanupSucceeded = this.stopTimer();
		const stopInput = this.stopInput;
		this.stopInput = undefined;
		const inputCleanupSucceeded = this.cleanupInput(stopInput);
		return timerCleanupSucceeded && inputCleanupSucceeded;
	}

	private trackedEntries(): Array<[object, TrackedState]> {
		const entries: Array<[object, TrackedState]> = [];
		for (const reference of this.tracked) {
			const component = reference.deref();
			if (!component) {
				this.tracked.delete(reference);
				this.activeComponents.delete(reference);
				continue;
			}
			const state = this.states.get(component);
			if (state) entries.push([component, state]);
			else {
				this.tracked.delete(reference);
				this.activeComponents.delete(reference);
				this.references.delete(component);
			}
		}
		return entries;
	}

	private activeEntries(): Array<[object, TrackedState]> {
		const entries: Array<[object, TrackedState]> = [];
		for (const reference of this.activeComponents) {
			const component = reference.deref();
			if (!component) {
				this.activeComponents.delete(reference);
				this.tracked.delete(reference);
				continue;
			}
			const state = this.states.get(component);
			if (state?.incomplete) entries.push([component, state]);
			else this.activeComponents.delete(reference);
		}
		return entries;
	}

	private declineOwnership(component: object): void {
		try {
			this.dropComponent(component, true);
		} catch {
			// Native already completed; private bookkeeping must fail open.
		}
	}

	private dropComponent(component: object, dropTiming = false): void {
		const state = this.states.get(component);
		const reference = this.references.get(component);
		if (reference) {
			this.tracked.delete(reference);
			this.activeComponents.delete(reference);
		}
		this.references.delete(component);
		this.states.delete(component);
		if (!dropTiming || !state) return;
		const timestamp = messageTimestamp(state.message);
		if (timestamp === undefined) return;
		const stillReferenced = this.trackedEntries().some(
			([, tracked]) => messageTimestamp(tracked.message) === timestamp,
		);
		if (!stillReferenced) this.timings.delete(timestamp);
		if (this.currentMessage && messageTimestamp(this.currentMessage) === timestamp) {
			this.currentMessage = undefined;
		}
		this.reconcileTimer();
	}

	private enforceTrackedCapacity(): void {
		while (this.tracked.size > THINKING_EXPERIMENTAL_MAX_TRACKED_COMPONENTS) {
			const reference = this.tracked.values().next().value as WeakRef<object> | undefined;
			if (!reference) break;
			const component = reference.deref();
			const state = component ? this.states.get(component) : undefined;
			if (component && state?.folded) {
				this.restoreNative([[component, state]]);
				this.requestHostRender();
			}
			if (component) this.dropComponent(component);
			else {
				this.tracked.delete(reference);
				this.activeComponents.delete(reference);
			}
		}
	}

	private restoreNative(
		entries: Array<[object, TrackedState]>,
		preserveVisibleUnfolded = false,
	): number {
		let processed = 0;
		for (const [component, state] of entries) {
			processed += 1;
			const instance = component as PatchableAssistant;
			try {
				// A visible native predecessor has already produced the authoritative children
				// when first-message timer acquisition fails inside track(). Preserve their exact
				// identity rather than invoking the predecessor a second time.
				if (!preserveVisibleUnfolded || state.folded || state.nativeHidden.value === true)
					renderWithHiddenState(instance, state.predecessor, state.args, state.nativeHidden);
			} catch {
				// A stale transcript component must never break restoration of later components.
			} finally {
				setHiddenState(instance, state.nativeHidden);
				state.folded = false;
			}
		}
		return processed;
	}

	private rerenderEntries(entries: Array<[object, TrackedState]>, nativeOnly = false): number {
		let processed = 0;
		if (nativeOnly) return this.restoreNative(entries);
		this.rerendering = true;
		this.shapeFailureDuringRerender = undefined;
		try {
			for (const [component, state] of entries) {
				processed += 1;
				const instance = component as PatchableAssistant;
				try {
					const mode = this.activeMode;
					if (!mode) continue;
					if (mode === "streaming") {
						renderWithHiddenState(instance, state.predecessor, state.args, {
							own: true,
							value: false,
						});
					} else {
						renderWithHiddenState(instance, state.predecessor, state.args, state.nativeHidden);
						if (state.nativeHidden.value === true) continue;
					}
					state.folded = false;
					if (
						this.active &&
						(mode !== "streaming" || !this.expanded) &&
						hasThinking(state.message)
					) {
						if (
							!replaceThinkingChildren(
								instance,
								state.message,
								mode,
								state.incomplete,
								(hidden) => this.headerFor(state.message, state.incomplete, hidden),
								() => {
									const theme = this.context?.ui.theme as unknown as AccentTheme | undefined;
									if (!theme || typeof theme.fg !== "function")
										throw new Error("theme unavailable");
									return theme;
								},
								state.structuralCache,
							)
						) {
							this.failShape("Pi's private assistant renderer shape is incompatible");
							break;
						}
						state.folded = true;
					}
				} catch {
					this.failShape("Pi's private assistant renderer failed during a live rerender");
				}
				if (this.shapeFailureDuringRerender) break;
			}
		} finally {
			this.rerendering = false;
		}
		if (this.shapeFailureDuringRerender) {
			// The failed fold may already have revealed one component. Abort the outer
			// iteration and restore every original hidden state in one dedicated pass.
			processed = this.restoreNative(this.trackedEntries());
			this.shapeFailureDuringRerender = undefined;
			this.clearTrackedSnapshots();
		}
		return processed;
	}

	private rerenderTracked(nativeOnly = false, preserveVisibleUnfolded = false): void {
		const entries = this.trackedEntries();
		const processed = nativeOnly
			? this.restoreNative(entries, preserveVisibleUnfolded)
			: this.rerenderEntries(entries);
		if (processed > 0) this.requestHostRender();
	}

	private refreshActiveHeaders(): void {
		// Elapsed headers are evaluated at render time. Rebuilding native children here
		// would discard their Markdown/layout caches even though no content changed.
		this.lastTimerWork = this.expanded
			? 0
			: this.activeEntries().filter(([component, state]) => {
					try {
						return (
							state.folded &&
							writableOwnChildren(component as PatchableAssistant)?.children.some(
								(child) => unwrapMouseRegion(child) instanceof FoldedThinkingSection,
							)
						);
					} catch {
						// Foreign/stale children are not ours to repair on an elapsed-only tick.
						return false;
					}
				}).length;
		if (this.lastTimerWork > 0) this.requestHostRender();
	}

	private requestHostRender(): void {
		this.requestRender();
	}

	private reconcileTimer(): void {
		if (!this.active || this.activeMode !== "streaming" || !this.stopInput) {
			this.stopTimer();
			return;
		}
		if (this.activeEntries().length === 0) {
			this.stopTimer();
			return;
		}
		if (!this.interval && !this.streamingListenerPoisoned) {
			try {
				this.interval = this.createStreamingTimer();
			} catch {
				this.failActiveStreaming("Pi's thinking timer is unavailable");
			}
		}
	}

	private stopTimer(): boolean {
		const interval = this.interval;
		if (!interval) return true;
		this.timerToken += 1;
		try {
			clearInterval(interval);
			this.interval = undefined;
			return true;
		} catch {
			// Keep the exact handle so shutdown or another release can retry it. Streaming
			// remains poisoned, preventing any replacement timer/listener acquisition.
			this.poisonStreamingListener("Pi's thinking timer cleanup is unavailable");
			return false;
		}
	}

	private checkDisplacement(): boolean {
		if (
			this.installed &&
			(!AssistantMessageComponent ||
				!isPrototypePatchCurrent(
					AssistantMessageComponent.prototype,
					"updateContent",
					PATCH_ADAPTER,
					this.patchRegistration?.token,
				))
		) {
			if (!this.displaced) {
				this.displaced = true;
				this.active = false;
				this.restartRequired = true;
				// Restore every component synchronously before relinquishing input/timer ownership.
				this.rerenderTracked(true);
				this.clearTrackedSnapshots();
				this.releaseStreamingResources();
			}
		}
		return this.displaced;
	}

	private failShape(reason: string): void {
		this.unavailableReason = reason;
		this.active = false;
		this.activeMode = undefined;
		this.restartRequired = true;
		this.releaseStreamingResources();
		if (this.rerendering) {
			this.shapeFailureDuringRerender = reason;
			return;
		}
		this.rerenderTracked(true);
		this.clearTrackedSnapshots();
	}

	private clearTrackedSnapshots(): void {
		this.tracked.clear();
		this.activeComponents.clear();
		this.references = new WeakMap();
		this.states = new WeakMap();
		this.lastTimerWork = 0;
	}

	private clearLiveState(): void {
		this.timings.clear();
		this.currentMessage = undefined;
	}

	private deactivate(): ThinkingExperimentalApplyResult {
		this.active = false;
		this.activeMode = undefined;
		this.expanded = false;
		const streamingCleanupSucceeded = this.releaseStreamingResources();
		this.rerenderTracked(true);
		// Cached host components stay native until Pi next rebuilds/updates them. Dropping
		// snapshots is intentional: reactivation must never replay pre-disable content.
		this.clearTrackedSnapshots();
		this.clearLiveState();
		this.toggleInput = undefined;
		if (streamingCleanupSucceeded) return { applied: true };
		return {
			applied: true,
			reason: formatThinkingStatus(thinkingStatusLabels(this.getConfig(), this.state)),
		};
	}

	beginMessage(event: unknown): void {
		if (!this.active) return;
		const message = assistantMessage(event);
		if (!message) return;
		this.currentMessage = message;
		const timestamp = messageTimestamp(message);
		if (timestamp !== undefined) this.setTiming(timestamp, { startedAt: this.now() });
	}

	updateMessage(event: unknown): void {
		if (!this.active) return;
		const message = assistantMessage(event);
		if (!message) return;
		this.currentMessage = message;
		const type = eventType(event);
		if (beginsThinkingPhase(type)) this.reopen(message);
		else if (endsThinkingPhase(type)) this.complete(message);
	}

	endMessage(event: unknown): void {
		if (!this.active) return;
		const message = assistantMessage(event) ?? this.currentMessage;
		if (message) this.complete(message);
		this.currentMessage = undefined;
	}

	endAgent(): void {
		if (!this.active) return;
		if (this.currentMessage) this.complete(this.currentMessage);
		this.currentMessage = undefined;
	}

	private reopen(message: AssistantMessage): void {
		const timestamp = messageTimestamp(message);
		if (timestamp === undefined) return;
		const timing = this.timings.get(timestamp);
		if (timing?.completedAt === undefined) return;
		this.setTiming(timestamp, { startedAt: timing.startedAt ?? this.now() });
		const reopenedEntries = this.trackedEntries().filter(([, state]) => {
			if (messageTimestamp(state.message) !== timestamp) return false;
			state.incomplete = true;
			return true;
		});
		for (const [component] of reopenedEntries) {
			const reference = this.references.get(component);
			if (reference) this.activeComponents.add(reference);
		}
		const processed = this.rerenderEntries(reopenedEntries);
		if (processed > 0) this.requestHostRender();
		this.reconcileTimer();
	}

	private complete(message: AssistantMessage): void {
		const timestamp = messageTimestamp(message);
		if (timestamp === undefined) return;
		const timing = this.timings.get(timestamp);
		if (timing?.completedAt !== undefined) return;
		this.setTiming(timestamp, {
			...timing,
			completedAt: this.now(),
		});
		const completedEntries = this.activeEntries().filter(([, state]) => {
			if (messageTimestamp(state.message) !== timestamp) return false;
			state.incomplete = false;
			state.structuralCache.clear();
			return true;
		});
		for (const [component] of completedEntries) {
			const reference = this.references.get(component);
			if (reference) this.activeComponents.delete(reference);
		}
		const processed = this.rerenderEntries(completedEntries);
		if (processed > 0) this.requestHostRender();
		this.reconcileTimer();
	}

	private setTiming(timestamp: number, timing: Timing): void {
		this.timings.set(timestamp, timing);
		this.pruneTimings();
	}

	private pruneTimings(): void {
		while (this.timings.size > MAX_TIMINGS) {
			const oldest = this.timings.keys().next().value;
			if (oldest === undefined) break;
			this.timings.delete(oldest);
		}
	}

	shutdown(): void {
		this.disposed = true;
		this.deactivate();
		this.startup = { enabled: false, mode: "tree" };
		this.restartRequired = false;
		this.patchRegistration?.();
		this.patchRegistration = undefined;
		this.installed = false;
		this.context = undefined;
		this.clearTrackedSnapshots();
		this.clearLiveState();
	}
}
