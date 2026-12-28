import { Markdown, type MarkdownTheme, visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it, vi } from "vitest";
import {
	THINKING_LIVE_STEPS,
	ThinkingLook,
	type ThinkingLookTheme,
	type ThinkingLookView,
	thinkingDuration,
} from "../extensions/zentui/thinking-looks";
import { endOf, firstSentence, ThinkingText } from "../extensions/zentui/thinking-text";

const identity = (text: string) => text;
const markdownTheme = Object.fromEntries(
	[
		"heading",
		"link",
		"linkUrl",
		"code",
		"codeBlock",
		"codeBlockBorder",
		"quote",
		"quoteBorder",
		"hr",
		"listBullet",
		"bold",
		"italic",
		"strikethrough",
		"underline",
	].map((key) => [key, identity]),
) as unknown as MarkdownTheme;
const plainTheme: ThinkingLookTheme = { fg: (_color, text) => text };
const HEADED =
	"**Finding the loader**\n\nIt still loads.\n\n**Checking who else reads**\n\nThe server may read `files` directly.";
const PLAIN = "Nothing compares the date. Both callers handle undefined.\n\nThe cache is second.";

function look(source: string, live: boolean, view: Partial<ThinkingLookView> = {}) {
	const current = {
		mode: "tail",
		icon: "none",
		opened: false,
		quiet: false,
		elapsed: 7_100,
		...view,
	} as { -readonly [Key in keyof ThinkingLookView]: ThinkingLookView[Key] };
	const theme = { current: plainTheme };
	const native = new Markdown(source, 1, 0, markdownTheme);
	const shape = { paddingX: 1, theme: markdownTheme };
	const component = new ThinkingLook(
		() => current,
		() => theme.current,
	);
	const update = (text: string, open: boolean) => component.update(native, shape, text, open);
	update(source, live);
	const rows = (width = 60) =>
		component.render(width).map((row) => row.replace(/\x1b\[[0-9;]*m/g, ""));
	return { component, native, rows, theme, update, view: current };
}

describe("thinking text", () => {
	const read = (source: string, live = false) => new ThinkingText().read(source, live);

	it("splits at headings, and keeps text before the first one", () => {
		expect(read("Intro.\n\n**One**\nbody\n\n## Two ##\nmore\n__Three__:")).toEqual([
			{ title: "", body: "Intro.\n\n" },
			{ title: "One", body: "body\n\n" },
			{ title: "Two", body: "more\n" },
			{ title: "Three", body: "" },
		]);
	});

	it("does not take bold words, lists or code comments for headings", () => {
		const source = "**Note** that this fails.\n- item\n```sh\n# comment\n**x**\n```\n#nospace";
		expect(read(source)).toEqual([{ title: "", body: source }]);
	});

	it("gives the same parts for every way the text can arrive", () => {
		const source = `Intro\r\n\n${HEADED}\n\n~~~\n# no\n~~~\n### Last \`step\`\nend`;
		const whole = read(source);
		expect(whole.map((part) => part.title)).toEqual([
			"",
			"Finding the loader",
			"Checking who else reads",
			"Last step",
		]);
		for (let step = 1; step < 12; step += 1) {
			const text = new ThinkingText();
			for (let end = step; end < source.length; end += step) text.read(source.slice(0, end), true);
			expect(text.read(source, false)).toEqual(whole);
		}
	});

	it("never shows half a heading", () => {
		const text = new ThinkingText();
		const source = "Body.\n\n**Checking the server**\n\nx";
		for (let end = 1; end <= source.length; end += 1) {
			const shown = text.read(source.slice(0, end), true);
			expect(shown.map((part) => part.body).join("")).not.toMatch(/\*|Checking/);
			expect(["", "Checking the server"]).toContain(shown.at(-1)?.title ?? "");
		}
	});

	it("starts over when the text is replaced", () => {
		const text = new ThinkingText();
		text.read("**One**\nbody\n", true);
		expect(text.read("**Two**\nother\n", true)).toEqual([{ title: "Two", body: "other\n" }]);
	});

	it("reads each finished line once", () => {
		const text = new ThinkingText();
		const feed = vi.spyOn(text as unknown as { feed: (line: string) => void }, "feed");
		const lines = 400;
		const source = "one line of a long trace\n".repeat(lines);
		for (let end = 40; end < source.length + 40; end += 40) text.read(source.slice(0, end), true);
		expect(feed).toHaveBeenCalledTimes(lines);
	});

	it("removes terminal controls and Markdown marks from titles", () => {
		expect(read("**Open \x1b[31m`file`\x1b[0m\x1b]2;x\x07 [here](https://x.dev)**")).toEqual([
			{ title: "Open file here", body: "" },
		]);
	});

	it("finds the first sentence", () => {
		expect(firstSentence(PLAIN)).toBe("Nothing compares the date.");
		expect(firstSentence("\n\n1. Read v1.2 of **it**\nthen stop")).toBe(
			"Read v1.2 of it then stop",
		);
		expect(firstSentence("```\ncode\n```")).toBe("");
	});

	it("cuts a long body between paragraphs and reopens a cut code block", () => {
		expect(endOf("short")).toBe("short");
		const prose = `${"word ".repeat(900)}\n\n${"tail ".repeat(400)}`;
		expect(endOf(prose)).toBe("tail ".repeat(400));
		expect(endOf(`\`\`\`ts\n${"const x = 1;\n".repeat(900)}`)).toMatch(/^```ts\nconst x = 1;\n/);
	});
});

describe("thinking looks", () => {
	it("keeps Calm tail at four rows while it thinks, then folds to one", () => {
		const tail = look(HEADED, true);
		expect(tail.rows()).toEqual([
			"  Checking who else reads · 7s",
			"  The server may read files directly.",
			"",
			"",
		]);
		tail.update(`${HEADED}${" More words to fill the rows.".repeat(20)}`, true);
		expect(tail.rows()).toHaveLength(4);
		tail.update("**Starting**", true);
		expect(tail.rows()).toEqual(["  Starting · 7s", "", "", ""]);
		tail.update(HEADED, false);
		expect(tail.rows()).toEqual(["  Thought for 7s · Checking who else reads"]);
	});

	it("says what untitled thinking was about", () => {
		expect(look(PLAIN, false).rows()).toEqual(["  Thought for 7s · Nothing compares the date."]);
		expect(look(PLAIN, false, { elapsed: undefined }).rows()[0]).toBe(
			"  Thought · Nothing compares the date.",
		);
		expect(look(PLAIN, false).rows(30)).toEqual(["  Thought for 7s · Nothing c…"]);
	});

	it("hangs step branches under the title, reaching each step", () => {
		const steps = look(HEADED, true, { mode: "steps" });
		expect(steps.rows()).toEqual([
			"  Thinking · 7s · 2 steps",
			"  ├─ Finding the loader",
			"  └─ Checking who else reads",
		]);
		steps.view.opened = true;
		expect(steps.rows()).toEqual([
			"  Thinking · 7s · 2 steps",
			"  ├─ Finding the loader",
			"  │  It still loads.",
			"  └─ Checking who else reads",
			"     The server may read files directly.",
		]);
		steps.view.opened = false;
		steps.update(HEADED, false);
		expect(steps.rows()).toEqual(["  Thought for 7s · 2 steps · Checking who else reads"]);
	});

	it("counts the steps it leaves out while live, and shows all of them opened", () => {
		const source = Array.from({ length: 12 }, (_, index) => `# Step ${index + 1}\n`).join("");
		const steps = look(source, true, { mode: "steps" });
		expect(steps.rows()).toHaveLength(THINKING_LIVE_STEPS + 2);
		expect(steps.rows().slice(1, 3)).toEqual(["  ├─ 4 earlier", "  ├─ Step 5"]);
		steps.view.opened = true;
		expect(steps.rows()).toHaveLength(13);
	});

	it("moves one light down the rail while live", () => {
		const lit: string[][] = [];
		const rail = look(HEADED, true, { mode: "rail" });
		rail.theme.current = { fg: (color, text) => (color === "accent" ? `<${text}>` : text) };
		for (const elapsed of [8_000, 8_250, 8_500, 8_750]) {
			rail.view.elapsed = elapsed;
			lit.push(rail.rows().map((row) => (row.startsWith("<") ? "on" : "off")));
		}
		expect(lit.map((rows) => rows.indexOf("on"))).toEqual([0, 1, 2, 3]);
		expect(lit.every((rows) => rows.filter((row) => row === "on").length === 1)).toBe(true);
		rail.update(HEADED, false);
		rail.view.opened = true;
		expect(rail.rows().every((row) => row.startsWith("┃"))).toBe(true);
	});

	it.each([
		["none", "  Thinking · 7s", "  Nothing"],
		["star", "✻ Thinking · 7s", "  Nothing"],
		["dot", "• Thinking · 7s", "  Nothing"],
		["edge", " Thinking · 7s", " Nothing"],
	] as const)("lines the title up with the text for icon %s", (icon, title, text) => {
		const [first, second] = look(PLAIN, true, { icon }).rows();
		expect(first).toBe(title);
		expect(second?.startsWith(text)).toBe(true);
		expect(look(PLAIN, true, { icon, mode: "rail" }).rows()[1]).toMatch(/^┃ \S/);
	});

	it("opens and closes one stretch by itself on a click", () => {
		const one = look(PLAIN, false);
		expect(one.component.handleMouse({ type: "move" })).toBeUndefined();
		expect(one.component.handleMouse({ type: "click", button: "right" })).toBeUndefined();
		expect(one.component.handleMouse({ type: "click", button: "left" })).toEqual({ handled: true });
		expect(one.rows()).toContain("  The cache is second.");
		one.view.opened = true;
		expect(one.rows()).toHaveLength(1);
	});

	it("returns the same rows until something changes", () => {
		const tail = look(HEADED, true);
		const rows = tail.component.render(60);
		expect(tail.component.render(60)).toBe(rows);
		tail.update(HEADED, true);
		expect(tail.component.render(60)).toBe(rows);
		tail.view.elapsed = 8_100;
		const later = tail.component.render(60);
		expect(later).not.toBe(rows);
		tail.theme.current = { fg: (_color, text) => text };
		expect(tail.component.render(60)).not.toBe(later);
		tail.update(HEADED, false);
		const done = tail.component.render(60);
		tail.component.invalidate();
		expect(tail.component.render(60)).not.toBe(done);
		expect(tail.component.render(60)).toEqual(done);
	});

	it.each(["tail", "steps", "rail"] as const)("fits %s in every width", (mode) => {
		const source = `${HEADED}\n\n- 漢字 ${"漢".repeat(40)}\n\n\`\`\`\n${"x".repeat(90)}\n\`\`\``;
		for (const icon of ["none", "star", "edge"] as const)
			for (const live of [true, false])
				for (const opened of [true, false])
					for (let width = 1; width <= 90; width += 1) {
						const rows = look(source, live, { mode, icon, opened }).component.render(width);
						const widest = Math.max(...rows.map((row) => visibleWidth(row)));
						// Below a few columns Pi's own rows take over, whatever width those have.
						if (width >= 8) expect(widest).toBeLessThanOrEqual(width);
					}
	});

	it("falls back to Pi's own rows when the theme fails", () => {
		const tail = look(PLAIN, true);
		tail.theme.current = {
			fg() {
				throw new Error("no theme");
			},
		};
		expect(tail.component.render(60)).toEqual(tail.native.render(60));
	});

	it("does not lay out a whole trace to show three rows", () => {
		const long = look("a sentence that goes on. ".repeat(8_000), true);
		const setText = vi.spyOn(Markdown.prototype, "setText");
		long.rows();
		long.update("a sentence that goes on. ".repeat(8_001), true);
		long.rows();
		expect(Math.max(...setText.mock.calls.map(([text]) => text.length))).toBeLessThan(4_100);
		setText.mockRestore();
	});

	it("names durations", () => {
		expect([200, 4_900, 65_000, 3_700_000].map(thinkingDuration)).toEqual([
			"1s",
			"4s",
			"1m 05s",
			"1h 01m",
		]);
	});
});
