import type { ExtensionContext as PiContext } from "@earendil-works/pi-coding-agent";
import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { ZentuiConfig } from "./config.ts";
import { installFooter } from "./footer.ts";
import { activeFooterReferences } from "./footer-references.ts";
import { buildSessionDurationLabel, formatTimeLabel } from "./format.ts";
import { ompThemeAsPi } from "./omp-composer.ts";
import type { FooterState } from "./state.ts";

export const OMP_FOOTER_WIDGET = "zentui.footer";
const TICK_MS = 1_000;

export type OmpFooterHost = {
	readonly state: FooterState;
	getConfig(): ZentuiConfig;
	/** The live session context; undefined between sessions. */
	getContext(): PiContext | undefined;
	/** Refresh model and usage labels before a paint. */
	sync(): void;
	getThinkingLevel(): string | undefined;
	getFastMode(): string | undefined;
	getRepositoryRoot(cwd: string): string | undefined;
};

type FooterFactory = NonNullable<Parameters<PiContext["ui"]["setFooter"]>[0]>;
// OMP draws extension statuses itself, under its own status panel.
const NO_STATUSES: ReadonlyMap<string, string> = new Map();

/**
 * Zentui's Starship footer on OMP. `ctx.ui.setFooter()` is inert there, so the shared footer
 * renderer draws in a keyed widget below the composer, independent of the Zentui editor.
 */
export class OmpFooter {
	private mounted: symbol | undefined;
	private repaint: (() => void) | undefined;
	private timer: ReturnType<typeof setInterval> | undefined;
	private lastTick = "";

	constructor(private readonly host: OmpFooterHost) {}

	get active(): boolean {
		return this.mounted !== undefined;
	}

	/** Mount, keep, or remove the widget. OMP drops widgets on a session switch, so mounting repeats. */
	reconcile(ctx: ExtensionContext): void {
		// Only the interactive terminal has composer hooks.
		if (!ctx.ui.composer) return;
		if (this.host.getConfig().components.footer.style === "starship") this.mount(ctx);
		else this.unmount(ctx);
	}

	requestRender(): void {
		this.repaint?.();
	}

	unmount(ctx: ExtensionContext): void {
		if (!this.mounted) return;
		this.release();
		ctx.ui.setWidget(OMP_FOOTER_WIDGET, undefined, { placement: "belowEditor" });
	}

	private release(): void {
		this.mounted = undefined;
		this.repaint = undefined;
		clearInterval(this.timer);
		this.timer = undefined;
	}

	private mount(ctx: ExtensionContext): void {
		const token = Symbol(OMP_FOOTER_WIDGET);
		this.mounted = token;
		const setFooter = (factory: FooterFactory | undefined) => {
			if (!factory) return;
			ctx.ui.setWidget(
				OMP_FOOTER_WIDGET,
				(ui, theme) => {
					const footer = factory(
						{ requestRender: () => ui.requestRender() } as Parameters<FooterFactory>[0],
						ompThemeAsPi(theme),
						{
							getExtensionStatuses: () => NO_STATUSES,
							onBranchChange: () => () => {},
						} as unknown as Parameters<FooterFactory>[2],
					);
					return {
						render(width: number): readonly string[] {
							try {
								return footer.render(width);
							} catch {
								// A replaced session's context throws on access; draw nothing until the next one.
								return [];
							}
						},
						dispose: () => footer.dispose?.(),
					};
				},
				{ placement: "belowEditor" },
			);
		};
		// The widget outlives single events, so it reads whichever context is current when it paints.
		const live = new Proxy({} as PiContext, {
			get: (_target, key) => {
				if (key === "ui") return { setFooter };
				const current = this.host.getContext();
				return current ? Reflect.get(current, key) : undefined;
			},
		});
		installFooter(live, this.host.state, () => this.host.getConfig(), {
			setRequestRender: (repaint) => {
				// A replaced widget is disposed after its successor mounts.
				if (this.mounted === token) this.repaint = repaint;
			},
			scheduleProjectRefresh: () => {},
			getThinkingLevel: () => this.host.getThinkingLevel(),
			getFastMode: () => this.host.getFastMode(),
			getRepositoryRoot: (cwd) => this.host.getRepositoryRoot(cwd),
			beforeRender: () => this.host.sync(),
		});
		this.startTimer();
	}

	/** OMP has no model-change event, and clocks advance while idle: repaint when a label changed. */
	private startTimer(): void {
		clearInterval(this.timer);
		this.lastTick = this.tickKey();
		this.timer = setInterval(() => {
			const key = this.tickKey();
			if (key === this.lastTick) return;
			this.lastTick = key;
			this.requestRender();
		}, TICK_MS);
		this.timer.unref?.();
	}

	private tickKey(): string {
		try {
			const config = this.host.getConfig();
			const references = activeFooterReferences(config);
			const ctx = this.host.getContext();
			const start = this.host.state.sessionStartEpoch;
			return JSON.stringify([
				ctx?.model?.provider,
				ctx?.model?.id,
				ctx?.cwd,
				this.host.getThinkingLevel(),
				references.has("time") ? formatTimeLabel(config.icons.time) : "",
				references.has("session_duration") && start ? buildSessionDurationLabel(start) : "",
				references.has("session_name") ? ctx?.sessionManager.getSessionName() : "",
			]);
		} catch {
			return "";
		}
	}
}
