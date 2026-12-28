import type { Theme } from "@earendil-works/pi-coding-agent";
import { paintBash, resolveBashPalette, tokenizeBash } from "../bash-highlight.ts";
import { codeLines } from "../host.ts";
import type { BashSyntaxMode } from "../types.ts";
import { paints, wrap } from "./rows.ts";

/** One command of a script, and the operator that joins it to the one before. */
interface Step {
	operator: string;
	source: string;
	tag?: string;
	body?: string[];
}
/** Stands for a heredoc's `<<TAG` in a step's source. */
const HEREDOC = "\u0001";
const FILE_LANGUAGES: Record<string, string> = {
	js: "javascript",
	mjs: "javascript",
	cjs: "javascript",
	ts: "typescript",
	tsx: "tsx",
	py: "python",
	sh: "bash",
	json: "json",
	md: "markdown",
	yml: "yaml",
	yaml: "yaml",
	toml: "toml",
	html: "html",
	css: "css",
};
const RUNNER_LANGUAGES: Record<string, string> = {
	python: "python",
	python3: "python",
	node: "javascript",
	bun: "typescript",
	bash: "bash",
	sh: "bash",
	ruby: "ruby",
	perl: "perl",
};
const MAX_SPLIT_CHARS = 32_768;

/** Undefined when the script can't be split without risking its meaning; it is then shown as written. */
export function splitCommand(command: string): Step[] | undefined {
	if (command.length > MAX_SPLIT_CHARS || command.includes(HEREDOC)) return undefined;
	const lines = command.split("\n");
	const steps: Step[] = [];
	let source = "";
	let operator = "";
	let quote = "";
	let depth = 0;
	const push = () => {
		if (source.trim()) steps.push({ operator, source: source.trim() });
		source = "";
	};
	for (let n = 0; n < lines.length; n++) {
		const line = lines[n];
		let tag: string | undefined;
		for (let i = 0; i < line.length; i++) {
			const char = line[i];
			if (quote) {
				source += char;
				if (char === "\\" && quote === '"') source += line[++i] ?? "";
				else if (char === quote) quote = "";
				continue;
			}
			if (char === "'" || char === '"' || char === "`") {
				quote = char;
				source += char;
				continue;
			}
			if (char === "\\") {
				source += char + (line[++i] ?? "");
				continue;
			}
			if (char === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
				source += line.slice(i);
				break;
			}
			if (char === "(" || char === "{") depth++;
			if (char === ")" || char === "}") depth--;
			const heredoc = /^<<-?\s*(['"]?)([\w-]+)\1/.exec(line.slice(i));
			if (heredoc && line[i + 2] !== "<") {
				if (tag || depth) return undefined;
				tag = heredoc[2];
				source += HEREDOC;
				i += heredoc[0].length - 1;
				continue;
			}
			if (depth === 0) {
				const pair = line.slice(i, i + 2);
				if (pair === "&&" || pair === "||") {
					push();
					operator = pair;
					i++;
					continue;
				}
				if (char === "|" || char === ";") {
					// `|&` and `;;` change what a step means.
					if (line[i + 1] === "&" || line[i + 1] === ";") return undefined;
					push();
					operator = char;
					continue;
				}
			}
			source += char;
		}
		if (quote || depth > 0 || line.endsWith("\\")) {
			if (tag) return undefined;
			source += "\n";
			continue;
		}
		push();
		operator = "\n";
		if (!tag) continue;
		const body: string[] = [];
		while (++n < lines.length && lines[n].trim() !== tag) body.push(lines[n]);
		const owner = steps.findLast((step) => step.source.includes(HEREDOC));
		if (n >= lines.length || !owner) return undefined;
		owner.tag = tag;
		owner.body = body;
	}
	// Loops and conditions read worse when split.
	if (
		quote ||
		depth ||
		steps.some((step) =>
			/^(if|for|while|until|case|select|function|then|do|else|done|fi|esac)\b/.test(step.source),
		)
	)
		return undefined;
	return steps.length ? steps : undefined;
}

function heredocLanguage(source: string): string | undefined {
	const file = />+\s*\S+\.(\w+)/.exec(source)?.[1];
	if (file) return FILE_LANGUAGES[file];
	return source.includes(">") ? undefined : RUNNER_LANGUAGES[source.split(/\s/)[0]];
}

/** The command's own text in color, exactly as it ran. */
export function paintCommand(command: string, theme: Theme, syntax: BashSyntaxMode): string {
	if (syntax === "semantic") {
		try {
			return paintBash(tokenizeBash(command), resolveBashPalette(theme as never));
		} catch {
			// Fall through to the host's highlighter.
		}
	}
	return codeLines(command, "bash").join("\n");
}

/**
 * A closed card's command: one step per row, pipes as arrows, and a heredoc in its own language.
 * Opening the card always shows the command as written.
 */
export function commandSteps(
	command: string,
	width: number,
	theme: Theme,
	syntax: BashSyntaxMode,
): string[] | undefined {
	const steps = splitCommand(command);
	if (!steps) return undefined;
	const { dim, accent } = paints(theme);
	const paint = (text: string) => paintCommand(text, theme, syntax);
	const hanging = (text: string) =>
		wrap(text, Math.max(1, width - 2)).map((row, i) => (i ? `  ${row}` : row));
	const rows: string[] = [];
	let line = "";
	const flush = () => {
		if (line) rows.push(...hanging(line));
		line = "";
	};
	for (const [i, step] of steps.entries()) {
		if (step.operator === "||" && step.source === "true") {
			line += dim("  may fail");
			continue;
		}
		const [before, after] = step.source.split(HEREDOC);
		const language = step.body && heredocLanguage(step.source);
		const text = joined(
			paint(before.trimEnd()),
			step.body ? accent(`← ${language ?? "text"}`) : "",
			after ? paint(after.trim()) : "",
		);
		if (i && step.operator === "|") line += `${accent(" → ")}${text}`;
		else {
			flush();
			line = (i && step.operator === "||" ? accent("else ") : "") + text;
		}
		if (!step.body) continue;
		flush();
		for (const row of codeLines(step.body.join("\n").replace(/\t/g, "    "), language))
			rows.push(...(row ? wrap(row, width) : [""]));
	}
	flush();
	return rows;
}
function joined(...parts: string[]): string {
	return parts.filter(Boolean).join(" ");
}
