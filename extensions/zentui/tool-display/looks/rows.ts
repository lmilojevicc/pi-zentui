import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { MAX_PREVIEW_LINE_CHARS } from "../bounds.ts";
import type { StatusIconSet } from "../types.ts";

export type Paint = (text: string) => string;
type ThemeColor = Parameters<Theme["fg"]>[0];

/** The few colors every look is built from. */
export function paints(theme: Theme) {
	const fg =
		(color: ThemeColor): Paint =>
		(text) =>
			text ? theme.fg(color, text) : "";
	return {
		dim: fg("dim"),
		muted: fg("muted"),
		accent: fg("accent"),
		output: fg("toolOutput"),
		title: ((text) => (text ? theme.fg("toolTitle", theme.bold(text)) : "")) as Paint,
		success: fg("success"),
		error: fg("error"),
		warning: fg("warning"),
		rule: fg("borderMuted"),
		added: fg("toolDiffAdded"),
		removed: fg("toolDiffRemoved"),
		/** File names, underlined without a full reset so a row's background survives. */
		file: ((text) => (text ? theme.fg("accent", `\x1b[4m${text}\x1b[24m`) : "")) as Paint,
	};
}
export type Paints = ReturnType<typeof paints>;

/** What stands before a call: finished, failed or still running. */
export type StatusMarks = Readonly<Record<"done" | "failed" | "running", string>>;
const STATUS_MARKS: Readonly<Record<StatusIconSet, StatusMarks>> = {
	// Material Design: bold check, thick cross, dot.
	material: { done: "\u{f0e1e}", failed: "\u{f1398}", running: "\u{f09de}" },
	// Font Awesome: check, cross, spinner.
	omp: { done: "\uf00c", failed: "\uf00d", running: "\uf110" },
	// Font Awesome and Octicons: thin circles and a spinner.
	codecompanion: { done: "\uf05d", failed: "\uf52f", running: "\uf110" },
	// Font Awesome, Material and Codicons: filled circles, and an empty one while running.
	"gh-dash": { done: "\uf058", failed: "\u{f0159}", running: "\uebb5" },
	// After Kimi: one small dot, and only its color changes.
	kimi: { done: "•", failed: "•", running: "•" },
	// After Qwen Code, with a prompt while running; its own ⊷ is missing from most fonts.
	qwen: { done: "✓", failed: "\x1b[1mx\x1b[22m", running: ">" },
};
/** What a Nerd Font set becomes without one. */
const PLAIN_MARKS: StatusMarks = { done: "✓", failed: "×", running: "•" };
/** Kimi's and Qwen's marks are ordinary text; the other sets need a Nerd Font. */
export function statusMarks(set: StatusIconSet, nerdIcons: boolean): StatusMarks {
	return nerdIcons || set === "kimi" || set === "qwen" ? STATUS_MARKS[set] : PLAIN_MARKS;
}

/** One turn of the braille spinner, a frame per tick. Ordinary text, so it needs no Nerd Font. */
const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
export function spinnerFrame(tick: number): string {
	return SPINNER[tick % SPINNER.length];
}

export function plural(count: number, word: string, many = `${word}s`): string {
	return `${count} ${count === 1 ? word : many}`;
}
export function duration(ms: number): string {
	if (ms < 1000) return `${Math.round(ms)}ms`;
	if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
	return `${Math.floor(ms / 60_000)}m${Math.floor((ms % 60_000) / 1000)}s`;
}
/** Parts with something to show, separated by a dot. */
export function dotted(parts: readonly string[], dim: Paint): string {
	return parts.filter((part) => visibleWidth(part) > 0).join(dim(" · "));
}
export function words(...parts: readonly string[]): string {
	return parts.filter((part) => visibleWidth(part) > 0).join(" ");
}
export function cut(text: string, width: number, marker = "…"): string {
	return visibleWidth(text) > width ? truncateToWidth(text, Math.max(0, width), marker) : text;
}
/** `left` gives way to `right`, which sits at the right edge. */
export function spread(left: string, right: string, width: number): string {
	if (!right) return cut(left, width);
	const space = width - visibleWidth(right) - 1;
	if (space < 8) return cut(`${left} ${right}`, width);
	const kept = cut(left, space);
	return `${kept}${" ".repeat(space - visibleWidth(kept) + 1)}${right}`;
}
export function indent(rows: readonly string[], prefix: string): string[] {
	return rows.map((row) => (row ? prefix + row : row));
}
export function wrap(text: string, width: number): string[] {
	return wrapTextWithAnsi(text.slice(0, MAX_PREVIEW_LINE_CHARS), Math.max(1, width));
}

export interface Keep {
	rows: number;
	from: "start" | "end";
}
/** `… 12 more lines (Ctrl+O to expand)` */
export function hiddenNote(hidden: number, from: Keep["from"], key: string, dim: Paint): string {
	const hint = key ? ` (${key} to expand)` : "";
	return dim(
		`… ${hidden} ${from === "end" ? "earlier" : "more"} line${hidden === 1 ? "" : "s"}${hint}`,
	);
}
/**
 * At most `keep.rows` wrapped rows from one end of `lines`. Only the kept lines are wrapped, so a
 * long output costs no more than a short one. A single hidden row is shown instead of counted.
 */
export function keepRows(
	lines: readonly string[],
	keep: Keep,
	width: number,
	paint: Paint,
	note: (hidden: number) => string,
): string[] {
	if (keep.rows <= 0 || lines.length === 0) return [];
	const end = keep.from === "end";
	const at = (index: number) => lines[end ? lines.length - 1 - index : index];
	const kept: string[] = [];
	const add = (rows: string[]) => {
		if (end) kept.unshift(...rows);
		else kept.push(...rows);
	};
	let taken = 0;
	for (; taken < lines.length; taken++) {
		const rows = at(taken) ? wrap(paint(at(taken)), width) : [""];
		const room = keep.rows - kept.length;
		if (rows.length > room + (taken === lines.length - 1 ? 1 : 0)) {
			// One very long line still fills the space it was given.
			if (kept.length === 0) {
				add(end ? rows.slice(-room) : rows.slice(0, room));
				break;
			}
			break;
		}
		add(rows);
	}
	const hidden = lines.length - taken;
	if (hidden <= 0) return kept;
	return end ? [note(hidden), ...kept] : [...kept, note(hidden)];
}
