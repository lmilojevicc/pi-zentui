import { stripVTControlCharacters as plain } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import extension from "../omp";
import { mergeConfig } from "../extensions/zentui/config";
import {
	createZentuiComposerShape,
	type OmpComposerSnapshot,
} from "../extensions/zentui/omp-composer";
import { OMP_FOOTER_WIDGET } from "../extensions/zentui/omp-footer";
import { hostDrawsStatusBar } from "../extensions/zentui/omp-host-status";
import { polishedGutterWidth } from "../extensions/zentui/polished-frame";
import { truncateToWidth, visibleWidth } from "../extensions/zentui/text-width";

vi.mock("@oh-my-pi/pi-ai", () => ({
	realizesPriorityServiceTier: () => false,
	resolveModelServiceTier: () => undefined,
	shouldSendServiceTier: () => false,
}));

// The OMP width module loads native code that only runs under Bun; the omp load test covers it.
vi.mock("../extensions/zentui/text-width-omp", () => ({}));

const theme = {
	fg: (_color: string, text: string) => text,
	bg: (_color: string, text: string) => text,
	style: (_tokens: string, text: string) => text,
	symbols: { box: {} },
};
const styles = [
	"opencode-filled",
	"slab",
	"flex",
	"chips",
	"opencode",
	"opencode-copy-friendly",
	"accent-rail",
	"double-rail",
	"minimalist",
] as const;

function snapshot(): OmpComposerSnapshot {
	return {
		inputText: "",
		thinkingLevel: "high",
		meta: { modelLabel: "gpt-test", providerLabel: "Test" },
		minimalist: { cwd: "/tmp/project", branch: "main", modelLabel: "gpt-test" },
	};
}

const STATUS = "omp native status";

function chrome(width: number) {
	const status = { content: STATUS, width: STATUS.length };
	return { width, paddingX: 0, theme, status, border: (text: string) => text } as never;
}

function paint(
	style: (typeof styles)[number],
	width: number,
	lines: string[],
	nativeStatus = false,
) {
	const config = mergeConfig({ components: { editor: { style } } });
	const shape = createZentuiComposerShape({ config, nativeStatus, snapshot });
	const side = shape.sideWidth(0);
	const gutter = shape.gutter?.length ?? 0;
	const contentWidth = Math.max(0, width - 2 * side - gutter);
	const rows = lines.flatMap((line, index) => {
		const text = truncateToWidth(line, contentWidth, "");
		const rendered = shape.row({
			...(chrome(width) as object),
			text,
			pad: " ".repeat(contentWidth - visibleWidth(text)),
			gutter: " ".repeat(gutter),
			first: index === 0,
			last: index === lines.length - 1,
			overflow: 0,
		} as never);
		return Array.isArray(rendered) ? rendered : [...rendered.rows];
	});
	return {
		shape,
		gutter,
		rows,
		top: shape.top?.(chrome(width)),
		bottom: shape.bottom?.(chrome(width)),
	};
}

describe("OMP composer shape", () => {
	it.each(styles)("%s paints full-width rows with the content row first", (style) => {
		const { rows, top, bottom, shape } = paint(style, 60, ["hello", "second line"]);
		for (const row of [top, ...rows, bottom]) {
			if (row !== undefined) expect(visibleWidth(row)).toBeLessThanOrEqual(60);
		}
		expect(plain(rows[0] ?? "")).toContain("hello");
		// OMP would draw a second bar when a user picks Zentui as the configured shape.
		expect(shape.bottomBar).toBe("none");
		expect(shape.label.length).toBeGreaterThan(0);
	});

	it.each(styles)("%s keeps every content row at the composer width", (style) => {
		const { rows, shape } = paint(style, 40, ["a"]);
		const content = rows.find((row) => plain(row).includes("a"));
		expect(visibleWidth(content ?? "")).toBe(40);
		expect(shape.sideWidth(0)).toBe(
			["minimalist", "opencode-filled", "slab", "flex", "chips", "double-rail"].includes(style)
				? 2
				: 0,
		);
	});

	it.each(["opencode-filled", "slab", "flex", "chips", "double-rail"] as const)(
		"%s draws the rows between the first and the last without the session's details",
		(style) => {
			let asked = 0;
			const config = mergeConfig({ components: { editor: { style } } });
			const shape = createZentuiComposerShape({
				config,
				nativeStatus: false,
				snapshot: () => {
					asked += 1;
					return { ...snapshot(), inputText: "!ls" };
				},
			});
			const width = 60;
			const text = "a".padEnd(width - 2 * shape.sideWidth(0) - (shape.gutter?.length ?? 0));
			const draw = (first: boolean, last: boolean) => {
				const row = shape.row({
					...(chrome(width) as object),
					text,
					pad: "",
					first,
					last,
				} as never);
				return Array.isArray(row) ? row : [...row.rows];
			};
			const first = draw(true, false).at(-1);
			expect(asked).toBe(1);
			expect(draw(false, false)).toEqual([first]);
			expect(asked).toBe(1);
		},
	);

	it("puts the metadata line after the last polished row, never before it", () => {
		const { rows } = paint("opencode", 80, ["one", "two"]);
		expect(plain(rows[0] ?? "")).toContain("one");
		expect(plain(rows[1] ?? "")).toContain("two");
		expect(plain(rows.join("\n"))).toContain("gpt-test");
		expect(plain(rows[0] ?? "")).not.toContain("gpt-test");
	});

	it.each(["opencode", "opencode-copy-friendly", "accent-rail"] as const)(
		"%s gutter matches the rail the frame renderer draws",
		(style) => {
			const config = mergeConfig({ components: { editor: { style } } });
			if (style !== "accent-rail")
				expect(polishedGutterWidth(config)).toBe(style === "opencode" ? 2 : 1);
			expect(paint(style, 50, ["x"]).gutter).toBe(
				style === "accent-rail" ? 2 : polishedGutterWidth(config),
			);
		},
	);

	it.each(styles)("%s draws OMP's status line last only while the footer is native", (style) => {
		const native = paint(style, 60, ["one", "two"], true);
		const plainRows = paint(style, 60, ["one", "two"]);
		// OMP draws it for the width between the margins; a panel puts it back between its own.
		expect(native.bottom?.trim()).toBe(STATUS);
		const panel = ["opencode-filled", "slab", "flex", "chips", "double-rail"].includes(style);
		expect(native.bottom).toHaveLength(STATUS.length + (panel ? 4 : 0));
		// The frame is unchanged; its bottom edge only moves above the status line.
		expect([native.top, ...native.rows]).toEqual(
			[plainRows.top, ...plainRows.rows, plainRows.bottom].filter(
				(row, index) => index === 0 || row !== undefined,
			),
		);
		expect([...plainRows.rows, plainRows.bottom].join("\n")).not.toContain(STATUS);
	});

	it("falls back to bare rows when the composer is too narrow for chrome", () => {
		for (const style of styles) {
			const { rows, top, bottom } = paint(style, 2, ["x"]);
			expect(top).toBeUndefined();
			expect(bottom).toBeUndefined();
			expect(rows.length).toBeGreaterThan(0);
		}
	});
});

type Handler = (event: unknown, ctx: unknown) => unknown;
type Rows = { render(width: number): readonly string[]; dispose?(): void };
type WidgetFactory = (ui: { requestRender(): void }, theme: unknown) => Rows;

async function load(settings?: object) {
	const handlers = new Map<string, Handler[]>();
	const shapes: Array<{ id: string }> = [];
	const commands = new Map<string, Handler>();
	await extension({
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerComposerShape: (shape: { id: string }) => shapes.push(shape),
		registerCommand: (name: string, { handler }: { handler: Handler }) =>
			commands.set(name, handler),
		getThinkingLevel: () => "off",
		getServiceTiers: () => ({}),
		pi: { settings },
	} as never);
	const emit = async (name: string, ctx: unknown) => {
		for (const handler of handlers.get(name) ?? []) await handler({}, ctx);
	};
	return { shapes, commands, emit };
}

function session() {
	const requestRender = vi.fn();
	const removeDecorator = vi.fn();
	const widgets = new Map<string, Rows>();
	const ctx = {
		hasUI: true,
		cwd: "/",
		model: { id: "fake-one", name: "Fake one", provider: "fake", contextWindow: 200_000 },
		modelRegistry: { isUsingOAuth: () => false },
		getContextUsage: () => ({ tokens: 10_000, contextWindow: 200_000, percent: 5 }),
		sessionManager: { getSessionName: () => "", getEntries: () => [], getBranch: () => [] },
		ui: {
			composer: { setShape: vi.fn(), addDecorator: vi.fn(() => removeDecorator) },
			notify: vi.fn(),
			getEditorText: () => "",
			setWidget: vi.fn(
				(key: string, content: WidgetFactory | undefined, options: { placement: string }) => {
					expect(options.placement).toBe("belowEditor");
					const previous = widgets.get(key);
					if (content) widgets.set(key, content({ requestRender }, theme));
					else widgets.delete(key);
					// OMP disposes a replaced widget after its successor mounts.
					previous?.dispose?.();
				},
			),
		},
	};
	return { ctx, requestRender, removeDecorator, widget: () => widgets.get(OMP_FOOTER_WIDGET) };
}

describe("OMP entry", () => {
	const loaded: Array<{ emit: (name: string, ctx: unknown) => Promise<void>; ctx: unknown }> = [];
	const start = async () => {
		const host = await load();
		const live = session();
		loaded.push({ emit: host.emit, ctx: live.ctx });
		await host.emit("session_start", live.ctx);
		return { ...host, ...live };
	};
	afterEach(async () => {
		for (const { emit, ctx } of loaded.splice(0)) await emit("session_shutdown", ctx);
	});

	it("registers the shape and the /zentui command, and applies the shape on session start", async () => {
		const { shapes, commands, emit, ctx } = await start();
		expect(shapes.map(({ id }) => id)).toEqual(["zentui"]);
		expect([...commands.keys()]).toEqual(["zentui"]);
		expect(ctx.ui.composer.setShape).toHaveBeenLastCalledWith("zentui");
		await emit("session_shutdown", ctx);
		expect(ctx.ui.composer.setShape).toHaveBeenLastCalledWith(undefined);
	});

	it("keeps exactly one Live Markdown decorator while a session runs", async () => {
		const { emit, ctx, removeDecorator } = await start();
		const { addDecorator } = ctx.ui.composer;
		expect(addDecorator).toHaveBeenCalledTimes(1);
		await emit("session_switch", ctx);
		expect(addDecorator).toHaveBeenCalledTimes(2);
		expect(removeDecorator).toHaveBeenCalledTimes(1);
		await emit("session_shutdown", ctx);
		expect(removeDecorator).toHaveBeenCalledTimes(2);
	});

	it("draws the shared Starship footer in a widget and removes it on shutdown", async () => {
		const { emit, ctx, widget } = await start();
		const line = plain(widget()?.render(100).join("\n") ?? "");
		expect(line).toContain("5.0%/200k");
		expect(line).toContain("$0.000");
		for (const row of widget()?.render(40) ?? []) expect(visibleWidth(row)).toBeLessThanOrEqual(40);
		await emit("session_shutdown", ctx);
		expect(widget()).toBeUndefined();
	});

	it("remounts after a session switch and keeps repainting through the new widget", async () => {
		const { emit, ctx, widget, requestRender } = await start();
		const first = widget();
		await emit("session_switch", ctx);
		expect(widget()).not.toBe(first);
		requestRender.mockClear();
		await emit("turn_end", ctx);
		expect(requestRender).toHaveBeenCalled();
	});

	it("drops the old model from the editor once the session has none", async () => {
		const { emit, ctx, shapes } = await start();
		const row = () => {
			const rendered = (shapes[0] as ReturnType<typeof createZentuiComposerShape>).row({
				...(chrome(80) as object),
				text: "",
				pad: "",
				gutter: "",
				first: true,
				last: true,
				overflow: 0,
			} as never);
			return plain((Array.isArray(rendered) ? rendered : rendered.rows).join("\n"));
		};
		expect(row()).toContain("fake-one");
		Object.assign(ctx, { model: undefined });
		await emit("turn_end", ctx);
		expect(row()).toContain("no-model");
	});

	it("draws nothing instead of throwing once its session context is stale", async () => {
		const { ctx, widget } = await start();
		Object.defineProperty(ctx, "cwd", {
			get() {
				throw new Error("stale context");
			},
		});
		expect(widget()?.render(80)).toEqual([]);
	});

	it("does nothing outside the interactive composer", async () => {
		const { emit } = await load();
		const setWidget = vi.fn();
		await emit("session_start", { ui: { setWidget } });
		await emit("session_shutdown", { ui: { setWidget } });
		expect(setWidget).not.toHaveBeenCalled();
	});
});

describe("OMP host status bar", () => {
	const settings = (project: unknown, global: unknown) => ({
		getProjectSettings: () => project,
		getGlobalSettings: () => global,
	});
	it("follows the configured composer shape, project before global", () => {
		expect(hostDrawsStatusBar(settings({}, {}))).toBe(false);
		expect(hostDrawsStatusBar(settings({}, { composer: { shape: "band" } }))).toBe(false);
		expect(hostDrawsStatusBar(settings({}, { composer: { shape: "pi" } }))).toBe(true);
		expect(
			hostDrawsStatusBar(settings({ composer: { shape: "box" } }, { composer: { shape: "pi" } })),
		).toBe(false);
	});
	it("assumes no bar when settings are unavailable", () => {
		expect(hostDrawsStatusBar(undefined)).toBe(false);
		expect(
			hostDrawsStatusBar({
				getProjectSettings() {
					throw new Error("not initialized");
				},
				getGlobalSettings: () => ({}),
			}),
		).toBe(false);
	});
});
