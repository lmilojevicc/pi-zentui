import { sanitizeEditorMetadataText } from "./editor-metadata-format.ts";

/** One stretch of thinking: a heading, when the model wrote one, and the text under it. */
export type ThinkingPart = Readonly<{ title: string; body: string }>;

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
/** Enough text to fill three rows on any screen without laying out a long trace on every update. */
const TAIL_LENGTH = 4_000;

/** The words of a title or sentence, without Markdown marks or terminal controls. */
function words(text: string): string {
	return sanitizeEditorMetadataText(text)
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\*\*|__|`/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

/** `# Title` once its line has ended, or a line that is only `**Title**`. */
function heading(line: string, ended: boolean): string {
	const bold = /^\s{0,3}(?:\*\*|__)([^*_].*?)(?:\*\*|__):?\s*$/.exec(line)?.[1];
	if (bold && !bold.includes("**")) return words(bold);
	const mark = ended ? /^ {0,3}#{1,6}[\t ]+(.+?)(?:[\t ]+#+)?\s*$/.exec(line)?.[1] : undefined;
	return mark ? words(mark) : "";
}

/** An open line that may still turn into a heading. Showing it early would make it flicker. */
function mayBeHeading(line: string): boolean {
	return /^ {0,3}(?:#{1,6}(?:[\t ]|$)|(?:\*\*?|__?)(?!\s)[^*_]*[*_]?$|[*_]$)/.test(line);
}

/**
 * Splits thinking into headings and text while it streams. Finished lines are read once, so the
 * work per update follows the new text, not the length of the trace.
 */
export class ThinkingText {
	private source = "";
	private committed = 0;
	private fence: string | undefined;
	private done: Array<{ title: string; body: string }> = [];

	private feed(line: string): void {
		const mark = FENCE.exec(line)?.[1];
		if (this.fence) {
			if (mark?.startsWith(this.fence) && !line.trim().replace(/[`~]/g, "")) this.fence = undefined;
		} else if (mark) {
			this.fence = mark;
		} else {
			const title = heading(line, true);
			if (title) {
				this.done.push({ title, body: "" });
				return;
			}
		}
		const last = this.done.at(-1);
		if (last) last.body += `${line}\n`;
		else if (line.trim()) this.done.push({ title: "", body: `${line}\n` });
	}

	/** The parts so far. `live` holds back a last line that may still become a heading. */
	read(source: string, live: boolean): ThinkingPart[] {
		if (!source.startsWith(this.source)) {
			this.committed = 0;
			this.fence = undefined;
			this.done = [];
		}
		this.source = source;
		const end = source.lastIndexOf("\n") + 1;
		if (end > this.committed) {
			const lines = source.slice(this.committed, end).split("\n");
			lines.pop();
			for (const line of lines) this.feed(line.replace(/\r$/, ""));
			this.committed = end;
		}
		const parts: ThinkingPart[] = [...this.done];
		const open = source.slice(this.committed);
		if (!open.trim()) return parts;
		if (!this.fence) {
			const title = heading(open, !live);
			if (title) return [...parts, { title, body: "" }];
			if (live && mayBeHeading(open)) return parts;
		}
		const last = parts.pop();
		return [...parts, { title: last?.title ?? "", body: `${last?.body ?? ""}${open}` }];
	}
}

/** The first sentence, to say what untitled thinking was about. */
export function firstSentence(body: string): string {
	const start = body
		.slice(0, 600)
		.split(/\n\s*\n/)
		.find((block) => /[\p{L}\p{N}]/u.test(block));
	if (!start || FENCE.test(start)) return "";
	const text = words(start.replace(/^\s*(?:[-+*>]|\d+[.)])\s+/, ""));
	return /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
}

/** The end of a long body, cut between paragraphs and still inside its code block, if any. */
export function endOf(body: string): string {
	if (body.length <= TAIL_LENGTH) return body;
	const from = body.length - TAIL_LENGTH;
	const paragraph = body.indexOf("\n\n", from);
	const line = body.indexOf("\n", from);
	const cut = paragraph >= 0 && paragraph < body.length - 600 ? paragraph + 2 : line + 1;
	const start = cut > 0 && cut < body.length - 600 ? cut : from;
	let opening: string | undefined;
	for (const line of body.slice(0, start).split("\n")) {
		const mark = FENCE.exec(line)?.[1];
		if (!mark) continue;
		if (!opening) opening = line;
		else if (mark.startsWith(FENCE.exec(opening)?.[1] ?? "")) opening = undefined;
	}
	return `${opening ? `${opening}\n` : ""}${body.slice(start)}`;
}
