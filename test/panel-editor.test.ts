import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { CustomEditor, type Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { mergeConfig, savePanelEditorStylePatch } from "../extensions/zentui/config";
import { createZentuiComposerShape } from "../extensions/zentui/omp-composer";
import {
	type PanelEditorOptions,
	panelEditorRows,
	renderPanelEditor,
} from "../extensions/zentui/panel-editor";
import type { EditorMeta } from "../extensions/zentui/polished-frame";
import { surfaceEdge, surfaceRow } from "../extensions/zentui/surface";
import { PolishedEditor, WrappedPolishedEditor } from "../extensions/zentui/ui";

const BG = { userMessageBg: "\x1b[48;5;235m", selectedBg: "\x1b[48;2;40;44;52m" };
/** What lies on a panel: its color, a little lighter. */
const RAISED = "\x1b[48;2;59;63;70m";
const theme = {
	fg: (color: string, text: string) => `\x1b[38;5;${color.length}m${text}\x1b[39m`,
	bg: (color: keyof typeof BG, text: string) => `${BG[color]}${text}\x1b[49m`,
	getBgAnsi: (color: keyof typeof BG) => BG[color],
	bold: (text: string) => text,
	italic: (text: string) => text,
	underline: (text: string) => text,
} as unknown as Theme;

const meta: EditorMeta = {
	modelLabel: "sonnet-5.6",
	providerLabel: "Anthropic",
	cwd: "/srv/projects/zentui/src",
	branch: "main",
	costLabel: "$0.42",
	contextPercent: 41.2,
	contextWindow: 200_000,
};

/** Pi marks the cursor with APC sequences, which Node does not strip. */
const plain = (text: string) => stripVTControlCharacters(text.replace(/\x1b_[^\x07]*\x07/g, ""));

function config(own: Record<string, unknown> = {}, editor: Record<string, unknown> = {}) {
	return mergeConfig({
		components: {
			editor: { ...editor, style: "opencode-filled", styles: { "opencode-filled": own } },
		},
	});
}

function sections(own: Record<string, unknown> = {}, options: Partial<PanelEditorOptions> = {}) {
	const width = options.width ?? 44;
	const rendered = renderPanelEditor({
		width,
		editorLines: ["draft"],
		uiTheme: theme,
		config: config(own),
		modelMeta: meta,
		thinkingLevel: "high",
		...options,
	});
	for (const row of panelEditorRows(rendered).lines)
		expect(visibleWidth(row)).toBeLessThanOrEqual(width);
	return rendered;
}

function frame(own: Record<string, unknown> = {}, options: Partial<PanelEditorOptions> = {}) {
	return panelEditorRows(sections(own, options)).lines.map((row) => plain(row).trimEnd());
}

describe("filled OpenCode editor", () => {
	it("draws a filled panel with OpenCode's rail and a half-row foot", () => {
		expect(frame()).toEqual([
			"┃",
			"┃  draft",
			"┃",
			"┃  sonnet-5.6 Anthropic · high",
			`╹${"▀".repeat(43)}`,
		]);
	});

	it("offers a solid rail, and an ASCII one only when ASCII icons are chosen", () => {
		expect(frame({ rail: "solid" }).map((row) => row[0])).toEqual(["▐", "▐", "▐", "▐", "▝"]);
		const chosen = (mode: string) => {
			const value = config();
			value.icons = mergeConfig({ icons: { mode } }, {}).icons;
			return frame({}, { config: value })[1];
		};
		expect(chosen("ascii")).toBe("|  draft");
		// Auto falls back to ASCII without a Nerd Font, which these glyphs do not need.
		expect(chosen("auto")).toBe("┃  draft");
	});

	it("leaves out the rail and keeps two columns on both sides when copy-friendly", () => {
		const rows = frame({ copyFriendly: true });
		expect(rows.slice(0, 4)).toEqual(["", "  draft", "", "  sonnet-5.6 Anthropic · high"]);
		expect(rows.join("\n")).not.toMatch(/[┃▐╹▝]/);
		const draft = sections({ copyFriendly: true }, { editorLines: ["x".repeat(40)] }).body[0];
		expect(plain(draft ?? "")).toBe(`  ${"x".repeat(40)}  `);
	});

	it("fills the panel but not the rail cell, and ends in the fill's color", () => {
		const { body, below } = sections();
		const [rail = "", panel = ""] = (body[0] ?? "").split(BG.selectedBg);
		expect(plain(rail)).toBe("┃");
		expect(plain(panel)).toContain("draft");
		expect(visibleWidth(body[0] ?? "")).toBe(44);
		expect(below.at(-1)).toContain("\x1b[38;2;40;44;52m▀");
	});

	it("keeps the fill behind a cursor that resets all styles", () => {
		const { body } = sections({}, { editorLines: ["ab\x1b[7mc\x1b[0mde"] });
		expect(body[0]).toContain(`\x1b[0m${BG.selectedBg}de`);
	});

	it("shows the top positions in a row of their own, only when they have content", () => {
		const formats = { topLeft: "$cwd", topRight: "$context", bottomRight: "$cost" };
		expect(frame({ formats })).toEqual([
			expect.stringMatching(/^┃ {2}…\/zentui\/src +41\.2%\/200k$/),
			"┃",
			"┃  draft",
			"┃",
			expect.stringMatching(/^┃ {2}sonnet-5\.6 Anthropic · high +\$0\.42$/),
			expect.stringContaining("▀"),
		]);
		expect(frame({ formats: { topLeft: "$session_name" } })).toHaveLength(5);
		expect(frame({ formats: { bottomLeft: "" } })[3]).toBe("┃");
	});

	it("says how much of the draft is out of view in the rows around it", () => {
		const viewport = { above: "12", below: "3" };
		const rows = frame({}, { viewport });
		expect(rows[0]).toBe("┃  ↑ 12 more");
		expect(rows[2]).toBe("┃  ↓ 3 more");
		const off = config({}, { viewportIndicators: false });
		expect(frame({}, { viewport, config: off })[0]).toBe("┃");
	});

	it("moves draft, metadata and menu together with editorPaddingX", () => {
		const rows = frame(
			{},
			{
				paddingX: 3,
				editorLines: ["   draft"],
				viewport: { above: "2" },
				autocompleteLines: ["→ settings", "  files"],
			},
		);
		for (const word of ["settings", "files", "↑ 2 more", "draft", "sonnet"])
			expect(rows.find((row) => row.includes(word))?.indexOf(word)).toBe(6);
	});

	it("puts the menu above the draft between muted sides, without Pi's count row", () => {
		const { menu } = sections(
			{},
			{ autocompleteLines: ["\x1b[34m→ settings\x1b[39m", "  files", "  (1/9)"] },
		);
		expect(menu.map((row) => plain(row).replace(/ {3,}/, "  "))).toEqual([
			"┃  settings  ┃",
			"┃  files  ┃",
		]);
		expect(menu[0]).toContain(RAISED);
		expect(menu[1]).toContain(BG.userMessageBg);
	});

	it("replaces the bottom left position with a purple Shell label in shell mode", () => {
		const { body, below } = sections(
			{ formats: { bottomRight: "$cost" } },
			{ shellMode: true, editorLines: ["!ls"], rightStatus: "NORMAL " },
		);
		expect(plain(below[1] ?? "")).toMatch(/^┃ {2}Shell +\$0\.42 NORMAL +$/);
		expect(below[1]).toContain("\x1b[35mShell");
		expect(body[0]?.startsWith("\x1b[35m┃")).toBe(true);
		const own = config({}, { colors: { shellRail: "fg:51" } });
		expect(sections({}, { shellMode: true, config: own }).body[0]).toContain("\x1b[38;5;51m┃");
	});

	it("warns with color as the context window fills up", () => {
		const row = (contextPercent: number) =>
			sections(
				{ formats: { bottomLeft: "$context_percent" } },
				{ modelMeta: { ...meta, contextPercent } },
			).below[1];
		expect(row(69)).toContain("\x1b[38;5;3m69%");
		expect(row(70)).toContain("\x1b[1;33m70%");
		expect(row(90)).toContain("\x1b[1;31m90%");
	});

	it("uses a shared warning color unless the Editor has its own", () => {
		const row = (editor: Record<string, unknown>) =>
			sections(
				{},
				{
					modelMeta: { ...meta, contextPercent: 95 },
					config: mergeConfig({
						colors: { contextError: "fg:99" },
						components: {
							editor: {
								...editor,
								style: "opencode-filled",
								styles: { "opencode-filled": { formats: { bottomLeft: "$context_percent" } } },
							},
						},
					}),
				},
			).below[1];
		expect(row({})).toContain("\x1b[38;5;99m95%");
		expect(row({ colors: { contextError: "fg:12" } })).toContain("\x1b[38;5;12m95%");
	});

	it.each([
		["a bar", "\x1b[38;5;7m▏\x1b[39m", "▏"],
		["a reversed cell", "\x1b[38;5;7m\x1b[7m \x1b[27m\x1b[39m", ""],
		["the terminal's own cursor", "\x1b[38;5;7m\x1b[39m", ""],
	])("suggests something in OMP's empty row with %s", (_name, line, before) => {
		const { body } = sections({}, { width: 60, empty: true, editorLines: [line.padEnd(50)] });
		expect(plain(body[0] ?? "").trimEnd()).toBe(`┃  ${before}${PLACEHOLDER}`);
		const own = sections({}, { empty: true, editorLines: ["\x1b[2mhost hint\x1b[22m"] });
		expect(plain(own.body[0] ?? "").trimEnd()).toBe("┃  host hint");
	});

	it("draws no edge when the theme leaves the fill to the terminal", () => {
		const bare = { ...theme, getBgAnsi: () => "\x1b[49m" } as unknown as Theme;
		expect(surfaceEdge(bare, "panel", "▀", 4)).toBe("    ");
		const named = { ...theme, getBgAnsi: () => "\x1b[100m" } as unknown as Theme;
		expect(surfaceEdge(named, "panel", "▄", 2)).toBe("\x1b[90m▄▄\x1b[39m");
		const older = { bg: (_: string, text: string) => `\x1b[44m${text}\x1b[49m` };
		expect(surfaceEdge(older as unknown as Theme, "panel", "▀", 1)).toBe("\x1b[34m▀\x1b[39m");
	});

	it("draws the quiet details of a raised surface in muted, which stays readable there", () => {
		const own = { style: "chips", styles: { chips: { formats: { topLeft: "$context_percent" } } } };
		const quiet = {
			...theme,
			fg: (color: string, text: string) =>
				/^(dim|muted)$/.test(color) ? `<${color}>${text}` : text,
		} as unknown as Theme;
		const chips = renderPanelEditor({
			width: 60,
			editorLines: ["draft"],
			uiTheme: quiet,
			config: mergeConfig({ components: { editor: own } }),
			modelMeta: meta,
			viewport: { above: "3" },
		});
		expect(chips.above.join("")).toContain("<muted>41%");
		// The counts stay on the panel itself.
		expect(chips.below.join("")).toContain("<dim>↑ 3 more");
	});

	it.each(["slab", "flex"])("draws the quiet details of %s's strip in muted too", (style) => {
		const quiet = {
			...theme,
			fg: (color: string, text: string) =>
				/^(dim|muted)$/.test(color) ? `<${color}>${text}` : text,
		} as unknown as Theme;
		const { below } = renderPanelEditor({
			width: 60,
			editorLines: ["one", "two"],
			uiTheme: quiet,
			config: mergeConfig({
				components: {
					editor: { style, styles: { [style]: { formats: { bottomLeft: "$context_percent" } } } },
				},
			}),
			modelMeta: meta,
		});
		expect(below.join("")).toContain("<muted>41%");
		expect(below.join("")).not.toContain("<dim>41%");
	});

	it("raises with the other surface when only the terminal knows the panel's color", () => {
		const fills = { userMessageBg: "\x1b[40m", selectedBg: "\x1b[100m" };
		const named = { ...theme, getBgAnsi: (key: keyof typeof fills) => fills[key] };
		expect(surfaceRow(named as unknown as Theme, "raised", "a", 1)).toBe("\x1b[40ma\x1b[49m");
	});

	it("stays on the panel's color when the other surface has none", () => {
		const fills = { userMessageBg: "\x1b[49m", selectedBg: "\x1b[48;5;8m" };
		const named = { ...theme, getBgAnsi: (key: keyof typeof fills) => fills[key] };
		const uiTheme = named as unknown as Theme;
		expect(surfaceRow(uiTheme, "raised", "a", 1)).toBe("\x1b[48;5;8ma\x1b[49m");
		expect(surfaceEdge(uiTheme, "raised", "▀", 1)).toBe("\x1b[38;5;8m▀\x1b[39m");
	});

	it.each([
		["\x1b[48;5;8m", "\x1b[48;5;0m"],
		["\x1b[49m", "\x1b[48;2;52;53;65m"],
	])("sets the selected menu row apart when %j has no lighter color", (selectedBg, rest) => {
		const fills = { userMessageBg: rest, selectedBg };
		const named = { ...theme, getBgAnsi: (key: keyof typeof fills) => fills[key] };
		const { menu } = sections(
			{},
			{ uiTheme: named as unknown as Theme, autocompleteLines: ["→ settings", "  files"] },
		);
		expect(menu[0]).not.toContain(rest);
		expect(menu[1]).toContain(rest);
	});

	it.each([
		["\x1b[48;2;32;53;64m", "\x1b[48;2;52;71;81m"],
		["\x1b[48;2;223;231;236m", "\x1b[48;2;203;210;215m"],
		["\x1b[48;5;236m", "\x1b[48;5;238m"],
		["\x1b[48;5;255m", "\x1b[48;5;253m"],
		["\x1b[48;5;23m", "\x1b[48;5;240m"],
		["\x1b[44m", "\x1b[44m"],
	])("raises a surface a little from its panel: %j", (one, other) => {
		const single = { ...theme, getBgAnsi: () => one } as unknown as Theme;
		expect(surfaceRow(single, "panel", "a\x1b[0mb", 2)).toBe(`${one}a\x1b[0m${one}b\x1b[49m`);
		expect(surfaceRow(single, "raised", "a\x1b[0mb", 2)).toBe(`${other}a\x1b[0m${other}b\x1b[49m`);
		const edge = other === one ? "\x1b[34m" : other.replace("[48", "[38");
		expect(surfaceEdge(single, "raised", "▀", 1)).toBe(`${edge}▀\x1b[39m`);
	});
});

describe("adaptive border color of filled editors", () => {
	it.each(["terminal", "theme"])(
		"follows Pi's border color with the %s color source, whatever the thinking label does",
		(colorSource) => {
			const editor = { borderColorMode: "adaptive", colorSource };
			const PI = "\x1b[35m";
			const borderColor = (text: string) => `${PI}${text}\x1b[39m`;
			for (const state of [{}, { thinkingLevel: "" }, { shellMode: true }]) {
				const { menu } = sections(
					{},
					{ config: config({}, editor), autocompleteLines: ["→ /model"], borderColor, ...state },
				);
				expect(menu.length).toBeGreaterThan(0);
				for (const row of menu) expect(row.startsWith(`${PI}┃`)).toBe(true);
			}

			const bare = { ...theme, getBgAnsi: () => "\x1b[49m" } as unknown as Theme;
			for (const style of ["slab", "flex", "chips"]) {
				const value = mergeConfig({ components: { editor: { ...editor, style } } });
				const { lines } = panelEditorRows(
					sections({}, { config: value, uiTheme: bare, borderColor }),
				);
				expect(lines[0]).toBe(borderColor("─".repeat(44)));
			}
		},
	);
});

describe("Slab, Flex and Chips", () => {
	type Style = "slab" | "flex" | "chips";

	it.each(["slab", "flex", "chips"] as const)(
		"%s has lines for edges without surfaces",
		(style) => {
			const bare = { ...theme, getBgAnsi: () => "\x1b[49m" } as unknown as Theme;
			for (const editorLines of [["draft"], ["one", "two"]]) {
				const lines = layout(style, { uiTheme: bare, editorLines }).lines.map(plain);
				expect(lines.at(0)).toBe("─".repeat(60));
				expect(lines.at(-1)).toBe("─".repeat(60));
				expect(lines.slice(1, -1).join("")).not.toMatch(/[─▄▀]/);
			}
		},
	);

	const layout = (
		style: Style,
		options: Partial<PanelEditorOptions> = {},
		own: Record<string, unknown> = {},
	) => {
		const width = options.width ?? 60;
		const rendered = renderPanelEditor({
			width,
			editorLines: ["draft"],
			uiTheme: theme,
			config: mergeConfig({ components: { editor: { style, styles: { [style]: own } } } }),
			modelMeta: meta,
			thinkingLevel: "high",
			...options,
		});
		const { lines } = panelEditorRows(rendered);
		for (const row of lines) expect(visibleWidth(row)).toBe(width);
		return { ...rendered, lines, text: lines.map((row) => plain(row).trimEnd()) };
	};
	const edge = (glyph: string, width = 60) => glyph.repeat(width);
	const [draftFg, stripFg] = ["\x1b[38;2;40;44;52m", "\x1b[38;2;59;63;70m"];

	it("draws Slab's details in a strip of the stronger surface", () => {
		const { lines, text } = layout("slab");
		expect(text).toEqual([
			edge("▄"),
			"  draft",
			edge("▄"),
			expect.stringMatching(/^ {2}sonnet-5\.6 {2}high {2}Anthropic +41\.2%\/200k {2}\$0\.42$/),
			edge("▀"),
		]);
		expect(lines[0]).toContain(`${draftFg}▄`);
		expect(lines[1]).toContain(BG.selectedBg);
		expect(lines[2]?.startsWith(`${BG.selectedBg}${stripFg}▄`)).toBe(true);
		expect(lines[3]).toContain(RAISED);
		expect(lines[4]).toContain(`${stripFg}▀`);
	});

	it("keeps Flex on one row until the draft, the menu or scrolling needs more", () => {
		const one = layout("flex");
		expect(one.oneLine).toBe(true);
		expect(one.text).toEqual([
			edge("▄"),
			expect.stringMatching(/^ {2}draft +sonnet-5\.6 {2}high {2}41%$/),
			edge("▀"),
		]);
		expect(one.lines[2]).toContain(`${draftFg}▀`);
		const details = "sonnet-5.6  high  41%".length;
		const room = 60 - 4 - details - 2;
		expect(layout("flex", { editorLines: ["x".repeat(room)] }).oneLine).toBe(true);
		for (const options of [
			{ editorLines: ["x".repeat(room + 1)] },
			// Typed blanks count: the cursor must not run into the details.
			{ editorLines: [`x${" ".repeat(room)}\x1b_pi:fc\x07 \x1b_pi:/fc\x07`] },
			{ editorLines: ["one", "two"] },
			{ multiline: true },
			{ viewport: { above: "2" } },
			{ autocompleteLines: ["→ settings"] },
		]) {
			const { oneLine, text } = layout("flex", options);
			expect(oneLine).toBe(false);
			expect(text.at(-2)).toMatch(/sonnet-5\.6 {2}high {2}41%$/);
		}
	});

	it("keeps the cursor at the end of a full Flex line without details", () => {
		const cursor = "\x1b_pi:c\x07\x1b_pi:fc\x07 \x1b_pi:/fc\x07";
		const { lines } = layout(
			"flex",
			{ paddingX: 1, editorLines: [` ${"x".repeat(54)}${cursor}`] },
			{ formats: { bottomRight: "" } },
		);
		expect(lines[1]).toContain(cursor);
	});

	it("shows Flex's left and middle positions only in the strip", () => {
		const own = { formats: { bottomLeft: "$git_branch", bottomMiddle: "$provider" } };
		expect(layout("flex", {}, own).text.join("\n")).not.toMatch(/main|Anthropic/);
		expect(layout("flex", { multiline: true }, own).text.at(-2)).toMatch(
			/^ {2}main +Anthropic +sonnet/,
		);
		const none = layout(
			"flex",
			{ editorLines: ["x".repeat(56)] },
			{ formats: { bottomRight: "" } },
		);
		expect(none.text).toEqual([edge("▄"), `  ${"x".repeat(56)}`, edge("▀")]);
	});

	it("gives each of Chips' details its own surface, below the draft", () => {
		const { lines, text } = layout("chips", {
			width: 70,
			modelMeta: { ...meta, dirty: true },
		});
		expect(text).toEqual([
			edge("▄", 70),
			"  draft",
			"",
			expect.stringMatching(
				/^ {3}sonnet-5\.6 {3}high {3}…\/zentui\/src {3}main \* +41% {3}\$0\.42$/,
			),
			edge("▀", 70),
		]);
		// What the terminal shows on the stronger surface.
		let background = "";
		let cells = "";
		for (const [part] of (lines[3] ?? "").matchAll(/\x1b\[[0-9;]*m|[^\x1b]/g)) {
			if (part.startsWith("\x1b[48")) background = part;
			else if (!part.startsWith("\x1b")) cells += background === RAISED ? part : "|";
		}
		const chips = cells.split("|").filter(Boolean);
		expect(chips).toEqual([
			" sonnet-5.6 ",
			" high ",
			" …/zentui/src ",
			" main * ",
			" 41% ",
			" $0.42 ",
		]);
	});

	it("keeps words and units with their chip and drops a chip without a value", () => {
		const own = {
			formats: {
				topLeft: "in $cwd · on $session_name · [$git_branch]",
				topRight: "$input_tokens↑ $output_tokens↓",
				bottomLeft: "$model via $provider$sep$thinking",
				bottomRight: "ctx $context_percent used",
			},
		};
		const { text } = layout(
			"chips",
			{ width: 90, modelMeta: { ...meta, inputTokens: 12_000, outputTokens: 900 } },
			own,
		);
		expect(text[1]).toMatch(/^ {3}in …\/zentui\/src {3}\[main\] +12k↑ {3}900↓$/);
		expect(text[2]).toBe("");
		expect(text[5]).toMatch(/^ {3}sonnet-5\.6 {3}via Anthropic {3}high +ctx 41% used$/);
		const grouped = layout(
			"chips",
			{},
			{ formats: { bottomLeft: "$model( · $thinking · $cost)" } },
		);
		expect(grouped.text.at(-2)).toMatch(/^ {3}sonnet-5\.6 {3}high · \$0\.42 {2,}/);
		const plainText = layout("chips", {}, { formats: { topLeft: "Zentui", topRight: " · " } });
		expect(plainText.text[1]).toBe("   Zentui");
		expect(layout("chips", {}, { formats: { topLeft: "$session_name" } }).text[1]).toBe("  draft");
	});

	it("puts the menu inside the panel, below the draft", () => {
		const autocompleteLines = ["→ settings", "  files", "  (1/9)"];
		for (const style of ["slab", "flex"] as const) {
			const { text, lines } = layout(style, { autocompleteLines });
			expect(text.slice(1, 6)).toEqual(["  draft", "", "  settings", "  files", edge("▄")]);
			expect(lines[3]).toContain(RAISED);
			expect(lines[4]).toContain(BG.selectedBg);
		}
		expect(layout("chips", { autocompleteLines }).text.slice(1, 5)).toEqual([
			"  draft",
			"  settings",
			"  files",
			"",
		]);
	});

	it("says in words how much of the draft is out of view", () => {
		const viewport = { above: "12", below: "3" };
		expect(layout("slab", { viewport, width: 70 }).text.at(-2)).toMatch(/ {2}↑ 12 ↓ 3 more {2,}/);
		expect(layout("flex", { viewport }).text.at(-2)).toMatch(/^ {2}↑ 12 ↓ 3 more +sonnet/);
		expect(layout("chips", { viewport: { below: "3" } }).text.at(-3)).toMatch(/^ +↓ 3 more$/);
		const narrow = layout("slab", { viewport, width: 24 }).text.at(-2);
		expect(narrow).toBe("  sonnet-5.6");
	});

	it("names shell mode beside the model, which keeps its color", () => {
		const row = (style: Style) =>
			layout(style, { shellMode: true }).lines.at(style === "flex" ? 1 : -2);
		expect(plain(row("slab") ?? "")).toMatch(/^ {2}Shell {2}sonnet-5\.6/);
		expect(plain(row("flex") ?? "")).toMatch(/draft +Shell {2}sonnet-5\.6/);
		expect(plain(row("chips") ?? "")).toMatch(/^ {3}Shell {3}sonnet-5\.6/);
		for (const style of ["slab", "flex", "chips"] as const) {
			expect(row(style)).toContain("\x1b[35mShell");
			expect(row(style)).toContain("\x1b[34msonnet-5.6");
		}
	});

	it("keeps a wrapped editor's status at the end", () => {
		for (const style of ["slab", "flex", "chips"] as const) {
			const { text } = layout(style, { rightStatus: "NORMAL", width: 80 });
			expect(text.at(style === "flex" ? 1 : -2)).toMatch(/(41%|\$0\.42) +NORMAL$/);
		}
	});

	it("colors details like the Footer, unlike OpenCode", () => {
		const own = { formats: { bottomLeft: "$git_branch $cost", bottomRight: "" } };
		expect(layout("slab", {}, own).lines.at(-2)).toContain("\x1b[1;32m$0.42");
		expect(sections(own).below[1]).not.toContain("\x1b[1;32m");
		expect(layout("slab", {}, own).lines.at(-2)).toContain("\x1b[1;35mmain");
		const status = { formats: { bottomLeft: "$git_status" } };
		const modelMeta = { ...meta, dirty: true, ahead: 2, behind: 1 };
		const slab = layout("slab", { modelMeta }, status).lines.at(-2);
		for (const part of ["*", "↑2", "↓1"]) expect(slab).toContain(`\x1b[1;31m${part}`);
		expect(sections(status, { modelMeta }).below[1]).toContain("\x1b[38;5;7m↑2");
	});

	it("moves draft, details and menu together with editorPaddingX, and fits every width", () => {
		for (const style of ["slab", "flex", "chips"] as const) {
			const { text } = layout(style, {
				paddingX: 3,
				editorLines: ["   draft", "   next"],
				autocompleteLines: ["→ settings"],
			});
			for (const word of ["draft", "settings"])
				expect(text.find((row) => row.includes(word))?.indexOf(word)).toBe(5);
			for (let width = 10; width < 50; width++)
				layout(style, { width, shellMode: width % 2 === 0, viewport: { above: "9" } });
		}
	});
});

describe("Double rail", () => {
	const rows = (
		editor: Record<string, unknown> = {},
		options: Partial<PanelEditorOptions> = {},
	) => {
		const rendered = renderPanelEditor({
			width: 24,
			editorLines: ["draft", "more"],
			uiTheme: theme,
			config: mergeConfig({
				icons: { mode: "nerd" },
				components: { editor: { ...editor, style: "double-rail" } },
			}),
			modelMeta: meta,
			...options,
		});
		const { lines } = panelEditorRows(rendered);
		for (const row of lines) expect(visibleWidth(row)).toBe(24);
		return lines;
	};
	const ORANGE = "\x1b[38;5;215m";

	it("draws the same rail at both ends of filled rows, and no metadata", () => {
		const lines = rows();
		expect(lines.map(plain)).toEqual([`▍ draft${" ".repeat(16)}▍`, `▍ more${" ".repeat(17)}▍`]);
		expect(lines[0]?.split(`${ORANGE}▍`)).toHaveLength(3);
		// A left block at the right side continues the fill only where it is drawn.
		expect(lines[0]).toMatch(/\x1b\[49m\x1b\[38;5;215m▍\x1b\[0m$/);
		const line = rows({ styles: { "double-rail": { railGlyph: "┃" } } })[0] ?? "";
		expect(line.endsWith(`${BG.selectedBg}\x1b[49m`) || line.endsWith("\x1b[49m")).toBe(true);
	});

	it("counts hidden rows in words and turns to the shell color in shell mode", () => {
		const lines = rows({}, { viewport: { above: "2", below: "11" }, shellMode: true });
		expect(lines.map((row) => plain(row).replaceAll("▍", "").trim())).toEqual([
			"↑ 2 more",
			"draft",
			"more",
			"↓ 11 more",
		]);
		for (const row of lines) {
			expect(row.split("\x1b[96m▍")).toHaveLength(3);
			expect(row).not.toContain(BG.userMessageBg);
		}
		const own = rows({ colors: { shellRail: "fg:51", rail: "fg:52" } }, { shellMode: true });
		expect(own[0]).toContain("\x1b[38;5;51m▍");
		expect(rows({ colors: { rail: "fg:52" } })[0]).toContain("\x1b[38;5;52m▍");
	});

	it("opens the menu below the rails and adds quota only when asked", () => {
		const lines = rows(
			{},
			{
				autocompleteLines: ["→ settings", "  files", "  (1/9)"],
				viewport: { below: "4" },
			},
		);
		expect(plain(lines[2] ?? "")).toContain("↓ 4 more");
		expect(lines.slice(3).map((row) => plain(row).trimEnd())).toEqual(["  settings", "  files"]);
		expect(lines[3]).toContain(RAISED);
		expect(lines[4]).not.toContain("\x1b[48");
		const modelMeta = { ...meta, codexQuota: { fiveHour: 80, week: 60 } };
		expect(rows({}, { modelMeta })).toHaveLength(2);
		expect(plain(rows({ codexQuota: true }, { modelMeta })[2] ?? "")).toContain("5h 80%");
	});
});

const PLACEHOLDER = 'Ask anything… "Fix a TODO in the codebase"';
const identity = (text: string) => text;
const selectList = {
	selectedPrefix: identity,
	selectedText: identity,
	description: identity,
	scrollInfo: identity,
	noMatch: identity,
};

describe.each(["standalone", "wrapped"] as const)("filled editor in Pi (%s)", (adapter) => {
	function live(own: Record<string, unknown> = {}) {
		const tui = { requestRender() {}, terminal: { rows: 24, cols: 60 } };
		const keys = { matches: () => false };
		const base = new CustomEditor(
			tui as never,
			{ borderColor: identity, selectList },
			keys as never,
			{ paddingX: 0 },
		);
		const value = config(own);
		const args = [theme, () => value, () => meta, () => "high"] as const;
		const editor =
			adapter === "wrapped"
				? new WrappedPolishedEditor(base as never, ...args)
				: new PolishedEditor(
						tui as never,
						{ borderColor: identity, selectList },
						keys as never,
						...args,
					);
		editor.focused = true;
		return { editor, value };
	}
	const text = (rows: string[]) => rows.map((row) => plain(row).trimEnd());

	it("shows the suggestion only while nothing is typed, with the cursor on its first letter", () => {
		const { editor } = live();
		const rows = editor.render(60);
		expect(text(rows)[1]).toBe(`┃  ${PLACEHOLDER}`);
		expect(rows[1]).toMatch(/\x1b_pi:fc\x07A\x1b_pi:\/fc\x07/);
		editor.setText(" ");
		expect(text(editor.render(60))[1]).toBe("┃");
		editor.setText("hello");
		expect(text(editor.render(60))[1]).toBe("┃  hello");
	});

	it("keeps the suggestion inside the panel at every padding and width", () => {
		const { editor } = live();
		for (const paddingX of [0, 1, 3]) {
			editor.setPaddingX?.(paddingX);
			for (const width of [10, 16, 30, 60]) {
				const rows = editor.render(width);
				for (const row of rows) expect(visibleWidth(row)).toBeLessThanOrEqual(width);
				// Pi limits its padding in a narrow editor, and the panel follows.
				const inset = Math.min(paddingX, Math.floor((width - 6) / 2));
				expect(text(rows)[1]?.slice(0, 4 + inset)).toBe(`┃  ${" ".repeat(inset)}A`);
			}
		}
	});

	it("never offers its frame to the Working line and falls back when too narrow", () => {
		const { editor } = live();
		editor.render(60);
		expect(editor.canEmbedWorkingLineBorder()).toBe(false);
		expect(editor.isMetadataDecorated()).toBe(true);
		editor.setText("abc");
		const narrow = text(editor.render(9));
		expect(narrow.join("")).toContain("abc");
		expect(narrow.join("")).not.toContain("┃");
		expect(editor.isMetadataDecorated()).toBe(false);
	});

	it("gives a single Double rail row air above and below, like Accent Rail", () => {
		const { editor, value } = live();
		value.components.editor.style = "double-rail";
		value.icons = mergeConfig({ icons: { mode: "nerd" } }, {}).icons;
		editor.setText("abc");
		expect(text(editor.render(20))).toEqual(["", `▍ abc${" ".repeat(14)}▍`, ""]);
		expect(editor.isMetadataDecorated()).toBe(false);
		editor.setText("abc\ndef");
		expect(editor.render(20)).toHaveLength(2);
	});

	it("detects shell mode from the draft", () => {
		const { editor } = live();
		editor.setText("!ls");
		expect(text(editor.render(60)).at(-2)).toBe("┃  Shell");
	});
});

it("tells OMP which row of the first line holds the text", () => {
	const value = config({ formats: { topLeft: "$cost" } });
	const shape = createZentuiComposerShape({
		config: value,
		nativeStatus: false,
		snapshot: () => ({ meta, minimalist: { cwd: "" }, inputText: "draft" }),
	});
	const cx = { width: 40, paddingX: 0, theme, border: identity };
	// Two cells of margin on both sides, plus the rail.
	expect([shape.sideWidth(0), shape.gutter]).toEqual([2, " "]);
	const row = (first: boolean, last: boolean) =>
		shape.row({
			...cx,
			text: "draft",
			pad: " ".repeat(30),
			gutter: " ",
			first,
			last,
			overflow: 0,
		} as never) as unknown;
	const first = row(true, false) as { rows: string[]; textRow: number };
	expect(plain(shape.top?.(cx as never) ?? "")).toContain("$0.42");
	expect(first.textRow).toBe(1);
	expect(first.rows.map((line) => plain(line).trimEnd())).toEqual(["┃", "┃  draft"]);
	const last = row(false, true) as string[];
	expect(last.map((line) => plain(line).trimEnd())).toEqual([
		"┃  draft",
		"┃",
		"┃  sonnet-5.6 Anthropic",
	]);
	expect(plain(shape.bottom?.(cx as never) ?? "")).toContain("▀");
});

it("ends a Flex panel in OMP with the edge its last row chose", () => {
	const value = mergeConfig({ components: { editor: { style: "flex" } } });
	const shape = createZentuiComposerShape({
		config: value,
		nativeStatus: false,
		snapshot: () => ({ meta, minimalist: { cwd: "" }, inputText: "draft" }),
	});
	const cx = { width: 40, paddingX: 0, theme, border: identity };
	expect([shape.sideWidth(0), shape.gutter]).toEqual([2, ""]);
	const paint = (texts: string[]) => {
		const rows = [shape.top?.(cx as never)];
		texts.forEach((text, index) => {
			const row = shape.row({
				...cx,
				text,
				pad: " ".repeat(36 - text.length),
				gutter: "",
				first: index === 0,
				last: index === texts.length - 1,
				overflow: 0,
			} as never);
			rows.push(...(Array.isArray(row) ? row : row.rows));
		});
		return [...rows, shape.bottom?.(cx as never)].map((row) => row ?? "");
	};
	const short = paint(["draft"]);
	expect(short.map((row) => plain(row).trimEnd())).toEqual([
		"▄".repeat(40),
		`  draft${" ".repeat(16)}sonnet-5.6  41%`,
		"▀".repeat(40),
	]);
	expect(short[2]).toContain("\x1b[38;2;40;44;52m▀");
	const long = paint(["one", "two"]);
	expect(long.map((row) => plain(row).trimEnd())).toEqual([
		"▄".repeat(40),
		"  one",
		"  two",
		"▄".repeat(40),
		`${" ".repeat(23)}sonnet-5.6  41%`,
		"▀".repeat(40),
	]);
	expect(long[5]).toContain("\x1b[38;2;59;63;70m▀");
	expect(paint(["draft"])[2]).toContain("\x1b[38;2;40;44;52m▀");
	// OMP reports the terminal's cursor apart from the text, so typed blanks count as they are.
	expect(paint([`a${" ".repeat(15)}`])).toHaveLength(3);
	expect(paint([`a${" ".repeat(25)}`])).toHaveLength(5);
});

describe("filled OpenCode config", () => {
	const path = () => join(mkdtempSync(join(tmpdir(), "zentui-panel-")), "zentui.json");

	it("saves only the chosen options and positions", () => {
		const file = path();
		writeFileSync(
			file,
			JSON.stringify({ components: { editor: { style: "opencode-filled", keep: 1 } } }),
		);
		savePanelEditorStylePatch("opencode-filled", { formats: { topLeft: "$cwd" } }, file);
		savePanelEditorStylePatch("opencode-filled", { rail: "solid" }, file);
		const saved = JSON.parse(readFileSync(file, "utf8")).components.editor;
		expect(saved.keep).toBe(1);
		expect(saved.styles["opencode-filled"]).toEqual({
			copyFriendly: false,
			rail: "solid",
			formats: { topLeft: "$cwd" },
		});
		const reset = savePanelEditorStylePatch(
			"opencode-filled",
			{ formats: { topLeft: null }, copyFriendly: true },
			file,
		);
		expect(reset.components.editor.styles["opencode-filled"]).toEqual({
			copyFriendly: true,
			rail: "solid",
		});
	});

	it("saves a position under the style it belongs to", () => {
		const file = path();
		writeFileSync(file, "{}");
		savePanelEditorStylePatch("slab", { formats: { bottomLeft: "$cwd" }, rail: "solid" }, file);
		const saved = savePanelEditorStylePatch("chips", { formats: { topLeft: "" } }, file);
		expect(saved.components.editor.styles.slab).toEqual({ formats: { bottomLeft: "$cwd" } });
		expect(saved.components.editor.styles.chips).toEqual({ formats: { topLeft: "" } });
		expect(saved.components.editor.styles.flex).toEqual({});
		expect(saved.components.editor.styles["opencode-filled"].rail).toBe("thin");
	});

	it("ignores unknown values and keeps the editor's choice apart from the messages'", () => {
		const value = mergeConfig({
			components: {
				editor: { styles: { "opencode-filled": { rail: "wide", copyFriendly: "yes" } } },
				userMessages: {
					style: "opencode-filled",
					styles: { "opencode-filled": { rail: "solid" } },
				},
			},
		}).components;
		expect(value.editor.styles["opencode-filled"]).toEqual({ rail: "thin", copyFriendly: false });
		expect(value.userMessages.style).toBe("opencode-filled");
		expect(value.userMessages.styles["opencode-filled"]).toEqual({
			rail: "solid",
			copyFriendly: false,
		});
	});
});
