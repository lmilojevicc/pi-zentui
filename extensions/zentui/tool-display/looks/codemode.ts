import type { Theme } from "@earendil-works/pi-coding-agent";
import { codeLines } from "../host.ts";
import { record } from "../presets.ts";
import type { BashSyntaxMode, ToolLook } from "../types.ts";
import { paintCommand } from "./command.ts";
import { blockRow, frame } from "./draw.ts";
import { diffCount, mcpLabel, oneLine, plainText, type ToolResult } from "./facts.ts";
import {
	cut,
	dotted,
	duration,
	hiddenNote,
	indent,
	keepRows,
	paints,
	plural,
	spread,
	type StatusMarks,
	words,
	wrap,
} from "./rows.ts";

export type CodemodeLook = Extract<ToolLook, "card" | "block">;
export interface CodemodeOptions {
	theme: Theme;
	marks: StatusMarks;
	/** The running mark moves, so a frame shows it as well. */
	spins?: boolean;
	width: number;
	expanded: boolean;
	key: string;
	running: boolean;
	failed: boolean;
	elapsed?: number;
	bashSyntax: BashSyntaxMode;
	outputRows: number;
	/** 0 keeps the card's own length. */
	scriptRows: number;
	expandedLines: number;
	/** The change one of the script's calls made to a file. */
	diffFor(callId: string): string | undefined;
	drawDiff(path: string, diff: string, width: number): string[];
}
interface InnerCall {
	id: string;
	name: string;
	args: Record<string, unknown>;
	status: "running" | "ok" | "error" | "cancelled";
	durationMs?: number;
	error: string;
	diff?: string;
}
const HEADER = /^Script (?:completed|failed)\nWall time [\d.]+ seconds\nOutput:\n/;
const SCRIPT_ERROR = "Script error:\n";
const CARD_SCRIPT_ROWS = 4;
const CARD_CALLS = 8;
const CARD_OUTPUT_ROWS = 5;

/** The script's leading comment, which models use to say what it is for, and the code after it. */
export function splitPurpose(code: string): { purpose: string; rest: string } {
	const lines = code.split("\n");
	const at = lines.findIndex((line) => line.trim() && !/^\s*\/\/\s*@options/.test(line));
	const comment = /^\s*(?:\/\/+|\/\*+)\s*(.*?)\s*(?:\*\/)?\s*$/.exec(lines[at] ?? "");
	if (!comment?.[1]) return { purpose: "", rest: code };
	return {
		purpose: oneLine(comment[1]),
		rest: [...lines.slice(0, at), ...lines.slice(at + 1)].join("\n").trim(),
	};
}
/** Pi cuts long arguments, so incomplete JSON still gives up its path or command. */
function innerArgs(text: unknown): Record<string, unknown> {
	if (typeof text !== "string" || !text) return {};
	try {
		return record(JSON.parse(text));
	} catch {
		const found: Record<string, unknown> = {};
		for (const [, key, value] of text.matchAll(
			/"(path|command|pattern|query|url)":"((?:[^"\\]|\\.)*)/g,
		))
			found[key] ??= value.replace(/\\n/g, "\n").replace(/\\(["\\/])/g, "$1");
		return found;
	}
}
function innerCalls(result: ToolResult | undefined, options: CodemodeOptions): InnerCall[] {
	const calls = record(result?.details).calls;
	if (!Array.isArray(calls)) return [];
	return calls.map((value) => {
		const call = record(value);
		const id = String(call.id ?? "");
		return {
			id,
			name: mcpLabel(oneLine(call.name ?? "")),
			args: innerArgs(call.args),
			status: call.status as InnerCall["status"],
			durationMs: typeof call.durationMs === "number" ? call.durationMs : undefined,
			error: typeof call.error === "string" ? plainText(call.error) : "",
			diff: options.diffFor(id),
		};
	});
}

export function drawCodemode(
	look: CodemodeLook,
	args: unknown,
	result: ToolResult | undefined,
	options: CodemodeOptions,
): string[] {
	const { theme, expanded, running, failed } = options;
	const width = Math.max(1, options.width);
	const colors = paints(theme);
	const { dim, muted, output, accent, error, success } = colors;
	const code = plainText(String(record(args).code ?? ""), 256 * 1024)
		.replace(/\t/g, "  ")
		.trim();
	const { purpose, rest } = splitPurpose(code);
	const calls = innerCalls(result, options);
	const changes = calls.filter((call) => call.diff);
	const elapsed =
		options.elapsed === undefined
			? ""
			: running
				? `${Math.floor(options.elapsed / 1000)}s`
				: duration(options.elapsed);
	const status = dotted(
		[
			failed ? error("failed") : running ? accent("running") : "",
			calls.length ? dim(plural(calls.length, "call")) : "",
			dim(elapsed),
		],
		dim,
	);

	const text = (Array.isArray(result?.content) ? result.content : [])
		.map((block) => (record(block).type === "text" ? String(record(block).text ?? "") : ""))
		.join("")
		.replace(HEADER, "");
	const said = plainText(text, 1024 * 1024)
		.replace(/^==> text \d+\/\d+ <==\n/gm, "")
		.trim();
	const errorAt = failed ? said.indexOf(SCRIPT_ERROR) : -1;
	const outputLines = (errorAt < 0 ? said : said.slice(0, errorAt))
		.trim()
		.split("\n")
		.filter((line, i, all) => line || (i > 0 && i < all.length - 1));
	const why = errorAt < 0 ? "" : said.slice(errorAt + SCRIPT_ERROR.length).trim();
	// A failed call already shows its error on its own row.
	const reason = why && !calls.some((call) => call.error && why.includes(call.error)) ? why : "";

	const { marks } = options;
	const mark = (call: InnerCall) =>
		({
			ok: success(marks.done),
			error: error(marks.failed),
			running: accent(marks.running),
			cancelled: muted("⊘"),
		})[call.status] ?? dim(marks.running);
	const what = (call: InnerCall): string => {
		const { path, pattern, command } = call.args;
		if (typeof command === "string")
			return paintCommand(oneLine(command), theme, options.bashSyntax);
		if (typeof pattern === "string")
			return (
				accent(oneLine(pattern)) + (typeof path === "string" ? dim(` in ${oneLine(path)}`) : "")
			);
		if (typeof path === "string")
			return words(colors.file(oneLine(path)), call.diff ? diffCount(call.diff, theme) : "");
		return dim(
			Object.entries(call.args)
				.map(([name, value]) => `${oneLine(name)}=${oneLine(value)}`)
				.join(" "),
		);
	};
	const row = (call: InnerCall, room: number, sign: string) => {
		const time =
			call.status === "cancelled"
				? "cancelled"
				: call.durationMs !== undefined && (call.durationMs >= 100 || expanded)
					? duration(call.durationMs)
					: "";
		return spread(words(sign, output(call.name), what(call)), dim(time), room);
	};
	const script = (room: number, text = code) =>
		codeLines(text, "javascript").flatMap((line) => (line ? wrap(line, room) : [""]));
	const outputRows = (room: number, closed: number) => [
		...keepRows(
			outputLines,
			{ rows: expanded ? options.expandedLines : closed, from: "start" },
			room,
			output,
			(hidden) => hiddenNote(hidden, "start", expanded ? "" : options.key, dim),
		),
		...(reason ? wrap(error(reason), room) : []),
	];
	const pathOf = (call: InnerCall) =>
		typeof call.args.path === "string" ? oneLine(call.args.path) : "";

	if (look === "card") {
		const room = Math.max(1, width - 4);
		// The title already shows the first comment.
		const shownCode = script(room, expanded ? code : rest);
		let limit = options.scriptRows || CARD_SCRIPT_ROWS;
		while (limit > 1 && !shownCode[limit - 1]) limit--;
		const closedCode =
			expanded || shownCode.length <= limit + 1
				? shownCode
				: [
						...shownCode.slice(0, limit),
						hiddenNote(shownCode.length - limit, "start", options.key, dim),
					];
		const skip = expanded || calls.length <= CARD_CALLS + 1 ? 0 : calls.length - CARD_CALLS;
		const list = [
			...(skip ? [dim(`… ${skip} earlier calls`)] : []),
			...calls
				.slice(skip)
				.flatMap((call) => [
					row(call, room, mark(call)),
					...(call.error ? indent(wrap(error(call.error), room - 2), "  ") : []),
					...(call.diff ? indent(options.drawDiff(pathOf(call), call.diff, room - 2), "  ") : []),
				]),
		];
		return frame(
			width,
			failed ? error : running ? accent : dim,
			purpose ? `${dim("codemode · ")}${muted(purpose)}` : muted("codemode"),
			failed
				? `${error(marks.failed)} ${status}`
				: running && options.spins
					? `${accent(marks.running)} ${status}`
					: status,
			[closedCode, list, outputRows(room, Math.min(CARD_OUTPUT_ROWS, options.outputRows))],
		).map((line) => cut(line, width, ""));
	}

	const room = Math.max(1, width - 2);
	const tone = failed ? error : running ? accent : success;
	const heading = (name: string) => theme.bold(output(name));
	return [
		blockRow(words(heading("Script"), muted(purpose)), status, width, {
			icon: marks[failed ? "failed" : running ? "running" : "done"],
			paint: tone,
			dim,
		}),
		...calls.flatMap((call) => [
			`  ${row(call, room, call.status === "ok" ? dim("›") : mark(call))}`,
			...(call.error ? indent(wrap(error(call.error), room - 2), "    ") : []),
		]),
		...(reason && !expanded ? indent(wrap(error(reason), room), "  ") : []),
		...changes.flatMap((call) => [
			"",
			blockRow(
				words(heading(call.name === "write" ? "Write" : "Edit"), colors.file(pathOf(call))),
				diffCount(call.diff ?? "", theme),
				width,
				{
					paint: dim,
					dim,
				},
			),
			...options.drawDiff(pathOf(call), call.diff ?? "", width),
		]),
		...(expanded
			? [
					"",
					`  ${heading("Script")}`,
					...indent(script(room), "  "),
					...section(outputRows(room, 0), heading("Output")),
				]
			: []),
	].map((line) => cut(line, width, ""));
}
function section(rows: readonly string[], title: string): string[] {
	return rows.length ? ["", `  ${title}`, ...indent(rows, "  ")] : [];
}
