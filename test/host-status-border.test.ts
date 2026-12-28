import { CustomEditor, type Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it, vi } from "vitest";
import { mergeConfig, type PolishedTuiConfig } from "../extensions/zentui/config";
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
		expect(editor.embedWorkingStatus).toBe(true);
		expect(typeof editor.setWorkingStatusIndicator).toBe("function");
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
