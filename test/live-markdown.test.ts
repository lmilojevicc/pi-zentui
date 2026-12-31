import { stripVTControlCharacters } from "node:util";
import { CustomEditor, type Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { EDITOR_STYLES, type EditorStyle, mergeConfig } from "../extensions/zentui/config";
import { draftPieces, draftRanges, paintDraft } from "../extensions/zentui/live-markdown";
import { createLiveMarkdownDecorator } from "../extensions/zentui/omp-composer";
import { PolishedEditor, WrappedPolishedEditor } from "../extensions/zentui/ui";

const COLOR: Record<string, number> = {
	dim: 100,
	mdHeading: 101,
	mdCode: 102,
	mdCodeBlock: 103,
	mdListBullet: 104,
	mdQuoteBorder: 105,
	mdQuote: 106,
	accent: 107,
};
const theme = {
	fg: (color: string, text: string) => `\x1b[38;5;${COLOR[color] ?? 9}m${text}\x1b[39m`,
	bg: (_: string, text: string) => `\x1b[48;5;235m${text}\x1b[49m`,
	getBgAnsi: () => "\x1b[48;5;235m",
	bold: (text: string) => text,
	italic: (text: string) => text,
	underline: (text: string) => text,
} as unknown as Theme;

/** The styled parts of a draft as `text` with their look behind them. */
const looks = (text: string) =>
	draftRanges(text).map(({ from, to, color, bold, italic }) =>
		[text.slice(from, to), color, bold && "bold", italic && "italic"].filter(Boolean).join(" | "),
	);
const plain = (text: string) => stripVTControlCharacters(text.replace(/\x1b_[^\x07]*\x07/g, ""));

describe("Markdown in a draft", () => {
	it("finds bold, italic and code and dims what marks them", () => {
		expect(looks("a **b** *c* `d` _e_ __f__")).toEqual([
			"** | dim",
			"b | bold",
			"** | dim",
			"* | dim",
			"c | italic",
			"* | dim",
			"` | dim",
			"d | mdCode",
			"` | dim",
			"_ | dim",
			"e | italic",
			"_ | dim",
			"__ | dim",
			"f | bold",
			"__ | dim",
		]);
		expect(looks("**a *b* c**").at(3)).toBe("b | bold | italic");
	});

	it("finds headings, lists, quotes, files and code blocks", () => {
		expect(looks("## Title")).toEqual(["## Title | mdHeading | bold"]);
		expect(looks("- one\n12. two\n* three")).toEqual([
			"- | mdListBullet",
			"12. | mdListBullet",
			"* | mdListBullet",
		]);
		expect(looks("> said")).toEqual([">  | mdQuoteBorder", "said | mdQuote"]);
		expect(looks('see @src/a_b_c.ts and @"my file.md"')).toEqual([
			"@src/a_b_c.ts | accent",
			'@"my file.md" | accent',
		]);
		expect(looks("@src/routes/+page.svelte, @app/[id]/__tests__/a.ts @docs/überblick.md.")).toEqual(
			[
				"@src/routes/+page.svelte | accent",
				"@app/[id]/__tests__/a.ts | accent",
				"@docs/überblick.md | accent",
			],
		);
		expect(looks("```ts\n**a**\n```\n**b**").slice(0, 4)).toEqual([
			"```ts | dim",
			"**a** | mdCodeBlock",
			"``` | dim",
			"** | dim",
		]);
	});

	it.each([
		"snake_case_name and 2 * 3 * 4",
		"a@b.example",
		"#tag",
		"**open and *open",
		"\\*not\\* it",
		"\\`not code\\`",
		"пере_менная_имя = 1",
		"变量_名称_列表",
		"größe_x_y maß_x_ü",
		"https://x.example/_a_/b",
		"-5 degrees",
		"! **shell**",
		"  !!ls `x`",
		`**${"a".repeat(50_000)}**`,
	])("leaves plain text alone: %#", (text) => expect(looks(text)).toEqual([]));

	it("stays quick on text made to be slow", () => {
		const started = performance.now();
		for (const piece of ["`", "*", "**a ", "_a", "`a ", "[", "@", "> ", "\\", "@)"])
			for (const line of [piece.repeat(25_000), `${piece.repeat(400)}\n`.repeat(30)])
				draftRanges(line.slice(0, 49_000));
		expect(performance.now() - started).toBeLessThan(5_000);
	});
});

const DRAFT = [
	"# Plan for **today**",
	"Please check `session.ts` and tell me **what you think about it, all of it** 界🙂 *now*.",
	"",
	"- first @src/a.ts",
	"```",
	"const a = 1;",
	"```",
	"> quoted",
	"the end",
].join("\n");
const identity = (text: string) => text;
const selectList = {
	selectedPrefix: identity,
	selectedText: identity,
	description: identity,
	scrollInfo: identity,
	noMatch: identity,
};

function editors(style: EditorStyle, adapter: "standalone" | "wrapped") {
	const tui = { requestRender() {}, terminal: { rows: 24, cols: 60 } };
	const keys = { matches: () => false };
	const value = mergeConfig({ components: { editor: { style } } });
	const look = { borderColor: identity, selectList };
	const args = [theme, () => value, () => ({ cwd: "/" }), () => "high"] as never as [
		Theme,
		() => typeof value,
		() => never,
		() => string,
	];
	const base = new CustomEditor(tui as never, look, keys as never, { paddingX: 0 });
	const editor =
		adapter === "wrapped"
			? new WrappedPolishedEditor(base as never, ...args)
			: new PolishedEditor(tui as never, look, keys as never, ...args);
	const draw = (width: number, on: boolean) => {
		value.components.editor.liveMarkdown = on;
		return editor.render(width);
	};
	return { editor, draw };
}
const cases = EDITOR_STYLES.flatMap((style) =>
	(["standalone", "wrapped"] as const).map((adapter) => [style, adapter] as const),
);

describe("Live Markdown in the editor", () => {
	it.each(cases)("only adds color in %s (%s)", (style, adapter) => {
		const { editor, draw } = editors(style, adapter);
		for (const focused of [true, false]) {
			editor.focused = focused;
			for (const text of [DRAFT, "**a** b", "", "/model", "one\n\n**two**\n"]) {
				editor.setText(text);
				// Pi itself cannot wrap wide characters into one column.
				for (let width = text === DRAFT ? 13 : 1; width <= 90; width += 3) {
					const off = draw(width, false);
					const on = draw(width, true);
					expect(on.map(plain)).toEqual(off.map(plain));
					expect(on.map((row) => visibleWidth(row))).toEqual(off.map((row) => visibleWidth(row)));
					const marker = (rows: string[]) => rows.map((row) => row.split("\x1b_pi:c\x07").length);
					expect(marker(on)).toEqual(marker(off));
				}
			}
		}
		editor.setText("**bold** end");
		expect(draw(60, false).join("")).not.toContain("\x1b[1mbold");
		expect(draw(60, true).join("")).toContain("\x1b[38;5;100m**\x1b[39m\x1b[1mbold\x1b[22m");
		editor.setText("!ls **bold**");
		expect(draw(60, true)).toEqual(draw(60, false));
	});

	it.each([true, false])("follows a scrolled draft with repeated lines (focus: %s)", (focused) => {
		const { editor, draw } = editors("slab", "standalone");
		editor.focused = focused;
		editor.setText(`${"same line\n".repeat(20)}\`\`\`\n${"same line\n".repeat(20)}last`);
		const colored = draw(60, true).filter((row) => row.includes("\x1b[38;5;103msame"));
		expect(colored.length).toBeGreaterThan(3);
	});

	it("does not recolor the cursor", () => {
		const { editor, draw } = editors("opencode", "standalone");
		editor.focused = true;
		editor.setText("**bold** x");
		for (let step = 0; step < 10; step += 1) {
			const cell = /\x1b_pi:fc\x07.*?\x1b_pi:\/fc\x07/;
			expect(cell.exec(draw(60, true).join(""))?.[0]).toBe(
				cell.exec(draw(60, false).join(""))?.[0],
			);
			editor.handleInput("\x1b[D");
		}
	});

	it("never tears a visible character apart", () => {
		const paint = (text: string) => paintDraft([text], { getText: () => text }, theme).join("");
		for (const text of ["**e**\u0301 x", "`a`\u0301", "`\u200d👩` b", "*a*\ufe0f", "`a`\u200d🇩🇪 b"])
			for (const { segment } of new Intl.Segmenter().segment(text))
				expect(paint(text)).toContain(segment);
	});

	it("leaves rows alone that show something else, and text with a color of its own", () => {
		const source = { getText: () => "**a** b" };
		expect(paintDraft(["other text"], source, theme)).toEqual(["other text"]);
		const own = "\x1b[31m**a**\x1b[0m b";
		expect(paintDraft([own], source, theme)).toEqual([own]);
		const colons = "\x1b[38:2::255:0:0m**a**\x1b[39m b";
		expect(paintDraft([colons], source, theme)).toEqual([colons]);
		for (const fill of ["48;5;1", "48;2;7;7;7", "48:2::7:0:7"]) {
			const filled = paintDraft([`\x1b[${fill}m**a** b\x1b[49m`], source, theme)[0];
			expect(filled).toContain("\x1b[1ma\x1b[22m");
		}
	});

	it("gives OMP the same styles as ranges, only while it is on", () => {
		const value = mergeConfig({ components: { editor: { liveMarkdown: true } } });
		const decorate = createLiveMarkdownDecorator(() => value);
		expect(decorate("# **a** *b*").slice(0, 2)).toEqual([
			{ from: 0, to: 1, s: "mdHeading strong" },
			{ from: 2, to: 3, s: "dim strong" },
		]);
		value.components.editor.enabled = false;
		expect(decorate("**a**")).toEqual([]);
		value.components.editor.enabled = true;
		value.components.editor.liveMarkdown = false;
		expect(decorate("**a**")).toEqual([]);
	});

	it("cuts prose into letters and the rest into words, so OMP can put its own looks between", () => {
		const text = "# see 📄 it\n```\nconst a = 1\n```";
		const pieces = draftPieces(text);
		expect(pieces.map(({ from, to }) => text.slice(from, to))).toEqual([
			...["#", "s", "e", "e", "📄", "i", "t"],
			...["```", "const", "a", "=", "1", "```"],
		]);
		// Around a chip in code there is no space to cut at.
		expect(draftPieces("```\nfoo(📄)").map(({ from }) => from)).toEqual([0, 4, 7, 8, 10]);
		expect(draftPieces("@txt").map(({ from }) => from)).toEqual([0, 1]);
		// Letters would be too many here, so it is words again, then whole ranges, then nothing.
		expect(draftPieces("# some words\n".repeat(500))).toHaveLength(1_500);
		expect(draftPieces("# some words\n".repeat(700))).toHaveLength(700);
		// The longer the draft, the fewer.
		expect(draftPieces(`# some words\n${"plain text\n".repeat(4_000)}`)).toHaveLength(10);
		expect(draftPieces("# some words\n".repeat(1_500))).toEqual([]);
		expect(draftPieces("# some words\n".repeat(3_000))).toEqual([]);
	});

	it.each(["a = b + c ;\n", "# a b c\n", "> a b\n", "**a** `b` "])(
		"keeps the pieces of a long draft few: %j",
		(line) => {
			for (const fence of ["", "```\n"])
				for (const size of [2_000, 10_000, 49_000])
					expect(
						draftPieces(fence + line.repeat(Math.floor(size / line.length))).length,
					).toBeLessThanOrEqual(Math.min(2_000, 12_000_000 / size + 1));
		},
	);

	it("styles words between letters without spaces, and stops a file at their punctuation", () => {
		expect(looks("这是*重点*内容")).toEqual(["* | dim", "重点 | italic", "* | dim"]);
		expect(looks("看看 @src/a.ts，然后修改它")).toEqual(["@src/a.ts | accent"]);
		expect(looks("see (@src/a.ts) @app/(group) @b.ts). @")).toEqual([
			"@app/(group) | accent",
			"@b.ts | accent",
		]);
		for (const name of ["docs/报告（终稿）.docx", "docs/【重要】说明.pdf", "《红楼梦》.txt"])
			expect(looks(`看 @${name}）。`)).toEqual([`@${name} | accent`]);
		expect(looks("（参考 @src/a.ts）然后修改它")).toEqual(["@src/a.ts | accent"]);
		expect(looks("「見て @src/a.ts」を修正")).toEqual(["@src/a.ts | accent"]);
		expect(looks("（见 @a.ts.）和 @b.ts")).toEqual(["@a.ts | accent", "@b.ts | accent"]);
	});

	it("is off unless it is turned on", () => {
		expect(mergeConfig({}).components.editor.liveMarkdown).toBe(false);
		expect(
			mergeConfig({ components: { editor: { liveMarkdown: "yes" } } }).components.editor
				.liveMarkdown,
		).toBe(false);
	});
});
