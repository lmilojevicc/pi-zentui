import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { boundedWrap } from "./bounds.ts";
import { record } from "./presets.ts";
import { boundedPresentationSource, graphemePrefix } from "./source-bounds.ts";

const MAX_PREVIEW_CHARS = 64 * 1024;
const MAX_EDITS = 4000;
type Marker = "" | "- " | "+ ";
interface ArgumentLine {
	marker: Marker;
	text: string;
}
/** Uncolored wraps of one tool call's preview lines, so a delta only lays out what it changed. */
export interface PendingRowCache {
	width?: number;
	lines: { source: string; limit: number; rows: string[]; capped: boolean }[];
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

/** Wrap preview lines into at most `rowLimit` visual rows. */
export function pendingArgumentRows(
	lines: readonly ArgumentLine[],
	rowLimit: number,
	width: number,
	cache: PendingRowCache,
) {
	if (cache.width !== width) {
		cache.width = width;
		cache.lines = [];
	}
	cache.lines.length = lines.length;
	const rows: ArgumentLine[] = [];
	let capped = false;
	let runLimit = rowLimit;
	for (let i = 0; i < lines.length; i++) {
		const { marker, text } = lines[i];
		if (marker !== lines[i - 1]?.marker) {
			let next = i;
			while (lines[next]?.marker === marker) next++;
			const remaining = rowLimit - rows.length;
			// Like the source budget, leave replacement text half of the remaining rows.
			const reserve = marker === "- " && next < lines.length ? Math.ceil(remaining / 2) : 0;
			runLimit = rowLimit - reserve;
		}
		const limit = runLimit - rows.length;
		if (limit <= 0) {
			capped = true;
			continue;
		}
		const source = `${marker}${text}`;
		let entry = cache.lines[i];
		if (entry?.source !== source || entry.limit !== limit) {
			// Sanitized text can still carry SGR; without it, the only escape left in a row is the
			// reset added by clipping, which would end the card background.
			const plain = source.replace(/\x1b\[?[0-9;]*m?/g, "").replace(/\t/g, "   ");
			const wrapped = boundedWrap(plain, width, limit, true);
			entry = {
				source,
				limit,
				// Fit rows here, once per line: a wide grapheme can exceed a very narrow pane.
				rows: wrapped.lines.map((row) =>
					(visibleWidth(row) > width ? truncateToWidth(row, width, "") : row).replaceAll(
						"\x1b[0m",
						"",
					),
				),
				capped: wrapped.capped,
			};
			cache.lines[i] = entry;
		}
		capped ||= entry.capped;
		for (const row of entry.rows) rows.push({ marker, text: row });
	}
	return { rows, capped };
}
