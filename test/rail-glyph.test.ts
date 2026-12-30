import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { renderAccentRailEditorFrame } from "../extensions/zentui/accent-rail-editor";
import {
	mergeConfig,
	type PolishedTuiConfig,
	saveEditorComponentPatch,
	saveUserMessagesComponentPatch,
} from "../extensions/zentui/config";
import {
	chosenEditorRailGlyph,
	chosenMessageRailGlyph,
	DEFAULT_ACCENT_RAIL_GLYPH,
	DEFAULT_ASCII_RAIL_GLYPH,
	DEFAULT_RAIL_GLYPH,
	normalizeRailGlyph,
	resolveEditorFrameRailGlyph,
	resolveEditorRailGlyph,
	resolveMessageRailGlyph,
} from "../extensions/zentui/rail-glyph";
import { renderPolishedEditorFrame } from "../extensions/zentui/ui";
import {
	renderUserMessageStyle,
	userMessageStyleCacheKey,
} from "../extensions/zentui/user-message-styles";

function theme(): Theme {
	return {
		fg: (_color: string, text: string) => `\x1b[38;5;39m${text}\x1b[39m`,
		bg: (_color: string, text: string) => `\x1b[48;5;234m${text}\x1b[49m`,
		getBgAnsi: () => "\x1b[48;5;234m",
		bold: (text: string) => text,
		italic: (text: string) => text,
		underline: (text: string) => text,
		strikethrough: (text: string) => text,
	} as unknown as Theme;
}

function config(overrides: Record<string, unknown> = {}): PolishedTuiConfig {
	return mergeConfig({ icons: { mode: "nerd" }, ...overrides }, {});
}

function plain(value: string): string {
	return stripVTControlCharacters(value);
}

function withFile(initial: unknown, run: (path: string) => void): void {
	const dir = fs.mkdtempSync(join(tmpdir(), "zentui-rail-"));
	const path = join(dir, "zentui.json");
	try {
		if (initial !== undefined) fs.writeFileSync(path, JSON.stringify(initial));
		run(path);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

describe("rail glyph normalization", () => {
	it("keeps single-cell glyphs and rejects everything else", () => {
		for (const glyph of ["│", "┃", "▎", "▍", "▌", "|"]) {
			expect(normalizeRailGlyph(glyph)).toBe(glyph);
		}
		expect(normalizeRailGlyph(undefined)).toBeUndefined();
		expect(normalizeRailGlyph("")).toBeUndefined();
		expect(normalizeRailGlyph("   ")).toBeUndefined();
		// Wide characters never fit the one-cell rail column.
		expect(normalizeRailGlyph("界")).toBeUndefined();
		expect(normalizeRailGlyph("🙂")).toBeUndefined();
	});

	it("strips terminal control sequences from configured glyphs", () => {
		expect(normalizeRailGlyph("\x1b[31m┃\x1b[0m")).toBe("┃");
		expect(normalizeRailGlyph("\x1b]2;title\x07▌")).toBe("▌");
		expect(normalizeRailGlyph("\x1b]8;;https://example.com\x07│")).toBe("│");
		expect(normalizeRailGlyph("\x1b[31m\x1b[0m")).toBeUndefined();
	});

	it("truncates multi-cell glyphs to the single rail cell", () => {
		expect(normalizeRailGlyph("││")).toBe("│");
		expect(normalizeRailGlyph("▌▌")).toBe("▌");
	});

	it("ignores surrounding whitespace instead of rendering a blank rail", () => {
		expect(normalizeRailGlyph(" ┃")).toBe("┃");
		expect(normalizeRailGlyph("┃ ")).toBe("┃");
		expect(normalizeRailGlyph(" │ x ")).toBe("│");
		expect(normalizeRailGlyph(" ")).toBeUndefined();
	});
});

describe("owner-owned rail glyphs", () => {
	it("keeps the editor rail and the user-message rail independent", () => {
		const editor = config({ components: { editor: { rail: "┃" } } });
		expect(editor.components.editor.rail).toBe("┃");
		expect(editor.components.userMessages.rail).toBeUndefined();
		expect(resolveEditorFrameRailGlyph(editor)).toBe("┃");
		expect(resolveMessageRailGlyph(editor, "framed")).toBe(DEFAULT_RAIL_GLYPH);

		const messages = config({ components: { userMessages: { rail: "▌" } } });
		expect(messages.components.userMessages.rail).toBe("▌");
		expect(messages.components.editor.rail).toBeUndefined();
		expect(resolveMessageRailGlyph(messages, "framed")).toBe("▌");
		expect(resolveEditorFrameRailGlyph(messages)).toBe(DEFAULT_RAIL_GLYPH);
	});

	it("keeps the shared icon rail as the historical fallback", () => {
		const shared = config({ icons: { mode: "nerd", rail: "!" } });
		expect(resolveEditorFrameRailGlyph(shared)).toBe("!");
		expect(resolveMessageRailGlyph(shared, "framed")).toBe("!");
		// Compact measures its rail, so a wider one keeps working there as well.
		const wide = config({ icons: { mode: "nerd", rail: "││" } });
		expect(resolveMessageRailGlyph(wide, "framed")).toBe("││");
		expect(resolveMessageRailGlyph(wide, "compact")).toBe("││");
	});

	it("falls back safely when the configured glyph is unusable", () => {
		const wide = config({ components: { editor: { rail: "界" } } });
		expect(resolveEditorFrameRailGlyph(wide)).toBe(DEFAULT_RAIL_GLYPH);
		const messages = config({ components: { userMessages: { rail: "🙂" } } });
		expect(resolveMessageRailGlyph(messages, "framed")).toBe(DEFAULT_RAIL_GLYPH);
	});

	it("uses the ASCII rail glyph in ASCII icon mode", () => {
		const ascii = mergeConfig(
			{ icons: { mode: "ascii" }, components: { editor: { asciiRail: "!" } } },
			{},
		);
		expect(resolveEditorFrameRailGlyph(ascii)).toBe("!");
		const plain = mergeConfig({ icons: { mode: "ascii" } }, {});
		expect(resolveEditorFrameRailGlyph(plain)).toBe(DEFAULT_ASCII_RAIL_GLYPH);
		expect(resolveMessageRailGlyph(plain, "framed")).toBe(DEFAULT_ASCII_RAIL_GLYPH);
	});

	it("keeps the Nerd and ASCII rail variants independent per icon mode", () => {
		const nerd = mergeConfig(
			{ icons: { mode: "nerd" }, components: { userMessages: { rail: "▌" } } },
			{},
		);
		expect(resolveMessageRailGlyph(nerd, "framed")).toBe("▌");

		// An explicit canonical rail keeps working when the icon mode is ASCII.
		const ascii = mergeConfig(
			{ icons: { mode: "ascii" }, components: { userMessages: { rail: "▌" } } },
			{},
		);
		expect(resolveMessageRailGlyph(ascii, "framed")).toBe("▌");

		const asciiOverride = mergeConfig(
			{
				icons: { mode: "ascii" },
				components: { userMessages: { rail: "▌", asciiRail: "!" } },
			},
			{},
		);
		expect(resolveMessageRailGlyph(asciiOverride, "framed")).toBe("!");
	});

	it("keeps the accent-rail style rail and lets the canonical editor rail win", () => {
		const styled = config();
		styled.components.editor.style = "accent-rail";
		expect(resolveEditorRailGlyph(styled, "accent-rail")).toBe(DEFAULT_ACCENT_RAIL_GLYPH);

		styled.components.editor.styles["accent-rail"].rail = "!";
		expect(resolveEditorRailGlyph(styled, "accent-rail")).toBe("!");

		styled.components.editor.rail = "┃";
		expect(resolveEditorRailGlyph(styled, "accent-rail")).toBe("┃");
	});
});

describe("rail icons per style", () => {
	const owners = (editor: object, userMessages: object = {}, icons: object = {}) =>
		mergeConfig({ icons: { mode: "nerd", ...icons }, components: { editor, userMessages } }, {});
	const editorIcons = (value: PolishedTuiConfig) =>
		(["opencode", "accent-rail", "double-rail"] as const).map((style) =>
			resolveEditorRailGlyph(value, style),
		);
	const messageIcons = (value: PolishedTuiConfig) =>
		(["framed", "compact"] as const).map((style) => resolveMessageRailGlyph(value, style));

	it("gives the compact styles the same rail and leaves the Outline its line", () => {
		expect(editorIcons(owners({}))).toEqual(["│", "▍", "▍"]);
		expect(messageIcons(owners({}))).toEqual(["│", "▍"]);
		// Hatched header is new, so it never followed the shared icon.
		expect(resolveMessageRailGlyph(owners({}, {}, { rail: "!" }), "hatched")).toBe("▍");
		expect(editorIcons(owners({}, {}, { mode: "ascii" }))).toEqual(["|", "|", "|"]);
	});

	it("lets one style's icon leave the others alone", () => {
		const value = owners(
			{ styles: { "accent-rail": { railGlyph: "▌" } } },
			{ styles: { compact: { railGlyph: "┃" } } },
		);
		expect(editorIcons(value)).toEqual(["│", "▌", "▍"]);
		expect(messageIcons(value)).toEqual(["│", "┃"]);
	});

	it("keeps icons saved by earlier versions, but not the old default they all stored", () => {
		expect(editorIcons(owners({ rail: "┃", asciiRail: "┃" }))).toEqual(["┃", "┃", "┃"]);
		expect(messageIcons(owners({}, { rail: "▌" }))).toEqual(["▌", "▌"]);
		expect(messageIcons(owners({}, {}, { rail: "!" }))).toEqual(["!", "!"]);
		const saved = (rail: string) => owners({ styles: { "accent-rail": { rail } } });
		expect(editorIcons(saved("▎"))[1]).toBe("▍");
		expect(editorIcons(saved("┃"))[1]).toBe("┃");
		const own = (style: object, mode = "nerd") =>
			owners({ styles: { "accent-rail": style } }, {}, { mode });
		expect(editorIcons(own({ rail: " " }))[1]).toBe(" ");
		expect(editorIcons(own({ asciiRail: "▎" }, "ascii"))[1]).toBe("▎");
		expect(chosenEditorRailGlyph(own({ rail: "┃" }), "accent-rail")).toBe("┃");
		expect(chosenEditorRailGlyph(own({ rail: "▎" }), "accent-rail")).toBeUndefined();
		// The old default is still there to choose.
		expect(editorIcons(owners({ styles: { "accent-rail": { railGlyph: "▎" } } }))[1]).toBe("▎");
	});

	it("saves and resets a style without touching the others or an older shared icon", () => {
		withFile({ icons: { mode: "nerd" }, components: { editor: { keep: 1 } } }, (path) => {
			const read = () => JSON.parse(fs.readFileSync(path, "utf8")).components.editor;
			let saved = saveEditorComponentPatch({ railGlyphs: { "double-rail": "┃" } }, path);
			expect(editorIcons(saved)).toEqual(["│", "▍", "┃"]);
			expect(read().keep).toBe(1);
			expect(read().styles["accent-rail"].railGlyph).toBeUndefined();
			saved = saveEditorComponentPatch({ railGlyphs: { "double-rail": null } }, path);
			expect(editorIcons(saved)).toEqual(["│", "▍", "▍"]);
			expect(read().styles["double-rail"]).toEqual({});
		});
		const old = { editor: { styles: { "accent-rail": { rail: "┃" } } } };
		withFile({ icons: { mode: "nerd" }, components: old }, (path) => {
			const saved = saveEditorComponentPatch({ railGlyphs: { "accent-rail": null } }, path);
			expect(editorIcons(saved)).toEqual(["│", "▍", "▍"]);
			expect(chosenEditorRailGlyph(saved, "accent-rail")).toBeUndefined();
		});
		withFile({ icons: { mode: "nerd" }, components: { userMessages: { rail: "▌" } } }, (path) => {
			let saved = saveUserMessagesComponentPatch({ railGlyphs: { compact: null } }, path);
			expect(messageIcons(saved)).toEqual(["▌", "▍"]);
			expect(chosenMessageRailGlyph(saved, "compact")).toBeUndefined();
			saved = saveUserMessagesComponentPatch({ colorSource: "theme" }, path);
			expect(messageIcons(saved)).toEqual(["▌", "▍"]);
			saved = saveUserMessagesComponentPatch({ railGlyphs: { compact: "│" } }, path);
			expect(messageIcons(saved)).toEqual(["▌", "│"]);
		});
	});

	it("colors Compact's rail apart from the accent of the other styles", () => {
		const render = (style: "compact" | "framed", colors: object) => {
			const value = owners({}, { style, colors });
			return renderUserMessageStyle({
				text: "Hi",
				width: 20,
				theme: theme(),
				config: value,
			}).join();
		};
		expect(render("compact", { rail: "fg:99" })).toContain("\x1b[38;5;99m▍");
		expect(render("compact", { accent: "fg:98" })).toContain("\x1b[38;5;98m▍");
		expect(render("framed", { accent: "fg:98", rail: "fg:99" })).toContain("\x1b[38;5;98m│");
		const key = (colors: object) =>
			userMessageStyleCacheKey(owners({}, { style: "compact", colors }));
		expect(key({ rail: "fg:99" })).not.toBe(key({}));
	});
});

describe("rail glyph rendering", () => {
	it("renders the configured editor rail in the Opencode frame", () => {
		const current = config({ components: { editor: { rail: "┃" } } });
		const rows = renderPolishedEditorFrame({
			width: 20,
			editorLines: ["draft"],
			uiTheme: theme(),
			config: current,
			modelMeta: {
				modelLabel: "model",
				providerLabel: "provider",
				sessionName: "session",
			},
		});
		const body = rows.map(plain).find((row) => row.includes("draft"));
		expect(body?.startsWith("┃ ")).toBe(true);
		expect(visibleWidth(body ?? "")).toBe(20);
	});

	it("renders the configured rail in previous user messages only", () => {
		const current = config({ components: { userMessages: { rail: "▌" } } });
		const rows = renderUserMessageStyle({ text: "Hello", width: 12, config: current }).map(plain);
		expect(rows).toEqual([
			"────────────",
			"▌           ",
			"▌ Hello     ",
			"▌           ",
			"────────────",
		]);

		const compact = config({ components: { userMessages: { rail: "▌" } } });
		compact.components.userMessages.style = "compact";
		expect(
			renderUserMessageStyle({ text: "Hello", width: 12, config: compact }).map(plain),
		).toEqual(["▌ Hello"]);
	});

	it("keeps the editor rail out of previous user messages", () => {
		const current = config({ components: { editor: { rail: "┃" } } });
		const rows = renderUserMessageStyle({ text: "Hello", width: 12, config: current }).map(plain);
		expect(rows[1]?.startsWith(`${DEFAULT_RAIL_GLYPH} `)).toBe(true);
		expect(rows.join("\n")).not.toContain("┃");
	});

	it("renders the canonical editor rail in the Accent Rail editor", () => {
		const current = config({ components: { editor: { rail: "┃" } } });
		current.components.editor.style = "accent-rail";
		const rows = renderAccentRailEditorFrame({
			width: 12,
			editorLines: ["draft"],
			uiTheme: theme(),
			config: current,
		}).map(plain);
		expect(rows).toEqual(["┃ draft     "]);
	});

	it("invalidates the user-message cache when the rail changes", () => {
		const current = config();
		const before = userMessageStyleCacheKey(current);
		current.components.userMessages.rail = "▌";
		expect(userMessageStyleCacheKey(current)).not.toBe(before);
		current.components.userMessages.rail = undefined;
		expect(userMessageStyleCacheKey(current)).toBe(before);
	});
});

describe("rail glyph persistence", () => {
	it("saves the editor rail without touching user messages", () => {
		withFile({ components: { userMessages: { rail: "▌" } } }, (path) => {
			const saved = saveEditorComponentPatch({ rail: "┃", asciiRail: "┃" }, path);
			expect(saved.components.editor.rail).toBe("┃");
			expect(saved.components.userMessages.rail).toBe("▌");
			const raw = JSON.parse(fs.readFileSync(path, "utf8"));
			expect(raw.components.editor.rail).toBe("┃");
			expect(raw.components.editor.asciiRail).toBe("┃");
			expect(raw.components.userMessages.rail).toBe("▌");
		});
	});

	it("saves the user-message rail without touching the editor", () => {
		withFile({ components: { editor: { rail: "┃" } } }, (path) => {
			const saved = saveUserMessagesComponentPatch({ rail: "▌", asciiRail: "▌" }, path);
			expect(saved.components.userMessages.rail).toBe("▌");
			expect(saved.components.editor.rail).toBe("┃");
			const raw = JSON.parse(fs.readFileSync(path, "utf8"));
			expect(raw.components.userMessages.rail).toBe("▌");
			expect(raw.components.editor.rail).toBe("┃");
		});
	});

	it("removes the rail override and resumes the inherited glyph", () => {
		withFile({ icons: { mode: "nerd" }, components: { editor: { rail: "┃" } } }, (path) => {
			const saved = saveEditorComponentPatch({ rail: null, asciiRail: null }, path);
			expect(saved.components.editor.rail).toBeUndefined();
			expect(resolveEditorFrameRailGlyph(saved)).toBe(DEFAULT_RAIL_GLYPH);
			const raw = JSON.parse(fs.readFileSync(path, "utf8"));
			expect(raw.components.editor.rail).toBeUndefined();
		});
	});

	it("keeps unrelated owners untouched when saving a rail", () => {
		withFile({ components: { footer: { style: "hidden" }, future: { keep: true } } }, (path) => {
			saveUserMessagesComponentPatch({ rail: "▌" }, path);
			const raw = JSON.parse(fs.readFileSync(path, "utf8"));
			expect(raw.components.footer).toEqual({ style: "hidden" });
			expect(raw.components.future).toEqual({ keep: true });
			expect(raw.components.editor).toBeUndefined();
		});
	});
});
