import { CustomEditor, type Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it, vi } from "vitest";
import { mergeConfig, type PolishedTuiConfig } from "../extensions/zentui/config";
import { EditorMouseForwarder } from "../extensions/zentui/editor-mouse";
import { PolishedEditor, WrappedPolishedEditor } from "../extensions/zentui/ui";

function theme(): Theme {
	return {
		fg(_color: string, text: string) {
			return text;
		},
		bold: (text: string) => text,
		italic: (text: string) => text,
		underline: (text: string) => text,
		strikethrough: (text: string) => text,
		inverse: (text: string) => text,
	} as Theme;
}

type StatusStub = {
	kind: string;
	render: ReturnType<typeof vi.fn>;
	renderInBorder: ReturnType<typeof vi.fn>;
	renderSpinnerInBorder: ReturnType<typeof vi.fn>;
};

function status(
	kind: string,
	label: string,
	options: { rows?: string[]; borderLabel?: string; spinner?: string } = {},
): StatusStub {
	return {
		kind,
		render: vi.fn(() => options.rows ?? ["", ` ${label}`]),
		renderInBorder: vi.fn(() => options.borderLabel ?? label),
		renderSpinnerInBorder: vi.fn(() => options.spinner ?? "⠋"),
	};
}

function config(
	options: {
		style?: PolishedTuiConfig["components"]["editor"]["style"];
		editorEnabled?: boolean;
		workingLineEnabled?: boolean;
		placement?: PolishedTuiConfig["components"]["workingLine"]["placement"];
	} = {},
): PolishedTuiConfig {
	return mergeConfig(
		{
			icons: { mode: "nerd" },
			components: {
				editor: {
					style: options.style ?? "opencode",
					enabled: options.editorEnabled ?? true,
					colorSource: "theme",
				},
				workingLine: {
					enabled: options.workingLineEnabled ?? true,
					placement: options.placement ?? "border",
				},
			},
		},
		{},
	);
}

function baseEditor(extra: Record<string, unknown> = {}) {
	return {
		render(width: number) {
			return ["─".repeat(width), "typed text", "─".repeat(width)];
		},
		invalidate() {},
		handleInput() {},
		getText: () => "typed text",
		setText() {},
		...extra,
	};
}

function wrapped(
	current: PolishedTuiConfig,
	options: {
		workingLineFrame?: string;
		base?: ReturnType<typeof baseEditor>;
	} = {},
) {
	return new WrappedPolishedEditor(
		options.base ?? baseEditor(),
		theme(),
		() => current,
		() => ({ modelLabel: "model", providerLabel: "provider" }),
		() => "high",
		() => ({ cwd: "", workingLineFrame: options.workingLineFrame }),
	);
}

function setStatus(editor: PolishedEditor | WrappedPolishedEditor, indicator: unknown): void {
	editor.setWorkingStatusIndicator(
		indicator as Parameters<PolishedEditor["setWorkingStatusIndicator"]>[0],
	);
}

describe("embedded host status capture", () => {
	it("opts into Pi's contract on both editor adapters", () => {
		const wrappedEditor = wrapped(config());
		wrappedEditor.focused = true;
		expect(wrappedEditor.embedWorkingStatus).toBe(true);
		expect(typeof wrappedEditor.setWorkingStatusIndicator).toBe("function");

		const editor = new PolishedEditor(
			{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
			{ borderColor: (text: string) => text, selectList: {} } as never,
			{} as never,
			theme(),
			() => config(),
			() => ({ modelLabel: "model", providerLabel: "provider" }),
			() => "high",
		);
		editor.focused = true;
		expect(editor.embedWorkingStatus).toBe(true);
		expect(typeof editor.setWorkingStatusIndicator).toBe("function");
	});

	it("routes embedded statuses only while focused or holding a status", () => {
		for (const editor of [
			wrapped(config()),
			new PolishedEditor(
				{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
				{ borderColor: (text: string) => text, selectList: {} } as never,
				{} as never,
				theme(),
				() => config(),
				() => ({ modelLabel: "model", providerLabel: "provider" }),
				() => "high",
			),
		]) {
			expect(editor.embedWorkingStatus).toBe(true);
			editor.focused = true;
			expect(editor.embedWorkingStatus).toBe(true);
			editor.focused = false;
			expect(editor.embedWorkingStatus).toBe(false);
			setStatus(editor, status("compaction", "Compacting context..."));
			expect(editor.embedWorkingStatus).toBe(true);
			setStatus(editor, undefined);
			expect(editor.embedWorkingStatus).toBe(false);
		}
	});

	it("accepts an active host status transferred before first focus", () => {
		const cases = [
			wrapped(config()),
			new PolishedEditor(
				{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
				{ borderColor: (text: string) => text, selectList: {} } as never,
				{} as never,
				theme(),
				() => config(),
				() => ({ modelLabel: "model", providerLabel: "provider" }),
				() => "high",
			),
		];
		for (const editor of cases) {
			setStatus(editor, status("compaction", "Compacting context..."));
			expect(editor.embedWorkingStatus).toBe(true);
			expect(editor.hostStatusKind()).toBe("compaction");
			editor.focused = true;
			expect(editor.embedWorkingStatus).toBe(true);
		}
	});

	it("does not keep embedding after an unfocused editor clears its status", async () => {
		const cases = [
			wrapped(config()),
			new PolishedEditor(
				{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
				{ borderColor: (text: string) => text, selectList: {} } as never,
				{} as never,
				theme(),
				() => config(),
				() => ({ modelLabel: "model", providerLabel: "provider" }),
				() => "high",
			),
		];
		for (const editor of cases) {
			editor.focused = true;
			setStatus(editor, status("compaction", "Compacting context..."));
			editor.focused = false;
			expect(editor.embedWorkingStatus).toBe(true);
			setStatus(editor, undefined);
			expect(editor.embedWorkingStatus).toBe(false);
			expect(editor.hostStatusKind()).toBeUndefined();
			await Promise.resolve();
		}
	});

	it("defers host status change notifications outside Pi's synchronous swap", async () => {
		const cases = [
			(changes: () => void) =>
				new PolishedEditor(
					{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
					{ borderColor: (text: string) => text, selectList: {} } as never,
					{} as never,
					theme(),
					() => config(),
					() => ({ modelLabel: "model", providerLabel: "provider" }),
					() => "high",
					() => ({ cwd: "" }),
					() => {},
					() => {},
					() => {},
					changes,
				),
			(changes: () => void) =>
				new WrappedPolishedEditor(
					baseEditor(),
					theme(),
					() => config(),
					() => ({ modelLabel: "model", providerLabel: "provider" }),
					() => "high",
					() => ({ cwd: "" }),
					() => {},
					() => {},
					() => {},
					changes,
				),
		];
		for (const makeEditor of cases) {
			const changes = vi.fn();
			const editor = makeEditor(changes);
			setStatus(editor, status("compaction", "Compacting context..."));
			expect(changes).not.toHaveBeenCalled();
			await Promise.resolve();
			expect(changes).toHaveBeenCalledTimes(1);
			setStatus(editor, undefined);
			expect(changes).toHaveBeenCalledTimes(1);
			await Promise.resolve();
			expect(changes).toHaveBeenCalledTimes(2);
		}
	});

	it("notifies on focus loss for a captured working indicator", async () => {
		const changes = vi.fn();
		const editor = new PolishedEditor(
			{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
			{ borderColor: (text: string) => text, selectList: {} } as never,
			{} as never,
			theme(),
			() => config({ placement: "above" }),
			() => ({ modelLabel: "model", providerLabel: "provider" }),
			() => "high",
			() => ({ cwd: "" }),
			() => {},
			() => {},
			() => {},
			changes,
		);
		editor.focused = true;
		setStatus(editor, status("working", "Working host"));
		expect(changes).not.toHaveBeenCalled();
		editor.focused = false;
		expect(changes).not.toHaveBeenCalled();
		await Promise.resolve();
		expect(changes).toHaveBeenCalledTimes(1);
	});

	it("captures indicators without forwarding to the base CustomEditor", () => {
		const spy = vi.spyOn(CustomEditor.prototype, "setWorkingStatusIndicator");
		try {
			const editor = new PolishedEditor(
				{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
				{ borderColor: (text: string) => text, selectList: {} } as never,
				{} as never,
				theme(),
				() => config(),
				() => ({ modelLabel: "model", providerLabel: "provider" }),
				() => "high",
			);
			setStatus(editor, status("compaction", "Compacting context..."));
			expect(spy).not.toHaveBeenCalled();
		} finally {
			spy.mockRestore();
		}

		const setter = vi.fn();
		const base = baseEditor({ setWorkingStatusIndicator: setter });
		const wrapper = wrapped(config(), { base });
		expect(setter).toHaveBeenCalledTimes(1);
		expect(setter).toHaveBeenLastCalledWith(undefined);
		setStatus(wrapper, status("compaction", "Compacting context..."));
		expect(setter).toHaveBeenCalledTimes(1);
	});
});

describe("embedded host status rendering", () => {
	it("draws non-working status on the Opencode top border ahead of the working line", () => {
		const editor = wrapped(config(), { workingLineFrame: "Working frame" });
		setStatus(editor, status("compaction", "Compacting context..."));

		const lines = editor.render(80);
		expect(lines[0]).toContain("Compacting context...");
		expect(lines[0]).not.toContain("Working frame");
		expect(lines.join("\n")).not.toContain("Working frame");
		expect(lines.every((line) => visibleWidth(line) <= 80)).toBe(true);
	});

	it("keeps Zentui's Working-line frame over a captured working status", () => {
		const editor = wrapped(config(), { workingLineFrame: "Working frame" });
		setStatus(editor, status("working", "Working host"));

		const lines = editor.render(80);
		expect(lines[0]).toContain("Working frame");
		expect(lines.join("\n")).not.toContain("Working host");
	});

	it("renders a working status above the frame for placement above", () => {
		const editor = wrapped(config({ placement: "above" }));
		setStatus(editor, status("working", "Working host"));

		const lines = editor.render(80);
		expect(lines[0]).toBe("");
		expect(lines[1]).toContain("Working host");
		expect(lines[2]).not.toContain("Working host");
	});

	it("draws a working status in the border when the Working line is disabled", () => {
		const editor = wrapped(config({ workingLineEnabled: false }));
		setStatus(editor, status("working", "Working host"));

		const lines = editor.render(80);
		expect(lines[0]).toContain("Working host");
	});

	it("draws captured status through the standalone PolishedEditor border", () => {
		const editor = new PolishedEditor(
			{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
			{ borderColor: (text: string) => text, selectList: {} } as never,
			{} as never,
			theme(),
			() => config(),
			() => ({ modelLabel: "model", providerLabel: "provider" }),
			() => "high",
		);
		editor.setText("draft");
		setStatus(editor, status("compaction", "Compacting context..."));

		const lines = editor.render(80);
		expect(lines[0]).toContain("Compacting context...");
		expect(lines.every((line) => visibleWidth(line) <= 80)).toBe(true);
	});

	it("draws non-working status in the Minimalist top border", () => {
		const editor = wrapped(config({ style: "minimalist" }));
		setStatus(editor, status("branchSummary", "Summarizing branch..."));

		const lines = editor.render(80);
		expect(lines[0]).toContain("Summarizing branch...");
		expect(lines.every((line) => visibleWidth(line) <= 80)).toBe(true);
	});

	it("keeps status visible when standalone Minimalist decoration is refused", () => {
		const editor = new PolishedEditor(
			{ requestRender() {}, terminal: { rows: 24, cols: 80 } } as never,
			{ borderColor: (text: string) => text, selectList: {} } as never,
			{} as never,
			theme(),
			() => config({ style: "minimalist" }),
			() => ({ modelLabel: "model", providerLabel: "provider" }),
			() => "high",
		);
		editor.setText("draft");
		const list = { render: vi.fn(() => ["suggestion"]) };
		Object.defineProperty(list, "render", {
			value: list.render,
			writable: false,
			configurable: false,
		});
		Object.defineProperty(editor, "autocompleteList", { value: list, configurable: true });
		vi.spyOn(editor, "isShowingAutocomplete").mockReturnValue(true);
		setStatus(editor, status("compaction", "Compacting context..."));

		const lines = editor.render(80);
		expect(lines.join("\n")).toContain("Compacting context...");
		expect(lines.join("\n")).toContain("draft");
	});

	it("falls back above the rail for Accent Rail", () => {
		const editor = wrapped(config({ style: "accent-rail" }));
		setStatus(editor, status("compaction", "Compacting context..."));

		const lines = editor.render(80);
		expect(lines[1]).toContain("Compacting context...");
	});

	it.each([
		["narrow width", config(), 12],
		["disabled editor", config({ editorEnabled: false }), 80],
	] as const)("keeps status visible in %s fallback", (_name, current, width) => {
		const editor = wrapped(current);
		setStatus(editor, status("retry", "Retrying (1/3) in 2s..."));

		const lines = editor.render(width);
		expect(lines.join("\n")).toContain("Retrying");
		expect(lines.every((line) => visibleWidth(line) <= width)).toBe(true);
	});

	it("falls back to spinner-only when a border label does not fit", () => {
		const editor = wrapped(config(), { workingLineFrame: undefined });
		setStatus(
			editor,
			status("compaction", "Compacting context...", {
				borderLabel: "Compacting context...",
				spinner: "⠋",
			}),
		);

		const lines = editor.render(16);
		// Width 16 leaves a label budget smaller than the long compaction label.
		expect(lines[0]).toContain("⠋");
		expect(lines[0]).not.toContain("Compacting context...");
	});
});

describe("fallback mouse forwarding with leading status rows", () => {
	const event = (y: number, type: "press" | "release" = "press") =>
		({
			x: 1,
			y,
			width: 20,
			height: 1,
			type,
			button: "left",
			screenX: 1,
			screenY: y,
			shift: false,
			alt: false,
			ctrl: false,
		}) as never;

	it("suppresses status-row clicks but forwards and clears a captured release", () => {
		const forwarder = new EditorMouseForwarder();
		const handler = vi.fn(() => ({ handled: true, capture: true }));
		forwarder.baseRendered(20, ["base"]);
		const rendered = forwarder.rendered(["", " status", "base"], 2);
		expect(rendered).toHaveLength(3);
		expect(forwarder.forward({}, handler, event(1, "release"))).toBeUndefined();
		expect(handler).not.toHaveBeenCalled();

		expect(forwarder.forward({}, handler, event(2))).toEqual({ handled: true, capture: true });
		expect(handler).toHaveBeenLastCalledWith(expect.objectContaining({ y: 0 }));
		expect(forwarder.forward({}, handler, event(1, "release"))).toEqual({
			handled: true,
			capture: true,
		});
		expect(handler).toHaveBeenLastCalledWith(expect.objectContaining({ y: -1 }));
		expect(forwarder.forward({}, handler, event(1, "release"))).toBeUndefined();
	});

	it("keeps forwarding negative drag coordinates without leading rows", () => {
		const forwarder = new EditorMouseForwarder();
		const handler = vi.fn(() => ({ handled: true }));
		forwarder.baseRendered(20, ["base"]);
		forwarder.rendered(["base"]);
		forwarder.forward({}, handler, event(-1, "release"));
		expect(handler).toHaveBeenCalledWith(expect.objectContaining({ y: -1 }));
	});
});
