import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import {
	mergeConfig,
	USER_MESSAGE_STYLES,
	type UserMessageStyle,
} from "../extensions/zentui/config";
import { renderUserMessageStyle } from "../extensions/zentui/user-message-styles";

const fills: Record<string, string> = {
	userMessageBg: "\x1b[48;5;235m",
	selectedBg: "\x1b[48;5;238m",
};
const PANEL = fills.selectedBg ?? "";
/** The panel's color, a little lighter. */
const TAB = "\x1b[48;5;240m";
const theme = {
	fg: (_: string, text: string) => `\x1b[37m${text}\x1b[39m`,
	bg: (key: string, text: string) => `${fills[key]}${text}\x1b[49m`,
	getBgAnsi: (key: string) => fills[key],
	bold: (text: string) => `\x1b[1m${text}\x1b[22m`,
	italic: (text: string) => text,
	underline: (text: string) => text,
	strikethrough: (text: string) => text,
} as unknown as Theme;

const TEXT = "Please check **this** change and tell me what you think about it.";
type Extra = { time?: string; text?: string; colors?: object; styles?: object; theme?: Theme };

function draw(style: UserMessageStyle, width: number, extra: Extra = {}): string[] {
	const { colors = {}, styles = {} } = extra;
	const config = mergeConfig({
		icons: { mode: "nerd" },
		components: { userMessages: { style, colors, styles } },
	});
	return renderUserMessageStyle({
		text: extra.text ?? TEXT,
		width,
		theme: extra.theme ?? theme,
		config,
		time: extra.time,
	});
}
const plain = (rows: readonly string[]) =>
	rows.map((row) => stripVTControlCharacters(row).trimEnd());
const rows = (style: UserMessageStyle, width: number, extra: Extra = {}) =>
	plain(draw(style, width, { time: "14:32", ...extra }));

describe("Slab message", () => {
	it("draws one panel with half rows around the text and the time at the right", () => {
		expect(rows("slab", 40)).toEqual([
			"▄".repeat(40),
			"  Please check this change and   14:32",
			"  tell me what you think about",
			"  it.",
			"▀".repeat(40),
		]);
		for (const row of draw("slab", 40).slice(1, -1)) {
			expect(row.startsWith(PANEL)).toBe(true);
			expect(visibleWidth(row)).toBe(40);
		}
	});

	it("has whole empty rows around the text with padding", () => {
		const padded = draw("slab", 40, { time: "14:32", styles: { slab: { padded: true } } });
		expect(plain(padded)).toEqual([
			"",
			"  Please check this change and   14:32",
			"  tell me what you think about",
			"  it.",
			"",
		]);
		for (const row of padded) {
			expect(row.startsWith(PANEL)).toBe(true);
			expect(visibleWidth(row)).toBe(40);
		}
	});

	it("keeps empty rows instead of bars when the theme has no message background", () => {
		const bare = { ...theme, getBgAnsi: () => "\x1b[49m" } as unknown as Theme;
		expect(rows("slab", 40, { theme: bare }).at(0)).toBe("");
		expect(rows("slab", 40, { theme: bare }).at(-1)).toBe("");
	});
});

describe("OpenCode message", () => {
	it("stays on the message background, unlike the other panels", () => {
		for (const row of draw("opencode-filled", 40)) {
			expect(row).toContain(fills.userMessageBg);
			expect(row).not.toContain(PANEL);
		}
	});
});

describe("Folder message", () => {
	it("puts the name and the time on tabs above the panel", () => {
		expect(rows("folder", 40)).toEqual([
			" You  14:32",
			" Please check this change and tell me",
			" what you think about it.",
			"▀".repeat(40),
		]);
		const [tabs = "", first = ""] = draw("folder", 40, {
			time: "14:32",
			colors: { accent: "fg:99" },
		});
		expect(tabs).toMatch(/^\x1b\[7m\x1b\[38;5;99m/);
		expect(tabs.split("\x1b[27m")[1]?.startsWith(TAB)).toBe(true);
		expect(visibleWidth(tabs)).toBe(12);
		expect(first.startsWith(PANEL)).toBe(true);
	});

	it("has no time tab without a time or room for it", () => {
		expect(rows("folder", 40, { time: undefined })[0]).toBe(" You");
		expect(rows("folder", 11)[0]).toBe(" You");
		expect(rows("folder", 12)[0]).toBe(" You  14:32");
	});
});

describe("Hatched header message", () => {
	it("ends the strip in the time and runs one empty rail row down to the text", () => {
		expect(rows("hatched", 40)).toEqual([
			`▍  USER  ${"╱".repeat(25)} 14:32`,
			"▍",
			"▍ Please check this change and tell me",
			"▍ what you think about it.",
		]);
		expect(rows("hatched", 40, { time: undefined })[0]).toBe(`▍  USER  ${"╱".repeat(31)}`);
		expect(draw("hatched", 40)[0]).toContain(PANEL);
	});

	it("drops the time, then the header, when they do not fit", () => {
		expect(rows("hatched", 17)[0]).toBe(`▍  USER  ${"╱".repeat(8)}`);
		expect(rows("hatched", 18)[0]).toBe("▍  USER  ╱╱╱ 14:32");
		expect(rows("hatched", 11, { text: "ab" })).toEqual(["▍ ab"]);
	});

	it("has its own rail icon and the rail color", () => {
		const output = draw("hatched", 40, {
			styles: { hatched: { railGlyph: "┃" } },
			colors: { rail: "fg:99", border: "fg:98", accent: "fg:97" },
		});
		for (const row of output) expect(row).toContain("\x1b[38;5;99m┃");
		expect(output[0]).toContain("\x1b[38;5;98m╱");
		expect(output[0]).toContain("\x1b[38;5;97m");
	});
});

describe("Messenger message", () => {
	it("hugs a short message at the right, directly below the name and time", () => {
		expect(rows("messenger", 40, { text: "fix it" })).toEqual([
			"─".repeat(40),
			`${" ".repeat(27)}You  ·  14:32`,
			`${" ".repeat(33)}fix it`,
		]);
		const bubble = draw("messenger", 40, { text: "fix it" }).at(-1) ?? "";
		expect(bubble.startsWith(`${" ".repeat(32)}${PANEL}`)).toBe(true);
		expect(visibleWidth(bubble)).toBe(40);
	});

	it("starts the name above the text of a wider bubble and limits the bubble", () => {
		const long = "word ".repeat(60).trim();
		for (const [width, limit] of [
			[60, 46],
			[200, 88],
		] as const) {
			const [, title = "", ...bubble] = rows("messenger", width, { text: long });
			const column = title.indexOf("You");
			expect(bubble.every((row) => row.search(/\S/) === column)).toBe(true);
			const filled = draw("messenger", width, { text: long }).at(-1) ?? "";
			const used = width - filled.indexOf(PANEL);
			expect(used).toBeLessThanOrEqual(limit);
			expect(used).toBeGreaterThan(limit - 6);
		}
	});

	it("keeps the name alone where the time does not fit", () => {
		expect(rows("messenger", 12)[1]?.trim()).toBe("You");
		expect(rows("messenger", 13)[1]).toBe("You  ·  14:32");
	});
});

describe("time on every message style", () => {
	it("stands in the top line of the line styles", () => {
		const line = `${"─".repeat(32)} 14:32 ─`;
		expect(rows("framed", 40)[0]).toBe(line);
		expect(rows("framed-copy-friendly", 40)[0]).toBe(line);
		expect(rows("labeled", 40)[0]).toBe(`─ User Prompt ${"─".repeat(18)} 14:32 ─`);
		expect(rows("framed", 11)[0]).toBe("─── 14:32 ─");
		expect(rows("framed", 10)[0]).toBe("─".repeat(10));
		expect(rows("labeled", 20)[0]).toBe(`─ User Prompt ${"─".repeat(6)}`);
		expect(rows("labeled", 19)[0]).toBe(`─ User Prompt ${"─".repeat(5)}`);
	});

	it.each(["opencode-filled", "slab", "compact"] as const)(
		"keeps its own weight in %s when bold or italic text wraps beside it",
		(style) => {
			const slanted = {
				...theme,
				italic: (text: string) => `\x1b[3m${text}\x1b[23m`,
			} as unknown as Theme;
			const long = "This whole request is long and it wraps over two rows";
			for (const text of [`**${long}**`, `*${long}*`, `# ${long}`]) {
				const first = draw(style, 40, { text, time: "14:32", theme: slanted }).find((row) =>
					row.includes("14:32"),
				);
				const before = first?.split("14:32")[0] ?? "";
				expect(before).toMatch(/\x1b\[[13]m/);
				expect(before.slice(before.lastIndexOf("\x1b[22;23m"))).not.toMatch(/\x1b\[[13]m/);
				expect(before).toContain("\x1b[22;23m");
			}
		},
	);

	it("stands at the end of the first Compact row", () => {
		expect(rows("compact", 40)).toEqual([
			"▍ Please check this change and     14:32",
			"▍ tell me what you think about",
			"▍ it.",
		]);
	});

	it.each(USER_MESSAGE_STYLES)("shows it once in %s and never runs over the width", (style) => {
		expect(rows(style, 60).join("\n").match(/14:32/g)).toHaveLength(1);
		expect(rows(style, 60, { time: undefined }).join("\n")).not.toMatch(/\d\d:\d\d/);
		for (const text of [TEXT, "", "界🙂界", "```\ncode\n```", "# Head\n\n- one\n- two"])
			for (let width = 1; width <= 100; width += 1)
				for (const row of draw(style, width, { text, time: "14:32" }))
					expect(visibleWidth(row)).toBeLessThanOrEqual(width);
	});
});
