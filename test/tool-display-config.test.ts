import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	defaultConfig,
	mergeConfig,
	migrateComponentSelections,
	saveEditorComponentPatch,
	saveToolDisplayComponentPatch,
} from "../extensions/zentui/config";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets";
import {
	DEFAULT_TOOL_DISPLAY_CONFIG,
	TOOL_DISPLAY_PRESETS,
} from "../extensions/zentui/tool-display/types";

function fixture(run: (path: string, dir: string) => void) {
	const dir = mkdtempSync(join(tmpdir(), "zentui-tool-display-config-"));
	try {
		run(join(dir, "zentui.json"), dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
function raw(path: string) {
	return JSON.parse(readFileSync(path, "utf8"));
}

describe("Tool display owner configuration", () => {
	it("defaults disabled independently of historical surface gates", () => {
		for (const input of [
			{},
			{ features: { editor: true, statusLine: true } },
			{ features: { editor: false } },
		]) {
			expect(mergeConfig(input).components.toolDisplay).toEqual(DEFAULT_TOOL_DISPLAY_CONFIG);
		}
		expect(defaultConfig.components.toolDisplay).toEqual(DEFAULT_TOOL_DISPLAY_CONFIG);
	});
	it("keeps separate setups apart and turns nothing on by itself", () => {
		const input = {
			components: { toolDisplay: { style: "cards", customToolOverrides: { example: {} } } },
		};
		const a = mergeConfig(input).components.toolDisplay;
		const b = mergeConfig(input).components.toolDisplay;
		a.registerToolOverrides.read = false;
		a.customToolOverrides.example.enabled = false;
		expect(b.enabled).toBe(false);
		expect(b.registerToolOverrides.read).toBe(true);
		expect(b.customToolOverrides.example).toEqual({
			enabled: true,
			overrideExistingRenderers: false,
		});
		expect(DEFAULT_TOOL_DISPLAY_CONFIG.customToolOverrides).toEqual({});
	});
	it("falls back to defaults for values it doesn't know", () => {
		for (const value of ["wrong", 1, null, {}, []])
			expect(
				normalizeToolDisplayConfig({
					style: value,
					bashSyntax: value,
					statusIcons: value,
					runningIcon: value,
					diffViewMode: value,
					previewLines: String(value),
				}),
			).toEqual(DEFAULT_TOOL_DISPLAY_CONFIG);
	});
	it("treats the former Native preset as switched off, and turning it on leaves it for good", () =>
		fixture((path) => {
			writeFileSync(
				path,
				JSON.stringify({ components: { toolDisplay: { enabled: true, style: "native" } } }),
			);
			expect(mergeConfig(raw(path)).components.toolDisplay.enabled).toBe(false);
			const saved = saveToolDisplayComponentPatch({ enabled: true }, path);
			expect(saved.components.toolDisplay).toMatchObject({ enabled: true, style: "blocks" });
			expect(mergeConfig(raw(path)).components.toolDisplay).toEqual(saved.components.toolDisplay);
		}));
	it("persists Bash syntax and never rewrites it through presets", () =>
		fixture((path) => {
			writeFileSync(path, JSON.stringify({ components: { toolDisplay: {} } }));
			let result = saveToolDisplayComponentPatch({ bashSyntax: "pi" }, path);
			expect(result.components.toolDisplay.bashSyntax).toBe("pi");
			result = saveToolDisplayComponentPatch({ style: "tidy" }, path);
			expect(result.components.toolDisplay.bashSyntax).toBe("pi");
			expect(result.components.toolDisplay.style).toBe("tidy");
			result = saveToolDisplayComponentPatch({ bashSyntax: "semantic" }, path);
			expect(result.components.toolDisplay.bashSyntax).toBe("semantic");
		}));
	it.each(TOOL_DISPLAY_PRESETS)(
		"roundtrips %s enable/edit/disable without touching another config",
		(preset) =>
			fixture((path, dir) => {
				const external = join(dir, "pi-tool-display-config.json");
				const bytes = "{ malformed upstream config, preserve me }\n";
				writeFileSync(external, bytes);
				const original = {
					colors: { editorAccent: "blue" },
					features: { editor: false },
					footerFormat: "$cwd",
					components: {
						thinkingSteps: { enabled: true, mode: "rail" },
						userMessages: { enabled: false, future: 42 },
						editor: { enabled: false, styles: { minimalist: { formats: { topLeft: "$ci" } } } },
						toolDisplay: { future: { x: 1 }, colors: { futureRole: "cyan" } },
					},
					unknown: 9,
				};
				writeFileSync(path, JSON.stringify(original));
				let result = saveToolDisplayComponentPatch({ style: preset, enabled: true }, path);
				expect(result.components.toolDisplay).toMatchObject({ style: preset, enabled: true });
				result = saveToolDisplayComponentPatch({ previewLines: 7 }, path);
				expect(result.components.toolDisplay.previewLines).toBe(7);
				result = saveToolDisplayComponentPatch({ enabled: false }, path);
				expect(result.components.toolDisplay.enabled).toBe(false);
				expect(result.components.toolDisplay.previewLines).toBe(7);
				const saved = raw(path);
				const { toolDisplay: _tool, ...owners } = saved.components;
				const { toolDisplay: _old, ...oldOwners } = original.components;
				expect(owners).toEqual(oldOwners);
				const { components: _components, ...top } = saved;
				const { components: _oldComponents, ...oldTop } = original;
				expect(top).toEqual(oldTop);
				expect(saved.components.toolDisplay.future).toEqual({ x: 1 });
				expect(saved.components.toolDisplay.colors).toEqual({ futureRole: "cyan" });
				expect(saved.components.toolDisplay).not.toHaveProperty("enableNativeUserMessageBox");
				expect(readFileSync(external, "utf8")).toBe(bytes);
			}),
	);
	it("clamps every numeric control consistently on save and load", () =>
		fixture((path) => {
			const config = saveToolDisplayComponentPatch(
				{
					previewLines: -5,
					bashCollapsedLines: 90,
					expandedPreviewMaxLines: 99999,
					diffSplitMinWidth: 1,
					diffCollapsedLines: 99999,
				},
				path,
			);
			expect(config.components.toolDisplay).toMatchObject({
				previewLines: 1,
				bashCollapsedLines: 80,
				expandedPreviewMaxLines: 20000,
				diffSplitMinWidth: 70,
				diffCollapsedLines: 240,
			});
			expect(mergeConfig(raw(path)).components.toolDisplay).toEqual(config.components.toolDisplay);
			expect(
				saveToolDisplayComponentPatch(
					{
						previewLines: Number.NaN,
						bashCollapsedLines: Number.POSITIVE_INFINITY,
						expandedPreviewMaxLines: -1,
						diffSplitMinWidth: 9999,
						diffCollapsedLines: 0,
					},
					path,
				).components.toolDisplay,
			).toMatchObject({
				previewLines: 8,
				bashCollapsedLines: 10,
				expandedPreviewMaxLines: 0,
				diffSplitMinWidth: 240,
				diffCollapsedLines: 4,
			});
		}));
	it("edits and removes tools listed by name", () =>
		fixture((path) => {
			let config = saveToolDisplayComponentPatch(
				{
					registerToolOverrides: { read: false },
					customToolOverrides: {
						deploy: { enabled: true, overrideExistingRenderers: true },
						fetch: {},
					},
				},
				path,
			);
			expect(config.components.toolDisplay.enabled).toBe(false);
			expect(config.components.toolDisplay.registerToolOverrides).toMatchObject({
				read: false,
				write: true,
			});
			config = saveToolDisplayComponentPatch(
				{ customToolOverrides: { deploy: { enabled: false }, fetch: null } },
				path,
			);
			expect(config.components.toolDisplay.customToolOverrides).toEqual({
				deploy: { enabled: false, overrideExistingRenderers: true },
			});
			expect(Object.keys(raw(path).components.toolDisplay.customToolOverrides)).toEqual(["deploy"]);
		}));
	it("rejects reserved builtin/prototype and malformed advanced entries", () => {
		const input = JSON.parse(
			'{"customToolOverrides":{"read":true,"__proto__":true,"constructor":true,"bad":[],"ok":true},"registerToolOverrides":{"read":"yes"},"enableNativeUserMessageBox":true}',
		);
		const owner = mergeConfig({ components: { toolDisplay: input } }).components.toolDisplay;
		expect(Object.keys(owner.customToolOverrides)).toEqual(["ok"]);
		expect(owner.registerToolOverrides.read).toBe(true);
		expect(owner).not.toHaveProperty("enableNativeUserMessageBox");
	});
	it("preserves Tool display raw bytes semantically when another owner saves", () =>
		fixture((path) => {
			const toolDisplay = {
				enabled: true,
				style: "future",
				previewLines: "future",
				customToolOverrides: { example: { kind: "mcp" } }, // From 0.36.
			};
			writeFileSync(path, JSON.stringify({ components: { toolDisplay } }));
			saveEditorComponentPatch({ modelLabel: "name" }, path);
			expect(raw(path).components.toolDisplay).toEqual(toolDisplay);
		}));
	it("includes Tool display when every component is migrated", () =>
		fixture((path) => {
			writeFileSync(path, JSON.stringify({ components: { toolDisplay: { style: "verbose" } } }));
			migrateComponentSelections(path);
			expect(raw(path).components.toolDisplay).toMatchObject({ enabled: false, style: "cards" });
		}));
	it.each(["{ broken", "[]", "null"])("refuses corrupt JSON %s without rewriting bytes", (bytes) =>
		fixture((path) => {
			writeFileSync(path, bytes);
			expect(() => saveToolDisplayComponentPatch({ enabled: true }, path)).toThrow(
				"corrupt or unreadable",
			);
			expect(readFileSync(path, "utf8")).toBe(bytes);
		}),
	);
	it("refuses unreadable directory config without replacing it", () =>
		fixture((path) => {
			mkdirSync(path);
			const sentinel = join(path, "preserve.txt");
			writeFileSync(sentinel, "preserve");
			expect(() => saveToolDisplayComponentPatch({ enabled: true }, path)).toThrow(
				"corrupt or unreadable",
			);
			expect(readFileSync(sentinel, "utf8")).toBe("preserve");
		}));
});
