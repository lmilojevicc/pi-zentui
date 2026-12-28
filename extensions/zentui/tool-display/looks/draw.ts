import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { BashSyntaxMode, ToolLook } from "../types.ts";
import { commandSteps, paintCommand } from "./command.ts";
import type { CallFacts } from "./facts.ts";
import {
	cut,
	dotted,
	duration,
	hiddenNote,
	indent,
	keepRows,
	type Paint,
	type Paints,
	paints,
	type StatusMarks,
	words,
	wrap,
} from "./rows.ts";

export type DrawnLook = Exclude<ToolLook, "pi">;
export interface DrawOptions {
	theme: Theme;
	marks: StatusMarks;
	/** The running mark moves, so looks without a place for a mark show it too. */
	spins?: boolean;
	width: number;
	expanded: boolean;
	/** The user's key for opening a tool row; empty when it has none. */
	key: string;
	cwd: string;
	/** Time spent, live while running. */
	elapsed?: number;
	bashSyntax: BashSyntaxMode;
	/** Closed rows: a command's output, any other output, and the command itself (0 shows all of it). */
	outputRows: number;
	previewRows: number;
	commandRows: number;
	/** Most output lines an opened row draws. */
	expandedLines: number;
	/** The file change, drawn by the diff renderer. */
	change?: (width: number) => string[];
}
const RUNNING_ROWS = 3;
const ERROR_ROWS = 10;
const EXTRA_CHARS = 60;
/** Before every one-row call in Blocks: the bar that grows into a filled block when opened. */
export const CALL_MARK = "┃";

/** Reads and searches: many in a row, so closed ones only say what was found. */
const isLookup = ({ family }: CallFacts) => family === "read" || family === "list";

/** The parts all looks share, so they can only differ in layout. */
class Call {
	readonly colors: Paints;
	readonly failed: boolean;
	readonly running: boolean;
	readonly tone: Paint;
	/** Mark, reason, count and time, for whichever edge a look puts them on. */
	readonly status: string;
	readonly mark: string;
	readonly isCommand: boolean;
	constructor(
		readonly facts: CallFacts,
		readonly options: DrawOptions,
	) {
		const colors = paints(options.theme);
		this.colors = colors;
		this.running = facts.phase === "running";
		this.failed = facts.phase === "error" || facts.phase === "stopped";
		this.isCommand = facts.family === "command";
		this.tone =
			facts.phase === "error"
				? colors.error
				: facts.phase === "stopped"
					? colors.warning
					: this.running
						? colors.accent
						: colors.success;
		this.mark = this.tone(
			options.marks[this.failed ? "failed" : this.running ? "running" : "done"],
		);
		const { elapsed } = options;
		const time =
			elapsed === undefined || (elapsed < 1000 && (this.running || !this.isCommand))
				? ""
				: this.running
					? `${Math.floor(elapsed / 1000)}s`
					: duration(elapsed);
		this.status = dotted(
			[
				this.failed
					? this.tone(facts.reason)
					: this.running
						? colors.accent("running")
						: facts.count,
				colors.dim(time),
			],
			colors.dim,
		);
	}
	/** The status for looks that otherwise show no mark while running. */
	spinningStatus(): string {
		return this.running && this.options.spins ? `${this.mark} ${this.status}` : this.status;
	}
	private note = (from: "start" | "end") => (hidden: number) =>
		hiddenNote(hidden, from, this.options.key, this.colors.dim);

	/** `src/session.ts:10-40`, or a query. */
	target(): string {
		const { facts, colors } = this;
		const path = facts.family === "read" || facts.family === "change";
		return (path ? colors.file : colors.accent)(facts.target) + colors.dim(facts.range);
	}
	extras(): string {
		return this.colors.dim(this.facts.extras.map(([name, value]) => `${name}=${value}`).join(" "));
	}
	/** The arguments on their own rows, for calls whose title has no room for them. */
	argumentRows(width: number): string[] {
		const { colors, facts, options } = this;
		if (options.expanded)
			return facts.extras.flatMap(([name, value]) =>
				wrap(`${colors.dim(`${name}:`)} ${colors.output(value)}`, width),
			);
		const text = facts.extras
			.map(([name, value]) => `${colors.dim(`${name}=`)}${colors.output(cut(value, EXTRA_CHARS))}`)
			.join(" ");
		const rows = text ? wrap(text, width) : [];
		return rows.length > 2 ? [rows[0], `${cut(rows[1], width - 2, "")}${colors.dim(" …")}`] : rows;
	}
	/** The command without the step into the project folder, where Pi already is. */
	shortCommand(): string {
		const { command } = this.facts;
		const step = `cd ${this.options.cwd} && `;
		return command.startsWith(step) ? command.slice(step.length) : command;
	}
	/** The command under `lead`, with later rows lined up below its first letter. */
	command(width: number, lead = "", steps = false): string[] {
		const { facts, options, colors } = this;
		const { theme, bashSyntax, expanded } = options;
		const room = Math.max(1, width - visibleWidth(lead));
		const text = expanded ? facts.command : this.shortCommand();
		const all =
			(steps && !expanded ? commandSteps(text, room, theme, bashSyntax) : undefined) ??
			wrap(paintCommand(text, theme, bashSyntax), room);
		const limit = expanded ? 0 : options.commandRows;
		const shown =
			limit > 0 && all.length > limit + 1
				? [...all.slice(0, limit), hiddenNote(all.length - limit, "start", options.key, colors.dim)]
				: all;
		const extras = this.extras();
		if (extras) {
			const last = shown[shown.length - 1] ?? "";
			if (visibleWidth(last) + visibleWidth(extras) + 2 <= room)
				shown[shown.length - 1] = `${last}  ${extras}`;
			else shown.push(...wrap(extras, room));
		}
		const gap = " ".repeat(visibleWidth(lead));
		return shown.map((row, i) => (i ? gap : lead) + row);
	}
	/** Rows under the call. `closed` is what a finished call shows before it is opened. */
	output(width: number, closed: number): string[] {
		const { facts, options, colors } = this;
		if (options.change && !this.failed) return options.change(width);
		const paint = this.failed && !this.isCommand ? colors.error : colors.output;
		const notice =
			facts.notice && options.expanded ? wrap(colors.dim(`[${facts.notice}]`), width) : [];
		if (options.expanded) {
			const limit = options.expandedLines;
			if (facts.code && !this.failed) {
				const rows = facts.code(width);
				return rows.length > limit
					? [
							...rows.slice(0, limit),
							hiddenNote(rows.length - limit, "start", "", colors.dim),
							...notice,
						]
					: [...rows, ...notice];
			}
			const lines =
				!this.failed && facts.family === "list" && facts.brief ? facts.brief : facts.lines;
			const drawn = facts.brief === lines ? (text: string) => text : paint;
			return [
				...keepRows(lines, { rows: limit, from: "start" }, width, drawn, (hidden) =>
					hiddenNote(hidden, "start", "", colors.dim),
				),
				...notice,
			];
		}
		// A command ends with what matters most: its error, or its newest line.
		const from = this.isCommand ? "end" : "start";
		const rows = this.failed
			? Math.max(ERROR_ROWS, closed)
			: this.running && this.isCommand
				? Math.max(RUNNING_ROWS, closed)
				: closed;
		if (facts.brief && !this.failed) {
			const brief = facts.brief.map((row) => cut(row, width));
			return keepRows(brief, { rows, from }, width, (text) => text, this.note(from));
		}
		return keepRows(facts.lines, { rows, from }, width, paint, this.note(from));
	}
	closedRows(): number {
		if (this.isCommand) return this.options.outputRows;
		return isLookup(this.facts) ? 0 : this.options.previewRows;
	}
	/**
	 * One row naming the call, `read src/session.ts:1-14`, and its arguments below it when an
	 * opened call has more of them than the row can hold.
	 */
	name(
		width: number,
		label = this.colors.title(this.facts.label),
	): { title: string; rows: string[] } {
		const title = words(label, this.target(), this.extras());
		const fits = visibleWidth(title) + visibleWidth(this.status) + 8 <= width;
		if (!this.options.expanded || this.options.change || fits) return { title, rows: [] };
		return { title: words(label, this.target()), rows: this.argumentRows(width) };
	}
}

/** One edge of a frame, with the call at its left and the result at its right. */
function edge(
	width: number,
	line: Paint,
	[start, end]: readonly [string, string],
	title: string,
	status: string,
): string {
	const right = status && visibleWidth(status) + 12 < width ? ` ${status} ` : "";
	const left = title ? ` ${cut(title, width - 8 - visibleWidth(right))} ` : "";
	const fill = "─".repeat(Math.max(0, width - 4 - visibleWidth(left) - visibleWidth(right)));
	return `${line(`${start}─`)}${left}${line(fill)}${right}${line(`─${end}`)}`;
}
/** A frame whose edges carry the call and its result. */
export function frame(
	width: number,
	line: Paint,
	title: string,
	status: string,
	sections: readonly (readonly string[])[],
): string[] {
	if (width < 16)
		return [
			cut(title, width),
			...sections.flat().map((row) => cut(row, width)),
			cut(status, width),
		];
	const inner = width - 4;
	const box = (row: string) => {
		const text = cut(row, inner, "");
		return `${line("│")} ${text}${" ".repeat(Math.max(0, inner - visibleWidth(text)))} ${line("│")}`;
	};
	const filled = sections.filter((rows) => rows.length > 0);
	return [
		edge(width, line, ["╭", "╮"], title, status),
		...filled.flatMap((rows, i) => [
			...(i ? [line(`├${"─".repeat(width - 2)}┤`)] : []),
			...rows.map(box),
		]),
		line(`╰${"─".repeat(width - 2)}╯`),
	];
}
function card(call: Call, width: number): string[] {
	const { facts, colors } = call;
	const inner = Math.max(1, width - 4);
	const line = call.failed || call.running ? call.tone : colors.dim;
	const status = call.failed ? `${call.mark} ${call.status}` : call.spinningStatus();
	const body = call.output(inner, call.closedRows());
	if (!call.isCommand) {
		const long = visibleWidth(call.extras()) > EXTRA_CHARS;
		const lookup = isLookup(facts);
		const empty = !body.length && (lookup || !(long || call.running || facts.family === "change"));
		if (empty && width >= 16) {
			// Nothing to frame: one edge with ends of its own, and the mark in front.
			const title = words(call.mark, colors.title(facts.label), call.target(), call.extras());
			return [edge(width, line, ["╶", "╴"], title, call.status)];
		}
		// Opening a read or search keeps the mark in front, so its title stays where it was.
		const title = words(
			lookup ? call.mark : "",
			colors.title(facts.label),
			call.target(),
			long ? "" : call.extras(),
		);
		return frame(width, line, title, lookup ? call.status : status, [
			long ? call.argumentRows(inner) : [],
			body,
		]);
	}
	const command = call.command(inner, "", true);
	const title = facts.purpose ? colors.muted(facts.purpose) : colors.title(facts.label);
	// A command that fits the top edge needs no section, and its purpose would only repeat it.
	const fits =
		command.length === 1 && visibleWidth(command[0]) + 2 <= width - 10 - visibleWidth(status);
	return fits
		? frame(width, line, `${colors.dim("$ ")}${command[0]}`, status, [body])
		: frame(width, line, title, status, [command, body]);
}

/** Two groups of rows with a blank row between them, when both have something. */
function stack(above: readonly string[], below: readonly string[]): string[] {
	return [...above, ...(above.length && below.length ? [""] : []), ...below];
}

/** One row while closed; opened, failed and changed calls sit between two rules. */
function tidy(call: Call, width: number): string[] {
	const { facts, colors, options, isCommand, failed, running } = call;
	const label = colors.title(facts.label);
	const inner = Math.max(1, width - 2);
	const body = call.output(inner, 0);
	if (!options.expanded && !body.length) {
		const status = call.status ? `  ${call.status}` : "";
		const text = isCommand ? words(label, commandLine(call)) : call.name(width, label).title;
		return [` ${call.mark} ${cut(text, width - 3 - visibleWidth(status))}${status}`];
	}
	const rule = failed || running ? call.tone : colors.rule;
	const right = call.status ? ` ${call.status} ${rule("─")}` : "";
	const { title, rows } = isCommand
		? { title: words(label, colors.muted(facts.purpose)), rows: call.command(inner) }
		: call.name(inner, label);
	const head = `${rule("─")} ${call.mark} ${cut(title, Math.max(1, width - visibleWidth(right) - 8))} `;
	return [
		`${head}${rule("─".repeat(Math.max(0, width - visibleWidth(head) - visibleWidth(right))))}${right}`,
		...indent(rows, " "),
		...(rows.length && body.length ? [` ${colors.rule("╌".repeat(inner))}`] : []),
		...indent(body, " "),
		rule("─".repeat(width)),
	];
}
/** The command's first line, and how many more it has. */
function commandLine(call: Call): string {
	const [first, ...more] = call.shortCommand().split("\n");
	const { theme, bashSyntax } = call.options;
	return words(
		paintCommand(first, theme, bashSyntax),
		more.length ? call.colors.dim(`… +${more.length} line${more.length === 1 ? "" : "s"}`) : "",
		call.extras(),
	);
}

const BLOCK_NAMES: Record<string, string> = {
	read: "Read",
	grep: "Grep",
	find: "Find",
	ls: "List",
	edit: "Edit",
	write: "Write",
};
/** `┃ Read src/session.ts · 14 lines`: one quiet mark, and color only on what was asked for. */
export function blockRow(
	text: string,
	status: string,
	width: number,
	options: { icon?: string; paint: Paint; dim: Paint },
): string {
	const tail = status ? `${options.dim(" · ")}${status}` : "";
	return `${options.paint(options.icon ?? CALL_MARK)} ${cut(text, Math.max(1, width - 2 - visibleWidth(tail)))}${tail}`;
}
/** Rows on a filled background with a bar at the left, for whatever a call contains. */
function filledBlock(call: Call, rows: readonly string[], bar: Paint, width: number): string[] {
	const { theme } = call.options;
	const inner = Math.max(1, width - 4);
	return ["", ...rows, ""].map((row) => {
		const text = cut(row, inner, "").replace(/\x1b\[0?m/g, "\x1b[39m\x1b[22m\x1b[24m");
		return `${bar("┃")}${theme.bg("toolPendingBg", ` ${text}${" ".repeat(Math.max(0, inner - visibleWidth(text)))}  `)}`;
	});
}
function block(call: Call, width: number): string[] {
	const { facts, colors, options, failed, running } = call;
	const inner = Math.max(1, width - 4);
	if (!call.isCommand) {
		const name = Object.hasOwn(BLOCK_NAMES, facts.label) ? BLOCK_NAMES[facts.label] : facts.label;
		const label = options.theme.bold(colors.output(name));
		const change = options.change && !failed;
		if (options.expanded && !change) {
			const body = call.output(inner, 0);
			if (body.length) {
				const { title, rows } = call.name(inner, label);
				const status = call.spinningStatus();
				const head = dotted([title, status], colors.dim);
				const above = visibleWidth(head) <= inner ? [head] : [title, status];
				const bar = failed || running ? call.tone : colors.dim;
				return filledBlock(call, stack([...above, ...rows], body), bar, width);
			}
		}
		const { title, rows } = call.name(width - 2, label);
		const head = blockRow(title, call.status, width, {
			icon: failed
				? options.marks.failed
				: running && options.spins
					? options.marks.running
					: CALL_MARK,
			paint: failed || running ? call.tone : colors.dim,
			dim: colors.dim,
		});
		const body = call.output(width - (change ? 0 : 2), 0);
		return [head, ...stack(indent(rows, "  "), change ? body : indent(body, "  "))];
	}
	const output = call.output(inner, options.outputRows);
	const note = failed || running ? call.spinningStatus() : "";
	const rows = [
		...call.command(inner, colors.accent("$ ")),
		...(output.length ? ["", ...output] : []),
		...(note ? ["", note] : []),
	];
	return filledBlock(call, rows, call.tone, width);
}

const LOOKS: Record<DrawnLook, (call: Call, width: number) => string[]> = {
	card,
	tidy,
	block,
};

export function drawCall(look: DrawnLook, facts: CallFacts, options: DrawOptions): string[] {
	const width = Math.max(1, options.width);
	return LOOKS[look](new Call(facts, options), width).map((row) => cut(row, width, ""));
}
