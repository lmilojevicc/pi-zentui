import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { describe, expect, it, vi } from "vitest";
import { type EditorStyle, mergeConfig } from "../extensions/zentui/config";
import {
	editEditorTemplates,
	editMinimalistVariables,
} from "../extensions/zentui/minimalist-settings";
import { SessionLifecycle } from "../extensions/zentui/session-lifecycle";

function harness(
	selections: Array<string | undefined>,
	edits: Array<string | undefined>,
	style: EditorStyle = "minimalist",
) {
	const lifecycle = new SessionLifecycle();
	lifecycle.start();
	const config = mergeConfig({
		components: {
			editor: { style, styles: { minimalist: { variables: { quota: "@scope/usage:quota" } } } },
		},
	});
	const setMinimalist = vi.fn();
	const setPolished = vi.fn();
	const setPanelEditor = vi.fn();
	const notify = vi.fn();
	const select = vi.fn(async () => selections.shift());
	const editor = vi.fn(async () => edits.shift());
	const ctx = { hasUI: true, ui: { select, editor, notify } } as unknown as ExtensionContext;
	const deps = {
		sessionLifecycle: lifecycle,
		getConfig: () => config,
		setMinimalist,
		setPolished,
		setPanelEditor,
		requestRender: vi.fn(),
	};
	return {
		ctx,
		deps,
		select,
		editor,
		notify,
		setMinimalist,
		setPolished,
		setPanelEditor,
		lifecycle,
	};
}

describe("OpenCode Outline metadata settings", () => {
	it.each(["opencode", "opencode-copy-friendly"] as const)(
		"saves %s positions in the one place both variants read",
		async (style) => {
			const h = harness(["topRight", "Edit template", undefined], ["$cost"], style);
			await editEditorTemplates(h.ctx, h.deps);
			expect(h.setPolished).toHaveBeenCalledExactlyOnceWith(
				{ formats: { topRight: "$cost" } },
				h.ctx,
			);
			expect(h.setMinimalist).not.toHaveBeenCalled();
		},
	);
	it("starts editing from the template the position shows now", async () => {
		const h = harness(["bottomLeft", "Edit template", undefined], [undefined], "opencode");
		await editEditorTemplates(h.ctx, h.deps);
		expect(h.editor).toHaveBeenCalledWith(
			expect.any(String),
			"$model( $provider)( · $thinking)( · $fast_mode)( · $codex_quota)",
		);
		expect(h.setPolished).not.toHaveBeenCalled();
	});
	it("offers Slab its three positions and saves them under its own id", async () => {
		const h = harness(["bottomRight", "Edit template", undefined], ["$cost"], "slab");
		await editEditorTemplates(h.ctx, h.deps);
		expect(h.editor).toHaveBeenCalledWith(expect.any(String), "$context(  $cost)");
		expect(h.setPanelEditor).toHaveBeenCalledExactlyOnceWith(
			"slab",
			{ formats: { bottomRight: "$cost" } },
			h.ctx,
		);
		expect(JSON.stringify(h.select.mock.calls)).not.toContain("top");
	});
	it("offers nothing for a style without metadata", async () => {
		const h = harness(["topLeft"], [], "accent-rail");
		await editEditorTemplates(h.ctx, h.deps);
		expect(h.select).not.toHaveBeenCalled();
	});
});

describe("Minimalist metadata settings", () => {
	it("saves a deliberately empty slot without rewriting other slots", async () => {
		const h = harness(["topMiddle", "Edit template", undefined], [""]);
		await editEditorTemplates(h.ctx, h.deps);
		expect(h.setMinimalist).toHaveBeenCalledExactlyOnceWith({ formats: { topMiddle: "" } }, h.ctx);
	});
	it("resets only the selected slot using a nullable sparse patch", async () => {
		const h = harness(["bottomRight", "Reset / inherit", undefined], []);
		await editEditorTemplates(h.ctx, h.deps);
		expect(h.setMinimalist).toHaveBeenCalledExactlyOnceWith(
			{ formats: { bottomRight: null } },
			h.ctx,
		);
	});
	it("does not save canceled or stale editor submissions", async () => {
		const canceled = harness(["topLeft", "Edit template", undefined], [undefined]);
		await editEditorTemplates(canceled.ctx, canceled.deps);
		expect(canceled.setMinimalist).not.toHaveBeenCalled();
		const stale = harness(["topLeft", "Edit template"], ["changed"]);
		stale.editor.mockImplementationOnce(async () => {
			stale.lifecycle.shutdown();
			return "changed";
		});
		await editEditorTemplates(stale.ctx, stale.deps);
		expect(stale.setMinimalist).not.toHaveBeenCalled();
	});
	it("replaces normalized aliases and rejects reserved or malformed names without saving", async () => {
		const h = harness(["Edit aliases"], ['{"jobs":"@scope/jobs:queue"}']);
		await editMinimalistVariables(h.ctx, h.deps);
		expect(h.setMinimalist).toHaveBeenCalledExactlyOnceWith(
			{ variables: { quota: null, jobs: "@scope/jobs:queue" } },
			h.ctx,
		);
		const reserved = harness(["Edit aliases"], ['{"model":"@scope/jobs:queue"}']);
		await editMinimalistVariables(reserved.ctx, reserved.deps);
		expect(reserved.setMinimalist).not.toHaveBeenCalled();
		expect(reserved.notify).toHaveBeenCalledWith(expect.stringContaining("unchanged"), "warning");
		const invalid = harness(["Edit aliases"], ["not JSON"]);
		await editMinimalistVariables(invalid.ctx, invalid.deps);
		expect(invalid.setMinimalist).not.toHaveBeenCalled();
	});
	it("resets only aliases and leaves colors, templates, and other owners alone", async () => {
		const h = harness(["Reset aliases"], []);
		await editMinimalistVariables(h.ctx, h.deps);
		expect(h.setMinimalist).toHaveBeenCalledExactlyOnceWith({ variables: { quota: null } }, h.ctx);
	});
});

it.each(["\u00a0", "\u009b"])(
	"rejects alias-key whitespace/controls in settings: %j",
	async (control) => {
		const h = harness(["Edit aliases"], [JSON.stringify({ quota: `pkg${control}quota` })]);
		await editMinimalistVariables(h.ctx, h.deps);
		expect(h.setMinimalist).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("unchanged"), "warning");
	},
);

it("accepts and resets an explicit ci publisher alias without renaming it", async () => {
	const h = harness(["Edit aliases"], ['{"ci":"vendor.package/build"}']);
	await editMinimalistVariables(h.ctx, h.deps);
	expect(h.setMinimalist).toHaveBeenCalledExactlyOnceWith(
		{ variables: { quota: null, ci: "vendor.package/build" } },
		h.ctx,
	);
	const config = h.deps.getConfig();
	config.components.editor.styles.minimalist.variables = { ci: "vendor.package/build" };
	h.select.mockResolvedValueOnce("Reset aliases");
	h.setMinimalist.mockClear();
	await editMinimalistVariables(h.ctx, h.deps);
	expect(h.setMinimalist).toHaveBeenCalledExactlyOnceWith({ variables: { ci: null } }, h.ctx);
});
