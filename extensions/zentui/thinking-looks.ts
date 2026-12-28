import { type Component, Markdown, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { ThinkingIcon, ThinkingStepsMode } from "./config.ts";
import { endOf, firstSentence, type ThinkingPart, ThinkingText } from "./thinking-text.ts";

/*
 * Rail follows the thinking view of Grok Build: a rail, a moving light and the last three rows.
 * Calm tail and Steps are Zentui's own. All three keep one height while the model thinks.
 */

/*
 * The title and branches of Steps are adapted from pi-thinking-steps d0a59a4.
 *
 * MIT License
 *
 * Copyright (c) 2026 Marc Mironescu / FluxGear
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

export type ThinkingLookMode = Exclude<ThinkingStepsMode, "streaming">;
export type ThinkingLookTheme = {
	fg(
		color: "accent" | "success" | "dim" | "thinkingText" | "borderMuted" | "text",
		text: string,
	): string;
};
/** What one stretch of thinking shows right now. Read on every paint, so it may change freely. */
export type ThinkingLookView = Readonly<{
	mode: ThinkingLookMode;
	icon: ThinkingIcon;
	/** Every stretch is open. A click turns a single one around. */
	opened: boolean;
	/** Pi's "Hide thinking" is on: say that it thinks, not what. */
	quiet: boolean;
	/** Time spent, or undefined when nobody measured it, such as in a reopened session. */
	elapsed: number | undefined;
}>;
export type ThinkingShape = Readonly<{
	paddingX: number;
	theme: ConstructorParameters<typeof Markdown>[3];
	options?: ConstructorParameters<typeof Markdown>[5];
}>;

export const THINKING_TAIL_ROWS = 3;
/** Headings listed while the model works. Opening shows all of them. */
export const THINKING_LIVE_STEPS = 8;

const ICONS: Record<ThinkingIcon, string> = { none: "", star: "✻", dot: "•", edge: "" };
const TRAILING_SPACE = /[\t ]+((?:\x1b\[[0-9;]*m)*)$/;

const bold = (text: string) => `\x1b[1m${text}\x1b[22m`;
const cut = (text: string, width: number) =>
	visibleWidth(text) > width ? truncateToWidth(text, Math.max(0, width), "…") : text;
const isImage = (row: string) => row.includes("\x1b_G") || row.includes("\x1b]1337;File=");

export function thinkingDuration(milliseconds: number): string {
	const seconds = Math.max(1, Math.floor(milliseconds / 1000));
	if (seconds < 60) return `${seconds}s`;
	const pad = (value: number) => String(value).padStart(2, "0");
	if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${pad(seconds % 60)}s`;
	return `${Math.floor(seconds / 3600)}h ${pad(Math.floor(seconds / 60) % 60)}m`;
}

/** One stretch of thinking in one of Zentui's own styles. Anything that fails shows Pi's own rows. */
export class ThinkingLook implements Component {
	/** Turned around by a click, relative to every other stretch. */
	flipped = false;
	private live = false;
	private source: string | undefined;
	private native: Component | undefined;
	private shape: ThinkingShape | undefined;
	private readonly text = new ThinkingText();
	private parts: readonly ThinkingPart[] = [];
	private version = 0;
	private bodies: Markdown[] = [];
	private cache: { key: string; theme: ThinkingLookTheme; rows: string[] } | undefined;

	constructor(
		private readonly getView: () => ThinkingLookView,
		private readonly getTheme: () => ThinkingLookTheme,
	) {}

	update(native: Component, shape: ThinkingShape, source: string, live: boolean): this {
		if (shape.theme !== this.shape?.theme || shape.options !== this.shape?.options)
			this.bodies = [];
		if (source !== this.source || live !== this.live || shape.paddingX !== this.shape?.paddingX) {
			this.parts = this.text.read(source, live);
			this.version += 1;
		}
		this.native = native;
		this.shape = shape;
		this.source = source;
		this.live = live;
		return this;
	}

	/** Pi passes clicks to the innermost component first, so its own hide-on-click stays out. */
	handleMouse(event: { type?: string; button?: string }): { handled: boolean } | undefined {
		if (event.type !== "click" || event.button !== "left") return undefined;
		this.flipped = !this.flipped;
		return { handled: true };
	}

	render(width: number): string[] {
		try {
			const view = this.getView();
			const theme = this.getTheme();
			const ms = view.elapsed ?? 0;
			const { mode, icon, quiet } = view;
			const opened = view.opened !== this.flipped;
			const time =
				view.elapsed === undefined
					? ""
					: thinkingDuration(ms) + (this.live ? `/${this.beat(ms)}` : "");
			const key = [width, mode, icon, opened, quiet, this.live, time, this.version].join("|");
			if (this.cache?.key === key && this.cache.theme === theme) return this.cache.rows;
			const rows = this.draw(width, view, opened, theme);
			if (rows.some((row) => visibleWidth(row) > width)) throw new Error("too narrow");
			this.cache = { key, theme, rows };
			return rows;
		} catch {
			this.cache = undefined;
			return [...(this.native?.render(width) ?? [])];
		}
	}

	/** The light on the rail moves four times a second, as often as something repaints. */
	private beat(ms: number): number {
		return Math.floor(ms / 250);
	}

	/** Pi lays out the text, so code, lists and links look the way they do elsewhere. */
	private body(index: number, source: string, width: number, theme: ThinkingLookTheme): string[] {
		if (!source.trim()) return [];
		let markdown = this.bodies[index];
		if (!markdown) {
			const shape = this.shape;
			if (!shape) return [];
			markdown = new Markdown(
				source.trim(),
				0,
				0,
				shape.theme,
				{ color: (text) => this.getTheme().fg("thinkingText", text) },
				shape.options,
			);
			this.bodies[index] = markdown;
		} else markdown.setText(source.trim());
		return markdown
			.render(width)
			.map((row) =>
				isImage(row) ? theme.fg("dim", "[image]") : row.replace(TRAILING_SPACE, "$1"),
			);
	}

	private draw(
		width: number,
		view: ThinkingLookView,
		opened: boolean,
		theme: ThinkingLookTheme,
	): string[] {
		// The last column stays free, as in the tool rows; terminals mark a full row as wrapped.
		const full = width > 20 ? width - 1 : width;
		const { mode, live } = { mode: view.mode, live: this.live };
		const ms = view.elapsed ?? 0;
		const sign = ICONS[view.icon];
		// Titles and text share one column. "edge" is the column of Pi's own answers.
		const gap = view.icon === "edge" ? " ".repeat(this.shape?.paddingX ?? 0) : "  ";
		const inRail = mode === "rail" && !sign;
		const room = full - (mode === "rail" ? 2 : gap.length);
		const dim = (text: string) => theme.fg("dim", text);
		const plain = (text: string) => theme.fg("thinkingText", text);
		const titled = this.parts.filter((part) => part.title);
		const last = this.parts.at(-1);
		const topic = view.quiet && !opened ? "" : (titled.at(-1)?.title ?? "");

		const time = view.elapsed === undefined ? "" : thinkingDuration(ms);
		const lead = sign
			? `${theme.fg(live ? (Math.floor(ms / 500) % 2 ? "accent" : "dim") : "success", sign)} `
			: gap;
		const title = (() => {
			if (!live) return bold(theme.fg("text", time ? `Thought for ${time}` : "Thought"));
			const after = time ? dim(` · ${time}`) : "";
			const name = mode === "steps" ? "Thinking" : topic || "Thinking";
			return bold(theme.fg("text", cut(name, room - visibleWidth(after)))) + after;
		})();
		const steps =
			mode === "steps" && titled.length > 1 && !(view.quiet && !opened)
				? dim(` · ${titled.length} steps`)
				: "";

		if (!opened && (view.quiet || !live)) {
			const row = lead + title + steps;
			const about = view.quiet || live ? "" : topic || firstSentence(this.parts[0]?.body ?? "");
			const space = full - visibleWidth(row) - 3;
			return [
				cut(about && space > 3 ? `${row}${dim(" · ")}${plain(cut(about, space))}` : row, full),
			];
		}

		const head = cut(lead + title + steps, full);
		if (mode === "steps" && titled.length > 0) {
			return [head, ...this.steps(titled, gap, room, opened, theme)];
		}
		const rows = opened ? this.everything(room, theme) : this.tail(last, room, theme);
		if (mode !== "rail") {
			// Nothing to list yet: Steps waits with its title alone.
			if (mode === "steps" && !opened && rows.every((row) => !row)) return [head];
			return [head, ...rows.map((row) => (row ? gap + row : ""))];
		}
		const railed = inRail ? [cut(title, room), ...rows] : rows;
		const lit = live ? this.beat(ms) % Math.max(1, railed.length) : -1;
		return [
			...(inRail ? [] : [head]),
			...railed.map((row, index) => {
				const rail = theme.fg(index === lit ? "accent" : "borderMuted", "┃");
				return row ? `${rail} ${row}` : rail;
			}),
		];
	}

	/** Always the same number of rows, so nothing below moves while the model thinks. */
	private tail(part: ThinkingPart | undefined, width: number, theme: ThinkingLookTheme): string[] {
		const index = Math.max(0, this.parts.length - 1);
		const rows = this.body(index, endOf(part?.body ?? ""), width, theme)
			.filter((row) => visibleWidth(row) > 0)
			.slice(-THINKING_TAIL_ROWS);
		return [...rows, ...Array<string>(THINKING_TAIL_ROWS - rows.length).fill("")];
	}

	private everything(width: number, theme: ThinkingLookTheme): string[] {
		return this.parts.flatMap((part, index) => [
			...(index > 0 ? [""] : []),
			...(part.title ? [bold(theme.fg("text", cut(part.title, width)))] : []),
			...this.body(index, part.body, width, theme),
		]);
	}

	/** Branches start under the first letter of the title and reach the step they belong to. */
	private steps(
		titled: readonly ThinkingPart[],
		gap: string,
		room: number,
		opened: boolean,
		theme: ThinkingLookTheme,
	): string[] {
		const shown = opened ? titled : titled.slice(-THINKING_LIVE_STEPS);
		const earlier = titled.length - shown.length;
		const width = room - 3;
		const branch = (text: string) => gap + theme.fg("borderMuted", text);
		const intro = opened && this.parts[0] && !this.parts[0].title ? this.parts[0].body : "";
		return [
			...this.body(0, intro, width, theme).map((row) =>
				row ? `${branch("│  ")}${row}` : branch("│"),
			),
			...(earlier > 0
				? [`${branch("├─ ")}${theme.fg("dim", cut(`${earlier} earlier`, width))}`]
				: []),
			...shown.flatMap((part, index) => {
				const end = index === shown.length - 1;
				const strong = opened || (end && this.live);
				const body = opened ? this.body(this.parts.indexOf(part), part.body, width, theme) : [];
				return [
					branch(end ? "└─ " : "├─ ") +
						theme.fg(strong ? "text" : "thinkingText", cut(part.title, width)),
					...body.map((row) =>
						row ? `${branch(end ? "   " : "│  ")}${row}` : end ? "" : branch("│"),
					),
				];
			}),
		];
	}

	invalidate(): void {
		this.cache = undefined;
		this.bodies = [];
		this.native?.invalidate();
	}
}
