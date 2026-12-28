import {
	createReadToolDefinition,
	initTheme,
	type Theme,
	ToolExecutionComponent,
} from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { describe, expect, it, vi } from "vitest";
import type { ToolDisplayRenderContext } from "../extensions/zentui/tool-display/changes.js";
import {
	compatibleSource,
	createToolDisplayController,
	type ToolDisplayRendererAPI,
} from "../extensions/zentui/tool-display/controller.js";
import type {
	ToolRendererResolver,
	ToolRenderers,
} from "../extensions/zentui/tool-display/host-contract.js";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import { useToolExpandKey } from "./app-keybindings-fixture.js";
import { toolRenderContextDefaults } from "./tool-display-context-fixture.js";

const theme = {
	fg: (_token: string, text: string) => text,
	bold: (text: string) => text,
	underline: (text: string) => text,
} as Theme;
const context: ToolDisplayRenderContext = {
	...toolRenderContextDefaults,
	args: { path: "f" },
	toolCallId: "id",
	cwd: "/sandbox",
	state: {},
	executionStarted: true,
	argsComplete: true,
	isPartial: false,
	expanded: false,
	showImages: false,
	isError: false,
	lastComponent: undefined,
	invalidate() {},
};
const predecessor: ToolRenderers = { renderCall: vi.fn(), renderResult: vi.fn() };
function setup(raw: unknown = { enabled: true }, source = "builtin") {
	let config = normalizeToolDisplayConfig(raw);
	const api = {
		registerToolRenderer: vi.fn<(resolver: ToolRendererResolver) => void>(),
		getAllTools: vi.fn(() =>
			["read", "bash"].map((name) => ({ name, sourceInfo: { source, path: `${source}:${name}` } })),
		),
	};
	return {
		controller: createToolDisplayController(api, () => config, {}),
		api,
		update: (next: unknown) => {
			config = normalizeToolDisplayConfig(next);
		},
	};
}

// Which tools get a look, and which keep their own, is covered in tool-looks.test.ts.
describe("tool-display/controller", () => {
	it("hands calls to whatever was there before while disabled, without asking twice", () => {
		for (const raw of [
			{ enabled: false, style: "cards" },
			{ enabled: true, style: "native" },
		]) {
			const next = vi.fn(() => predecessor);
			expect(setup(raw).controller.resolver("read", next)).toBe(predecessor);
			expect(next).toHaveBeenCalledOnce();
		}
	});
	it("only draws Pi's own builtins, not another extension's tool of the same name", () => {
		for (const source of ["extension", "package", "unknown"])
			for (const name of ["read", "bash"])
				expect(setup({ enabled: true }, source).controller.resolver(name, () => predecessor)).toBe(
					predecessor,
				);
	});
	it("matches a listed source by exact path or one whole part of it, never a builtin path", () => {
		const path = "/a/extensions/bash-improved/index.ts";
		expect(compatibleSource(path, ["bash-improved"])).toBe(true);
		expect(compatibleSource(path, [path])).toBe(true);
		expect(compatibleSource("C:\\pi\\bash-improved\\index.ts", ["bash-improved"])).toBe(true);
		expect(compatibleSource(path, ["improved"])).toBe(false);
		expect(compatibleSource(path, ["extensions/bash-improved"])).toBe(false);
		expect(compatibleSource("builtin:bash", ["builtin:bash"])).toBe(false);
		expect(compatibleSource(undefined, ["bash-improved"])).toBe(false);
		expect(
			normalizeToolDisplayConfig({
				compatibleToolSources: {
					bash: [" bash-improved ", "bash-improved", "", 3, "builtin:bash"],
					nope: ["x"],
				},
			}).compatibleToolSources,
		).toEqual({ bash: ["bash-improved"] });
	});
	it("never runs or changes the tool itself", () => {
		const definition = createReadToolDefinition("/sandbox");
		const execute = vi.fn(definition.execute);
		const original = { ...definition, execute };
		const before = { ...original };
		const drawn = setup().controller.resolver("read", () => original as unknown as ToolRenderers);
		expect(drawn && Object.keys(drawn).sort()).toEqual([
			"renderCall",
			"renderResult",
			"renderShell",
		]);
		const row = drawn?.renderCall?.({ path: "f" }, theme, context);
		drawn?.renderResult?.(
			{ content: [{ type: "text", text: "one\ntwo" }], details: undefined },
			{ expanded: false, isPartial: false },
			theme,
			context,
		);
		expect(row?.render(80).join()).toContain("2 lines");
		expect(original).toEqual(before);
		expect(execute).not.toHaveBeenCalled();
	});
	it("installs once, follows settings, and lets go for good when disposed", () => {
		const { controller, update, api } = setup();
		controller.install();
		controller.install();
		expect(api.registerToolRenderer).toHaveBeenCalledOnce();
		expect(controller.status()).toEqual({ available: true, active: true, reason: undefined });
		update({ enabled: true, registerToolOverrides: { read: false } });
		expect(controller.resolver("read", () => predecessor)).toBe(predecessor);
		update({ enabled: true });
		expect(controller.resolver("read", () => predecessor)).not.toBe(predecessor);
		controller.dispose();
		controller.dispose();
		controller.install();
		expect(api.registerToolRenderer).toHaveBeenCalledOnce();
		expect(controller.resolver("read", () => predecessor)).toBe(predecessor);
	});
	it("stays out of the way when Pi can't register or list tools", () => {
		const fail = () => {
			throw new Error("unsupported");
		};
		for (const api of [
			{},
			{ registerToolRenderer: fail },
			{ registerToolRenderer() {}, getAllTools: fail },
		] as ToolDisplayRendererAPI[]) {
			const controller = createToolDisplayController(
				api,
				() => normalizeToolDisplayConfig({ enabled: true }),
				{},
			);
			controller.install();
			expect(controller.resolver("read", () => predecessor)).toBe(predecessor);
		}
	});
	it("names the user's own key for opening a call, taken from Pi's row", () => {
		initTheme("dark", false);
		useToolExpandKey("alt+e");
		try {
			const row = new ToolExecutionComponent(
				"bash",
				"remapped",
				{ command: "seq 12" },
				{ showImages: false },
				setup().controller.resolver("bash", () => undefined),
				{ requestRender() {} } as unknown as TUI,
				"/sandbox",
			);
			row.updateResult({
				content: [{ type: "text", text: "x\n".repeat(20) }],
				details: undefined,
				isError: false,
			});
			expect(row.render(110).join("\n")).toContain("Alt+E");
		} finally {
			useToolExpandKey();
		}
	});
});
