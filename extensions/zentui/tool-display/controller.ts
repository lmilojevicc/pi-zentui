import type { ChangeResources } from "./changes.ts";
import type { ToolRendererResolver, ToolRenderers } from "./host-contract.ts";
import { toolKind } from "./looks/facts.ts";
import { createLookRenderers, RunningClock } from "./looks/renderers.ts";
import { ScriptDiffs } from "./looks/script-diffs.ts";
import { lookForKind, record } from "./presets.ts";
import { isBuiltinToolName, type ToolDisplayConfig } from "./types.ts";

export interface ToolDisplayRendererAPI {
	registerToolRenderer?: (resolver: ToolRendererResolver) => void;
	getAllTools?: () => readonly {
		name: string;
		sourceInfo?: { source?: string; path?: string };
	}[];
}
export interface ToolDisplayStatus {
	available: boolean;
	active: boolean;
	reason?: string;
}
export interface ToolDisplayControllerOptions extends ChangeResources {
	/** Whether Zentui's icon mode allows Nerd Font icons. */
	nerdIcons?(): boolean;
}
/**
 * Whether a tool's source path is one of the listed compatible sources: the exact path,
 * or a listed name that is one whole segment of it (`bash-improved` matches
 * `/home/me/.pi/agent/extensions/bash-improved/index.ts`).
 */
export function compatibleSource(
	path: string | undefined,
	sources: readonly string[] | undefined,
): boolean {
	if (!path || !sources?.length || path.startsWith("builtin:")) return false;
	const segments = path.split(/[\\/]/);
	return sources.some(
		(source) => source === path || (!/[\\/]/.test(source) && segments.includes(source)),
	);
}

/** One runtime-scoped resolver. Pi returns void; disposal makes the closure delegate forever. */
export function createToolDisplayController(
	api: ToolDisplayRendererAPI,
	getConfig: () => ToolDisplayConfig,
	options: ToolDisplayControllerOptions,
) {
	let installed = false;
	let disposed = false;
	let failure: string | undefined;
	// Proof is recorded by actual row callbacks, never by tool-name discovery. Only live
	// events may consume it; bounded retention cannot accumulate restored history.
	const pendingRows = new Map<
		string,
		{ name: "write" | "edit"; path: string; cwd: string; current: () => boolean; time: number }
	>();
	const clearPending = () => {
		pendingRows.clear();
		options.pending?.clear();
		clock.clear();
	};
	const enabled = () => {
		try {
			return !disposed && !failure && getConfig().enabled;
		} catch {
			return false;
		}
	};
	const clock = new RunningClock();
	const scriptDiffs = new ScriptDiffs();
	/**
	 * The look that draws this call, or undefined to leave it alone. Switching Tool display on is
	 * the consent to redraw Pi's own tools, Bash and MCP included. A tool that brings its own
	 * drawing keeps it unless the user lists that tool by name.
	 */
	const lookFor = (name: string, previous: ToolRenderers | undefined) => {
		if (!enabled()) return undefined;
		const config = getConfig();
		const kind = toolKind(name);
		const look = lookForKind(config, kind);
		if (look === "pi") return undefined;
		let source: { source?: string; path?: string } | undefined;
		try {
			source = api.getAllTools?.().find((tool) => tool.name === name)?.sourceInfo;
		} catch {
			return undefined;
		}
		if (isBuiltinToolName(name)) {
			if (!config.registerToolOverrides[name]) return undefined;
			const native = source?.source === "builtin" && source.path === `builtin:${name}`;
			return native || compatibleSource(source?.path, config.compatibleToolSources[name])
				? look
				: undefined;
		}
		const hasOwnDrawing = !!(previous?.renderCall || previous?.renderResult);
		const listed = Object.hasOwn(config.customToolOverrides, name)
			? config.customToolOverrides[name]
			: undefined;
		if (listed) {
			if (!listed.enabled) return undefined;
			if (listed.overrideExistingRenderers || !hasOwnDrawing) return look;
		}
		// A call in an old session may have no tool behind it any more.
		if (kind === "codemode" || kind === "mcp")
			return !source || source.path === `builtin:${kind}` ? look : undefined;
		return hasOwnDrawing ? undefined : look;
	};
	const prove = (
		name: string,
		args: unknown,
		context: Parameters<NonNullable<ToolRenderers["renderCall"]>>[2],
		current: () => boolean,
	): void => {
		if (name !== "write" && name !== "edit") return;
		try {
			const path = record(args).path;
			// Streamed JSON may expose only a prefix of the eventual path. Do not
			// authorize a preimage until this same row reports completed arguments.
			if (
				current() &&
				!context.executionStarted &&
				context.argsComplete &&
				typeof path === "string" &&
				path.length > 0
			) {
				pendingRows.set(context.toolCallId, {
					name,
					path,
					cwd: context.cwd,
					current,
					time: Date.now(),
				});
				for (const [id, proof] of pendingRows)
					if (pendingRows.size > 16 || Date.now() - proof.time >= 60_000) pendingRows.delete(id);
			} else pendingRows.delete(context.toolCallId);
		} catch {
			pendingRows.delete(context.toolCallId);
		}
	};
	const resolver: ToolRendererResolver = (name, next) => {
		const previous = next();
		const look = lookFor(name, previous);
		if (!look) return previous;
		return createLookRenderers(name, look, getConfig, {
			pending: options.pending,
			highlighter: options.highlighter,
			clock,
			scriptDiffs,
			nerdIcons: options.nerdIcons,
			onCall: (args, context) =>
				prove(name, args, context, () => lookFor(name, next()) !== undefined),
		});
	};
	return {
		resolver,
		clearPending,
		/** Keep the diff of an edit a codemode script made; Pi reports it only once. */
		observeScriptCall(event: {
			toolCallId: string;
			parentToolCallId?: string;
			result?: unknown;
		}): void {
			if (enabled() && lookForKind(getConfig(), "codemode") !== "pi") scriptDiffs.observe(event);
		},
		takeScriptDiffs: () => scriptDiffs.takeUnsaved(),
		restoreScriptDiffs: (entries: readonly unknown[]) => scriptDiffs.restore(entries),
		/** No evidence for this exact live call means no filesystem read. */
		observePending(
			event: { toolCallId: string; toolName: string; args: unknown; parentToolCallId?: string },
			cwd: string,
		): void {
			const proof = pendingRows.get(event.toolCallId);
			if (!proof || event.parentToolCallId) return;
			try {
				if (
					proof.name === event.toolName &&
					proof.path === record(event.args).path &&
					proof.cwd === cwd &&
					Date.now() - proof.time < 60_000 &&
					proof.current()
				) {
					options.pending?.observe(event.toolCallId, proof.name, event.args, cwd);
				} else pendingRows.delete(event.toolCallId);
			} catch {
				// Preview failures cannot block or transform execution.
				pendingRows.delete(event.toolCallId);
			}
		},
		install(): void {
			if (installed || disposed || typeof api.registerToolRenderer !== "function") return;
			try {
				api.registerToolRenderer(resolver);
				installed = true;
			} catch {
				failure = "Tool renderer registration unavailable; native rendering retained.";
			}
		},
		status(): ToolDisplayStatus {
			const available = typeof api.registerToolRenderer === "function" && !failure;
			return {
				available,
				active: installed && enabled(),
				reason:
					failure ??
					(!available
						? "Public tool renderer API unavailable; native rendering retained."
						: undefined),
			};
		},
		dispose(): void {
			disposed = true;
			clearPending();
		},
	};
}
