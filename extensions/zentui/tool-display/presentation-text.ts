import {
	type Component,
	Text,
	truncateToWidth,
	visibleWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import { boundedContentLines, boundedWrap, MAX_PREVIEW_LINE_CHARS, safeWidth } from "./bounds.ts";

// Foreground-only SGR, i.e. the form the painter emits. `\x1b[0m`/attribute codes come
// from truncation or the caller and are real content, so they never match.
const FOREGROUND_ALL = /\x1b\[(?:3[0-7]|9[0-7]|39|38;5;\d{1,3}|38;2;\d{1,3};\d{1,3};\d{1,3})m/g;
/**
 * `wrapSingleLine` can push a row that holds only SGR bytes when a space token fills a
 * row exactly and the next token is wider than the row: the escape-only row is padded
 * into a blank transcript line. It is a pi-tui wrapping artifact shared by every
 * colored row (the legacy accent row too), so the production component drops those
 * rows; visible text, wraps, and trailing blank lines are unchanged.
 *
 * A colorless whitespace row counts too: when a color is active across a leading space
 * run, the artifact row can come out as padding alone, with the SGR already closed.
 * Genuine blank source lines are protected by the caller, which only drops a row where
 * the uncolored wrap has a visible row at the same position.
 */
function isEscapeOnlyRow(row: string): boolean {
	const rest = row.replace(FOREGROUND_ALL, "");
	return rest.indexOf("\x1b") < 0 && rest.trim() === "";
}
/*
 * Row arrays are shared, not copied: Pi reuses everything it built from an array it has already
 * seen, so returning a new array for unchanged rows makes the host lay out the whole transcript
 * again on every frame. Treat rendered rows as read-only, as Pi's component contract requires.
 */
/**
 * Rows from a layout that already fits them to the width, kept until the width changes or the
 * host invalidates.
 */
export class FittedRows implements Component {
	private readonly build: (width: number) => string[];
	private layout?: { width: number; rows: string[] };
	constructor(build: (width: number) => string[]) {
		this.build = build;
	}
	invalidate(): void {
		this.layout = undefined;
	}
	render(width: number): string[] {
		if (this.layout?.width !== width) this.layout = { width, rows: this.build(width) };
		return this.layout.rows;
	}
}
/** Rows computed from another component's rows, again only when that component's rows change. */
export class DerivedRows implements Component {
	private readonly source: Component;
	private readonly derive: (rows: readonly string[], width: number) => readonly string[];
	private layout?: { width: number; source: readonly string[]; rows: readonly string[] };
	constructor(
		source: Component,
		derive: (rows: readonly string[], width: number) => readonly string[],
	) {
		this.source = source;
		this.derive = derive;
	}
	invalidate(): void {
		this.layout = undefined;
		this.source.invalidate();
	}
	render(rawWidth: number): readonly string[] {
		const width = safeWidth(rawWidth);
		if (!width) return [];
		const source = this.source.render(width);
		if (this.layout?.width !== width || this.layout.source !== source)
			this.layout = { width, source, rows: this.derive(source, width) };
		return this.layout.rows;
	}
}
const MAX_ROWS = 20_000;
/** Native Text in the normal domain; bounds are checked before native wrapping allocates rows. */
export class PresentationText extends Text {
	private source: string;
	private layout?: { width: number; lines: string[] };
	constructor(text = "") {
		super(text, 0, 0);
		this.source = text;
	}
	setText(text: string): void {
		this.layout = undefined;
		this.source = text;
		super.setText(text);
	}
	/**
	 * Drop only the wrap artifact rows. The uncolored wrap is the reference: a row is
	 * droppable only while the colored rows are longer than it and only where that
	 * reference row has visible text, so a real blank line (including one a trailing
	 * newline produces) always survives.
	 */
	private settleRows(rows: string[], source: string, width: number): string[] {
		// An uncolored source cannot produce the wrap artifact, so skip the reference wrap.
		if (source.indexOf("\x1b") < 0 || !rows.some(isEscapeOnlyRow)) return rows;
		const plainText = source.replace(/\x1b\[[0-9;]*m/g, "");
		const plain = wrapTextWithAnsi(plainText.replace(/\t/g, "   "), width);
		let excess = rows.length - plain.length;
		if (excess <= 0) return rows;
		const kept: string[] = [];
		let cursor = 0;
		for (const row of rows) {
			const plainRow = plain[cursor];
			const droppable =
				excess > 0 && isEscapeOnlyRow(row) && (plainRow === undefined || plainRow.trim() !== "");
			if (droppable) excess--;
			else {
				kept.push(row);
				cursor++;
			}
		}
		return kept.length > 0 ? kept : rows;
	}
	invalidate(): void {
		this.layout = undefined;
		super.invalidate();
	}
	private rememberLayout(width: number, lines: string[]): string[] {
		this.layout = { width, lines };
		return lines;
	}
	/** Truncate over-wide rows and drop the wrap artifact; shared by both render paths. */
	private finishRows(rows: readonly string[], width: number): string[] {
		return this.settleRows(
			rows.map((line) => (visibleWidth(line) > width ? truncateToWidth(line, width, "") : line)),
			this.source,
			width,
		);
	}
	/**
	 * Row-bounded render: wrap every line with an explicit row budget so a pathological
	 * source can never allocate more than `MAX_ROWS` rows plus the omission notice.
	 */
	private renderBounded(lines: readonly string[], width: number, capped: boolean): string[] {
		const wrapped: string[] = [];
		let exhausted = capped;
		for (const line of lines) {
			if (wrapped.length >= MAX_ROWS) {
				exhausted = true;
				break;
			}
			const next = boundedWrap(line.replace(/\t/g, "   "), width, MAX_ROWS - wrapped.length, true);
			exhausted ||= next.capped;
			for (const row of next.lines) wrapped.push(row);
		}
		if (!exhausted) {
			super.setText(this.source);
			return this.finishRows(super.render(width), width);
		}
		const shown = wrapped.slice(0, MAX_ROWS);
		super.setText(
			`${shown.join("\n")}\n${truncateToWidth("… (preview output omitted)", width, "")}`,
		);
		return this.finishRows(super.render(width), width);
	}
	render(rawWidth: number): string[] {
		const width = safeWidth(rawWidth);
		if (!width) return [];
		// Cache only after safety validation; setters and host invalidation clear it.
		if (this.layout?.width === width) return this.layout.lines;
		const input = boundedContentLines(this.source, MAX_ROWS);
		// The bounded pre-pass exists to build a capped row set. Prove it is unnecessary
		// with one cheap visible-width scan and a row-count estimate instead of wrapping
		// twice on every repaint; the estimate only triggers, the row count is the guard.
		const columns = Math.min(MAX_PREVIEW_LINE_CHARS + 128, width * MAX_ROWS);
		const estimateLimit = Math.max(1, Math.floor(MAX_ROWS / 2));
		let needsBound = input.capped || input.lines.length > MAX_ROWS;
		if (!needsBound) {
			let estimate = 0;
			for (const line of input.lines) {
				const lineWidth = visibleWidth(line);
				if (lineWidth > columns) {
					needsBound = true;
					break;
				}
				estimate += Math.max(1, Math.ceil(lineWidth / width));
				if (estimate > estimateLimit) {
					needsBound = true;
					break;
				}
			}
		}
		if (needsBound)
			return this.rememberLayout(width, this.renderBounded(input.lines, width, input.capped));
		super.setText(this.source);
		const rows = this.finishRows(super.render(width), width);
		// Only bounded sources skip the pre-pass; a row count over the budget still takes
		// the capped path, so the fast path can never bypass the cap.
		if (rows.length > MAX_ROWS)
			return this.rememberLayout(width, this.renderBounded(input.lines, width, true));
		return this.rememberLayout(width, rows);
	}
}
