import type { Theme } from "@earendil-works/pi-coding-agent";
import { bashModeLabel } from "./format.ts";
import { isSafeSgrStylePrefix, safeThemeFg } from "./style.ts";

/**
 * Colors the Markdown of a draft while it is typed. It only ever adds styles to characters that are
 * already there, so wrapping, the cursor and what is sent stay the editor's own.
 */

/** A longer draft, or line, stays plain; reading it on every key press would be felt. */
const MAX_DRAFT = 50_000;
const MAX_LINE = 2_000;

/** Theme colors, those Markdown has in messages. The first is text without one of its own. */
const COLORS = [
	undefined,
	"dim",
	"mdHeading",
	"mdCode",
	"mdCodeBlock",
	"mdListBullet",
	"mdQuoteBorder",
	"mdQuote",
	"accent",
] as const;
type DraftColor = NonNullable<(typeof COLORS)[number]>;
const code = (color: DraftColor) => COLORS.indexOf(color);
const COLOR_BITS = 0x0f;
const BOLD = 0x10;
const ITALIC = 0x20;

/** The spans between two runs of equally many backticks, both runs included. */
function codeSpans(line: string): Array<{ from: number; to: number; ticks: number }> {
	const runs = [...line.matchAll(/(?<!\\)(\\*)(`+)/g)].map(
		({ index, 1: slashes = "", 2: run = "" }) => ({
			at: index + slashes.length,
			ticks: run.length,
			// A backslash is an ordinary character inside code, so such a run can still end a span.
			escaped: slashes.length % 2 === 1,
		}),
	);
	const unclosed = new Set<number>();
	const spans = [];
	for (let index = 0; index < runs.length; index += 1) {
		const open = runs[index];
		if (!open || open.escaped || unclosed.has(open.ticks)) continue;
		let end = index + 1;
		while (end < runs.length && runs[end]?.ticks !== open.ticks) end += 1;
		const close = runs[end];
		if (!close) unclosed.add(open.ticks);
		else {
			spans.push({ from: open.at, to: close.at + close.ticks, ticks: open.ticks });
			index = end;
		}
	}
	return spans;
}

const EMPHASIS = [
	{ pattern: /\*\*(?=\S)(?:[^*]|\*(?!\*))+?(?<=\S)\*\*/g, marker: 2, flag: BOLD },
	{
		pattern: /(?<![\p{L}\p{N}\p{M}_])__(?=\S)(?:[^_]|_(?!_))+?(?<=\S)__(?![\p{L}\p{N}\p{M}_])/gu,
		marker: 2,
		flag: BOLD,
	},
	{
		// Unlike `_`, it also counts between letters, which languages without spaces need.
		pattern: /(?<![\w*])\*(?=[^\s*])[^*]*(?<=\S)\*(?![\w*])/g,
		marker: 1,
		flag: ITALIC,
	},
	{
		pattern: /(?<![\p{L}\p{N}\p{M}_])_(?=[^\s_])[^_]*(?<=\S)_(?![\p{L}\p{N}\p{M}_])/gu,
		marker: 1,
		flag: ITALIC,
	},
];

const FULL_WIDTH_BRACKETS: Record<string, string | undefined> = {
	"（": "）",
	"【": "】",
	"《": "》",
	"「": "」",
	"『": "』",
};

/** Where a `@file` ends; the punctuation of the sentence around it stays out. */
function mentionEnd(text: string): number {
	if (text.startsWith('@"')) return text.length;
	let end = text.length;
	// Text goes on right after a full-width bracket, so one without a partner ends the name.
	const open = new Map<string, number>();
	for (let at = 0; at < end; at += 1) {
		const character = text[at] ?? "";
		const close = FULL_WIDTH_BRACKETS[character];
		if (close) open.set(close, (open.get(close) ?? 0) + 1);
		else if (/[）】》」』]/.test(character)) {
			const left = open.get(character) ?? 0;
			if (left === 0) end = at;
			else open.set(character, left - 1);
		}
	}
	const name = text.slice(0, end);
	let extra = name.split(")").length - name.split("(").length;
	for (; end > 0; end -= 1) {
		const character = text[end - 1] ?? "";
		if (character === ")" && extra > 0) extra -= 1;
		else if (!/[.,:;!?]/.test(character)) break;
	}
	return end;
}

function styleLine(line: string, start: number, styles: Uint8Array): void {
	const paint = (from: number, to: number, color: DraftColor) => {
		for (let at = start + from; at < start + to; at += 1)
			styles[at] = ((styles[at] ?? 0) & ~COLOR_BITS) | code(color);
	};
	const flag = (from: number, to: number, bit: number) => {
		for (let at = start + from; at < start + to; at += 1) styles[at] = (styles[at] ?? 0) | bit;
	};
	// Characters that are taken no longer count as Markdown of another kind.
	let rest = line;
	const take = (from: number, to: number) => {
		rest = `${rest.slice(0, from)}${"\0".repeat(to - from)}${rest.slice(to)}`;
	};

	if (/^ {0,3}#{1,6}(?=\s)/.test(line)) {
		paint(0, line.length, "mdHeading");
		flag(0, line.length, BOLD);
	}
	const quote = /^\s*(?:>\s?)+/.exec(line)?.[0].length ?? 0;
	if (quote > 0) {
		paint(0, quote, "mdQuoteBorder");
		paint(quote, line.length, "mdQuote");
	}
	const bullet = /^\s*(?:[-*+]|\d{1,9}[.)])(?=\s)/.exec(line.slice(quote))?.[0].length ?? 0;
	if (bullet > 0) {
		paint(quote, quote + bullet, "mdListBullet");
		take(quote, quote + bullet);
	}
	for (const { from, to, ticks } of codeSpans(line)) {
		paint(from, from + ticks, "dim");
		paint(from + ticks, to - ticks, "mdCode");
		paint(to - ticks, to, "dim");
		take(from, to);
	}
	for (const mention of rest.matchAll(/(?<!\S)@(?:"[^"]+"|[^\s"`*\0，。、；：！？]+)/g)) {
		const length = mentionEnd(mention[0]);
		if (length < 2) continue;
		const to = mention.index + length;
		paint(mention.index, to, "accent");
		take(mention.index, to);
	}
	// Escaped characters are text, and an address may hold any of them.
	for (const text of rest.matchAll(/\\[\\*_`]|\bhttps?:\/\/[^\s*]+/g))
		take(text.index, text.index + text[0].length);
	for (const { pattern, marker, flag: bit } of EMPHASIS) {
		const markers: number[] = [];
		for (const match of rest.matchAll(pattern)) {
			const to = match.index + match[0].length;
			flag(match.index + marker, to - marker, bit);
			markers.push(match.index, to - marker);
		}
		for (const at of markers) {
			paint(at, at + marker, "dim");
			take(at, at + marker);
		}
	}
}

/** One style per UTF-16 unit of the draft; 0 is plain text. */
function draftStyles(text: string): Uint8Array | undefined {
	if (text.length > MAX_DRAFT || bashModeLabel(text) !== "") return undefined;
	const styles = new Uint8Array(text.length);
	let start = 0;
	let fence = "";
	for (const line of text.split("\n")) {
		const ticks = /^\s*(`{3,}|~{3,})/.exec(line)?.[1] ?? "";
		const closes = fence !== "" && ticks.startsWith(fence) && line.trim() === ticks;
		if (
			closes ||
			(fence === "" && ticks !== "" && !line.trim().slice(ticks.length).includes("`"))
		) {
			styles.fill(code("dim"), start, start + line.length);
			fence = closes ? "" : ticks;
		} else if (fence !== "") styles.fill(code("mdCodeBlock"), start, start + line.length);
		else if (line.length <= MAX_LINE) styleLine(line, start, styles);
		start += line.length + 1;
	}
	return styles.some((style) => style !== 0) ? styles : undefined;
}

export type DraftRange = {
	from: number;
	to: number;
	color?: DraftColor;
	bold: boolean;
	italic: boolean;
};

/** The styled parts of a draft in order. */
export function draftRanges(text: string): DraftRange[] {
	const styles = draftStyles(text);
	const ranges: DraftRange[] = [];
	if (!styles) return ranges;
	for (let from = 0; from < styles.length;) {
		const style = styles[from] ?? 0;
		let to = from + 1;
		while (to < styles.length && styles[to] === style) to += 1;
		if (style !== 0)
			ranges.push({
				from,
				to,
				color: COLORS[style & COLOR_BITS],
				bold: (style & BOLD) !== 0,
				italic: (style & ITALIC) !== 0,
			});
		from = to;
	}
	return ranges;
}

/** The host's work for a key press grows with the pieces, and more than this would be felt. */
const MAX_PIECES = 2_000;
/** It grows with the length of the draft as well, so a long one gets fewer. */
const MAX_WORK = 12_000_000;

/**
 * The same for a host that colors ranges itself and lets the range that starts first win. Small
 * pieces keep the looks of others inside a long range: a pasted file in a heading, or a word whose
 * letters each have their own color in a bold sentence. A draft with too many of them gets larger
 * ones, and stays plain when even its ranges are too many.
 */
export function draftPieces(text: string): DraftRange[] {
	const ranges = draftRanges(text);
	const limit = Math.min(MAX_PIECES, Math.floor(MAX_WORK / text.length));
	const split = (piece: (range: DraftRange) => RegExp) => {
		const pieces: DraftRange[] = [];
		for (const range of ranges)
			for (const match of text.slice(range.from, range.to).matchAll(piece(range))) {
				if (pieces.length >= limit) return undefined;
				const from = range.from + match.index;
				pieces.push({ ...range, from, to: from + match[0].length });
			}
		return pieces;
	};
	const prose = ({ color, bold, italic }: DraftRange) =>
		bold || italic || color === "mdHeading" || color === "mdQuote";
	const word = /[\p{L}\p{N}\p{M}_]+|[!-/:-@[-^`{-~]+|\S/gu;
	return (
		split((range) => (prose(range) ? /\S/gu : word)) ??
		split(() => word) ??
		(ranges.length <= limit ? ranges : [])
	);
}

/** What the editor drew: escape sequences, and the text between them. */
const SEQUENCE =
	/\x1b\[[0-?]*[ -/]*[@-~]|\x1b[\]_PX^][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[ -/]*[0-~]|\x1b/g;
const SPACE = /\s/;
/** Pi marks the cell of its cursor, and the place in front of it while the editor has the focus. */
const CURSOR_CELL = "\x1b_pi:fc\x07";
const CURSOR_CELL_END = "\x1b_pi:/fc\x07";
const CURSOR = /\x1b_pi:f?c\x07|\x1b\[7m/;
/** Characters that belong to the one before them. */
const JOINED = /[\p{M}\p{Emoji_Modifier}\u200d]/u;
/** What a zero-width joiner before it makes part of the same character; half a flag is not. */
const EMOJI = /\p{Extended_Pictographic}/u;

function visibleCharacters(text: string): string {
	return text.replace(SEQUENCE, "").replace(/\s+/g, "");
}

/** Keeps track of the look the editor itself gives its text. A background is no reason to stay plain. */
function followLook(sequence: string, active: Set<number>): void {
	if (sequence === CURSOR_CELL) active.add(7);
	else if (sequence === CURSOR_CELL_END) active.delete(7);
	const parameters = /^\x1b\[([0-9;:]*)m$/.exec(sequence)?.[1];
	if (parameters === undefined) return;
	const codes = parameters.split(";");
	for (let index = 0; index < codes.length; index += 1) {
		// `38:2::255:0:0` is one color, while `38;2;255;0;0` goes on in the next parameters.
		const [value = 0, detail] = (codes[index] ?? "").split(":").map(Number);
		if (value === 0) active.clear();
		else if (value === 39) active.delete(38);
		else if (value === 22) {
			active.delete(1);
			active.delete(2);
		} else if (value >= 23 && value <= 29) active.delete(value - 20);
		else {
			if ((value >= 30 && value <= 38) || (value >= 90 && value <= 97)) active.add(38);
			else if (value < 10) active.add(value);
			if ((value === 38 || value === 48) && detail === undefined)
				index += codes[index + 1] === "2" ? 4 : 2;
		}
	}
}

/** The draft without its white space, because rows break and pad there, and a style per character. */
type Draft = { text: string; characters: string; styles?: Uint8Array };
let last: Draft | undefined;

function readDraft(text: string): Draft {
	if (last?.text === text) return last;
	const styles = draftStyles(text);
	if (!styles) return (last = { text, characters: "" });
	const kept = new Uint8Array(text.length);
	let count = 0;
	for (let index = 0; index < text.length; index += 1)
		if (!SPACE.test(text[index] ?? "")) kept[count++] = styles[index] ?? 0;
	return (last = { text, characters: text.replace(/\s+/g, ""), styles: kept.slice(0, count) });
}

/** An editor whose rows are painted. */
export type DraftSource = {
	getText?: () => string;
	getLines?: () => string[];
	getCursor?: () => { line: number; col: number };
};

/** How much of the draft stands before the cursor, which the rows show as well. */
function charactersBeforeCursor(source: DraftSource): number | undefined {
	const cursor = source.getCursor?.();
	const lines = source.getLines?.();
	if (!cursor || !lines) return undefined;
	const before = [...lines.slice(0, cursor.line), (lines[cursor.line] ?? "").slice(0, cursor.col)];
	return visibleCharacters(before.join("")).length;
}

/** Where in the draft the rows begin; a long one is scrolled. */
function firstCharacter(
	rows: readonly string[],
	shown: string,
	draft: Draft,
	source: DraftSource,
): number | undefined {
	const starts = (at: number) => at >= 0 && draft.characters.startsWith(shown, at);
	const all = rows.join("");
	const cursor = CURSOR.exec(all);
	if (cursor) {
		const before = charactersBeforeCursor(source);
		const at = (before ?? -1) - visibleCharacters(all.slice(0, cursor.index)).length;
		if (before !== undefined && starts(at)) return at;
	}
	return starts(0) ? 0 : undefined;
}

/**
 * The editor's rows with the draft's styles. They come back as they were when they show anything
 * else than the draft, such as a placeholder.
 */
export function paintDraft(
	rows: readonly string[],
	source: DraftSource,
	theme: Theme,
): readonly string[] {
	const text = source.getText?.();
	if (!text) return rows;
	const draft = readDraft(text);
	const { styles } = draft;
	if (!styles) return rows;
	const shown = visibleCharacters(rows.join(""));
	let position = shown ? firstCharacter(rows, shown, draft, source) : undefined;
	if (position === undefined) return rows;

	const opening = new Map<number, string>();
	const open = (style: number) => {
		let sequence = opening.get(style);
		if (sequence === undefined) {
			const color = COLORS[style & COLOR_BITS];
			const prefix = color ? (safeThemeFg(theme, color, "x").split("x")[0] ?? "") : "";
			sequence = `${isSafeSgrStylePrefix(prefix) ? prefix : ""}${style & BOLD ? "\x1b[1m" : ""}${style & ITALIC ? "\x1b[3m" : ""}`;
			opening.set(style, sequence);
		}
		return sequence;
	};
	const close = (style: number) =>
		`${style & COLOR_BITS ? "\x1b[39m" : ""}${style & BOLD ? "\x1b[22m" : ""}${style & ITALIC ? "\x1b[23m" : ""}`;

	return rows.map((row) => {
		const active = new Set<number>();
		let output = "";
		let current = 0;
		const change = (style: number) => {
			if (style === current) return;
			output += `${close(current)}${open(style)}`;
			current = style;
		};
		const write = (part: string) => {
			let previous = "";
			for (const character of part) {
				if (SPACE.test(character)) {
					output += character;
					previous = character;
					continue;
				}
				// A sequence in the middle of a visible character could tear it apart.
				const joined =
					character > "\x7f" &&
					(JOINED.test(character) || (previous === "\u200d" && EMOJI.test(character)));
				if (!joined) change(active.size > 0 ? 0 : (styles[position ?? 0] ?? 0));
				previous = character;
				position = (position ?? 0) + character.length;
				output += character;
			}
		};
		let at = 0;
		for (const sequence of row.matchAll(SEQUENCE)) {
			write(row.slice(at, sequence.index));
			change(0);
			output += sequence[0];
			followLook(sequence[0], active);
			at = sequence.index + sequence[0].length;
		}
		write(row.slice(at));
		change(0);
		return output;
	});
}
