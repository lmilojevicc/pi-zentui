import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initTheme, type Theme, ToolExecutionComponent } from "@earendil-works/pi-coding-agent";
import { type TUI, visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it, vi } from "vitest";
import {
	type ChangeResources,
	finishedChange,
	pendingChange,
	type ToolDisplayRenderContext,
} from "../extensions/zentui/tool-display/changes.js";
import { createToolDisplayController } from "../extensions/zentui/tool-display/controller.js";
import { PendingPreimages } from "../extensions/zentui/tool-display/pending.js";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import * as bounds from "../extensions/zentui/tool-display/source-bounds.js";
import { toolRenderContextDefaults } from "./tool-display-context-fixture.js";

const theme = {
	fg: (_token: string, text: string) => `\x1b[36m${text}\x1b[39m`,
	bold: (text: string) => `\x1b[1m${text}\x1b[22m`,
} as Theme;
const plain = (rows: readonly string[] = []) =>
	rows.map((row) => row.replace(/\x1b\[[0-9;]*m/g, "").trimEnd()).join("\n");
interface Setup {
	config?: Record<string, unknown>;
	context?: Partial<ToolDisplayRenderContext>;
	resources?: ChangeResources;
}
function change(name: "write" | "edit", args: Record<string, unknown>, setup: Setup = {}) {
	return {
		name,
		args,
		theme,
		config: normalizeToolDisplayConfig({ enabled: true, ...setup.config }),
		resources: setup.resources ?? {},
		context: {
			...toolRenderContextDefaults,
			args,
			cwd: "/sandbox",
			toolCallId: "live",
			state: {},
			argsComplete: true,
			executionStarted: true,
			expanded: false,
			isPartial: true,
			isError: false,
			showImages: false,
			lastComponent: undefined,
			invalidate() {},
			...setup.context,
		},
	};
}
const streaming = { argsComplete: false };

describe("a running write or edit", () => {
	it("shows only the arguments when the file wasn't read", () => {
		const text = plain(
			pendingChange(change("write", { path: "missing", content: "new" }))?.render(80),
		);
		expect(text).toBe("↳ proposed write (file not compared)\nnew");
	});
	it("shows nothing before the first text arrives", () => {
		expect(pendingChange(change("write", { path: "a" }, { context: streaming }))).toBeUndefined();
	});
	it("compares with the file once it was read, and then says what happened to it", () => {
		const pending = new PendingPreimages();
		const get = vi.spyOn(pending, "get").mockReturnValue({ exists: true, content: "old\n" });
		const setup = { config: { diffViewMode: "unified" }, resources: { pending } };
		const write = change("write", { path: "f", content: "new\n" }, setup);
		const edit = change("edit", { path: "f", oldText: "old", newText: "new" }, setup);
		expect(plain(pendingChange(write)?.render(80))).toContain("pending overwrite");
		expect(plain(pendingChange(edit)?.render(80))).toContain("pending edit");
		expect(plain(finishedChange(write, {}).render(80))).toContain("overwritten");
		get.mockReturnValue(undefined);
		expect(plain(finishedChange(write, {}).render(80))).toContain("↳ written");
	});
	it("keeps the new text visible when the old text is longer than the preview", () => {
		const args = {
			path: "../other-project/a.ts",
			edits: [{ oldText: "old ".repeat(32_768), newText: "after\x1b]0;unsafe-title\x07 proposal" }],
		};
		const output =
			pendingChange(change("edit", args, { context: streaming }))
				?.render(80)
				.join("\n") ?? "";
		expect(plain([output])).toContain("after proposal");
		expect(output).not.toContain("\x1b]0;");
		expect(output).toContain("preview bounded");
	});
	it.each([
		["one long line", "x".repeat(16_000)],
		["many wrapped lines", `${"y".repeat(600)}\n`.repeat(24)],
	])("limits a closed write to visible rows: %s", (_label, content) => {
		for (const diffCollapsedLines of [4, 24]) {
			const rows =
				pendingChange(
					change(
						"write",
						{ path: "a.txt", content },
						{ config: { diffCollapsedLines }, context: streaming },
					),
				)?.render(80) ?? [];
			// A heading above the text and a hint below it.
			expect(rows).toHaveLength(1 + diffCollapsedLines + 1);
			expect(plain(rows)).toContain("Ctrl+O to expand");
			// A full reset would clear the background behind the rest of the row.
			expect(rows.slice(1).join("")).not.toContain("\x1b[0m");
		}
	});
	it("keeps the replacement visible when one old line would fill the closed rows", () => {
		const args = { path: "a.txt", edits: [{ oldText: "o".repeat(16_000), newText: "after" }] };
		const rows = pendingChange(change("edit", args, { context: streaming }))?.render(80) ?? [];
		expect(rows).toHaveLength(1 + 12 + 1 + 1);
		expect(plain(rows)).toContain("+ after");
	});
	it("doesn't let colors in the text restyle the row", () => {
		const args = { path: "a.txt", content: "\x1b[41mred\x1b[0m text" };
		expect(
			pendingChange(change("write", args, { context: streaming }))
				?.render(80)
				.join("\n"),
		).toContain("\x1b[36mred text\x1b[39m");
	});
	it("fits wide characters to a pane narrower than one of them", () => {
		const args = { path: "a.txt", content: "界界\n👨‍👩‍👧 x\n" };
		const component = pendingChange(
			change("write", args, { context: { ...streaming, expanded: true } }),
		);
		for (const width of [1, 2, 3, 7])
			for (const row of component?.render(width) ?? [])
				expect(visibleWidth(row)).toBeLessThanOrEqual(width);
	});
	it.each([false, true])("keeps the text of a write too big to compare (open: %s)", (expanded) => {
		for (const [content, first] of [
			["line\n".repeat(4000), "line"],
			["line\n".repeat(4001), "line"],
			["z".repeat(17_000), "zzzz"],
		])
			for (const argsComplete of [false, true])
				expect(
					plain(
						pendingChange(
							change("write", { path: "a", content }, { context: { argsComplete, expanded } }),
						)?.render(80),
					),
				).toContain(`proposed write (file not compared)\n${first}`);
	});
	it.each(["foo", "nope"])("says so when an edit doesn't fit the file: %s", (oldText) => {
		const cwd = mkdtempSync(join(tmpdir(), "zentui-pending-"));
		try {
			writeFileSync(join(cwd, "a.txt"), "foo\nfoo\nbar");
			const args = { path: "a.txt", edits: [{ oldText, newText: "replacement" }] };
			const pending = new PendingPreimages();
			pending.observe("live", "edit", args, cwd);
			const text = plain(
				pendingChange(change("edit", args, { context: { cwd }, resources: { pending } }))?.render(
					80,
				),
			);
			expect(text).toContain("Preview unavailable: replacement is not unique.");
			expect(text).toContain("+ replacement");
			expect(text).not.toContain("file not compared");
		} finally {
			rmSync(cwd, { recursive: true, force: true });
		}
	});
});

describe("a finished write or edit", () => {
	it.each([false, true])("shows a write from an old session as added lines (open: %s)", (open) => {
		const setup = { config: { diffViewMode: "unified" }, context: { expanded: open } };
		const args = { path: "history.txt", content: "first\nsecond\n" };
		const rows = plain(
			finishedChange(change("write", args, setup), {
				content: [{ type: "text", text: "not the file's content" }],
			}).render(80),
		);
		expect(rows).toContain("↳ written");
		expect(rows).toMatch(/▌\s+1 │ first/);
		expect(rows).toMatch(/▌\s+2 │ second/);
		expect(rows).not.toMatch(/created|overwritten|not the file/);
		expect(plain(finishedChange(change("write", {}, setup), {}).render(80))).toContain(
			"content unavailable",
		);
	});
});

describe("edits and writes in Pi's own rows", () => {
	const host = (
		name: "write" | "edit",
		args: object,
		resources: ChangeResources,
		config: () => Record<string, unknown> = () => ({}),
	) => {
		initTheme("dark", false);
		let raw = config();
		let value = normalizeToolDisplayConfig({ enabled: true, ...raw });
		const controller = createToolDisplayController(
			{
				getAllTools: () => [{ name, sourceInfo: { source: "builtin", path: `builtin:${name}` } }],
			},
			() => {
				if (config() !== raw) {
					raw = config();
					value = normalizeToolDisplayConfig({ enabled: true, ...raw });
				}
				return value;
			},
			resources,
		);
		const row = new ToolExecutionComponent(
			name,
			"row",
			args as never,
			{ showImages: false },
			controller.resolver(name, () => undefined),
			{ requestRender() {} } as unknown as TUI,
			"/sandbox",
		);
		return { controller, row };
	};
	it("reads and colors a diff once, however often it is painted or resized", () => {
		const highlighter = vi.fn((text: string) => text);
		const parser = vi.spyOn(bounds, "boundedPresentationSource");
		let config: Record<string, unknown> = { diffViewMode: "unified", expandedPreviewMaxLines: 0 };
		const diff = Array.from({ length: 4000 }, (_, i) => ` ${i + 1}|const value${i} = ${i};`).join(
			"\n",
		);
		const { controller, row } = host("edit", { path: "a.ts" }, { highlighter }, () => config);
		const parsed = () => parser.mock.calls.filter(([source]) => source === diff).length;
		try {
			row.updateResult({
				content: [{ type: "text", text: "edited" }],
				details: { diff },
				isError: false,
			});
			const first = row.render(80);
			const colored = highlighter.mock.calls.length;
			expect(colored).toBe(4000);
			expect(parsed()).toBe(1);
			expect(row.render(80)).toEqual(first);
			row.render(110);
			row.render(80);
			expect(highlighter).toHaveBeenCalledTimes(colored);
			expect(parsed()).toBe(1);
			config = { ...config, diffIndicatorMode: "classic" };
			row.render(110);
			expect(parsed()).toBe(2);
		} finally {
			parser.mockRestore();
			controller.dispose();
		}
	});
	it.each(["new", "overwrite", "controls", "unicode"])(
		"never works through a huge write in full: %s",
		(kind) => {
			const content =
				kind === "unicode"
					? `${"a".repeat(bounds.MAX_PREVIEW_LINE_CHARS - 1)}🧪tail`
					: kind === "controls"
						? "\x1b]0;payload-title\x07x\n".repeat(100_000)
						: "x\n".repeat(700_000);
			const pending = new PendingPreimages();
			vi.spyOn(pending, "get").mockReturnValue({
				exists: kind === "overwrite",
				content: kind === "overwrite" ? "old\n" : "",
			});
			const highlighter = vi.fn((text: string) => text);
			const { controller, row } = host(
				"write",
				{ path: "a.ts", content },
				{ pending, highlighter },
			);
			const whole: string[] = [];
			const watch = (method: "replace" | "split", limit: number) => {
				const original = String.prototype[method] as (...args: unknown[]) => unknown;
				return vi.spyOn(String.prototype, method).mockImplementation(function (
					this: string,
					...args: unknown[]
				) {
					if (this.length > limit) whole.push(method);
					return Reflect.apply(original, this, args) as never;
				});
			};
			const spies = [
				watch("replace", bounds.MAX_PRESENTATION_SOURCE_BYTES),
				watch("split", bounds.MAX_PREVIEW_LINE_CHARS),
			];
			try {
				const value = { content: [{ type: "text", text: "written" }], details: {}, isError: false };
				row.setArgsComplete();
				row.updateResult(value, true);
				const running = row.render(110);
				row.markExecutionStarted();
				row.updateResult(value, false);
				row.setExpanded(true);
				const finished = row.render(110);
				expect(whole).toEqual([]);
				expect(highlighter).not.toHaveBeenCalled();
				expect(plain(running)).toContain("proposed write (file not compared)");
				expect(plain(finished)).toContain("bounded input limit");
				for (const shown of [...running, ...finished]) {
					expect(visibleWidth(shown)).toBeLessThanOrEqual(110);
					expect(Buffer.from(shown, "utf8").toString("utf8")).toBe(shown);
					expect(shown).not.toContain("\x1b]0;");
				}
			} finally {
				for (const spy of spies) spy.mockRestore();
				controller.dispose();
			}
		},
	);
});
