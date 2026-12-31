import type { EditorComponent } from "@earendil-works/pi-tui";

export type EditorMouseEvent = Parameters<NonNullable<EditorComponent["handleMouse"]>>[0];
export type EditorMouseResult = {
	handled?: boolean;
	capture?: boolean;
	focus?: boolean;
	render?: boolean;
};
export type EditorMouseHandler = (event: EditorMouseEvent) => EditorMouseResult | undefined;

type Cell = { x: number; y: number };
export type EditorMouseLayout = { body: Cell[]; completion: Cell[] };
type RowTranslation = { x: number; y: number };
const layouts = new WeakMap<readonly string[], EditorMouseLayout>();
const translations = new WeakMap<string[], Map<number, RowTranslation>>();

/** Record only rows actually emitted, never infer positions from terminal text. */
export function rememberEditorMouseLayout(
	lines: string[],
	baseLines: readonly string[],
	bodyCount: number,
	completionCount: number,
	layout: EditorMouseLayout,
): void {
	const base = layouts.get(baseLines) ?? {
		body: Array.from({ length: bodyCount }, (_, index) => ({ x: 0, y: index + 1 })),
		completion: Array.from({ length: completionCount }, (_, index) => ({
			x: 0,
			y: bodyCount + 2 + index,
		})),
	};
	const rows = new Map<number, RowTranslation>();
	for (const section of ["body", "completion"] as const) {
		layout[section].forEach((cell, index) => {
			const source = base[section][index];
			if (source) rows.set(cell.y, { x: source.x - cell.x, y: source.y - cell.y });
		});
	}
	layouts.set(lines, layout);
	translations.set(lines, rows);
}

export function editorMouseCells(count: number, x: number, y: number): Cell[] {
	return Array.from({ length: count }, (_, index) => ({ x, y: y + index }));
}

export class EditorMouseForwarder {
	private width?: number;
	private height?: number;
	private rows?: Map<number, RowTranslation>;
	private leadingRows = 0;
	private pendingBounds?: { width: number; height: number };
	private captured?: RowTranslation;

	baseRendered<Lines extends readonly string[]>(width: number, lines: Lines): Lines {
		this.pendingBounds = { width, height: lines.length };
		return lines;
	}

	rendered(lines: string[], leadingRows = 0): string[] {
		this.width = this.pendingBounds?.width;
		this.height = this.pendingBounds?.height;
		this.rows = translations.get(lines);
		this.leadingRows = this.rows ? 0 : Math.max(0, leadingRows);
		return lines;
	}

	forward(
		receiver: object,
		handler: EditorMouseHandler,
		event: EditorMouseEvent,
	): EditorMouseResult | undefined {
		const row = this.rows ? (this.rows.get(event.y) ?? this.captured) : undefined;
		if (this.rows && !row) return undefined;
		if (!this.rows && !this.captured && this.leadingRows > 0 && event.y < this.leadingRows)
			return undefined;
		const translated =
			this.width === undefined
				? event
				: {
						...event,
						x: event.x + (row?.x ?? 0),
						y: event.y + (row?.y ?? -this.leadingRows),
						width: this.width,
						height: this.height ?? event.height,
					};
		const result = handler.call(receiver, translated);
		if (result?.capture) this.captured = row ?? { x: 0, y: 0 };
		if (event.type === "release") this.captured = undefined;
		return result;
	}
}
