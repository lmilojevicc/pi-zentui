import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveToolDisplayComponentPatch } from "../extensions/zentui/config.js";
import { createToolDisplayController } from "../extensions/zentui/tool-display/controller.js";
import type { ToolRenderers } from "../extensions/zentui/tool-display/host-contract.js";
import { splitCommand } from "../extensions/zentui/tool-display/looks/command.js";
import { splitPurpose } from "../extensions/zentui/tool-display/looks/codemode.js";
import { toolKind } from "../extensions/zentui/tool-display/looks/facts.js";
import { RunningClock } from "../extensions/zentui/tool-display/looks/renderers.js";
import { keepRows } from "../extensions/zentui/tool-display/looks/rows.js";
import {
	SCRIPT_DIFFS_ENTRY_TYPE,
	ScriptDiffs,
} from "../extensions/zentui/tool-display/looks/script-diffs.js";
import {
	lookForKind,
	normalizeToolDisplayConfig,
} from "../extensions/zentui/tool-display/presets.js";
import type { ToolDisplayRenderContext } from "../extensions/zentui/tool-display/changes.js";
import { toolRenderContextDefaults } from "./tool-display-context-fixture.js";

const theme = {
	fg: (_color: string, text: string) => text,
	bg: (_color: string, text: string) => text,
	bold: (text: string) => text,
	italic: (text: string) => text,
	underline: (text: string) => text,
	getFgAnsi: () => "\x1b[38;2;200;200;200m",
	getBgAnsi: () => "\x1b[48;2;20;20;20m",
} as unknown as Theme;
const bare = (row: string) => row.replace(/\x1b\[[0-9;:]*m/g, "").trimEnd();

type Source = { source: string; path: string };
const builtin = (name: string): Source => ({ source: "builtin", path: `builtin:${name}` });
function setup(
	raw: Record<string, unknown>,
	sources: Record<string, Source> = {},
	nerdIcons?: () => boolean,
) {
	let config = normalizeToolDisplayConfig({ enabled: true, ...raw });
	const known: Record<string, Source> = {
		...Object.fromEntries(
			["read", "write", "edit", "bash", "grep", "find", "ls", "codemode"].map((name) => [
				name,
				builtin(name),
			]),
		),
		...sources,
	};
	const controller = createToolDisplayController(
		{
			registerToolRenderer() {},
			getAllTools: () => Object.entries(known).map(([name, sourceInfo]) => ({ name, sourceInfo })),
		},
		() => config,
		{ nerdIcons },
	);
	return {
		controller,
		configure: (next: Record<string, unknown>) => {
			config = normalizeToolDisplayConfig({ enabled: true, ...next });
		},
	};
}
interface Case {
	name: string;
	args?: Record<string, unknown>;
	text?: string;
	details?: unknown;
	isError?: boolean;
	isPartial?: boolean;
	expanded?: boolean;
	durationMs?: number;
	width?: number;
	previous?: ToolRenderers;
}
function draw(raw: Record<string, unknown>, call: Case, prepared = setup(raw)): string[] {
	const renderers = prepared.controller.resolver(call.name, () => call.previous);
	if (!renderers?.renderCall || renderers.renderShell !== "self") throw new Error("not drawn");
	const context = {
		...toolRenderContextDefaults,
		args: call.args ?? {},
		toolCallId: "call",
		cwd: "/work/app",
		state: {},
		executionStarted: true,
		argsComplete: true,
		isPartial: call.isPartial ?? false,
		expanded: call.expanded ?? false,
		showImages: false,
		isError: call.isError ?? false,
		durationMs: call.durationMs,
		lastComponent: undefined,
		invalidate() {},
	} as unknown as ToolDisplayRenderContext;
	const component = renderers.renderCall(context.args as never, theme, context);
	if (!call.isPartial || call.text !== undefined)
		renderers.renderResult?.(
			{
				content: call.text ? [{ type: "text", text: call.text }] : [],
				details: call.details,
			} as never,
			{ expanded: context.expanded, isPartial: context.isPartial },
			theme,
			context,
		);
	const width = call.width ?? 81;
	const rows = component.render(width);
	for (const row of rows) expect(visibleWidth(row)).toBeLessThanOrEqual(width);
	expect(component.render(width)).toBe(rows);
	prepared.controller.dispose();
	return rows.map(bare);
}
const DIFF = " 1 const a = 1;\n-2 const b = 2;\n+2 const b = 3;\n+3 const c = 4;";

describe("choosing a look", () => {
	it("moves setups from 0.36 to the preset that took over from theirs", () => {
		for (const [style, now] of [
			["opencode", "blocks"],
			["balanced", "cards"],
			["verbose", "cards"],
			[undefined, "blocks"],
			["constructor", "blocks"],
		] as const) {
			const config = normalizeToolDisplayConfig({
				enabled: true,
				style,
				readOutputMode: "preview",
				bashOutputMode: "summary",
				builtinRendererOverrides: { bash: true },
			});
			expect(config).toMatchObject({ enabled: true, style: now, looks: {} });
			expect(config).not.toHaveProperty("readOutputMode");
			expect(config).not.toHaveProperty("builtinRendererOverrides");
		}
	});
	it("drops looks a kind can't have", () => {
		const config = normalizeToolDisplayConfig({
			style: "tidy",
			looks: { reads: "card", edits: "line", codemode: "tidy", mcp: "nope", nonsense: "card" },
		});
		expect(config.looks).toEqual({ reads: "card" });
		expect(lookForKind(config, "codemode")).toBe("block");
	});
	it("sorts tools into kinds", () => {
		expect(["bash", "write", "ls", "codemode", "mcp__a__b", "deploy"].map(toolKind)).toEqual([
			"commands",
			"edits",
			"reads",
			"codemode",
			"mcp",
			"other",
		]);
	});

	describe("saving", () => {
		let folder: string;
		beforeEach(() => {
			folder = mkdtempSync(join(tmpdir(), "zentui-looks-"));
		});
		afterEach(() => rmSync(folder, { recursive: true, force: true }));
		it("saves one kind without touching the others, and removes it again", () => {
			const path = join(folder, "zentui.json");
			writeFileSync(path, JSON.stringify({ components: { toolDisplay: { style: "cards" } } }));
			saveToolDisplayComponentPatch({ looks: { reads: "tidy" } }, path);
			const saved = saveToolDisplayComponentPatch({ looks: { mcp: "block" } }, path);
			expect(saved.components.toolDisplay.looks).toEqual({ reads: "tidy", mcp: "block" });
			const cleared = saveToolDisplayComponentPatch({ looks: { reads: null } }, path);
			expect(cleared.components.toolDisplay.looks).toEqual({ mcp: "block" });
			expect(JSON.parse(readFileSync(path, "utf8")).components.toolDisplay.looks).toEqual({
				mcp: "block",
			});
			expect(existsSync(path)).toBe(true);
		});
	});
});

describe("which tools a look draws", () => {
	const theirs: ToolRenderers = { renderCall: vi.fn(), renderResult: vi.fn() };
	const resolve = (
		raw: Record<string, unknown>,
		name: string,
		previous: ToolRenderers | undefined,
		sources?: Record<string, Source>,
	) => setup(raw, sources).controller.resolver(name, () => previous);

	it("draws Pi's own tools, Bash included, without another switch", () => {
		for (const name of ["bash", "read", "edit", "codemode"])
			expect(resolve({ style: "cards" }, name, theirs)?.renderShell).toBe("self");
	});
	it("leaves a builtin replaced by another extension alone unless it is listed", () => {
		const sources = { bash: { source: "local", path: "/x/bash-improved/index.ts" } };
		expect(resolve({ style: "cards" }, "bash", theirs, sources)).toBe(theirs);
		expect(
			resolve(
				{ style: "cards", compatibleToolSources: { bash: ["bash-improved"] } },
				"bash",
				theirs,
				sources,
			)?.renderShell,
		).toBe("self");
	});
	it("respects a tool switched off by name", () => {
		expect(
			resolve({ style: "cards", registerToolOverrides: { read: false } }, "read", theirs),
		).toBe(theirs);
		expect(
			resolve({ style: "cards", customToolOverrides: { deploy: false } }, "deploy", undefined),
		).toBeUndefined();
	});
	it("draws Pi's MCP tools, connected or not, but not another extension's", () => {
		const name = "mcp__github__list_issues";
		expect(resolve({ style: "cards" }, name, theirs)?.renderShell).toBe("self");
		expect(resolve({ style: "cards" }, name, theirs, { [name]: builtin("mcp") })?.renderShell).toBe(
			"self",
		);
		expect(
			resolve({ style: "cards" }, name, theirs, { [name]: { source: "npm", path: "/x/mcp.ts" } }),
		).toBe(theirs);
	});
	it("leaves a tool that brings its own look alone, unless listed by name", () => {
		expect(resolve({ style: "cards" }, "fetch_content", theirs)).toBe(theirs);
		expect(resolve({ style: "cards" }, "deploy", {})?.renderShell).toBe("self");
		expect(resolve({ style: "cards" }, "removed_tool", undefined)?.renderShell).toBe("self");
		expect(
			resolve(
				{
					style: "cards",
					customToolOverrides: {
						fetch_content: { enabled: true, overrideExistingRenderers: true },
					},
				},
				"fetch_content",
				theirs,
			)?.renderShell,
		).toBe("self");
	});
	it("draws a listed tool from another MCP extension while nothing else draws it", () => {
		const name = "mcp__github__list_issues";
		const sources = { [name]: { source: "npm", path: "/x/mcp.ts" } };
		const listed = { style: "cards", customToolOverrides: { [name]: true } };
		expect(resolve({ style: "cards" }, name, undefined, sources)).toBeUndefined();
		expect(resolve(listed, name, undefined, sources)?.renderShell).toBe("self");
		expect(resolve(listed, name, theirs, sources)).toBe(theirs);
	});
	it("draws nothing while disabled or for a kind left to Pi", () => {
		expect(resolve({ enabled: false, style: "cards" }, "bash", theirs)).toBe(theirs);
		expect(resolve({ style: "cards", looks: { mcp: "pi" } }, "mcp__a__b", theirs)).toBe(theirs);
	});
});

describe("looks", () => {
	const read: Case = {
		name: "read",
		args: { path: "/work/app/src/a.ts", offset: 3, limit: 2 },
		text: "const a = 1;\nconst b = 2;",
	};
	it("shows a read as one row, with the project folder left out", () => {
		expect(draw({ style: "cards" }, read)).toEqual([
			`╶─ ✓ read src/a.ts:3-4 ${"─".repeat(46)} 2 lines ─╴`,
		]);
		expect(draw({ style: "blocks" }, read)).toEqual(["┃ Read src/a.ts:3-4 · 2 lines"]);
		expect(draw({ style: "tidy" }, read)).toEqual([" ✓ read src/a.ts:3-4  2 lines"]);
	});
	it("gives reads and searches in Cards a start and an end, and a card once opened", () => {
		const search: Case = {
			name: "grep",
			args: { pattern: "a", path: "src" },
			text: "a.ts:3: const a = 1;\na.ts:4: const b = a;",
		};
		for (const [call, title, count] of [
			[read, "read src/a.ts:3-4", "2 lines"],
			[search, "grep a in src", "2 matches in 1 file"],
		] as const) {
			const closed = draw({ style: "cards" }, call);
			expect(closed).toHaveLength(1);
			expect(closed[0]).toMatch(/^╶─ ✓ .* ─╴$/);
			expect(closed[0]).toContain(title);
			expect(closed[0]).toContain(count);
			const opened = draw({ style: "cards" }, { ...call, expanded: true });
			expect(opened[0]).toMatch(/^╭─ ✓ .* ─╮$/);
			expect(opened[0].indexOf(title)).toBe(closed[0].indexOf(title));
			expect(opened.at(-1)).toMatch(/^╰─+╯$/);
			for (const row of [...closed, ...opened]) expect(visibleWidth(row)).toBe(80);
		}
		const failed = draw({ style: "cards" }, { ...read, text: "ENOENT: no file", isError: true });
		expect(failed[0]).toMatch(/^╭─ × read .* failed ─╮$/);
		expect(failed[1]).toContain("ENOENT: no file");
		expect(
			draw({ style: "cards" }, { ...read, width: 12 }).every((row) => visibleWidth(row) <= 12),
		).toBe(true);
	});
	it("draws MCP tools and tools without a look as slim cards in Cards", () => {
		const text = JSON.stringify([{ number: 1, title: "One" }]);
		for (const [name, label] of [
			["mcp__github__list_issues", "github/list_issues"],
			["jira_search", "jira_search"],
		]) {
			const rows = draw({ style: "cards" }, { name, args: { repo: "acme/app" }, text });
			expect(rows[0]).toMatch(/^╭─ .* 1 item ─╮$/);
			expect(rows[0]).toContain(`${label} repo=acme/app`);
			expect(rows[1]).toContain("number 1  title One");
			expect(rows).toHaveLength(3);
			const running = draw({ style: "cards" }, { name, isPartial: true });
			expect(running[0]).toMatch(/^╭─ .* running ─╮$/);
			// An empty result gets no empty box.
			expect(draw({ style: "cards" }, { name })).toEqual([
				expect.stringMatching(/^╶─ ✓ .* no output ─╴$/),
			]);
		}
	});
	it("numbers an opened read from its first line", () => {
		expect(draw({ style: "tidy" }, { ...read, expanded: true }).slice(1, -1)).toEqual([
			" 3  const a = 1;",
			" 4  const b = 2;",
		]);
	});
	it("sets an opened read apart from its title in Blocks", () => {
		expect(draw({ style: "blocks" }, { ...read, expanded: true })).toEqual([
			"┃",
			"┃ Read src/a.ts:3-4 · 2 lines",
			"┃",
			"┃ 3  const a = 1;",
			"┃ 4  const b = 2;",
			"┃",
		]);
	});
	it("takes its marks from the chosen icon set, or plain text without a Nerd Font", () => {
		const marks = (statusIcons: string, nerdIcons = true) =>
			[{}, { isError: true }, { isPartial: true }].map((state) => {
				const raw = { style: "tidy", statusIcons };
				const [row] = draw(
					raw,
					{ ...read, ...state },
					setup(raw, {}, () => nerdIcons),
				);
				return [...row.replace(/[─ ]/g, "")][0];
			});
		expect(marks("material")).toEqual(["\u{f0e1e}", "\u{f1398}", "\u{f09de}"]);
		expect(marks("omp")).toEqual(["\uf00c", "\uf00d", "\uf110"]);
		expect(marks("codecompanion")).toEqual(["\uf05d", "\uf52f", "\uf110"]);
		expect(marks("gh-dash")).toEqual(["\uf058", "\u{f0159}", "\uebb5"]);
		expect(marks("unknown")).toEqual(marks("material"));
		expect(marks("omp", false)).toEqual(["✓", "×", "•"]);
		for (const nerdIcons of [true, false]) {
			expect(marks("kimi", nerdIcons)).toEqual(["•", "•", "•"]);
			expect(marks("qwen", nerdIcons)).toEqual(["✓", "x", ">"]);
		}
		for (const set of ["material", "omp", "codecompanion", "gh-dash", "kimi", "qwen"])
			for (const mark of marks(set)) expect(visibleWidth(mark)).toBe(1);
	});
	it("marks a failed call with an upright cross", () => {
		const call = { ...read, text: "ENOENT: no such file", isError: true };
		for (const style of ["cards", "blocks", "tidy"] as const) {
			const text = draw({ style }, call).join("\n");
			expect(text).toContain("×");
			expect(text).not.toMatch(/[✗✘✕]/);
		}
	});
	it("groups grep matches by file and doesn't count context", () => {
		const rows = draw(
			{ style: "blocks" },
			{
				name: "grep",
				args: { pattern: "load", path: "src" },
				text: "a.ts-1- // before\na.ts:2: load();\nb.ts:9: load();",
				expanded: true,
			},
		);
		expect(rows).toEqual([
			"┃",
			"┃ Grep load in src · 2 matches in 2 files",
			"┃",
			"┃ a.ts",
			"┃      1  // before",
			"┃      2  load();",
			"┃ b.ts",
			"┃      9  load();",
			"┃",
		]);
	});
	it("says so when a search found nothing", () => {
		const call = { name: "grep", args: { pattern: "x" }, text: "No matches found" };
		expect(draw({ style: "blocks" }, call)).toEqual(["┃ Grep x · nothing found"]);
	});

	const failing: Case = {
		name: "bash",
		args: { command: "npm test" },
		text: `${Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n")}\n\nCommand exited with code 1`,
		isError: true,
		durationMs: 4200,
	};
	it("ends a failed command with its last lines, where the error is", () => {
		for (const style of ["cards", "blocks", "tidy"]) {
			const text = draw({ style }, failing).join("\n");
			expect(text).toContain("line 30");
			expect(text).not.toMatch(/line 1\n/);
			expect(text).toContain("20 earlier lines (Ctrl+O to expand)");
			expect(text).toContain("exit 1 · 4.2s");
			expect(text).not.toContain("exited with code");
		}
	});
	it("separates a long command from its output", () => {
		const call: Case = {
			name: "bash",
			args: { command: "python3 - <<'PY'\nprint(1)\nprint(2)\nPY" },
			text: "1\n2",
			durationMs: 40,
			expanded: true,
		};
		const card = draw({ style: "cards" }, call);
		expect(card.at(-4)).toMatch(/^├─+┤$/);
		const tidy = draw({ style: "tidy" }, call);
		expect(tidy.at(-4)).toMatch(/^ ╌+$/);
		// Command and output start in the same column.
		expect(tidy[1]).toBe(" python3 - <<'PY'");
		expect(tidy.at(-3)).toBe(" 1");
		expect(draw({ style: "blocks" }, call).slice(4, 7)).toEqual(["┃   PY", "┃", "┃ 1"]);
	});
	it("shows an opened command exactly as it ran", () => {
		const command = "cd /work/app && a | b; c || d";
		const call: Case = { name: "bash", args: { command }, text: "ok" };
		expect(draw({ style: "cards" }, call).join("\n")).toContain("a → b");
		expect(draw({ style: "cards" }, { ...call, expanded: true }).join("\n")).toContain(command);
	});
	it("shows an edit's change once, with its counts beside the file", () => {
		const call: Case = {
			name: "edit",
			args: { path: "src/a.ts", edits: [] },
			text: "Edited",
			details: { diff: DIFF },
		};
		const rows = draw({ style: "cards" }, call);
		expect(rows[0]).toMatch(/^╭─ edit src\/a\.ts ─+ \+2 -1 ─╮$/);
		expect(rows[1]).toContain("const a = 1;");
		expect(rows.join("\n")).not.toContain("↳");
		expect(rows.filter((row) => /─{20}/.test(row))).toHaveLength(2);
		expect(draw({ style: "blocks" }, call)[0]).toBe("┃ Edit src/a.ts · +2 -1");
	});
	it("counts the lines a write saved, with or without a last line break", () => {
		for (const [content, count] of [
			["", "0 lines"],
			["a", "1 line"],
			["a\nb\n", "2 lines"],
			["a\n\n", "2 lines"],
		])
			expect(
				draw(
					{ style: "blocks" },
					{ name: "write", args: { path: "a.txt", content }, text: "ok" },
				)[0],
			).toMatch(new RegExp(` · ${count}$`));
	});
	it("shows what a running write is about to save", () => {
		const rows = draw(
			{ style: "tidy" },
			{ name: "write", args: { path: "a.ts", content: "const a = 1;\n" }, isPartial: true },
		);
		expect(rows.join("\n")).toContain("const a = 1;");
		expect(rows[0]).toContain("running");
	});
	it("always shows why a tool failed", () => {
		for (const style of ["cards", "blocks", "tidy"]) {
			const failed = draw(
				{ style },
				{ name: "mcp__github__create", args: { a: 1 }, text: "403 Forbidden", isError: true },
			);
			expect(failed.join("\n")).toContain("github/create");
			expect(failed.join("\n")).toContain("403 Forbidden");
			const missing = draw(
				{ style },
				{ name: "serch", args: { query: "x" }, text: "Tool serch not found", isError: true },
			);
			expect(missing).toHaveLength(1);
			expect(missing[0]).toContain("no such tool");
		}
	});
	it("counts JSON results and marks empty ones", () => {
		expect(
			draw({ style: "blocks" }, { name: "deploy", args: { id: "x" }, text: '[{"a":1},{"a":2}]' }),
		).toEqual(["┃ deploy x · 2 items"]);
		expect(draw({ style: "blocks" }, { name: "deploy" })).toEqual(["┃ deploy · no output"]);
	});
	it("never lets arguments or output move the cursor", () => {
		const evil = "\x1b[2J\x1b]0;title\x07\x1b[31mred\x1b[0m\r\x08";
		for (const style of ["cards", "blocks", "tidy"])
			for (const expanded of [false, true]) {
				const { controller } = setup({ style });
				const rows = draw(
					{ style },
					{ name: "deploy", args: { query: evil, note: evil }, text: `${evil}\n${evil}`, expanded },
				);
				expect(rows.join("\n")).not.toMatch(/[\x00-\x09\x0b-\x1f]/);
				controller.dispose();
			}
	});
	it("fits every width", () => {
		for (const style of ["cards", "blocks", "tidy"])
			for (const width of [1, 5, 12, 17, 24, 40])
				for (const call of [read, failing]) draw({ style }, { ...call, width });
	});
	it("switches looks in place, and keeps the last one when its kind goes back to Pi", () => {
		const prepared = setup({ style: "cards" });
		const renderers = prepared.controller.resolver("read", () => undefined);
		const context = {
			...toolRenderContextDefaults,
			args: read.args,
			toolCallId: "call",
			cwd: "/work/app",
			state: {},
			isPartial: false,
			expanded: false,
			isError: false,
		} as unknown as ToolDisplayRenderContext;
		const component = renderers?.renderCall?.(read.args as never, theme, context);
		renderers?.renderResult?.(
			{ content: [{ type: "text", text: "a" }] } as never,
			{ expanded: false, isPartial: false },
			theme,
			context,
		);
		expect(component?.render(60)[0]).toMatch(/^╶─ ✓/);
		prepared.configure({ style: "blocks" });
		expect(component?.render(60)[0]).toMatch(/^┃/);
		prepared.configure({ style: "cards", looks: { reads: "pi" } });
		expect(component?.render(60)[0]).toMatch(/^┃/);
	});
});

describe("running calls", () => {
	afterEach(() => vi.useRealTimers());
	it("uses one timer for all rows and stops it with the last", () => {
		vi.useFakeTimers();
		const { controller } = setup({ style: "cards" });
		const invalidate = vi.fn();
		const start = (id: string) => {
			const renderers = controller.resolver("bash", () => undefined);
			const context = {
				...toolRenderContextDefaults,
				args: { command: "sleep 9" },
				toolCallId: id,
				cwd: "/",
				state: {},
				executionStarted: true,
				isPartial: true,
				invalidate,
			} as unknown as ToolDisplayRenderContext;
			const component = renderers?.renderCall?.(context.args as never, theme, context);
			return { component, renderers, context };
		};
		const first = start("1");
		start("2");
		expect(vi.getTimerCount()).toBe(1);
		vi.advanceTimersByTime(2000);
		expect(invalidate).toHaveBeenCalledTimes(4);
		expect(bare(first.component?.render(60)[0] ?? "")).toContain("running · 2s");
		first.renderers?.renderCall?.(first.context.args as never, theme, {
			...first.context,
			isPartial: false,
		});
		expect(vi.getTimerCount()).toBe(1);
		controller.clearPending();
		expect(vi.getTimerCount()).toBe(0);
	});
	it("can show a moving braille icon in every look, and stops with the call", () => {
		const frames = (raw: Record<string, unknown>, name: string, args: object, row: number) => {
			vi.useFakeTimers();
			const prepared = setup({ runningIcon: "braille", statusIcons: "qwen", ...raw });
			let invalidated = 0;
			const context = {
				...toolRenderContextDefaults,
				args,
				toolCallId: "1",
				cwd: "/",
				state: {},
				executionStarted: true,
				isPartial: true,
				invalidate: () => invalidated++,
			} as unknown as ToolDisplayRenderContext;
			const renderers = prepared.controller.resolver(name, () => undefined);
			const component = renderers?.renderCall?.(args as never, theme, context);
			const shown = () => bare(component?.render(60).at(row) ?? "").match(/[⠀-⣿]/g) ?? [];
			const seen = [shown()];
			for (let i = 0; i < 3; i++) {
				vi.advanceTimersByTime(100);
				seen.push(shown());
			}
			expect(component?.render(60)).toBe(component?.render(60));
			expect(invalidated).toBe(3);
			prepared.configure({ ...raw, statusIcons: "qwen" });
			expect(shown()).toEqual([]);
			renderers?.renderCall?.(args as never, theme, { ...context, isPartial: false });
			expect(vi.getTimerCount()).toBe(0);
			vi.useRealTimers();
			return seen;
		};
		const turning = [["⠋"], ["⠙"], ["⠹"], ["⠸"]];
		const command = { command: "sleep 9" };
		const file = { path: "src/a.ts" };
		expect(frames({ style: "cards" }, "bash", command, 0)).toEqual(turning);
		expect(frames({ style: "cards", looks: { read: "card" } }, "read", file, 0)).toEqual(turning);
		expect(frames({ style: "cards" }, "read", file, 0)).toEqual(turning);
		expect(frames({ style: "blocks" }, "bash", command, -2)).toEqual(turning);
		expect(frames({ style: "blocks" }, "read", file, 0)).toEqual(turning);
		expect(frames({ style: "tidy" }, "bash", command, 0)).toEqual(turning);
		expect(frames({ style: "tidy" }, "read", file, 0)).toEqual(turning);
		expect(frames({ style: "cards" }, "codemode", { code: "1" }, 0)).toEqual(turning);
		expect(frames({ style: "blocks" }, "codemode", { code: "1" }, 0)).toEqual(turning);
	});
	it("redraws faster only while the moving icon is on", () => {
		vi.useFakeTimers();
		const clock = new RunningClock();
		const redraw = vi.fn();
		const row = {};
		clock.start(row, redraw);
		clock.start(row, redraw, 100);
		vi.advanceTimersByTime(1000);
		expect(redraw).toHaveBeenCalledTimes(10);
		clock.start(row, redraw);
		vi.advanceTimersByTime(1000);
		expect(redraw).toHaveBeenCalledTimes(11);
		expect(clock.elapsed(row)).toBe(2000);
		clock.stop(row);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe("codemode", () => {
	const script: Case = {
		name: "codemode",
		args: { code: "// Fix the date\nawait tools.edit({});\nconsole.log(1);" },
		text: "Script completed\nWall time 1.0 seconds\nOutput:\ndone",
		details: {
			calls: [
				{ id: "call/1", name: "edit", args: '{"path":"src/a.ts"}', status: "ok", durationMs: 20 },
				{
					id: "call/2",
					name: "mcp__github__create",
					args: '{"title":"x"}',
					status: "error",
					error: "403 Forbidden",
				},
			],
		},
		durationMs: 1000,
	};
	const withDiff = (style: string) => {
		const prepared = setup({ style });
		prepared.controller.observeScriptCall({
			toolCallId: "call/1",
			parentToolCallId: "call",
			result: { details: { diff: DIFF } },
		});
		return prepared;
	};
	it("shows the calls, their errors and the edits as a card", () => {
		const rows = draw({}, script, withDiff("cards"));
		expect(rows[0]).toMatch(/^╭─ codemode · Fix the date ─+ 2 calls · 1\.0s ─╮$/);
		const text = rows.join("\n");
		expect(text).toContain("✓ edit src/a.ts +2 -1");
		expect(text).toContain("const c = 4;");
		expect(text).toContain("× github/create title=x");
		expect(text).toContain("403 Forbidden");
		expect(text).toContain("│ done");
		expect(text).not.toContain("Wall time");
	});
	it("lists the calls first and the edits below as a block, with the script behind Ctrl+O", () => {
		const rows = draw({}, script, withDiff("blocks"));
		expect(rows.slice(0, 6)).toEqual([
			"✓ Script Fix the date · 2 calls · 1.0s",
			"  › edit src/a.ts +2 -1",
			"  × github/create title=x",
			"    403 Forbidden",
			"",
			"┃ Edit src/a.ts · +2 -1",
		]);
		expect(rows.join("\n")).not.toContain("console.log");
		const opened = draw({}, { ...script, expanded: true }, withDiff("blocks")).join("\n");
		expect(opened).toContain("console.log(1);");
		expect(opened).toContain("done");
	});
	it("shows an error no call explains", () => {
		const rows = draw(
			{ style: "blocks" },
			{
				name: "codemode",
				args: { code: "nope()" },
				text: "Script failed\nWall time 0.1 seconds\nOutput:\nScript error:\nReferenceError: nope",
				isError: true,
			},
		);
		expect(rows).toEqual(["× Script · failed", "  ReferenceError: nope"]);
	});
	it("reads the purpose from the first comment only", () => {
		expect(splitPurpose("// @options: {}\n// Do it\ncode()")).toEqual({
			purpose: "Do it",
			rest: "// @options: {}\ncode()",
		});
		expect(splitPurpose("code() // no").purpose).toBe("");
	});
	it("saves each script's diffs once and brings them back from the session", () => {
		const diffs = new ScriptDiffs();
		diffs.observe({ toolCallId: "1", result: { details: { diff: DIFF } } });
		expect(diffs.takeUnsaved()).toEqual([]);
		diffs.observe({
			toolCallId: "s/1",
			parentToolCallId: "s",
			result: { details: { diff: DIFF } },
		});
		diffs.observe({
			toolCallId: "s/2",
			parentToolCallId: "s",
			result: { details: { diff: "x".repeat(70_000) } },
		});
		const [saved, ...more] = diffs.takeUnsaved();
		expect(saved).toEqual({ toolCallId: "s", diffs: { "s/1": DIFF } });
		expect(more).toEqual([]);
		expect(diffs.takeUnsaved()).toEqual([]);
		const reopened = new ScriptDiffs();
		reopened.restore([
			{ type: "message" },
			{ type: "custom", customType: SCRIPT_DIFFS_ENTRY_TYPE, data: saved },
			{ type: "custom", customType: SCRIPT_DIFFS_ENTRY_TYPE, data: { toolCallId: 4 } },
		]);
		expect(reopened.get("s", "s/1")).toBe(DIFF);
		expect(reopened.takeUnsaved()).toEqual([]);
	});
});

describe("reading a command", () => {
	it("splits steps, pipes and heredocs", () => {
		expect(splitCommand("a && b | c\ncat > x.py <<'E'\nprint(1)\nE")).toEqual([
			{ operator: "", source: "a" },
			{ operator: "&&", source: "b" },
			{ operator: "|", source: "c" },
			{ operator: "\n", source: "cat > x.py \u0001", tag: "E", body: ["print(1)"] },
		]);
		expect(splitCommand("echo 'a | b' \"c && d\"")).toHaveLength(1);
	});
	it("leaves anything it can't split safely as written", () => {
		for (const command of [
			"for f in *; do echo $f; done",
			"a |& b",
			"echo 'open",
			"cat <<A <<B\nA\nB",
			"cat <<A\nnever closed",
			"case x in a) b;; esac",
		])
			expect(splitCommand(command)).toBeUndefined();
	});
});

describe("keeping rows", () => {
	const lines = Array.from({ length: 10 }, (_, i) => `${i}`);
	const keep = (rows: number, from: "start" | "end") =>
		keepRows(
			lines,
			{ rows, from },
			10,
			(text) => text,
			(hidden) => `+${hidden}`,
		);
	it("keeps one end and counts the rest", () => {
		expect(keep(2, "end")).toEqual(["+8", "8", "9"]);
		expect(keep(2, "start")).toEqual(["0", "1", "+8"]);
		expect(keep(0, "end")).toEqual([]);
	});
	it("shows the last hidden row instead of counting it", () => {
		expect(keep(9, "start")).toEqual(lines);
		expect(keep(9, "end")).toEqual(lines);
	});
	it("fills its space from one very long line", () => {
		const rows = keepRows(
			["a ".repeat(50)],
			{ rows: 3, from: "start" },
			10,
			(t) => t,
			(n) => `+${n}`,
		);
		expect(rows).toHaveLength(4);
	});
});
