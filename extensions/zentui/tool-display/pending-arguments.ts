import { record } from "./presets.ts";
import { boundedPresentationSource, graphemePrefix } from "./source-bounds.ts";

const MAX_PREVIEW_CHARS = 64 * 1024;
const MAX_EDITS = 4000;
type Marker = "" | "- " | "+ ";
interface ArgumentLine {
	marker: Marker;
	text: string;
}

/** Preview only the arguments already received from the model, without any disk access. */
export function pendingArgumentLines(tool: "write" | "edit", args: unknown, lineLimit: number) {
	const input = record(args);
	const lines: ArgumentLine[] = [];
	let remainingChars = MAX_PREVIEW_CHARS;
	let capped = false;
	const append = (
		value: unknown,
		marker: Marker,
		maxLines = lineLimit - lines.length,
		maxChars = remainingChars,
	) => {
		if (typeof value !== "string" || !value) return;
		if (maxLines <= 0 || maxChars <= 0) {
			capped = true;
			return;
		}
		const prefix = graphemePrefix(value, maxChars);
		remainingChars -= prefix.length;
		const part = boundedPresentationSource(prefix, maxLines, false);
		capped ||= part.capped || prefix.length < value.length;
		for (const text of part.lines) lines.push({ marker, text });
	};
	if (tool === "write") {
		append(input.content, "");
		return { lines, capped };
	}
	const edits = Array.isArray(input.edits) ? input.edits : [input];
	const end = Math.min(edits.length, MAX_EDITS);
	for (let i = 0; i < end; i++) {
		const remainingLines = lineLimit - lines.length;
		if (remainingChars <= 0 || remainingLines <= 0) return { lines, capped: true };
		const edit = record(edits[i]);
		// Reserve space for replacement text even if the old snippet is long.
		const replacementLength = typeof edit.newText === "string" ? edit.newText.length : 0;
		const oldMaxLines = replacementLength ? Math.floor(remainingLines / 2) : remainingLines;
		const oldMaxChars = remainingChars - Math.min(replacementLength, Math.ceil(remainingChars / 2));
		append(edit.oldText, "- ", oldMaxLines, oldMaxChars);
		append(edit.newText, "+ ");
	}
	return { lines, capped: capped || end < edits.length };
}
