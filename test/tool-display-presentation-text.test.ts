import { Text, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as bounds from "../extensions/zentui/tool-display/bounds.js";
import { PresentationText } from "../extensions/zentui/tool-display/presentation-text.js";

// PresentationText also clips native rows that overflow very narrow widths.
const nativeRows = (text: Text, width: number) =>
	text
		.render(width)
		.map((line) => (visibleWidth(line) > width ? truncateToWidth(line, width, "") : line));

afterEach(() => vi.restoreAllMocks());

describe("PresentationText layout cache", () => {
	it("skips safety scans, wrapping and native layout on unchanged paints", () => {
		const scan = vi.spyOn(bounds, "boundedContentLines");
		const wrap = vi.spyOn(bounds, "boundedWrap");
		const render = vi.spyOn(Text.prototype, "render");
		const setText = vi.spyOn(Text.prototype, "setText");
		const text = new PresentationText("stable text");
		const first = text.render(80);
		// Unbounded rows take the single native wrap; the bounded pre-pass is skipped.
		expect(scan).toHaveBeenCalledTimes(1);
		expect(wrap).not.toHaveBeenCalled();
		expect(render).toHaveBeenCalledTimes(1);
		expect(setText).toHaveBeenCalledTimes(1);
		for (let paint = 0; paint < 100; paint++) expect(text.render(80)).toEqual(first);
		// Negative control: the uncached implementation repeats all four operations
		// 101 times, despite producing identical rows. No timing threshold is needed.
		expect(scan).toHaveBeenCalledTimes(1);
		expect(wrap).not.toHaveBeenCalled();
		expect(render).toHaveBeenCalledTimes(1);
		expect(setText).toHaveBeenCalledTimes(1);
	});

	it("rebuilds on setters, width changes and explicit invalidation", () => {
		const render = vi.spyOn(Text.prototype, "render");
		const text = new PresentationText("alpha beta");
		let layouts = 0;
		const rebuilt = (width = 80) => {
			const rows = text.render(width);
			expect(render).toHaveBeenCalledTimes(++layouts);
			expect(text.render(width)).toEqual(rows);
			expect(render).toHaveBeenCalledTimes(layouts);
			return rows;
		};
		rebuilt();
		text.render(80.9); // Same normalized width.
		expect(render).toHaveBeenCalledTimes(layouts);
		rebuilt(10);
		rebuilt(); // Only the most recent width is retained.
		text.invalidate();
		rebuilt();
		for (const source of ["changed", "", "same", "same"]) {
			text.setText(source);
			expect(rebuilt().map((line) => line.trimEnd())).toEqual(source ? [source] : []);
		}
	});

	it.each([
		"",
		" \n\t",
		"alpha\nbeta\n",
		"a\tb\r\nc",
		"漢字 😀 e\u0301 👨‍👩‍👧‍👦 ".repeat(8),
		"\x1b[38;2;120;180;200mcolored\x1b[0m plain\nnext line",
		"\x1b]8;;https://example.com/text\x1b\\local link\x1b]8;;\x1b\\",
	])("matches native rows for %j across widths", (source) => {
		const text = new PresentationText(source);
		const native = new Text(source, 0, 0);
		for (const width of [120, 80, 10, 2, 1, 80]) {
			const expected = nativeRows(native, width);
			expect(text.render(width)).toEqual(expected);
			expect(text.render(width)).toEqual(expected);
			for (const row of expected) expect(visibleWidth(row)).toBeLessThanOrEqual(width);
		}
	});

	it("returns no rows for invalid widths without replacing a valid cached layout", () => {
		const render = vi.spyOn(Text.prototype, "render");
		const text = new PresentationText("valid");
		const first = text.render(80);
		for (const width of [0, 0.9, -1, Number.NaN, Infinity, -Infinity])
			expect(text.render(width)).toEqual([]);
		expect(text.render(80)).toEqual(first);
		expect(render).toHaveBeenCalledTimes(1);
	});

	it("caps a source with too many lines and recovers", () => {
		const text = new PresentationText("x\n".repeat(20_001));
		const rows = text.render(80);
		expect(rows).toHaveLength(20_001);
		expect(rows.at(-1)).toContain("… (preview output omitted)");
		text.setText("short again");
		expect(text.render(80)).toEqual(nativeRows(new Text("short again", 0, 0), 80));
	});

	it.each([
		{ name: "2,600 x 600", rows: 2_600, chars: 600, width: 80, expected: 20_001 },
		{ name: "2,000 x 2,000", rows: 2_000, chars: 2_000, width: 120, expected: 20_001 },
		{ name: "1,500 x 600", rows: 1_500, chars: 600, width: 80, expected: 12_000 },
	])("caps the fast path on $name instead of trusting the estimate", (spec) => {
		const source = Array.from({ length: spec.rows }, () => "x".repeat(spec.chars)).join("\n");
		const text = new PresentationText(source);
		const rows = text.render(spec.width);
		expect(rows).toHaveLength(spec.expected);
		const last = rows[rows.length - 1].replace(/\x1b\[[0-9;]*m/g, "").trim();
		if (spec.expected > 20_000) expect(last).toBe("… (preview output omitted)");
		else expect(last).not.toContain("omitted");
		for (const row of rows) expect(visibleWidth(row)).toBeLessThanOrEqual(spec.width);
		// The row count is stable on the warm path.
		expect(text.render(spec.width)).toHaveLength(spec.expected);
	});
	it("keeps the single native wrap for ordinary multi-line output", () => {
		const scan = vi.spyOn(bounds, "boundedContentLines");
		const wrap = vi.spyOn(bounds, "boundedWrap");
		const render = vi.spyOn(Text.prototype, "render");
		const source = Array.from(
			{ length: 40 },
			(_, index) => `line ${index} ${"word ".repeat(8)}`,
		).join("\n");
		const text = new PresentationText(source);
		const rows = text.render(80);
		expect(rows.length).toBeGreaterThanOrEqual(40);
		expect(wrap).not.toHaveBeenCalled();
		expect(render).toHaveBeenCalledTimes(1);
		expect(text.render(80)).toEqual(rows);
		expect(render).toHaveBeenCalledTimes(1);
		expect(scan).toHaveBeenCalledTimes(1);
	});

	it("returns the same row array until the content or width changes", () => {
		// Pi skips unchanged rows by comparing the array itself.
		const text = new PresentationText("alpha\nbeta");
		const first = text.render(80);
		expect(first).toEqual(nativeRows(new Text("alpha\nbeta", 0, 0), 80));
		expect(text.render(80)).toBe(first);
		expect(text.render(40)).not.toBe(first);
		const current = text.render(80);
		text.setText("alpha\ngamma");
		expect(text.render(80)).not.toBe(current);
		const updated = text.render(80);
		text.invalidate();
		expect(text.render(80)).not.toBe(updated);
	});

	it("does not cache a failed render and retries successfully", () => {
		const render = vi.spyOn(Text.prototype, "render").mockImplementationOnce(() => {
			throw new Error("layout failed");
		});
		const text = new PresentationText("retry");
		expect(() => text.render(80)).toThrow("layout failed");
		const expected = nativeRows(new Text("retry", 0, 0), 80);
		render.mockClear();
		expect(text.render(80)).toEqual(expected);
		expect(text.render(80)).toEqual(expected);
		expect(render).toHaveBeenCalledTimes(1);
	});
});
