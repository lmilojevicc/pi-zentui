import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import * as PiCodingAgent from "@earendil-works/pi-coding-agent";
import {
	Markdown,
	type MarkdownTheme,
	truncateToWidth,
	visibleWidth,
} from "@earendil-works/pi-tui";
import { componentColor } from "./component-colors.ts";
import type { ZentuiConfig } from "./config.ts";
import { opencodeRailGlyphs, resolveMessageRailGlyph } from "./rail-glyph.ts";
import {
	EDITOR_ACCENT_FALLBACK,
	EDITOR_BORDER_FALLBACK,
	renderStyleForSourceOrFallbackStrict,
	safeThemeFg,
} from "./style.ts";
import { surfaceEdge, surfaceRow } from "./surface.ts";
import {
	sanitizeRenderedUserMessageLines,
	sanitizeUserMessageSourceText,
} from "./user-message-osc.ts";

export type UserMessageStyleRenderInput = {
	text: string;
	width: number;
	theme?: Theme;
	config: ZentuiConfig;
	/** When the message was sent, already formatted; styles without a place for it ignore it. */
	time?: string;
	markdown?: {
		theme: MarkdownTheme;
		defaultTextStyle: ConstructorParameters<typeof Markdown>[4];
		options: ConstructorParameters<typeof Markdown>[5];
	};
};

function themeFg(theme: Theme | undefined, color: ThemeColor, text: string): string {
	return theme ? theme.fg(color, text) : text;
}

export function makeMarkdownTheme(theme: Theme | undefined): MarkdownTheme {
	return {
		// OMP Markdown also requires its host symbol palette and additional native hooks.
		...("describe" in Markdown.prototype ? PiCodingAgent.getMarkdownTheme() : {}),
		heading: (text) => themeFg(theme, "mdHeading", text),
		link: (text) => themeFg(theme, "mdLink", text),
		linkUrl: (text) => themeFg(theme, "mdLinkUrl", text),
		code: (text) => themeFg(theme, "mdCode", text),
		codeBlock: (text) => themeFg(theme, "mdCodeBlock", text),
		codeBlockBorder: (text) => themeFg(theme, "mdCodeBlockBorder", text),
		quote: (text) => themeFg(theme, "mdQuote", text),
		quoteBorder: (text) => themeFg(theme, "mdQuoteBorder", text),
		hr: (text) => themeFg(theme, "mdHr", text),
		listBullet: (text) => themeFg(theme, "mdListBullet", text),
		bold: (text) => (theme ? theme.bold(text) : text),
		italic: (text) => (theme ? theme.italic(text) : text),
		underline: (text) => (theme ? theme.underline(text) : text),
		strikethrough: (text) => (theme ? theme.strikethrough(text) : text),
	};
}

function renderMarkdown(input: UserMessageStyleRenderInput, width: number): readonly string[] {
	const { text, theme, markdown } = input;
	const transform = markdown?.options?.transform;
	const renderer = new Markdown(
		text,
		0,
		0,
		markdown?.theme ?? makeMarkdownTheme(theme),
		markdown?.defaultTextStyle ?? {
			color: (content) => themeFg(theme, "userMessageText", content),
		},
		// OMP's native Markdown uses the sixth argument for numeric code-block
		// indentation, not Pi's parser options. Leave its supported default intact.
		"describe" in Markdown.prototype
			? undefined
			: {
					...markdown?.options,
					preserveOrderedListMarkers: true,
					preserveBackslashEscapes: true,
					...(transform
						? {
								transform: (source: string, availableWidth: number) =>
									sanitizeUserMessageSourceText(transform(source, availableWidth)),
							}
						: {}),
				},
	);
	const lines = renderer.render(Math.max(1, width));
	return lines.length > 0 ? lines : [""];
}

function trimMarkdownPadding(line: string): string {
	return line.replace(/ +((?:\x1b\[[0-?]*[ -/]*[@-~])*)$/, "$1");
}

function fillLine(content: string, width: number): string {
	const truncated = truncateToWidth(content, Math.max(0, width), "");
	return `${truncated}${" ".repeat(Math.max(0, width - visibleWidth(truncated)))}`;
}

function accent(theme: Theme | undefined, config: ZentuiConfig, text: string): string {
	return theme
		? renderStyleForSourceOrFallbackStrict(
				theme,
				config.components.userMessages.colorSource,
				componentColor(config, "userMessages", "accent"),
				EDITOR_ACCENT_FALLBACK,
				text,
			)
		: text;
}

function border(theme: Theme | undefined, config: ZentuiConfig, text: string): string {
	return theme
		? renderStyleForSourceOrFallbackStrict(
				theme,
				config.components.userMessages.colorSource,
				componentColor(config, "userMessages", "border"),
				EDITOR_BORDER_FALLBACK,
				text,
			)
		: text;
}

/** The rail of Hatched header and Compact; the Outline and OpenCode rails follow `accent`. */
function rail(theme: Theme | undefined, config: ZentuiConfig, glyph: string): string {
	return theme
		? renderStyleForSourceOrFallbackStrict(
				theme,
				config.components.userMessages.colorSource,
				componentColor(config, "userMessages", "rail"),
				EDITOR_ACCENT_FALLBACK,
				glyph,
			)
		: glyph;
}

function dim(theme: Theme | undefined, text: string): string {
	return theme ? safeThemeFg(theme, "dim", text) : text;
}

/** The rows of a style without room for anything beside its text. */
function renderBare(input: UserMessageStyleRenderInput): string[] {
	const { width } = input;
	return renderMarkdown(input, width).map((line) => truncateToWidth(line, width, ""));
}

/** Text on Pi's message background has at least this many cells, or no panel is drawn. */
const MIN_PANEL_TEXT = 4;
/** A line or strip that carries the time keeps at least this many cells of its own. */
const MIN_LINE_BESIDE_TIME = 3;

/** The end of a top line of `width` cells: ` time `, unless too little of the line would be left. */
function lineTime(input: UserMessageStyleRenderInput, width: number): string {
	const { time = "" } = input;
	return time && width - visibleWidth(time) - 2 >= MIN_LINE_BESIDE_TIME ? ` ${time} ` : "";
}

/** Narrower than this, the text beside a time would be mostly line breaks. */
const MIN_TEXT_BESIDE_TIME = 16;

/** The body with the time at the end of its first row, or without it when there is no room. */
function renderTimedBody(input: UserMessageStyleRenderInput, width: number): string[] {
	const { time = "", theme } = input;
	const reserved = visibleWidth(time) + 2;
	if (!time || width - reserved < MIN_TEXT_BESIDE_TIME) return [...renderMarkdown(input, width)];
	const [first = "", ...rest] = renderMarkdown(input, width - reserved);
	// Bold and italic stay open where Markdown wraps them, and the next row opens them again.
	const end = theme ? "\x1b[22;23m" : "";
	return [`${fillLine(first, width - reserved)}${end}  ${dim(theme, time)}`, ...rest];
}

function renderOpencodeFilled(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config, time = "" } = input;
	if (width <= 0) return [""];
	const { copyFriendly, rail } = config.components.userMessages.styles["opencode-filled"];
	const railCell = copyFriendly ? "" : accent(theme, config, opencodeRailGlyphs(config, rail).rail);
	const railWidth = visibleWidth(railCell);
	const contentWidth = width - railWidth - 4;
	if (contentWidth < MIN_PANEL_TEXT) return renderBare(input);
	const row = (content: string) =>
		`${railCell}${surfaceRow(theme, "message", content ? `  ${content}` : "", width - railWidth)}`;
	if (!copyFriendly) return [row(""), ...renderTimedBody(input, contentWidth).map(row), row("")];
	// The time would end up in the copied text beside it, so it takes the empty row above.
	const top =
		time && visibleWidth(time) <= contentWidth
			? `${" ".repeat(contentWidth - visibleWidth(time))}${dim(theme, time)}`
			: "";
	return [row(top), ...renderMarkdown(input, contentWidth).map(row), row("")];
}

/** The top line of the Outline styles, with the time near its end. */
function timedRule(input: UserMessageStyleRenderInput): string {
	const { width, theme, config } = input;
	const time = lineTime(input, width - 1);
	const line = (cells: number) => border(theme, config, "─".repeat(cells));
	if (!time) return truncateToWidth(line(width), width, "");
	return `${line(width - visibleWidth(time) - 1)}${dim(theme, time)}${line(1)}`;
}

function renderFramed(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	const rail = `${accent(theme, config, resolveMessageRailGlyph(config, "framed"))} `;
	const contentWidth = Math.max(1, width - visibleWidth(rail));
	const body = renderMarkdown(input, contentWidth);
	const row = (line: string) => {
		const available = Math.max(0, width - visibleWidth(rail));
		return truncateToWidth(`${rail}${fillLine(line, available)}`, width, "");
	};
	const rule = truncateToWidth(border(theme, config, "─".repeat(width)), width, "");
	return [timedRule(input), row(""), ...body.map(row), row(""), rule];
}

function renderFramedCopyFriendly(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	const prefix = width > 1 ? " " : "";
	const body = renderMarkdown(input, width - prefix.length).map((line) =>
		fillLine(`${prefix}${line}`, width),
	);
	const rule = truncateToWidth(border(theme, config, "─".repeat(width)), width, "");
	return [timedRule(input), "", ...body, "", rule];
}

function renderCompact(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	const railCell = `${rail(theme, config, resolveMessageRailGlyph(config, "compact"))} `;
	const railWidth = visibleWidth(railCell);
	if (width <= railWidth) {
		return renderMarkdown(input, width).map((line) =>
			truncateToWidth(trimMarkdownPadding(line), width, ""),
		);
	}
	return renderTimedBody(input, width - railWidth).map((line) =>
		truncateToWidth(`${railCell}${trimMarkdownPadding(line)}`, width, ""),
	);
}

function renderLabeled(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config, time = "" } = input;
	if (width <= 0) return [""];
	if (width <= 2) return renderBare(input);

	const horizontalPadding = width >= 3 ? 1 : 0;
	const contentWidth = Math.max(1, width - horizontalPadding * 2);
	const body = renderMarkdown(input, contentWidth);
	const labelText = " User Prompt ";
	const label = accent(theme, config, labelText);
	let top: string;
	if (width >= visibleWidth(labelText) + 2) {
		const left = `${border(theme, config, "─")}${label}`;
		const remaining = Math.max(0, width - 1 - visibleWidth(labelText));
		const timeWidth = time ? visibleWidth(time) + 3 : 0;
		if (time && remaining >= timeWidth + 1) {
			const fillWidth = Math.max(0, remaining - timeWidth);
			top = `${left}${border(theme, config, "─".repeat(fillWidth))}${dim(
				theme,
				` ${time} `,
			)}${border(theme, config, "─")}`;
		} else {
			top = `${left}${border(theme, config, "─".repeat(remaining))}`;
		}
	} else {
		top = border(theme, config, "─".repeat(width));
	}
	const padding = " ".repeat(horizontalPadding);
	const row = (line: string) => `${padding}${fillLine(line, contentWidth)}${padding}`;
	const bottom = border(theme, config, "─".repeat(width));
	return [top, ...body.map(row), bottom];
}

/** One panel that starts and ends between two text rows, or with an empty one. */
function renderSlab(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	if (width - 4 < MIN_PANEL_TEXT) return renderBare(input);
	const row = (content: string) => surfaceRow(theme, "panel", content, width);
	const body = renderTimedBody(input, width - 4).map((line) => row(`  ${line}`));
	if (config.components.userMessages.styles.slab.padded) return [row(""), ...body, row("")];
	return [
		surfaceEdge(theme, "panel", "▄", width),
		...body,
		surfaceEdge(theme, "panel", "▀", width),
	];
}

/** A name tab and a time tab above the panel. */
function renderFolder(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config, time = "" } = input;
	if (width <= 0) return [""];
	const name = " You ";
	if (width - 2 < MIN_PANEL_TEXT) return renderBare(input);
	// Reversed, the letters take the terminal's background, which an accent is readable against.
	const nameTab = theme ? `\x1b[7m${accent(theme, config, theme.bold(name))}\x1b[27m` : name;
	const timeWidth = visibleWidth(time) + 2;
	const timeTab =
		time && name.length + timeWidth <= width
			? surfaceRow(
					theme,
					"raised",
					` ${theme ? safeThemeFg(theme, "muted", time) : time} `,
					timeWidth,
				)
			: "";
	return [
		`${nameTab}${timeTab}`,
		...renderMarkdown(input, width - 2).map((line) =>
			surfaceRow(theme, "panel", ` ${line}`, width),
		),
		surfaceEdge(theme, "panel", "▀", width),
	];
}

/** Compact below a badge and a hatched strip that ends in the time. */
function renderHatched(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	const glyph = rail(theme, config, resolveMessageRailGlyph(config, "hatched"));
	if (width <= 2) return renderBare(input);
	const text = renderMarkdown(input, width - 2).map((line) =>
		truncateToWidth(`${glyph} ${trimMarkdownPadding(line)}`, width, ""),
	);
	const badge = " USER ";
	const stripWidth = width - 2 - badge.length - 1;
	if (stripWidth < MIN_LINE_BESIDE_TIME) return text;
	const label = accent(theme, config, theme ? theme.bold(badge) : badge);
	const time = lineTime(input, stripWidth + 1).trimEnd();
	const strip = border(theme, config, "╱".repeat(stripWidth - visibleWidth(time)));
	return [
		`${glyph} ${surfaceRow(theme, "panel", label, badge.length)} ${strip}${dim(theme, time)}`,
		glyph,
		...text,
	];
}

const MESSENGER_MAX_WIDTH = 88;

/** A bubble at the right that hugs its text, below a line, a name and the time. */
function renderMessenger(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config, time = "" } = input;
	if (width <= 0) return [""];
	const widest = Math.min(
		width,
		Math.max(12, Math.min(MESSENGER_MAX_WIDTH, Math.floor(width * 0.78))),
	);
	if (widest - 2 < MIN_PANEL_TEXT) return renderBare(input);
	const lines = renderMarkdown(input, widest - 2).map(trimMarkdownPadding);
	const bubble = Math.max(1, ...lines.map((line) => visibleWidth(line))) + 2;
	const margin = " ".repeat(width - bubble);
	const name = "You";
	const label = time && name.length + 5 + visibleWidth(time) <= width ? `  ·  ${time}` : "";
	// Above the text of the bubble, or further left where it would not fit there.
	const start = Math.min(width - bubble + 1, width - name.length - visibleWidth(label));
	const title = accent(theme, config, theme ? theme.bold(name) : name);
	return [
		border(theme, config, "─".repeat(width)),
		`${" ".repeat(Math.max(0, start))}${title}${dim(theme, label)}`,
		...lines.map((line) => `${margin}${surfaceRow(theme, "panel", ` ${line}`, bubble)}`),
	];
}

export function userMessageStyleCacheKey(config: ZentuiConfig): string {
	const messages = config.components.userMessages;
	switch (messages.style) {
		case "opencode-filled": {
			const { copyFriendly, rail } = messages.styles["opencode-filled"];
			return [
				"opencode-filled",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				copyFriendly ? "" : opencodeRailGlyphs(config, rail).rail,
			].join("\0");
		}
		case "framed":
			return [
				"framed",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				componentColor(config, "userMessages", "border") ?? "<inherit>",
				resolveMessageRailGlyph(config, "framed"),
			].join("\0");
		case "framed-copy-friendly":
			return [
				"framed-copy-friendly",
				messages.colorSource,
				componentColor(config, "userMessages", "border") ?? "<inherit>",
			].join("\0");
		case "slab":
			return `slab\0${messages.styles.slab.padded}`;
		case "folder":
			return [
				"folder",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
			].join("\0");
		case "hatched":
			return [
				"hatched",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				componentColor(config, "userMessages", "border") ?? "<inherit>",
				componentColor(config, "userMessages", "rail") ?? "<inherit>",
				resolveMessageRailGlyph(config, "hatched"),
			].join("\0");
		case "messenger":
			return [
				"messenger",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				componentColor(config, "userMessages", "border") ?? "<inherit>",
			].join("\0");
		case "compact":
			return [
				"compact",
				messages.colorSource,
				componentColor(config, "userMessages", "rail") ?? "<inherit>",
				resolveMessageRailGlyph(config, "compact"),
			].join("\0");
		case "labeled":
			return [
				"labeled",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				componentColor(config, "userMessages", "border") ?? "<inherit>",
				"UserPrompt:v1",
			].join("\0");
	}
}

function renderSelectedUserMessageStyle(input: UserMessageStyleRenderInput): string[] {
	switch (input.config.components.userMessages.style) {
		case "opencode-filled":
			return renderOpencodeFilled(input);
		case "framed":
			return renderFramed(input);
		case "framed-copy-friendly":
			return renderFramedCopyFriendly(input);
		case "slab":
			return renderSlab(input);
		case "folder":
			return renderFolder(input);
		case "hatched":
			return renderHatched(input);
		case "messenger":
			return renderMessenger(input);
		case "compact":
			return renderCompact(input);
		case "labeled":
			return renderLabeled(input);
	}
}

export function renderUserMessageStyle(input: UserMessageStyleRenderInput): string[] {
	// Raw user input is a terminal trust boundary. Strip every source control,
	// including OSC 8; Markdown may add its own validated links afterward.
	return sanitizeRenderedUserMessageLines(
		renderSelectedUserMessageStyle({
			...input,
			text: sanitizeUserMessageSourceText(input.text),
		}),
	);
}
