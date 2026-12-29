import { stripVTControlCharacters } from "node:util";
import { initTheme, type Theme, UserMessageComponent } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeConfig } from "../extensions/zentui/config";
import { installUserMessageStyle, noteLiveUserMessage } from "../extensions/zentui/user-message";
import { renderUserMessageStyle } from "../extensions/zentui/user-message-styles";

initTheme("dark", false);
const FILL = "\x1b[48;5;235m";
const theme = {
	fg: (_: string, text: string) => `\x1b[37m${text}\x1b[39m`,
	bg: (_: string, text: string) => `${FILL}${text}\x1b[49m`,
	getBgAnsi: () => FILL,
	bold: (text: string) => `\x1b[1m${text}\x1b[0m`,
	italic: (text: string) => text,
	underline: (text: string) => text,
	strikethrough: (text: string) => text,
} as unknown as Theme;

function config(own: Record<string, unknown> = {}) {
	return mergeConfig({
		components: {
			userMessages: { style: "opencode-filled", styles: { "opencode-filled": own } },
		},
	});
}
const plain = (rows: readonly string[]) => rows.map((row) => stripVTControlCharacters(row));
const TEXT = "Please check **this** change and tell me what you think about it.";

function message(own: Record<string, unknown>, width: number, time?: string, text = TEXT) {
	const rows = renderUserMessageStyle({ text, width, theme, config: config(own), time });
	for (const row of rows) expect(visibleWidth(row)).toBeLessThanOrEqual(width);
	return rows;
}

describe("filled OpenCode message", () => {
	it("puts the time at the end of the first line and keeps the text clear of it", () => {
		expect(plain(message({}, 40, "14:32"))).toEqual([
			`┃${" ".repeat(39)}`,
			"┃  Please check this change and  14:32  ",
			`┃  tell me what you think about${" ".repeat(9)}`,
			`┃  it.${" ".repeat(34)}`,
			`┃${" ".repeat(39)}`,
		]);
		expect(plain(message({ rail: "solid" }, 40))[0]?.[0]).toBe("▐");
	});

	it("moves the time out of the copied text when copy-friendly", () => {
		const rows = plain(message({ copyFriendly: true }, 40, "14:32"));
		expect(rows[0]).toBe(`${" ".repeat(33)}14:32  `);
		expect(rows.slice(1).join("")).not.toContain("14:32");
		expect(rows[1]).toMatch(/^ {2}Please/);
		expect(rows.join("")).not.toContain("┃");
	});

	it("fills everything beside the rail, also after bold text", () => {
		const [, first = ""] = message({}, 40);
		expect(stripVTControlCharacters(first.split(FILL)[0] ?? "")).toBe("┃");
		expect(first).toContain(`\x1b[0m${FILL}`);
	});

	it("drops the time, then the panel, before the text gets no room", () => {
		expect(plain(message({}, 20, "14:32")).join("")).not.toContain("14:32");
		expect(plain(message({}, 6, "14:32", "ab"))).toEqual([expect.stringMatching(/^ab/)]);
		for (let width = 1; width < 30; width += 1) message({}, width, "14:32");
	});
});

describe("message time", () => {
	afterEach(() => vi.useRealTimers());

	function render(create: () => UserMessageComponent, prepare?: (value: object) => void) {
		const cleanup = installUserMessageStyle(
			() => theme,
			() => config(),
		);
		try {
			const component = create();
			prepare?.(component);
			const show = () => plain(component.render(60)).join("\n");
			return { first: show(), again: () => show(), cleanup };
		} catch (error) {
			cleanup();
			throw error;
		}
	}
	const stamped = (stamp?: string) => () =>
		new UserMessageComponent("Hello there", undefined, 1, [], undefined, stamp);

	it("uses the time Pi restores with a message", () => {
		const at = new Date(2026, 4, 3, 9, 5);
		const { first, cleanup } = render(stamped(at.toISOString()));
		cleanup();
		expect(first).toContain("09:05");
	});

	it("keeps the time a live message first appeared", () => {
		vi.useFakeTimers({ now: new Date(2026, 4, 3, 14, 32) });
		noteLiveUserMessage({ role: "user" });
		const { first, again, cleanup } = render(stamped());
		vi.setSystemTime(new Date(2026, 4, 3, 15, 10));
		const later = again();
		cleanup();
		expect(first).toContain("14:32");
		expect(later).toBe(first);
	});

	it("shows no time on a live message drawn only once styling was turned on", () => {
		vi.useFakeTimers({ now: new Date(2026, 4, 3, 14, 32) });
		noteLiveUserMessage({ role: "user" });
		const component = stamped()();
		vi.setSystemTime(new Date(2026, 4, 3, 16, 10));
		noteLiveUserMessage({ role: "assistant" });
		const { first, again, cleanup } = render(() => component);
		noteLiveUserMessage({ role: "user" });
		const later = again();
		cleanup();
		expect(first).toContain("Hello there");
		expect(first).not.toMatch(/\d\d:\d\d/);
		expect(later).toBe(first);
	});

	it("shows no time when the host keeps none or it is unreadable", () => {
		for (const prepare of [
			(value: object) => Reflect.deleteProperty(value, "timestamp"),
			(value: object) => Reflect.set(value, "timestamp", "soon"),
		]) {
			const { first, cleanup } = render(stamped(), prepare);
			cleanup();
			expect(first).toContain("Hello there");
			expect(first).not.toMatch(/\d\d:\d\d/);
		}
	});
});
