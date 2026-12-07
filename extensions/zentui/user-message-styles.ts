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
import { resolveUserMessageRailGlyph } from "./rail-glyph.ts";
import {
	EDITOR_ACCENT_FALLBACK,
	EDITOR_BORDER_FALLBACK,
	renderStyleForSourceOrFallbackStrict,
} from "./style.ts";
import {
	sanitizeRenderedUserMessageLines,
	sanitizeUserMessageSourceText,
} from "./user-message-osc.ts";

export type UserMessageStyleRenderInput = {
	text: string;
	width: number;
	theme?: Theme;
	config: ZentuiConfig;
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

function renderRail(theme: Theme | undefined, config: ZentuiConfig): string {
	return `${accent(theme, config, resolveUserMessageRailGlyph(config))} `;
}

function renderFramed(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	const rail = renderRail(theme, config);
	const contentWidth = Math.max(1, width - visibleWidth(rail));
	const body = renderMarkdown(input, contentWidth);
	const row = (line: string) => {
		const available = Math.max(0, width - visibleWidth(rail));
		return truncateToWidth(`${rail}${fillLine(line, available)}`, width, "");
	};
	const rule = truncateToWidth(border(theme, config, "─".repeat(width)), width, "");
	return [rule, row(""), ...body.map(row), row(""), rule];
}

function renderFramedCopyFriendly(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	const prefix = width > 1 ? " " : "";
	const body = renderMarkdown(input, width - prefix.length).map((line) =>
		fillLine(`${prefix}${line}`, width),
	);
	const rule = truncateToWidth(border(theme, config, "─".repeat(width)), width, "");
	return [rule, "", ...body, "", rule];
}

function renderCompact(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	const rail = renderRail(theme, config);
	const railWidth = visibleWidth(rail);
	if (width <= railWidth) {
		return renderMarkdown(input, width).map((line) =>
			truncateToWidth(trimMarkdownPadding(line), width, ""),
		);
	}
	const contentWidth = width - railWidth;
	return renderMarkdown(input, contentWidth).map((line) =>
		truncateToWidth(`${rail}${trimMarkdownPadding(line)}`, width, ""),
	);
}

function renderLabeled(input: UserMessageStyleRenderInput): string[] {
	const { width, theme, config } = input;
	if (width <= 0) return [""];
	if (width <= 2) {
		return renderMarkdown(input, width).map((line) => truncateToWidth(line, width, ""));
	}

	const horizontalPadding = width >= 5 ? 1 : 0;
	const contentWidth = Math.max(1, width - 2 - horizontalPadding * 2);
	const body = renderMarkdown(input, contentWidth);
	const top =
		width >= 9
			? `${border(theme, config, "╭─")}${accent(theme, config, " User ")}${border(
					theme,
					config,
					`${"─".repeat(Math.max(0, width - 9))}╮`,
				)}`
			: border(theme, config, `╭${"─".repeat(Math.max(0, width - 2))}╮`);
	const padding = " ".repeat(horizontalPadding);
	const side = (line: string) =>
		`${border(theme, config, "│")}${padding}${fillLine(line, contentWidth)}${padding}${border(
			theme,
			config,
			"│",
		)}`;
	const bottom = border(theme, config, `╰${"─".repeat(Math.max(0, width - 2))}╯`);
	return [top, ...body.map(side), bottom];
}

export function userMessageStyleCacheKey(config: ZentuiConfig): string {
	const messages = config.components.userMessages;
	switch (messages.style) {
		case "framed":
			return [
				"framed",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				componentColor(config, "userMessages", "border") ?? "<inherit>",
				resolveUserMessageRailGlyph(config),
			].join("\0");
		case "framed-copy-friendly":
			return [
				"framed-copy-friendly",
				messages.colorSource,
				componentColor(config, "userMessages", "border") ?? "<inherit>",
			].join("\0");
		case "compact":
			return [
				"compact",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				resolveUserMessageRailGlyph(config),
			].join("\0");
		case "labeled":
			return [
				"labeled",
				messages.colorSource,
				componentColor(config, "userMessages", "accent") ?? "<inherit>",
				componentColor(config, "userMessages", "border") ?? "<inherit>",
				"User:v1",
			].join("\0");
	}
}

function renderSelectedUserMessageStyle(input: UserMessageStyleRenderInput): string[] {
	switch (input.config.components.userMessages.style) {
		case "framed":
			return renderFramed(input);
		case "framed-copy-friendly":
			return renderFramedCopyFriendly(input);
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
