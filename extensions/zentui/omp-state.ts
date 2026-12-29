import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { loadConfig, type ZentuiConfig } from "./config.ts";
import { editorMetadataReferences } from "./custom-variable-demand.ts";
import { activeFooterReferences } from "./footer-references.ts";
import {
	type ContextUsageSnapshot,
	getUsageTotals,
	resolveContextUsage,
	type UsageTotals,
} from "./format.ts";
import { emptyGitStatus, readGitStatus } from "./git.ts";
import type { OmpComposerSnapshot } from "./omp-composer.ts";
import { readPackageVersionResult } from "./package-version.ts";
import { editorWantsContext } from "./polished-frame.ts";
import { projectDemand } from "./project-demand.ts";
import { ProjectDiscovery } from "./project-discovery.ts";
import {
	createProjectRefreshScheduler,
	type ProjectRefreshRun,
	startProjectRefreshInterval,
} from "./project-refresh.ts";
import { applyProjectRefreshToState, projectStateSnapshot } from "./project-state.ts";
import { RepositoryRootController, type RepositoryRootRequest } from "./repository-root.ts";
import { readRuntimeInfo } from "./runtime.ts";
import {
	createInitialState,
	type FooterState,
	modelLabelFor,
	syncModelState,
	syncUsageState,
} from "./state.ts";

export type OmpStateHost = {
	getThinkingLevel(): string | undefined;
	getFastMode(ctx: ExtensionContext): string | undefined;
	/** The shared footer is on screen and reads this state. */
	footerActive(): boolean;
	/** Project state changed in the background. */
	changed(): void;
};

function usesSubscription(ctx: ExtensionContext): boolean {
	try {
		return ctx.model !== undefined && ctx.modelRegistry.isUsingOAuth(ctx.model) === true;
	} catch {
		return false;
	}
}

/** What the OMP composer shape and footer paint, refreshed from session events. */
export class OmpState {
	config: ZentuiConfig = loadConfig();
	readonly footer: FooterState = createInitialState(emptyGitStatus());
	private ctx: ExtensionContext | undefined;
	private model: { current: ExtensionContext["model"] } | undefined;
	private totals: UsageTotals | undefined;
	private context: ContextUsageSnapshot | undefined;
	private readonly roots = new RepositoryRootController();
	private projectCwd: string | undefined;
	private projectRoot: string | undefined;
	private stopInterval = () => {};
	private readonly projects = createProjectRefreshScheduler(
		(request: RepositoryRootRequest, run) => this.readProject(request, run),
		() => this.host.changed(),
	);

	constructor(private readonly host: OmpStateHost) {}

	get current(): ExtensionContext | undefined {
		return this.ctx;
	}

	/** Follow a new or replaced session. */
	start(ctx: ExtensionContext, options: { resetClock: boolean }): void {
		this.ctx = ctx;
		if (options.resetClock) this.footer.sessionStartEpoch = Date.now();
		this.invalidate();
		this.stopInterval();
		this.stopInterval = startProjectRefreshInterval(this.config.projectRefreshIntervalMs, () =>
			this.refreshProject(),
		);
		this.projects.invalidate();
		this.refreshProject(true);
	}

	attach(ctx: ExtensionContext): void {
		this.ctx = ctx;
	}

	detach(): void {
		this.stopInterval();
		this.stopInterval = () => {};
		this.projects.stop();
		this.ctx = undefined;
	}

	reloadConfig(): void {
		this.config = loadConfig();
		this.invalidate();
	}

	/** Usage and context are recomputed on the next paint, not on every keystroke. */
	invalidate(): void {
		// Signing in or out keeps the same model object, so look it up again.
		this.model = undefined;
		this.totals = undefined;
		this.context = undefined;
	}

	/** Read git, runtime and package data in the background, only for surfaces that show them. */
	refreshProject(force = false): void {
		const cwd = this.ctx?.cwd;
		if (!cwd || !this.demand().active) return;
		this.projects.schedule(this.roots.request(cwd), { force });
	}

	fastMode(): string | undefined {
		return this.ctx && this.host.getFastMode(this.ctx);
	}

	repositoryRoot(cwd: string): string | undefined {
		return this.roots.cachedRootForCwd(cwd);
	}

	/** Bring model and usage labels up to date; cheap when nothing was invalidated. */
	sync(): void {
		const ctx = this.ctx;
		if (!ctx) return;
		const { model } = ctx;
		if (!this.model || this.model.current !== model) {
			this.model = { current: model };
			syncModelState(this.footer, model);
			this.footer.subscription = usesSubscription(ctx);
		}
		if (this.totals) return;
		this.totals = getUsageTotals(ctx);
		syncUsageState(this.footer, this.totals, this.config.icons.cacheHit);
	}

	private demand() {
		return projectDemand(
			this.config,
			this.host.footerActive() ? activeFooterReferences(this.config) : new Set(),
			editorMetadataReferences(this.config),
		);
	}

	private async readProject(
		request: RepositoryRootRequest,
		run: ProjectRefreshRun,
	): Promise<boolean> {
		const { cwd } = request;
		const demand = this.demand();
		if (!demand.active) return false;
		const discovery =
			demand.runtime || demand.packageVersion ? new ProjectDiscovery(cwd) : undefined;
		const [git, runtime, packageVersion] = await Promise.all([
			demand.git
				? readGitStatus(cwd, demand.gitOptions)
				: Promise.resolve({ kind: "not_a_repo" as const }),
			demand.runtime
				? readRuntimeInfo(cwd, discovery)
				: Promise.resolve({ kind: "ok" as const, runtime: undefined }),
			demand.packageVersion
				? readPackageVersionResult(cwd, discovery)
				: Promise.resolve({ kind: "ok" as const, result: null }),
		]);
		if (!run.isCurrent() || !this.roots.isCurrent(request)) return false;
		const before = projectStateSnapshot(this.footer, this.projectCwd, this.projectRoot);
		this.projectRoot = this.roots.update(request, demand.root);
		this.projectCwd = applyProjectRefreshToState(this.footer, {
			cwd,
			previousCwd: this.projectCwd,
			git,
			runtime,
			packageVersion,
		});
		return before !== projectStateSnapshot(this.footer, this.projectCwd, this.projectRoot);
	}

	snapshot(): OmpComposerSnapshot {
		const { config, footer: state } = this;
		const ctx = this.ctx;
		const thinkingLevel = this.host.getThinkingLevel();
		if (!ctx) return this.empty(thinkingLevel);
		try {
			this.sync();
			if (!this.context && editorWantsContext(config)) this.context = resolveContextUsage(ctx);
			const totals = state.usageTotals;
			const git = this.projectCwd === ctx.cwd ? state : emptyGitStatus();
			const modelLabel = modelLabelFor(state, config.components.editor.modelLabel);
			const fastMode = this.host.getFastMode(ctx);
			const shared = {
				modelLabel,
				modelId: state.modelId,
				modelName: state.modelName,
				fastMode,
				sessionName: ctx.sessionManager.getSessionName() ?? "",
				contextPercent: this.context?.percent,
				contextWindow: this.context?.contextWindow,
				inputTokens: totals.input,
				outputTokens: totals.output,
				cacheHitRate: totals.latestCacheHitRate,
				cwd: ctx.cwd,
				branch: git.branch,
				dirty: git.dirty,
				ahead: git.ahead,
				behind: git.behind,
				costLabel: state.costLabel,
			};
			return {
				thinkingLevel,
				inputText: ctx.ui.getEditorText(),
				meta: { ...shared, providerLabel: state.providerLabel },
				minimalist: {
					...shared,
					projectRoot: this.roots.cachedRootForCwd(ctx.cwd),
					provider: state.providerLabel,
				},
			};
		} catch {
			// A replaced session's context throws on access; paint chrome without live values.
			return this.empty(thinkingLevel);
		}
	}

	private empty(thinkingLevel: string | undefined): OmpComposerSnapshot {
		return {
			thinkingLevel,
			inputText: "",
			meta: { modelLabel: "no-model", providerLabel: "Unknown" },
			minimalist: { cwd: "" },
		};
	}
}
