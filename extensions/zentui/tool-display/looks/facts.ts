import type { Theme } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { codeLines, languageOf } from "../host.ts";
import { record } from "../presets.ts";
import {
	extractTextOutputInfo,
	sanitizeTerminalControls,
	shortenPath,
	splitLinesInfo,
} from "../render-utils.ts";
import { graphemePrefix, MAX_PREVIEW_LINE_CHARS } from "../source-bounds.ts";
import type { ToolKind } from "../types.ts";
import { type Paints, paints, plural, wrap } from "./rows.ts";

export type Phase = "running" | "ok" | "error" | "stopped";
type Family = "command" | "change" | "read" | "list" | "other";

export interface ToolResult {
	content?: unknown;
	details?: unknown;
}
/** One call as plain facts; every look draws the same ones. */
export interface CallFacts {
	kind: ToolKind;
	family: Family;
	phase: Phase;
	/** `read`, or `github/list_issues` for an MCP tool. */
	label: string;
	command: string;
	/** What the model said the command is for, when the tool has such an argument. */
	purpose: string;
	/** The argument that says most, such as a path or a query. */
	target: string;
	/** Drawn after a path without its underline, such as `:10-40`. */
	range: string;
	extras: [name: string, value: string][];
	/** `9 matches in 5 files`, `+3 -2`. Already colored. Empty when there is nothing to count. */
	count: string;
	/** Why a call failed, in a few words. */
	reason: string;
	/** Output as text, one entry per line. */
	lines: string[];
	/** Closed output, when it reads better than `lines`. */
	brief?: string[];
	/** Pi's own note about output it cut off. */
	notice: string;
	/** Opened output for tools whose result is code. */
	code?: (width: number) => string[];
}

const PRIMARY = ["pattern", "query", "path", "file_path", "url", "name", "action", "task", "id"];
const CHANGE_PAYLOAD = new Set(["content", "edits", "oldText", "newText", "lines"]);
const NOTICE =
	/\n\n\[([^\n]*(?:Showing|more lines|limit|truncated|Full output|Use offset)[^\n]*)\]\s*$/i;
const NO_RESULTS = /^(?:No matches found|No files found[^\n]*|\(empty directory\)|\(no output\))$/;
const MAX_JSON_CHARS = 256 * 1024;

export function toolKind(name: string): ToolKind {
	if (name === "bash") return "commands";
	if (name === "edit" || name === "write") return "edits";
	if (/^(read|grep|find|ls)$/.test(name)) return "reads";
	if (name === "codemode") return "codemode";
	return name.startsWith("mcp__") ? "mcp" : "other";
}
function familyOf(name: string, args: Record<string, unknown>): Family {
	if (name === "bash" || (toolKind(name) === "other" && typeof args.command === "string"))
		return "command";
	if (name === "edit" || name === "write") return "change";
	if (name === "read") return "read";
	return /^(grep|find|ls)$/.test(name) ? "list" : "other";
}
/** Text that can't move the cursor or recolor the screen. */
export function plainText(text: string, limit = MAX_PREVIEW_LINE_CHARS): string {
	return stripTerminalSequences(sanitizeTerminalControls(graphemePrefix(text, limit)))
		.replace(/\r/g, "")
		.replace(/\x1b/g, "");
}
export function oneLine(value: unknown): string {
	let text: string;
	if (typeof value === "string") text = value;
	else {
		try {
			text = JSON.stringify(value) ?? "";
		} catch {
			text = "…";
		}
	}
	return plainText(text, 2000)
		.replace(/\s*\n\s*/g, " ↵ ")
		.replace(/\t/g, " ");
}
export function mcpLabel(name: string): string {
	return name.replace(/^mcp__(.+?)__/, "$1/");
}
function resultText(result: ToolResult | undefined): string {
	if (!result) return "";
	const { text } = extractTextOutputInfo(result as never);
	return stripTerminalSequences(text).trimEnd();
}

/** Counted in place: a written file can be large, and this runs on every draw. */
function lineCount(text: string): number {
	let lines = text && !text.endsWith("\n") ? 1 : 0;
	for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) lines++;
	return lines;
}
function changeCount(diff: string, colors: Paints): string {
	let added = 0;
	let removed = 0;
	for (const line of diff.split("\n")) {
		if (line.startsWith("+")) added++;
		else if (line.startsWith("-")) removed++;
	}
	return `${colors.added(`+${added}`)} ${colors.removed(`-${removed}`)}`;
}
export function diffCount(diff: string, theme: Theme): string {
	return changeCount(diff, paints(theme));
}

/** `path:12: text` rows gathered under their file. */
function matchesByFile(
	lines: readonly string[],
	colors: Paints,
): { count: string; rows: string[] } | undefined {
	const files = new Map<string, { line: string; text: string; match: boolean }[]>();
	let matches = 0;
	for (const line of lines) {
		if (!line || line === "--") continue;
		const hit = /^(.+?):(\d+): ?(.*)$/.exec(line);
		const near = hit ? undefined : /^(.+?)-(\d+)- ?(.*)$/.exec(line);
		const found = hit ?? near;
		if (!found) return undefined;
		const rows = files.get(found[1]) ?? [];
		rows.push({ line: found[2], text: found[3].trim(), match: !!hit });
		files.set(found[1], rows);
		if (hit) matches++;
	}
	if (!matches) return undefined;
	const rows: string[] = [];
	for (const [file, found] of files) {
		rows.push(colors.accent(file));
		for (const { line, text, match } of found)
			rows.push(`  ${colors.dim(line.padStart(4))}  ${(match ? colors.output : colors.dim)(text)}`);
	}
	return {
		count: `${plural(matches, "match", "matches")} in ${plural(files.size, "file")}`,
		rows,
	};
}
function parseJson(text: string): unknown {
	if (text.length > MAX_JSON_CHARS || !/^\s*[[{]/.test(text)) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}
/** One row per entry of a JSON result, names dim and values bright. */
function jsonRows(data: object, colors: Paints): string[] {
	const fields = (value: unknown) =>
		value && typeof value === "object" && !Array.isArray(value)
			? Object.entries(value)
					.map(([name, field]) => `${colors.dim(oneLine(name))} ${colors.output(oneLine(field))}`)
					.join("  ")
			: colors.output(oneLine(value));
	return Array.isArray(data)
		? data.map(fields)
		: Object.entries(data).map(([name, value]) => `${colors.dim(oneLine(name))} ${fields(value)}`);
}

export function callFacts(
	name: string,
	rawArgs: unknown,
	result: ToolResult | undefined,
	state: { running: boolean; failed: boolean; cwd: string },
	theme: Theme,
): CallFacts {
	const args = record(rawArgs);
	const colors = paints(theme);
	const family = familyOf(name, args);
	let text = resultText(result);
	const facts: CallFacts = {
		kind: toolKind(name),
		family,
		phase: state.running ? "running" : state.failed ? "error" : "ok",
		label: plainText(mcpLabel(name), 200),
		command: "",
		purpose: "",
		target: "",
		range: "",
		extras: [],
		count: "",
		reason: state.failed ? "failed" : "",
		lines: [],
		notice: "",
	};
	const used = new Set<string>();
	/** Models often send full paths; inside the project the folder says nothing new. */
	const shownPath = (path: string) =>
		oneLine(
			path.startsWith(`${state.cwd}/`) ? path.slice(state.cwd.length + 1) : shortenPath(path),
		);
	if (family === "command") {
		facts.command = plainText(typeof args.command === "string" ? args.command : "")
			.replace(/\t/g, "    ")
			.trimEnd();
		if (typeof args.description === "string") facts.purpose = oneLine(args.description);
		used.add("command").add("description");
	} else {
		const primary = PRIMARY.find((key) => typeof args[key] === "string");
		if (primary) {
			const value = args[primary] as string;
			facts.target = primary.endsWith("path") ? shownPath(value) : oneLine(value);
			used.add(primary);
		}
		if (family === "list" && typeof args.path === "string" && primary !== "path") {
			if (args.path && args.path !== "." && args.path !== state.cwd)
				facts.range = ` in ${shownPath(args.path)}`;
			used.add("path");
		}
		if (family === "list" && !facts.target) facts.target = ".";
		if (family === "read" && (args.offset !== undefined || args.limit !== undefined)) {
			const start = typeof args.offset === "number" ? args.offset : 1;
			facts.range = `:${start}${typeof args.limit === "number" ? `-${start + args.limit - 1}` : ""}`;
			used.add("offset").add("limit");
		}
	}
	for (const [key, value] of Object.entries(args).slice(0, 64)) {
		if (used.has(key) || value === undefined || value === null) continue;
		if (family === "change" && CHANGE_PAYLOAD.has(key)) continue;
		facts.extras.push([oneLine(key), oneLine(value)]);
	}
	if (!result) return facts;

	if (state.failed) {
		if (family === "command") {
			const ending = /\n*Command (exited with code (\d+)|timed out[^\n]*|aborted)$/.exec(text);
			if (ending) {
				text = text.slice(0, ending.index);
				facts.reason = ending[2] ? `exit ${ending[2]}` : ending[1];
				if (!ending[2]) facts.phase = "stopped";
			}
		} else if (/^Tool \S+ not found$/.test(text)) {
			facts.reason = "no such tool";
			text = "";
		}
	}
	if (facts.kind !== "mcp" && facts.kind !== "other") {
		const notice = NOTICE.exec(text);
		if (notice) {
			facts.notice = notice[1];
			text = text.slice(0, notice.index);
		}
	}
	const nothing = !text || (!state.failed && NO_RESULTS.test(text));
	facts.lines = nothing ? [] : splitLinesInfo(text).lines;
	if (state.running || state.failed) return facts;

	const images = Array.isArray(result.content)
		? result.content.filter((block) => record(block).type === "image").length
		: 0;
	const { dim } = colors;
	if (family === "change") {
		const diff = record(result.details).diff;
		if (typeof diff === "string") facts.count = changeCount(diff, colors);
		else if (typeof args.content === "string")
			facts.count = dim(plural(lineCount(args.content), "line"));
	} else if (family === "read") {
		facts.count = dim(images ? plural(images, "image") : plural(facts.lines.length, "line"));
		const language = languageOf(typeof args.path === "string" ? args.path : "");
		const start = typeof args.offset === "number" ? args.offset : 1;
		const body = facts.lines;
		if (body.length)
			facts.code = (width) => {
				const digits = String(start + body.length - 1).length;
				const colored = codeLines(body.join("\n"), language);
				return colored.flatMap((line, i) =>
					wrap(language ? line : colors.output(line), width - digits - 2).map(
						(row, j) => `${dim((j ? "" : String(start + i)).padStart(digits))}  ${row}`,
					),
				);
			};
	} else if (family === "list") {
		const found = name === "grep" ? matchesByFile(facts.lines, colors) : undefined;
		if (found) facts.brief = found.rows;
		facts.count = dim(
			found?.count ??
				(facts.lines.length
					? plural(
							facts.lines.length,
							name === "ls" ? "entry" : "result",
							name === "ls" ? "entries" : undefined,
						)
					: name === "ls"
						? "empty"
						: "nothing found"),
		);
	} else if (family === "other") {
		const data = parseJson(text);
		if (data && typeof data === "object") {
			facts.brief = jsonRows(data, colors);
			const pretty = JSON.stringify(data, null, 2);
			facts.count = dim(
				Array.isArray(data)
					? plural(data.length, "item")
					: plural(Object.keys(data).length, "field"),
			);
			facts.code = (width) =>
				codeLines(plainText(pretty, MAX_JSON_CHARS * 2), "json").flatMap((line) =>
					wrap(line, width),
				);
		} else if (images) facts.count = dim(plural(images, "image"));
		else if (nothing) facts.count = dim("no output");
		else if (facts.lines.length > 1) facts.count = dim(plural(facts.lines.length, "line"));
	} else if (nothing) facts.count = dim("no output");
	return facts;
}
