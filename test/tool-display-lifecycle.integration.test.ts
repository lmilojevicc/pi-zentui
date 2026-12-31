import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import {
	createEditToolDefinition,
	createReadToolDefinition,
	createWriteToolDefinition,
	type ExtensionContext,
	initTheme,
	type Theme,
	ToolExecutionComponent,
	UserMessageComponent,
} from "@earendil-works/pi-coding-agent";
import { Text, visibleWidth } from "@earendil-works/pi-tui";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type {
	ToolRendererResolver,
	ToolRenderers,
} from "../extensions/zentui/tool-display/host-contract.js";

const isolated = vi.hoisted(() => {
	const previous = process.env.PI_CODING_AGENT_DIR;
	const root = `/tmp/zentui-tool-display-integration-${process.pid}`;
	process.env.PI_CODING_AGENT_DIR = joinPath(root, "agent");
	function joinPath(root: string, child: string) {
		return `${root}/${child}`;
	}
	return { previous, root };
});
const settings = vi.hoisted(() => ({
	deps: undefined as
		| Parameters<
				typeof import("../extensions/zentui/settings-command").registerZentuiSettingsCommand
		  >[1]
		| undefined,
}));
vi.mock("../extensions/zentui/settings-command", () => ({
	registerZentuiSettingsCommand(_pi: unknown, deps: NonNullable<typeof settings.deps>) {
		settings.deps = deps;
	},
}));

import zentui from "../extensions/zentui/index";
import { createToolDisplayController } from "../extensions/zentui/tool-display/controller";
import { PendingPreimages } from "../extensions/zentui/tool-display/pending";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets";
import type { ToolDisplayRenderContext } from "../extensions/zentui/tool-display/changes";
import { toolRenderContextDefaults } from "./tool-display-context-fixture.js";

const agent = join(isolated.root, "agent");
const configPath = join(agent, "zentui.json");
const workspace = join(isolated.root, "workspace");
function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error("Missing test capability");
	return value;
}
const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text } as Theme;
const nativeRead = createReadToolDefinition(workspace) as unknown as ToolRenderers;
const nativeWrite = createWriteToolDefinition(workspace) as unknown as ToolRenderers;
const nativeEdit = createEditToolDefinition(workspace) as unknown as ToolRenderers;
const foreign: ToolRenderers = {
	renderCall: () => new Text("foreign call", 0, 0),
	renderResult: () => new Text("foreign result", 0, 0),
};
const result = {
	content: [{ type: "text" as const, text: "one\ntwo\nthree" }],
	details: undefined,
};
const options = { expanded: false, isPartial: false };
/** A finished call, as one text. The call draws its own result. */
function paintedText(
	renderer: ToolRenderers,
	value: unknown = result,
	context = { ...row(), isPartial: false },
): string {
	const call = required(renderer.renderCall)(context.args as never, theme, context);
	required(renderer.renderResult)(value as never, options, theme, context);
	return stripVTControlCharacters(call.render(80).join("\n"));
}
function row(id = "id", args: unknown = { path: "short.txt" }): ToolDisplayRenderContext {
	return {
		...toolRenderContextDefaults,
		args,
		toolCallId: id,
		cwd: workspace,
		state: {},
		expanded: false,
		argsComplete: true,
		executionStarted: false,
		isPartial: true,
		showImages: false,
		isError: false,
		lastComponent: undefined,
		invalidate() {},
	};
}
function save(toolDisplay: object = {}) {
	writeFileSync(
		configPath,
		JSON.stringify({
			projectRefreshIntervalMs: 0,
			components: {
				editor: { enabled: false },
				userMessages: { enabled: false },
				selectorBorders: { enabled: false },
				thinkingSteps: { enabled: false },
				workingLine: { enabled: false },
				footer: { style: "native" },
				toolDisplay,
			},
		}),
	);
}
function runtime({ supported = true, skinOnly = false, order = "after" } = {}) {
	const handlers = new Map<string, Array<(event: never, ctx: ExtensionContext) => unknown>>();
	const chain: ToolRendererResolver[] = [];
	let downstream: ToolRenderers = nativeRead;
	let source = "builtin";
	const tools = new Map<string, ToolRenderers>();
	const foreignResolver: ToolRendererResolver = (name, next) =>
		name === "read" && downstream === foreign ? foreign : next();
	if (order === "before") chain.push(foreignResolver);
	const api = {
		on(name: string, fn: (event: never, ctx: ExtensionContext) => unknown) {
			handlers.set(name, [...(handlers.get(name) ?? []), fn]);
		},
		registerCommand() {},
		registerEntryRenderer() {},
		getThinkingLevel: () => "off",
		registerTool: vi.fn(),
		getAllTools: () => [
			{
				name: "read",
				sourceInfo: { source, path: source === "builtin" ? "builtin:read" : "/foreign" },
			},
			{ name: "write", sourceInfo: { source: "builtin", path: "builtin:write" } },
			{ name: "edit", sourceInfo: { source: "builtin", path: "builtin:edit" } },
		],
		...(supported
			? { registerToolRenderer: vi.fn((resolver: ToolRendererResolver) => chain.push(resolver)) }
			: {}),
	};
	const ui = {
		theme,
		getEditorComponent: () => undefined,
		setEditorComponent: vi.fn(),
		setFooter: vi.fn(),
		notify: vi.fn(),
	};
	const ctx = {
		hasUI: true,
		mode: "tui",
		cwd: workspace,
		getContextUsage: () => undefined,
		sessionManager: { getBranch: () => [], getSessionName: () => undefined },
		ui,
	} as unknown as ExtensionContext;
	zentui(api as never, { skinOnly });
	if (order === "after") chain.push(foreignResolver);
	const deps = required(settings.deps);
	const resolve = (name: string) => {
		const walk = (index: number): ToolRenderers | undefined =>
			index < chain.length
				? chain[index](name, () => walk(index + 1))
				: name === "read"
					? downstream
					: name === "write"
						? nativeWrite
						: name === "edit"
							? nativeEdit
							: tools.get(name);
		return walk(0);
	};
	return {
		api,
		ctx,
		deps,
		resolve,
		chain,
		tools,
		ui,
		foreign() {
			downstream = foreign;
		},
		foreignDefinition() {
			source = "extension";
		},
		async emit(name: string, event: object = {}) {
			for (const fn of handlers.get(name) ?? []) await fn(event as never, ctx);
		},
	};
}
beforeEach(() => {
	rmSync(isolated.root, { recursive: true, force: true });
	mkdirSync(agent, { recursive: true });
	mkdirSync(workspace);
	writeFileSync(join(workspace, "short.txt"), "original\n");
	save();
});
afterAll(() => {
	rmSync(isolated.root, { recursive: true, force: true });
	if (isolated.previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
	else process.env.PI_CODING_AGENT_DIR = isolated.previous;
});

describe("tool-display lifecycle integration", () => {
	it.each(["malformed", "unreadable", "missing", "config-only"])(
		"never bridges %s upstream storage; dormant saves and explicit disable remain local",
		async (kind) => {
			const upstream = join(agent, "extensions/pi-tool-display/config.json");
			mkdirSync(join(agent, "extensions/pi-tool-display"), { recursive: true });
			if (kind === "unreadable") mkdirSync(upstream);
			else if (kind !== "missing")
				writeFileSync(
					upstream,
					kind === "malformed"
						? "{bad-json"
						: '{"enabled":true,"customToolOverrides":{"keep":true}}',
				);
			const bytes =
				kind === "malformed" || kind === "config-only" ? readFileSync(upstream) : undefined;
			const h = runtime();
			await h.emit("session_start");
			expect(h.resolve("read")).toBe(nativeRead);
			required(h.deps.setToolDisplayComponent)({ previewLines: 12 }, h.ctx);
			expect(required(h.deps.getToolDisplayStatus)().active).toBe(false);
			required(h.deps.setToolDisplayComponent)({ enabled: true }, h.ctx);
			expect(h.resolve("read")).not.toBe(nativeRead);
			required(h.deps.setToolDisplayComponent)({ enabled: false }, h.ctx);
			expect(h.resolve("read")).toBe(nativeRead);
			if (bytes) expect(readFileSync(upstream)).toEqual(bytes);
			else if (kind === "missing") expect(() => readFileSync(upstream)).toThrow();
			else expect(() => readFileSync(upstream)).toThrow();
			expect(h.api.registerTool).not.toHaveBeenCalled();
			await h.emit("session_shutdown", { reason: "quit" });
		},
	);
	it("enable -> hand edit -> disable applies on each intended reload with one neutral resolver per runtime", async () => {
		let old: ToolRenderers | undefined;
		for (const config of [
			{ enabled: true, style: "blocks" },
			{ enabled: true, style: "cards" },
			{ enabled: false, style: "cards" },
		]) {
			save(config);
			const h = runtime();
			await h.emit("session_start");
			const renderer = h.resolve("read");
			if (!config.enabled) expect(renderer).toBe(nativeRead);
			else
				expect(paintedText(required(renderer))).toMatch(
					config.style === "blocks"
						? /^┃ Read short.txt · 3 lines$/
						: /^╶─ (?:✓|\u{f0e1e}) read short.txt ─+ 3 lines ─╴$/u,
				);
			expect(h.chain).toHaveLength(2);
			await h.emit("session_start");
			expect(h.chain).toHaveLength(2);
			await h.emit("session_shutdown", { reason: "reload" });
			expect(h.resolve("read")).toBe(nativeRead);
			old = renderer;
		}
		expect(old).toBe(nativeRead);
	});
	it.each(["before", "after"])(
		"leaves other extensions' tools alone, late and resumed ones too, when they load %s Zentui",
		async (order) => {
			save({
				enabled: true,
				customToolOverrides: { deploy: { enabled: true } },
			});
			const h = runtime({ order });
			await h.emit("session_start");
			h.foreign();
			// Pi asks this extension's renderer first, so it wins.
			if (order === "before") expect(h.resolve("read")).toBe(foreign);
			h.foreignDefinition();
			expect(h.resolve("read")).toBe(foreign);
			expect(h.resolve("deploy")?.renderShell).toBe("self");
			const original = {
				...foreign,
				execute: vi.fn(),
				parameters: {},
				promptSnippet: "keep",
				promptGuidelines: ["keep"],
			};
			h.tools.set("deploy", original);
			expect(h.resolve("deploy")).toBe(original);
			required(h.deps.setToolDisplayComponent)(
				{ customToolOverrides: { deploy: { overrideExistingRenderers: true } } },
				h.ctx,
			);
			expect(paintedText(required(h.resolve("deploy")))).toContain("deploy");
			expect(original.execute).not.toHaveBeenCalled();
			expect(original.promptSnippet).toBe("keep");
			await h.emit("session_shutdown", { reason: "reload" });
			expect(h.resolve("deploy")).toBe(original);
		},
	);
	it.each([
		{ supported: false, skinOnly: false },
		{ supported: true, skinOnly: true },
	])("unsupported/OMP remains dormant without dependency assumptions: %j", async (host) => {
		save({ enabled: true });
		const h = runtime(host);
		await h.emit("session_start");
		expect(required(h.deps.getToolDisplayStatus)()).toMatchObject({
			available: false,
			active: false,
		});
		expect(h.resolve("read")).toBe(nativeRead);
		required(h.deps.setToolDisplayComponent)({ previewLines: 17 }, h.ctx);
		expect(JSON.parse(readFileSync(configPath, "utf8")).components.toolDisplay.previewLines).toBe(
			17,
		);
		expect(h.api.registerTool).not.toHaveBeenCalled();
		await h.emit("session_shutdown", { reason: "quit" });
	});
	it("ignores missing message content without preview reads or changes to execution", async () => {
		const h = runtime();
		await h.emit("session_start");
		await expect(
			h.emit("message_update", { message: { role: "assistant" } }),
		).resolves.toBeUndefined();
		expect(h.api.registerTool).not.toHaveBeenCalled();
		await h.emit("session_shutdown", { reason: "quit" });
	});
	it("leaves Thinking/User messages untouched and handles narrow/streaming/error/old history", async () => {
		const descriptor = Object.getOwnPropertyDescriptor(UserMessageComponent.prototype, "render");
		save({ enabled: true, style: "cards" });
		const h = runtime();
		await h.emit("session_start");
		const before = JSON.parse(readFileSync(configPath, "utf8")).components;
		required(h.deps.setToolDisplayComponent)({ previewLines: 1 }, h.ctx);
		const after = JSON.parse(readFileSync(configPath, "utf8")).components;
		expect(after.thinkingSteps).toEqual(before.thinkingSteps);
		expect(after.userMessages).toEqual(before.userMessages);
		expect(Object.getOwnPropertyDescriptor(UserMessageComponent.prototype, "render")).toEqual(
			descriptor,
		);
		const renderer = required(h.resolve("read"));
		for (const width of [1, 7, 17, 40, 160]) {
			const context = { ...row(), isPartial: true };
			const call = required(renderer.renderCall)(context.args as never, theme, context);
			required(renderer.renderResult)(result, { ...options, isPartial: true }, theme, context);
			expect(call.render(width).every((line) => visibleWidth(line) <= width)).toBe(true);
		}
		expect(
			paintedText(
				renderer,
				{ content: [{ type: "text", text: "harmless failure" }], details: undefined },
				{ ...row("error"), isPartial: false, isError: true },
			),
		).toContain("harmless failure");
		const history = required(required(h.resolve("write")).renderCall)(
			{ path: "short.txt", content: "new\n" },
			theme,
			row("old-history"),
		);
		expect(
			stripVTControlCharacters(
				history
					.render(80)
					.map((line) => line.trimEnd())
					.join("\n"),
			),
		).toContain("proposed write (file not compared)");
		expect(stripVTControlCharacters(history.render(80).join("\n"))).not.toContain("original");
		await h.emit("session_shutdown", { reason: "quit" });
	});
	it.each(["write", "edit"] as const)(
		"streams %s arguments without reading the file outside the workspace",
		async (name) => {
			save({ enabled: true, diffViewMode: "unified" });
			const path = join(isolated.root, "sibling.txt");
			writeFileSync(path, "outside preimage sentinel\n");
			const h = runtime();
			await h.emit("session_start");
			initTheme("dark", false);
			const id = `streamed-external-${name}`;
			const view = new ToolExecutionComponent(
				name,
				id,
				{ path },
				{ showImages: false },
				h.resolve(name),
				{ requestRender() {} } as never,
				workspace,
			);
			const paint = () => stripVTControlCharacters(view.render(104).join("\n"));
			const argsFor = (text: string) =>
				name === "write"
					? { path, content: text }
					: { path, edits: [{ oldText: "requested old snippet", newText: text }] };
			try {
				view.updateArgs(argsFor("first streamed chunk"));
				expect(paint()).toContain("first streamed chunk");
				const args = argsFor("first streamed chunk\nsecond streamed chunk");
				view.updateArgs(args);
				expect(paint()).toContain("second streamed chunk");
				view.setArgsComplete();
				await h.emit("tool_execution_start", { toolCallId: id, toolName: name, args });
				view.markExecutionStarted();
				const pending = paint();
				expect(pending).toContain("second streamed chunk");
				expect(pending).not.toContain("Preview unavailable: outside workspace.");
				expect(pending).not.toContain("outside preimage sentinel");
				expect(readFileSync(path, "utf8")).toBe("outside preimage sentinel\n");
			} finally {
				await h.emit("session_shutdown", { reason: "quit" });
			}
		},
	);
	it.each([{ path: "s" }, {}, { path: null }, { path: 42 }, { path: "" }])(
		"F3 waits for completed same-row arguments instead of freezing streamed path %j",
		async (partial) => {
			save({ enabled: true });
			writeFileSync(join(workspace, "s"), "prefix-file must not be snapshotted\n");
			writeFileSync(join(workspace, "sample.ts"), "final-target before write\n");
			const h = runtime();
			await h.emit("session_start");
			initTheme("dark", false);
			const observe = vi.spyOn(PendingPreimages.prototype, "observe");
			try {
				const id = "streamed-write";
				const args = { path: "sample.ts", content: "final-target after write\n" };
				const messageUpdate = (arguments_: unknown) =>
					h.emit("message_update", {
						message: {
							role: "assistant",
							content: [{ type: "toolCall", id, name: "write", arguments: arguments_ }],
						},
					});
				// Pi dispatches extension events before updating the public TUI row.
				await messageUpdate({});
				const component = new ToolExecutionComponent(
					"write",
					id,
					{},
					{ showImages: false },
					h.resolve("write"),
					{ requestRender() {} } as never,
					workspace,
				);
				await messageUpdate(partial);
				component.updateArgs(partial);
				await messageUpdate(args);
				component.updateArgs(args);
				expect(observe).not.toHaveBeenCalled();
				// message_end marks arguments complete before execution-start dispatch.
				component.setArgsComplete();
				expect(observe).not.toHaveBeenCalled();
				await h.emit("tool_execution_start", { toolCallId: id, toolName: "write", args });
				expect(observe).toHaveBeenCalledExactlyOnceWith(id, "write", args, workspace);
				const cache = observe.mock.contexts[0] as PendingPreimages;
				expect(cache.get(id, "write", args, workspace)).toEqual({
					exists: true,
					content: "final-target before write\n",
				});
				expect(cache.get(id, "write", { path: "s" }, workspace)).toBeUndefined();
				component.markExecutionStarted();
				expect(stripVTControlCharacters(component.render(100).join("\n"))).toContain(
					"final-target before write",
				);
				writeFileSync(join(workspace, "sample.ts"), args.content);
				await messageUpdate(args);
				await h.emit("tool_execution_start", { toolCallId: id, toolName: "write", args });
				expect(observe).toHaveBeenCalledOnce();
				expect(cache.get(id, "write", args, workspace)?.content).toBe(
					"final-target before write\n",
				);
			} finally {
				observe.mockRestore();
				await h.emit("session_shutdown", { reason: "quit" });
			}
		},
	);
	it("F3 completed path mismatch skips collection until fresh matching pre-execution proof", () => {
		const pending = new PendingPreimages();
		const observe = vi.spyOn(pending, "observe");
		const controller = createToolDisplayController(
			{
				getAllTools: () => [
					{ name: "write", sourceInfo: { source: "builtin", path: "builtin:write" } },
				],
			},
			() => normalizeToolDisplayConfig({ enabled: true }),
			{ pending },
		);
		const context = row("path-mismatch", { path: "short.txt", content: "new\n" });
		const renderer = required(controller.resolver("write", () => nativeWrite));
		required(renderer.renderCall)(context.args, theme, context);
		const args = { path: "final.txt", content: "created\n" };
		controller.observePending(
			{ toolCallId: context.toolCallId, toolName: "write", args },
			workspace,
		);
		expect(observe).not.toHaveBeenCalled();
		required(renderer.renderCall)(args, theme, { ...context, args });
		controller.observePending(
			{ toolCallId: context.toolCallId, toolName: "write", args },
			workspace,
		);
		expect(pending.get(context.toolCallId, "write", args, workspace)).toEqual({
			exists: false,
			content: "",
		});
		controller.dispose();
	});
	it("captures only proven same-call live previews and clears on tree/session/reload/release boundaries", async () => {
		save({ enabled: true });
		const h = runtime();
		await h.emit("session_start");
		const args = { path: "short.txt", content: "new\n" };
		const context = row("live", args);
		const paint = () =>
			required(required(h.resolve("write")).renderCall)(args, theme, context)
				.render(80)
				.map((line) => line.trimEnd())
				.join("\n");
		paint();
		await h.emit("tool_execution_start", { toolCallId: "live", toolName: "write", args });
		expect(paint()).toContain("original");
		for (const boundary of [
			"session_before_tree",
			"session_tree",
			"session_before_fork",
			"session_before_switch",
			"session_start",
		]) {
			await h.emit(boundary);
			const rebuilt = paint();
			expect(rebuilt).toContain("proposed write (file not compared)");
			expect(rebuilt).not.toContain("original");
		}
		required(h.deps.setToolDisplayComponent)({ enabled: false }, h.ctx);
		await h.emit("tool_execution_start", { toolCallId: "live", toolName: "write", args });
		await h.emit("session_shutdown", { reason: "new" });
		await h.emit("session_start");
		expect(required(h.deps.getToolDisplayStatus)().available).toBe(true);
		await h.emit("session_shutdown", { reason: "reload" });
		expect(h.resolve("write")).toBe(nativeWrite);
	});
});

describe("same-row pending ownership proof", () => {
	it.each([
		"fresh",
		"disabled",
		"per-tool",
		"released",
		"disposed",
		"cleared",
		"nested",
		"wrong-cwd",
	])("does not collect for %s events", (reason) => {
		let config = normalizeToolDisplayConfig({ enabled: true });
		const pending = new PendingPreimages();
		const observe = vi.spyOn(pending, "observe");
		const controller = createToolDisplayController(
			{
				getAllTools: () => [
					{ name: "write", sourceInfo: { source: "builtin", path: "builtin:write" } },
				],
			},
			() => config,
			{ pending },
		);
		const context = row("proof");
		const renderer = required(controller.resolver("write", () => nativeWrite));
		if (reason !== "fresh") required(renderer.renderCall)(context.args, theme, context);
		if (reason === "disabled") config = normalizeToolDisplayConfig({ enabled: false });
		if (reason === "per-tool")
			config = normalizeToolDisplayConfig({
				enabled: true,
				registerToolOverrides: { write: false },
			});
		if (reason === "released") {
			config.enabled = false;
			required(renderer.renderCall)(context.args, theme, context)
				.render(80)
				.map((line) => line.trimEnd());
			config.enabled = true;
		}
		if (reason === "disposed") controller.dispose();
		if (reason === "cleared") controller.clearPending();
		controller.observePending(
			{
				toolCallId: "proof",
				toolName: "write",
				args: context.args,
				...(reason === "nested" ? { parentToolCallId: "parent" } : {}),
			},
			reason === "wrong-cwd" ? "/elsewhere" : workspace,
		);
		expect(observe).not.toHaveBeenCalled();
		expect(pending.size).toBe(0);
	});
	it("bounds and expires row evidence; history callbacks alone never read", () => {
		vi.useFakeTimers();
		try {
			const pending = new PendingPreimages();
			const observe = vi.spyOn(pending, "observe");
			const controller = createToolDisplayController(
				{
					getAllTools: () => [
						{ name: "write", sourceInfo: { source: "builtin", path: "builtin:write" } },
					],
				},
				() => normalizeToolDisplayConfig({ enabled: true }),
				{ pending },
			);
			for (let i = 0; i < 32; i++)
				required(required(controller.resolver("write", () => nativeWrite)).renderCall)(
					row().args,
					theme,
					row(String(i)),
				)
					.render(80)
					.map((line) => line.trimEnd());
			expect(observe).not.toHaveBeenCalled();
			controller.observePending(
				{ toolCallId: "0", toolName: "write", args: row().args },
				workspace,
			);
			expect(observe).not.toHaveBeenCalled();
			vi.advanceTimersByTime(60_000);
			controller.observePending(
				{ toolCallId: "31", toolName: "write", args: row().args },
				workspace,
			);
			expect(observe).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it("repaints an already painted row after a live tool display setting change", async () => {
		save({ enabled: true, style: "blocks" });
		const h = runtime();
		await h.emit("session_start");
		try {
			const args = { path: join(workspace, "sample.ts") };
			const component = new ToolExecutionComponent(
				"read",
				"live-read",
				args,
				{ showImages: false },
				h.resolve("read"),
				{ requestRender() {} } as never,
				workspace,
			);
			component.updateResult({
				content: [{ type: "text", text: "1|alpha line\n2|beta line" }],
				details: { lineCount: 2 },
				isError: false,
			});
			const painted = stripVTControlCharacters(component.render(100).join("\n"));
			expect(painted).toContain("┃ Read sample.ts");
			required(h.deps.setToolDisplayComponent)({ style: "cards" }, h.ctx);
			const repainted = stripVTControlCharacters(component.render(100).join("\n"));
			expect(repainted).toMatch(/╶─ . read sample.ts/u);
		} finally {
			await h.emit("session_shutdown", { reason: "quit" });
		}
	});

	describe("terminal colors", () => {
		const withTui = (h: ReturnType<typeof runtime>) => {
			const queryTerminalColors = vi.fn(async () => ({}));
			const tui = { queryTerminalColors, invalidate() {}, requestRender() {} };
			Object.assign(h.ui, {
				setWidget: (_key: string, factory: unknown) => {
					if (typeof factory === "function") factory(tui, theme);
				},
			});
			return queryTerminalColors;
		};
		it("asks at session start and when the user submits, not when a run starts", async () => {
			save({ enabled: true });
			const h = runtime();
			const query = withTui(h);
			await h.emit("session_start");
			expect(query).toHaveBeenCalledTimes(1);
			// A run can start by itself while an external editor owns the terminal.
			await h.emit("agent_start");
			await h.emit("input", { source: "extension" });
			await h.emit("input", { source: "rpc" });
			expect(query).toHaveBeenCalledTimes(1);
			await h.emit("input", { source: "interactive" });
			expect(query).toHaveBeenCalledTimes(2);
			await h.emit("session_shutdown", { reason: "quit" });
		});
		it("asks once tool display is turned on, and never while it is off", async () => {
			save({ enabled: false });
			const h = runtime();
			const query = withTui(h);
			await h.emit("session_start");
			await h.emit("input", { source: "interactive" });
			expect(query).not.toHaveBeenCalled();
			required(h.deps.setToolDisplayComponent)({ enabled: true }, h.ctx);
			expect(query).toHaveBeenCalledTimes(1);
			await h.emit("session_shutdown", { reason: "quit" });
		});
		it("never asks on a skin-only host", async () => {
			save({ enabled: true });
			const h = runtime({ skinOnly: true });
			const query = withTui(h);
			await h.emit("session_start");
			await h.emit("input", { source: "interactive" });
			expect(query).not.toHaveBeenCalled();
		});
	});
});
