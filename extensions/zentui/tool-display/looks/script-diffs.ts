import { record } from "../presets.ts";

export const SCRIPT_DIFFS_ENTRY_TYPE = "zentui:script-diffs";
const MAX_DIFF_CHARS = 64 * 1024;
const MAX_SCRIPT_CHARS = 256 * 1024;
const MAX_SCRIPTS = 200;

/**
 * File changes made by a codemode script's own calls. Pi reports them only while the script runs,
 * so they are kept here and saved with the session to survive reopening it.
 */
export class ScriptDiffs {
	/** Script call id → its calls' ids → diff. */
	private readonly scripts = new Map<string, Map<string, string>>();
	private readonly unsaved = new Set<string>();
	/** Changes whenever a stored diff does, so rows know to redraw. */
	version = 0;

	private add(scriptId: string, callId: string, diff: string): boolean {
		const script = this.scripts.get(scriptId) ?? new Map<string, string>();
		let size = diff.length;
		for (const saved of script.values()) size += saved.length;
		if (diff.length > MAX_DIFF_CHARS || size > MAX_SCRIPT_CHARS) return false;
		script.set(callId, diff);
		this.scripts.delete(scriptId);
		this.scripts.set(scriptId, script);
		for (const oldest of this.scripts.keys()) {
			if (this.scripts.size <= MAX_SCRIPTS) break;
			this.scripts.delete(oldest);
		}
		this.version++;
		return true;
	}
	observe(event: { toolCallId: string; parentToolCallId?: string; result?: unknown }): void {
		const diff = record(record(event.result).details).diff;
		if (!event.parentToolCallId || typeof diff !== "string" || !diff) return;
		if (this.add(event.parentToolCallId, event.toolCallId, diff))
			this.unsaved.add(event.parentToolCallId);
	}
	get(scriptId: string, callId: string): string | undefined {
		return this.scripts.get(scriptId)?.get(callId);
	}
	/** Session entries for scripts that changed files since the last call. */
	takeUnsaved(): { toolCallId: string; diffs: Record<string, string> }[] {
		const entries = [...this.unsaved].flatMap((toolCallId) => {
			const diffs = this.scripts.get(toolCallId);
			return diffs ? [{ toolCallId, diffs: Object.fromEntries(diffs) }] : [];
		});
		this.unsaved.clear();
		return entries;
	}
	/** Replace everything with what a session branch saved. */
	restore(entries: readonly unknown[]): void {
		this.scripts.clear();
		this.unsaved.clear();
		this.version++;
		for (const value of entries) {
			const entry = record(value);
			if (entry.type !== "custom" || entry.customType !== SCRIPT_DIFFS_ENTRY_TYPE) continue;
			const { toolCallId, diffs } = record(entry.data);
			if (typeof toolCallId !== "string") continue;
			for (const [callId, diff] of Object.entries(record(diffs)))
				if (typeof diff === "string") this.add(toolCallId, callId, diff);
		}
	}
}
