import type { ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderEditDiffResult } from "../extensions/zentui/tool-display/diff-renderer.js";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import {
	createTerminalColorQuery,
	resetTerminalColors,
	setTerminalColors,
	terminalColors,
} from "../extensions/zentui/tool-display/terminal-colors.js";

const gray = (value: number) => ({ r: value, g: value, b: value });
const paletteWith = (removed: number, added: number) =>
	Array.from({ length: 16 }, (_, index) => gray(index === 1 ? removed : index === 2 ? added : 90));
const themeWith = (added: string, removed: string) =>
	({
		fg: (_token: string, text: string) => text,
		bold: (text: string) => text,
		getFgAnsi: (token: string) => (token === "toolDiffAdded" ? added : removed),
		getBgAnsi: () => "\x1b[48;5;233m",
	}) as unknown as Theme;
const indexed = themeWith("\x1b[38;5;2m", "\x1b[38;5;1m");
const backgrounds = (component: { render(width: number): readonly string[] }) =>
	new Set(
		component
			.render(80)
			.join("\n")
			.match(/\x1b\[48;2;\d+;\d+;\d+m/g),
	);
const diff = (theme: Theme) =>
	renderEditDiffResult(
		{ diff: " 1 same\n-2 old value\n+2 new value\n 3 same" },
		{ expanded: true, filePath: "a.txt" },
		{ ...normalizeToolDisplayConfig({}), expandKey: "Ctrl+O" },
		theme,
		"",
	);

afterEach(resetTerminalColors);

describe("diff backgrounds from terminal colors", () => {
	it("mixes the terminal's own colors into its background", () => {
		setTerminalColors({ background: gray(10), palette: paletteWith(110, 210) });
		const seen = backgrounds(diff(indexed));
		expect(seen).toContain("\x1b[48;2;32;32;32m");
		expect(seen).toContain("\x1b[48;2;54;54;54m");
	});
	it("stays light on a light background", () => {
		setTerminalColors({ background: gray(250), palette: paletteWith(50, 50) });
		const seen = backgrounds(diff(indexed));
		expect(seen.size).toBeGreaterThan(0);
		for (const color of seen) expect(Number(color.split(";")[2])).toBeGreaterThan(180);
	});
	it("redraws rows that were drawn before the terminal answered", () => {
		const component = diff(indexed);
		const before = backgrounds(component);
		setTerminalColors({ background: gray(10), palette: paletteWith(110, 210) });
		expect(backgrounds(component)).not.toEqual(before);
	});
	it("leaves themes with RGB diff colors alone", () => {
		const rgb = themeWith("\x1b[38;2;166;227;161m", "\x1b[38;2;243;139;168m");
		const before = backgrounds(diff(rgb));
		expect(before.size).toBeGreaterThan(0);
		setTerminalColors({ background: gray(10), palette: paletteWith(110, 210) });
		expect(backgrounds(diff(rgb))).toEqual(before);
	});
});

describe("terminal color query", () => {
	const contextWith = (tui: object) => {
		const setWidget = vi.fn((_key: string, factory: unknown) => {
			if (typeof factory === "function") factory(tui, {});
		});
		return { ctx: { ui: { setWidget } } as unknown as ExtensionContext, setWidget };
	};
	it("removes its widget and redraws only when the colors changed", async () => {
		const reported = { background: gray(10), palette: paletteWith(110, 210) };
		const tui = {
			invalidate: vi.fn(),
			requestRender: vi.fn(),
			queryTerminalColors: vi.fn(async () => reported),
		};
		const { ctx, setWidget } = contextWith(tui);
		const query = createTerminalColorQuery();
		query.refresh(ctx);
		await vi.waitFor(() => expect(terminalColors()).toEqual(reported));
		query.refresh(ctx);
		await vi.waitFor(() => expect(tui.queryTerminalColors).toHaveBeenCalledTimes(2));
		await Promise.resolve();
		expect(tui.requestRender).toHaveBeenCalledTimes(1);
		expect(setWidget).toHaveBeenLastCalledWith("zentui-terminal-colors", undefined);
	});
	it("ignores hosts without a color query", () => {
		const { ctx } = contextWith({});
		expect(() => createTerminalColorQuery().refresh(ctx)).not.toThrow();
		expect(terminalColors()).toEqual({});
	});
});
