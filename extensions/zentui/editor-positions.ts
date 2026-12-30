import { stripVTControlCharacters } from "node:util";
import type { EditorMetadataZones } from "./editor-metadata-format.ts";
import type { ReadonlyFormatToken } from "./footer-format.ts";
import { visibleWidth } from "./text-width.ts";

export type EditorRowTokens = {
	left: readonly ReadonlyFormatToken[];
	middle: readonly ReadonlyFormatToken[];
	right: readonly ReadonlyFormatToken[];
};

/** What survives longest when a row runs out of space. Unlisted variables are the first to go. */
const PRIORITY: Record<string, number> = {
	model: 9,
	model_id: 9,
	model_name: 9,
	context: 8,
	context_percent: 8,
	thinking: 7,
	cost: 6,
	git_branch: 5,
	git_status: 4,
	provider: 3,
	cwd: 2,
};
const STRUCTURAL = new Set(["sep", "separator", "join_sep"]);

/** Only spacing and dividers; a word, bracket or icon belongs to the variable beside it. */
const isSeparator = (token: ReadonlyFormatToken | undefined) =>
	(token?.kind === "text" && /^[\s·•|│/\\–—,;:-]+$|^\s+[>→←»›]\s+$/u.test(token.value)) ||
	(token?.kind === "var" && STRUCTURAL.has(token.name));

/** Remove variables together with the separator that led to them, and groups left without any. */
export function omitVariables(
	tokens: readonly ReadonlyFormatToken[],
	omitted: ReadonlySet<string>,
): readonly ReadonlyFormatToken[] {
	if (omitted.size === 0) return tokens;
	return trimEdge(trimEdge(omitTokens(tokens, omitted), 0), -1);
}

/** Drop separators at one end of a position, also when a group brought them. */
function trimEdge(
	tokens: readonly ReadonlyFormatToken[],
	edge: 0 | -1,
): readonly ReadonlyFormatToken[] {
	const token = tokens.at(edge);
	const rest = edge === 0 ? tokens.slice(1) : tokens.slice(0, -1);
	if (isSeparator(token)) return trimEdge(rest, edge);
	if (token?.kind !== "group") return tokens;
	const group = { ...token, tokens: trimEdge(token.tokens, edge) };
	return edge === 0 ? [group, ...rest] : [...rest, group];
}

function endsInSeparator(token: ReadonlyFormatToken | undefined): boolean {
	return token?.kind === "group" ? endsInSeparator(token.tokens.at(-1)) : isSeparator(token);
}

const CLOSERS: Record<string, string> = { "[": "]", "{": "}", "<": ">", "«": "»" };

/** The text between two values: what ends the first, what divides them, what introduces the next. */
type Gap = { suffix: string; separator: ReadonlyFormatToken[]; label: string };

function splitGap(tokens: readonly ReadonlyFormatToken[], opener: string | undefined): Gap {
	const text = tokens[0]?.kind === "text" && tokens.length === 1 ? tokens[0].value : undefined;
	if (text === undefined) {
		// `$join_sep` divides by itself; words around it still belong to their neighbours.
		const at = tokens.findIndex(isSeparator);
		const words = (part: readonly ReadonlyFormatToken[]) =>
			part.map((token) => (token.kind === "text" ? token.value : "")).join("");
		return at < 0
			? { suffix: "", separator: [], label: words(tokens) }
			: {
					suffix: words(tokens.slice(0, at)),
					separator: tokens.slice(at, at + 1),
					label: words(tokens.slice(at + 1)),
				};
	}
	const closer = opener ? text.indexOf(opener) : -1;
	const closed = text.slice(0, closer + 1);
	const rest = text.slice(closer + 1);
	const split = (divider: RegExpExecArray | RegExpMatchArray | null | undefined): Gap => {
		const start = divider?.index ?? 0;
		const value = divider?.[0] ?? "";
		return {
			suffix: closed + rest.slice(0, start),
			separator: value ? [{ kind: "text", value }] : [],
			label: rest.slice(start + value.length),
		};
	};
	if (isSeparator({ kind: "text", value: rest })) return split(/^.*$/s.exec(rest));
	const dividers = [...rest.matchAll(/\s*[·•|│]\s*|\s[-–—/\\>→←»›]\s+|[,;]\s+/gu)];
	const divider = dividers.at(-1);
	if (divider) return split(divider);
	// `$input_tokens↑ $output_tokens↓`: what touches a value and ends in a blank is its unit.
	const unit = /^\S+(?=\s)/.exec(rest)?.[0] ?? "";
	const blank = /^\s*/.exec(rest.slice(unit.length))?.[0] ?? "";
	return {
		suffix: closed + unit,
		separator: blank ? [{ kind: "text", value: blank }] : [],
		label: rest.slice(unit.length + blank.length),
	};
}

/** Before the first value there is nothing a word could end, so all of it introduces that value. */
function leadingGap(tokens: readonly ReadonlyFormatToken[]): Gap {
	const gap = splitGap(tokens, undefined);
	if (!gap.suffix) return gap;
	const label = tokens.map((token) => (token.kind === "text" ? token.value : "")).join("");
	return { suffix: "", separator: [], label };
}

const text = (value: string): ReadonlyFormatToken[] => (value ? [{ kind: "text", value }] : []);
const opener = (label: string) => CLOSERS[label.trimEnd().at(-1) ?? ""];

/** The variables and groups of a position, and what is written before, between and after them. */
function splitValues(tokens: readonly ReadonlyFormatToken[]) {
	const values: ReadonlyFormatToken[] = [];
	const gaps: ReadonlyFormatToken[][] = [[]];
	for (const token of tokens) {
		if (token.kind === "group" || (token.kind === "var" && !STRUCTURAL.has(token.name))) {
			values.push(token);
			gaps.push([]);
		} else gaps.at(-1)?.push(token);
	}
	return { values, gaps };
}

function omitTokens(
	tokens: readonly ReadonlyFormatToken[],
	omitted: ReadonlySet<string>,
): readonly ReadonlyFormatToken[] {
	const { values, gaps } = splitValues(tokens);
	if (values.length === 0) return tokens;
	const kept: ReadonlyFormatToken[] = [];
	let gap = leadingGap(gaps[0] ?? []);
	// A group's own leading separator must survive the loss of its first value.
	let pending = gap.separator;
	let dropped = false;
	values.forEach((token, index) => {
		const { separator, label } = gap;
		const last = index === values.length - 1;
		gap = splitGap(gaps[index + 1] ?? [], opener(label));
		// Nothing follows the last value, so all remaining text belongs to it.
		const suffix = last ? (gaps[index + 1] ?? []) : text(gap.suffix);
		let value: ReadonlyFormatToken | undefined = token;
		if (token.kind === "var" && omitted.has(token.name)) value = undefined;
		if (token.kind === "group" && contentVariables(token.tokens).length > 0) {
			const inner = omitTokens(token.tokens, omitted);
			value = contentVariables(inner).length > 0 ? { ...token, tokens: inner } : undefined;
		}
		if (!value) {
			if (kept.length > 0 && pending.length === 0) pending = separator;
			dropped = true;
			return;
		}
		// The value between two groups is gone, so only one of their separators may stay.
		const divided = dropped && endsInSeparator(kept.at(-1));
		if (divided && value.kind === "group") value = { ...value, tokens: trimEdge(value.tokens, 0) };
		dropped = false;
		const ownSeparator = value.kind === "group" && isSeparator(value.tokens[0]);
		const between = kept.length === 0 || (separator.length === 0 && !ownSeparator);
		kept.push(...(divided ? [] : between ? pending : separator), ...text(label), value, ...suffix);
		pending = [];
	});
	return kept;
}

function contentVariables(tokens: readonly ReadonlyFormatToken[]): string[] {
	return tokens.flatMap((token) =>
		token.kind === "group"
			? contentVariables(token.tokens)
			: token.kind === "var" && !STRUCTURAL.has(token.name)
				? [token.name]
				: [],
	);
}

export function rowWidth(zones: EditorMetadataZones, gap = 1): number {
	const parts = [zones.left, zones.middle, zones.right].map(visibleWidth).filter(Boolean);
	return parts.reduce((sum, width) => sum + width, 0) + Math.max(0, parts.length - 1) * gap;
}

const EMPTY: readonly ReadonlyFormatToken[] = [];

/**
 * Fit one row of positions. The middle goes first, then whole custom values and quota, then the
 * least important variables one by one. The last variable is left for the caller to truncate.
 */
export function fitEditorRow(options: {
	row: EditorRowTokens;
	budget: number;
	/** Cells the row needs between two occupied positions. */
	gap?: number;
	customNames: ReadonlySet<string>;
	render: (tokens: readonly ReadonlyFormatToken[]) => string;
	/** Keep blanks at the ends, where a renderer adds its own around each value. */
	keepBlanks?: boolean;
}): EditorMetadataZones {
	const { row, budget, gap = 1, customNames, render, keepBlanks = false } = options;
	const omitted = new Set<string>();
	const trim = (text: string, side: "start" | "end") =>
		keepBlanks ? text : trimBlanks(text, side);
	const zones = (middle: readonly ReadonlyFormatToken[]): EditorMetadataZones => ({
		// Leading blanks on the left can be a deliberate indent.
		left: trim(render(omitVariables(row.left, omitted)), "end"),
		middle: trim(trim(render(omitVariables(middle, omitted)), "end"), "start"),
		right: trim(trim(render(omitVariables(row.right, omitted)), "end"), "start"),
	});
	let fitted = zones(row.middle);
	if (rowWidth(fitted, gap) <= budget) return fitted;
	fitted = zones(EMPTY);
	const names = [...new Set(contentVariables([...row.left, ...row.right]))];
	const custom = (name: string) => customNames.has(name) || name === "extensions";
	const drop = (batch: string[]) => {
		if (batch.length === 0 || rowWidth(fitted, gap) <= budget) return;
		for (const name of batch) omitted.add(name);
		fitted = zones(EMPTY);
	};
	drop(names.filter(custom));
	drop(names.filter((name) => name === "codex_quota"));
	const ranked = names
		.map((name, index) => ({ name, index, rank: PRIORITY[name] ?? 1 }))
		.filter(({ name }) => !omitted.has(name))
		.sort((a, b) => a.rank - b.rank || b.index - a.index);
	for (const { name } of ranked.slice(0, -1)) drop([name]);
	return fitted;
}

/**
 * Split a position into the parts drawn as separate chips: each top-level variable or group, with
 * the unit or word written beside it. The spacing between them is what the chips replace.
 */
export function chipTokens(
	tokens: readonly ReadonlyFormatToken[],
): (readonly ReadonlyFormatToken[])[] {
	const { values, gaps } = splitValues(tokens);
	if (values.length === 0) return tokens.every(isSeparator) ? [] : [tokens];
	let gap = leadingGap(gaps[0] ?? []);
	return values.map((value, index) => {
		const { label } = gap;
		const next = gaps[index + 1] ?? [];
		gap = splitGap(next, opener(label));
		const last = index === values.length - 1;
		const suffix = !last ? text(gap.suffix) : next.every(isSeparator) ? [] : next;
		// A group brings its own separators, for rows where it stands beside another value.
		return [...text(label), ...trimEdge(trimEdge([value], 0), -1), ...suffix];
	});
}

const BLANK_START = /^((?:\x1b\[[0-9;:]*m)*)\s+/;
const BLANK_END = /\s+((?:\x1b\[[0-9;:]*m)*)$/;

/** Blanks left by an empty value must not claim a gap or push a position off its edge. */
export function trimBlanks(text: string, side: "start" | "end"): string {
	const pattern = side === "start" ? BLANK_START : BLANK_END;
	let trimmed = text;
	while (pattern.test(trimmed)) trimmed = trimmed.replace(pattern, "$1");
	return stripVTControlCharacters(trimmed) ? trimmed : "";
}
