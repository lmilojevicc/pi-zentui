import type { ExtensionContext as PiContext } from "@earendil-works/pi-coding-agent";
import {
	realizesPriorityServiceTier,
	resolveModelServiceTier,
	shouldSendServiceTier,
} from "@oh-my-pi/pi-ai";
import type { ExtensionContext, ExtensionFactory } from "@oh-my-pi/pi-coding-agent";
import { registerOmpZentuiCommand } from "./extensions/zentui/omp-command.ts";
import {
	createLiveMarkdownDecorator,
	createZentuiComposerShape,
	OMP_COMPOSER_SHAPE_ID,
} from "./extensions/zentui/omp-composer.ts";
import { OmpFooter } from "./extensions/zentui/omp-footer.ts";
import { hostDrawsStatusBar } from "./extensions/zentui/omp-host-status.ts";
import { OmpState } from "./extensions/zentui/omp-state.ts";
import "./extensions/zentui/text-width-omp.ts";

/** OMP rebuilds its UI for each of these, dropping the shape and widgets. */
const SESSION_EVENTS = [
	"session_start",
	"session_switch",
	"session_clear",
	"session_branch",
] as const;

const USAGE_EVENTS = [
	"session_tree",
	"session_compact",
	"auto_compaction_end",
	"message_end",
	"turn_end",
] as const;

const PROJECT_EVENTS = ["turn_end", "tool_execution_end", "agent_end", "session_tree"] as const;

/** Zentui's editor chrome and footer on OMP; the other Zentui surfaces are Pi-only. */
const extension: ExtensionFactory = (pi) => {
	let hostBar = false;
	const state: OmpState = new OmpState({
		getThinkingLevel: () => pi.getThinkingLevel(),
		getFastMode(ctx) {
			const model = (ctx as unknown as ExtensionContext).model;
			if (!model) return undefined;
			const tier = resolveModelServiceTier(pi.getServiceTiers(), model);
			if (tier === "ultrafast" && shouldSendServiceTier(tier, model)) return "ultrafast";
			return realizesPriorityServiceTier(tier, model) ? "fast" : undefined;
		},
		footerActive: () => footer.active,
		changed: () => footer.requestRender(),
	});
	const footer: OmpFooter = new OmpFooter({
		state: state.footer,
		getConfig: () => state.config,
		getContext: () => state.current,
		sync: () => state.sync(),
		getThinkingLevel: () => pi.getThinkingLevel(),
		getFastMode: () => state.fastMode(),
		getRepositoryRoot: (cwd) => state.repositoryRoot(cwd),
	});
	pi.registerComposerShape(
		createZentuiComposerShape({
			get config() {
				return state.config;
			},
			get nativeStatus() {
				return state.config.components.footer.style === "native" && !hostBar;
			},
			snapshot: () => state.snapshot(),
		}),
	);
	const liveMarkdown = createLiveMarkdownDecorator(() => state.config);
	let removeLiveMarkdown: (() => void) | undefined;
	const applySurfaces = (ctx: ExtensionContext) => {
		removeLiveMarkdown?.();
		removeLiveMarkdown = ctx.ui.composer?.addDecorator?.(liveMarkdown);
		hostBar = hostDrawsStatusBar(pi.pi?.settings);
		ctx.ui.composer?.setShape(
			state.config.components.editor.enabled ? OMP_COMPOSER_SHAPE_ID : undefined,
		);
		footer.reconcile(ctx);
	};
	registerOmpZentuiCommand(pi, {
		getConfig: () => state.config,
		changed(ctx) {
			state.reloadConfig();
			// Selecting the shape already in use paints nothing, so pass through the user's own.
			ctx.ui.composer?.setShape(undefined);
			applySurfaces(ctx);
			state.refreshProject(true);
			footer.requestRender();
		},
	});

	// Overloads resolve per literal event; every handler here ignores the payload.
	const onEvents = (events: readonly string[], handler: (ctx: ExtensionContext) => void) => {
		for (const event of events) pi.on(event as "session_start", (_event, ctx) => handler(ctx));
	};
	for (const event of SESSION_EVENTS) {
		onEvents([event], (ctx) => {
			applySurfaces(ctx);
			state.start(ctx as unknown as PiContext, { resetClock: event !== "session_branch" });
			footer.requestRender();
		});
	}
	onEvents(USAGE_EVENTS, (ctx) => {
		state.attach(ctx as unknown as PiContext);
		state.invalidate();
		footer.requestRender();
	});
	onEvents(PROJECT_EVENTS, (ctx) => {
		state.attach(ctx as unknown as PiContext);
		state.refreshProject();
	});
	pi.on("session_shutdown", (_event, ctx) => {
		ctx.ui.composer?.setShape(undefined);
		removeLiveMarkdown?.();
		removeLiveMarkdown = undefined;
		footer.unmount(ctx);
		state.detach();
	});
};

export default extension;
