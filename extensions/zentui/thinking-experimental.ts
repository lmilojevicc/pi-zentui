import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import * as PiCodingAgent from "@earendil-works/pi-coding-agent";
import * as PiTui from "@earendil-works/pi-tui";
import { type Component, getKeybindings, Markdown, Spacer, Text } from "@earendil-works/pi-tui";
import type { ThinkingIcon, ThinkingStepsComponentConfig, ThinkingStepsMode } from "./config.ts";
import {
	installPrototypePatch,
	isPrototypePatchCurrent,
	type PrototypePatchRegistration,
} from "./prototype-patch-registry.ts";
import {
	ThinkingLook,
	type ThinkingLookMode,
	type ThinkingLookTheme,
	type ThinkingLookView,
} from "./thinking-looks.ts";
import { formatThinkingStatus, thinkingStatusLabels } from "./thinking-status.ts";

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
	component: object;
	message: AssistantMessage;
	timestamp: number | undefined;
	args: unknown[];
	predecessor: (this: unknown, ...args: unknown[]) => unknown;
	incomplete: boolean;
	nativeHidden: HiddenState;
	folded: boolean;
	looks: Map<number, ThinkingLook>;
};

type Timing = {
	startedAt?: number;
	completedAt?: number;
	/** Each stretch of thinking by itself; answers and tools between them do not count. */
	runs?: Map<number, { startedAt: number; completedAt?: number }>;
};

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

export type ThinkingExperimentalDiagnostics = Readonly<{
	trackedComponents: number;
	activeComponents: number;
	lastTimerWork: number;
}>;

export type ThinkingExperimentalState = Readonly<{
	/** Backward-compatible alias for whole renderer availability. */
	available: boolean;
	rendererAvailable: boolean;
	toggleAvailable: boolean;
	togglePoisoned: boolean;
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

class FoldContext {
	private headerMarkdown: Markdown | undefined;
	private headerText: string | undefined;

	constructor(
		readonly incomplete: boolean,
		private readonly header: (hidden: boolean) => string,
		private readonly template: NativeMarkdownShape,
	) {}

	headerRows(width: number, hidden: boolean): readonly string[] {
		const text = this.header(hidden);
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
		this.headerMarkdown = undefined;
		this.headerText = undefined;
	}
}

/** Streaming: a title and the last native rows while the model thinks, the title alone after. */
class FoldedThinkingSection implements Component {
	private nativeRows: readonly string[] = [];
	private preparedWidth: number | undefined;

	constructor(
		private readonly native: Markdown,
		private readonly context: FoldContext,
	) {}

	render(width: number): string[] {
		if (this.preparedWidth !== width) {
			this.nativeRows = this.native.render(width);
			this.preparedWidth = width;
		}
		const live = this.context.incomplete;
		const hidden = !live || this.nativeRows.length > THINKING_EXPERIMENTAL_TAIL_ROWS;
		return [
			...this.context.headerRows(width, hidden),
			...(live ? this.nativeRows.slice(-THINKING_EXPERIMENTAL_TAIL_ROWS) : []),
		];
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

/** Whether the message still ends in thinking. An answer or a tool call after it closes it. */
function endsThinking(message: AssistantMessage): boolean {
	for (let index = message.content.length - 1; index >= 0; index -= 1) {
		const content = message.content[index];
		if (content?.type !== "thinking") return false;
		if (content.thinking.trim()) return true;
	}
	return false;
}

type ThinkingRunView = Readonly<{
	mode: ThinkingStepsMode;
	/** Streaming's title row. */
	header: (run: number, live: boolean, hidden: boolean) => string;
	/** Tells the owner which run is open, so each one is timed by itself. */
	begin: (runs: readonly number[], live: number | undefined) => void;
	/** The kept component for a run, so its text and layout survive updates. */
	look: (run: number) => ThinkingLook;
}>;

function replaceThinkingChildren(
	instance: PatchableAssistant,
	message: AssistantMessage,
	incomplete: boolean,
	view: ThinkingRunView,
): boolean {
	const owned = writableOwnChildren(instance);
	if (!owned) return false;
	const { container, children } = owned;
	const layout = thinkingMarkdownLayout(children, message, instance.thinkingVisibilityOverrides);
	if (!layout) return false;
	if (layout.matches.length === 0) return true;
	const liveRun = incomplete && endsThinking(message) ? layout.matches.at(-1)?.run : undefined;
	view.begin(
		layout.matches.map((match) => match.run),
		liveRun,
	);
	const replacements = new Map<number, Component>();
	for (const { index, markdown, shape, run } of layout.matches) {
		const live = run === liveRun;
		if (view.mode === "streaming") {
			// Every stretch has its own title and tail; a later one never disappears into the first.
			const context = new FoldContext(live, (hidden) => view.header(run, live, hidden), shape);
			replacements.set(index, new FoldedThinkingSection(markdown, context));
		} else {
			replacements.set(index, view.look(run).update(markdown, shape, shape.text, live));
		}
	}
	container.children = children.map((child, index) => {
		const replacement = replacements.get(index);
		if (!replacement) return child;
		if (unwrapMouseRegion(child) === child) return replacement;
		// Keep the native callback and child-first mouse dispatch. The replacement
		// retains the inner Markdown, not this wrapper, so no render cycle forms.
		const slot = Object.getOwnPropertyDescriptor(child, "child");
		if (!slot || !("value" in slot) || !slot.writable) return child;
		(child as unknown as { child: Component }).child = replacement;
		return child;
	});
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
	private inputUnavailableReason: string | undefined;
	private inputPoisoned = false;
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
	private startup: ThinkingStepsComponentConfig = { enabled: false, mode: "steps", icon: "none" };
	private activeMode: ThinkingStepsMode | undefined;
	private activeIcon: ThinkingIcon = "none";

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
			: (this.unavailableReason ?? this.inputUnavailableReason);
		return Object.freeze({
			available: rendererAvailable,
			rendererAvailable,
			toggleAvailable: !this.inputUnavailableReason,
			togglePoisoned: this.inputPoisoned,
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
		return Object.freeze({
			trackedComponents: tracked.length,
			activeComponents: this.activeEntries().length,
			lastTimerWork: this.lastTimerWork,
		});
	}

	/** Activates the private renderer during session startup, before transcript restoration. */
	startSession(ctx: ExtensionContext): ThinkingExperimentalApplyResult {
		this.disposed = false;
		this.resourceToken += 1;
		this.inputUnavailableReason = undefined;
		this.inputPoisoned = false;
		if (ctx.hasUI && (ctx.mode === undefined || ctx.mode === "tui")) this.context = ctx;
		this.startup = { ...this.getConfig() };
		this.restartRequired = false;
		this.activeMode = undefined;
		if (!this.startup.enabled) return { applied: true };
		if (!this.context) {
			this.unavailableReason = "Thinking requires a TUI session";
			this.restartRequired = true;
			return this.failureResult();
		}
		if (this.unavailableReason) {
			this.restartRequired = true;
			return this.failureResult();
		}
		if (!this.resolveToggleInput()) {
			this.restartRequired = true;
			return this.failureResult();
		}
		if (!this.install()) {
			this.unavailableReason ??= "Thinking renderer unavailable; using native thinking";
			this.restartRequired = true;
			return this.failureResult();
		}
		if (this.checkDisplacement()) {
			this.restartRequired = true;
			return this.failureResult();
		}
		if (!this.acquireResources().applied) {
			this.restartRequired = true;
			return this.failureResult();
		}
		this.active = true;
		this.activeMode = this.startup.mode;
		this.activeIcon = this.startup.icon;
		return { applied: true };
	}

	/** Applies healthy installed transitions while preserving persistence as the authority. */
	reconcile(): ThinkingExperimentalApplyResult {
		const desired = this.getConfig();
		if (!desired.enabled) {
			this.restartRequired = false;
			return this.active ? this.deactivate() : { applied: true };
		}
		const { mode, icon } = desired;
		if (this.active && this.activeMode === mode && this.activeIcon === icon) {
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
		// Every style shares the toggle key and the clock, so a change only repaints.
		this.expanded = false;
		this.activeMode = mode;
		this.activeIcon = icon;
		this.restartRequired = false;
		this.rerenderTracked();
		return this.liveTransitionResult(mode);
	}

	private liveTransitionResult(mode: ThinkingStepsMode): ThinkingExperimentalApplyResult {
		if (this.active && this.activeMode === mode && !this.displaced && !this.unavailableReason) {
			return { applied: true };
		}
		this.restartRequired = true;
		if (!this.unavailableReason && !this.inputUnavailableReason) {
			this.unavailableReason = "Thinking renderer failed during the live transition";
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
					const nativeResult = renderNativeWithHiddenState(instance, { own: true, value: false });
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
						// Tracking can synchronously acquire the first timer. If that
						// transaction fails, failActive has already restored native UI.
						if (
							!this.active ||
							this.activeMode !== mode ||
							this.displaced ||
							this.unavailableReason ||
							this.states.get(component) !== trackedState ||
							this.inputPoisoned ||
							!this.stopInput
						)
							return nativeResult;
						if (mode === "streaming" && this.expanded) return nativeResult;
						if (
							!replaceThinkingChildren(
								instance,
								message,
								incomplete,
								this.runView(message, mode, trackedState),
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
		const sameMessage =
			previous &&
			(previous.timestamp !== undefined
				? previous.timestamp === messageTimestamp(message)
				: previous.message === message);
		const trackedState: TrackedState = {
			component,
			message,
			timestamp: messageTimestamp(message),
			args: [...args],
			predecessor,
			incomplete,
			nativeHidden,
			folded: false,
			looks: sameMessage ? previous.looks : new Map(),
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

	private runView(
		message: AssistantMessage,
		mode: ThinkingStepsMode,
		state: TrackedState,
	): ThinkingRunView {
		return {
			mode,
			header: (run, live, hidden) => this.headerFor(message, run, live, hidden),
			begin: (runs, live) => this.timeRuns(message, runs, live),
			look: (run) => {
				let look = state.looks.get(run);
				if (!look) {
					look = new ThinkingLook(
						(): ThinkingLookView => ({
							mode: this.activeMode as ThinkingLookMode,
							icon: this.activeIcon,
							opened: this.expanded,
							quiet: this.states.get(state.component)?.nativeHidden.value === true,
							elapsed: this.elapsed(message, run),
						}),
						() => {
							const theme = this.context?.ui.theme as unknown as ThinkingLookTheme | undefined;
							if (!theme || typeof theme.fg !== "function") throw new Error("theme unavailable");
							return theme;
						},
					);
					state.looks.set(run, look);
				}
				return look;
			},
		};
	}

	/** Starts and stops the clock of each stretch. Reopened messages were never measured. */
	private timeRuns(
		message: AssistantMessage,
		runs: readonly number[],
		live: number | undefined,
	): void {
		const timestamp = messageTimestamp(message);
		const timing = timestamp === undefined ? undefined : this.timings.get(timestamp);
		if (!timing?.startedAt) return;
		timing.runs ??= new Map();
		for (const [index, run] of runs.entries()) {
			const known = timing.runs.get(run);
			if (run === live) {
				// The first stretch counts from the start of the message, like Pi's own waiting time.
				const startedAt = known?.startedAt ?? (index === 0 ? timing.startedAt : this.now());
				timing.runs.set(run, { startedAt });
			} else if (known && known.completedAt === undefined) {
				known.completedAt = timing.completedAt ?? this.now();
			} else if (!known && runs.length === 1 && timing.completedAt !== undefined) {
				timing.runs.set(run, { startedAt: timing.startedAt, completedAt: timing.completedAt });
			}
		}
	}

	private elapsed(message: AssistantMessage, run: number): number | undefined {
		const timestamp = messageTimestamp(message);
		const timing =
			timestamp === undefined ? undefined : this.timings.get(timestamp)?.runs?.get(run);
		return timing && Math.max(0, (timing.completedAt ?? this.now()) - timing.startedAt);
	}

	private headerFor(
		message: AssistantMessage,
		run: number,
		live: boolean,
		hidden: boolean,
	): string {
		const elapsed = this.elapsed(message, run);
		const hint = hidden ? `  (${this.toggleKey()} to expand)` : "";
		if (live) return `Thinking ${formatSeconds(elapsed ?? 0)}${hint}`;
		return `Thought${elapsed === undefined ? "" : ` for ${formatSeconds(elapsed)}`}${hint}`;
	}

	private toggleKey(): string {
		return this.toggleInput?.label ?? "configured thinking toggle";
	}

	private resolveToggleInput(): boolean {
		if (this.inputPoisoned) return false;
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
		this.poisonInput(reason);
		return false;
	}

	private poisonInput(reason = "Pi's terminal input listener cleanup is unavailable"): void {
		this.inputPoisoned = true;
		this.inputUnavailableReason = reason;
		this.toggleInput = undefined;
	}

	private cleanupInput(stopInput: (() => void) | undefined): boolean {
		if (!stopInput) return true;
		try {
			stopInput();
			return true;
		} catch {
			this.poisonInput();
			return false;
		}
	}

	private failActive(reason: string): void {
		// Invalidate first so a retained or currently executing callback can never act again.
		this.resourceToken += 1;
		this.releaseResources();
		this.poisonInput(reason);
		this.active = false;
		this.activeMode = undefined;
		this.restartRequired = true;
		this.rerenderTracked(true, true);
		this.clearTrackedSnapshots();
		this.clearLiveState();
	}

	private acquireResources(): { applied: boolean; reason?: string } {
		if (this.stopInput || this.interval) {
			return { applied: false, reason: "Thinking input resources are already owned" };
		}
		if (this.inputPoisoned) {
			return {
				applied: false,
				reason:
					this.inputUnavailableReason ?? "Pi's terminal input listener cleanup is unavailable",
			};
		}
		if (!this.context || !this.toggleInput) {
			return { applied: false, reason: "Thinking input handling is unavailable" };
		}
		const token = ++this.resourceToken;
		let stopInput: unknown;
		try {
			stopInput = this.context.ui.onTerminalInput((data) => {
				if (
					this.disposed ||
					token !== this.resourceToken ||
					!this.active ||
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
					this.failActive("Pi's thinking-toggle matcher failed at runtime");
					return;
				}
				if (!matches) return;
				if (!isKeyRelease(data)) {
					this.expanded = !this.expanded;
					for (const [, state] of this.trackedEntries())
						for (const look of state.looks.values()) look.flipped = false;
					this.rerenderTracked();
				}
				return { consume: true };
			});
		} catch {
			// Registration may retain the callback before throwing. Invalidate it and never
			// attempt another registration in this session because ownership is unknowable.
			this.resourceToken += 1;
			this.poisonInput("Pi's terminal input listener registration is unavailable");
			return { applied: false, reason: this.inputUnavailableReason };
		}
		if (typeof stopInput !== "function") {
			// The host may have retained the callback without giving us a release mechanism.
			// Give the key up for this session and leave that callback permanently inert.
			this.resourceToken += 1;
			this.poisonInput();
			return { applied: false, reason: this.inputUnavailableReason };
		}
		const releaseInput = stopInput as () => void;
		let interval: ReturnType<typeof setInterval> | undefined;
		try {
			if (this.activeEntries().length > 0) interval = this.createTimer(token);
		} catch {
			// Registration succeeded but the acquisition transaction did not. Invalidate the
			// candidate callback before cleanup and give the key up even when cleanup succeeds.
			this.resourceToken += 1;
			this.cleanupInput(releaseInput);
			this.poisonInput("Pi's thinking timer is unavailable");
			return { applied: false, reason: this.inputUnavailableReason };
		}
		this.stopInput = releaseInput;
		this.interval = interval;
		return { applied: true };
	}

	private createTimer(resourceToken = this.resourceToken): ReturnType<typeof setInterval> {
		const timerToken = ++this.timerToken;
		return setInterval(() => {
			// Timer/resource release invalidates callbacks before attempting host cleanup.
			// A host that throws from clearInterval may retain this callback, so stale
			// callbacks must be wholly inert while a later release retries the same handle.
			if (
				this.disposed ||
				resourceToken !== this.resourceToken ||
				timerToken !== this.timerToken ||
				!this.active
			)
				return;
			if (this.checkDisplacement()) return;
			this.refreshActiveHeaders();
			this.reconcileTimer();
		}, 1000);
	}

	private releaseResources(): boolean {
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
					renderWithHiddenState(instance, state.predecessor, state.args, {
						own: true,
						value: false,
					});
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
								state.incomplete,
								this.runView(state.message, mode, state),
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
		// Opened Streaming is Pi's own text, without a clock.
		this.lastTimerWork =
			this.expanded && this.activeMode === "streaming"
				? 0
				: this.activeEntries().filter(([component, state]) => {
						try {
							return (
								state.folded &&
								writableOwnChildren(component as PatchableAssistant)?.children.some((child) => {
									const shown = unwrapMouseRegion(child);
									return shown instanceof FoldedThinkingSection || shown instanceof ThinkingLook;
								})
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
		if (!this.active || !this.stopInput) {
			this.stopTimer();
			return;
		}
		if (this.activeEntries().length === 0) {
			this.stopTimer();
			return;
		}
		if (!this.interval && !this.inputPoisoned) {
			try {
				this.interval = this.createTimer();
			} catch {
				this.failActive("Pi's thinking timer is unavailable");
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
			// Keep the exact handle so shutdown or another release can retry it. The key
			// stays given up, preventing any replacement timer/listener acquisition.
			this.poisonInput("Pi's thinking timer cleanup is unavailable");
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
				this.releaseResources();
			}
		}
		return this.displaced;
	}

	private failShape(reason: string): void {
		this.unavailableReason = reason;
		this.active = false;
		this.activeMode = undefined;
		this.restartRequired = true;
		this.releaseResources();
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
		const cleanupSucceeded = this.releaseResources();
		this.rerenderTracked(true);
		// Cached host components stay native until Pi next rebuilds/updates them. Dropping
		// snapshots is intentional: reactivation must never replay pre-disable content.
		this.clearTrackedSnapshots();
		this.clearLiveState();
		this.toggleInput = undefined;
		if (cleanupSucceeded) return { applied: true };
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
		this.setTiming(timestamp, {
			startedAt: timing.startedAt ?? this.now(),
			...(timing.runs ? { runs: timing.runs } : {}),
		});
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
		this.startup = { enabled: false, mode: "steps", icon: "none" };
		this.restartRequired = false;
		this.patchRegistration?.();
		this.patchRegistration = undefined;
		this.installed = false;
		this.context = undefined;
		this.clearTrackedSnapshots();
		this.clearLiveState();
	}
}
