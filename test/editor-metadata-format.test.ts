import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import {
	defaultConfig as runtimeDefaults,
	type PolishedTuiConfig,
} from "../extensions/zentui/config";
import {
	type EditorMetadataValues,
	renderEditorMetadataTokens,
	sanitizeEditorMetadataText,
} from "../extensions/zentui/editor-metadata-format";
import { effectiveEditorPositions } from "../extensions/zentui/editor-templates";
import { parseFooterFormat } from "../extensions/zentui/footer-format";
import { composeEditorMetadataLine, renderPolishedEditorFrame } from "../extensions/zentui/ui";

const defaultConfig = structuredClone(runtimeDefaults);
defaultConfig.components.editor.colorSource = "theme";
defaultConfig.colorSources.editor = "theme";

function makeTheme(): Theme {
	return {
		fg(color: string, text: string) {
			return `[${color}]${text}`;
		},
		bold(text: string) {
			return text;
		},
		italic(text: string) {
			return text;
		},
		underline(text: string) {
			return text;
		},
	} as unknown as Theme;
}

function makeAnsiTheme(): Theme {
	return {
		fg(_color: string, text: string) {
			return `\x1b[31m${text}\x1b[39m`;
		},
		bold(text: string) {
			return text;
		},
		italic(text: string) {
			return text;
		},
		underline(text: string) {
			return text;
		},
	} as unknown as Theme;
}

const values: EditorMetadataValues = {
	model: "Model Label",
	modelId: "model-id",
	modelName: "Model Name",
	provider: "Provider",
	thinking: "high",
	sessionName: "Session",
	contextPercent: 26.8,
	contextWindow: 272_000,
	inputTokens: 76_000,
	outputTokens: 1_600,
	cacheHitRate: 73.4,
};

type Rest = [EditorMetadataValues, Theme, typeof defaultConfig];
const renderEditorMetadataFormat = (format: string, ...rest: Rest) =>
	renderEditorMetadataTokens(parseFooterFormat(sanitizeEditorMetadataText(format)), ...rest);

/** The bottom row as Outline fills it from one template. */
function renderZones(format: string, ...[values, theme, config]: Rest) {
	const own = structuredClone(config);
	own.components.editor.styles.opencode.metadataFormat = format;
	const { bottomLeft, bottomMiddle, bottomRight } = effectiveEditorPositions(own, "opencode");
	const draw = (tokens: typeof bottomLeft) =>
		renderEditorMetadataTokens(tokens, values, theme, config);
	return { left: draw(bottomLeft), middle: draw(bottomMiddle), right: draw(bottomRight) };
}

function render(format: string, overrides: Partial<EditorMetadataValues> = {}): string {
	return renderEditorMetadataFormat(
		format,
		{ ...values, ...overrides },
		makeTheme(),
		defaultConfig,
	);
}

describe("editor metadata templates", () => {
	it("renders all supported variables in both syntaxes", () => {
		expect(render(`$model|\${model_id}|$model_name|\${provider}|$thinking|\${session_name}`)).toBe(
			"[accent]Model Label[dim]|[accent]model-id[dim]|[accent]Model Name[dim]|[muted]Provider[dim]|[warning]high[dim]|[dim]Session",
		);
	});

	it("renders usage variables in both syntaxes without duplicating cache metadata", () => {
		expect(render(`$context | \${tokens} | $cache_hit`)).toBe(
			"[dim]26.8%/272k[dim] | [dim]↑76k ↓1.6k[dim] | [dim]73.4%",
		);
		expect(render(`\${context} | $tokens | \${cache_hit}`)).toBe(
			"[dim]26.8%/272k[dim] | [dim]↑76k ↓1.6k[dim] | [dim]73.4%",
		);
		expect(render("$tokens")).not.toContain("73.4%");
		expect(render("$cache_hit")).not.toMatch(/[↑↓]/);
		expect(render("($context)( · $tokens)( · $cache_hit)")).toBe(
			"[dim]26.8%/272k[dim] · [dim]↑76k ↓1.6k[dim] · [dim]73.4%",
		);
	});

	it("renders unavailable cache-hit metadata as zero", () => {
		expect(render("before( · $cache_hit)", { cacheHitRate: undefined })).toBe(
			"[dim]before[dim] · [dim]0.0%",
		);
	});

	it("uses conditional groups for optional values", () => {
		expect(render("$model( · $thinking)", { thinking: "off" })).toBe("[accent]Model Label");
		expect(render("$model( · $thinking)")).toBe("[accent]Model Label[dim] · [warning]high");
		expect(
			render("$model( · $model_name)( · $session_name)", { modelName: "", sessionName: "" }),
		).toBe("[accent]Model Label");
		expect(render("before((literal))after")).toBe("[dim]before[dim]literal[dim]after");
	});

	it("shows host fast-mode metadata without leaving punctuation when off", () => {
		expect(render("$model( · $fast_mode)", { fastMode: "fast" })).toBe(
			"[accent]Model Label[dim] · [accent]fast",
		);
		expect(render(`$model( · \${fast_mode})`, { fastMode: "ultrafast" })).toBe(
			"[accent]Model Label[dim] · [accent]ultrafast",
		);
		expect(render("$model( · $fast_mode)")).toBe("[accent]Model Label");
	});

	it("renders unknown variables and fill as empty", () => {
		expect(render("a$unknown-b$fill-c($unknown)($fill)")).toBe("[dim]a[dim]-b[dim]-c");
	});

	it("preserves the default layout and hides thinking when off", () => {
		expect(render(defaultConfig.editorMetadataFormat, { thinking: "off" })).toBe(
			"[accent]Model Label[dim] [muted]Provider",
		);
		expect(render(defaultConfig.editorMetadataFormat)).toBe(
			"[accent]Model Label[dim] [muted]Provider[dim] · [warning]high",
		);
	});

	it("routes semantic and neutral styles", () => {
		const config = {
			...defaultConfig,
			colors: {
				...defaultConfig.colors,
				editorModel: "success",
				editorProvider: "syntaxKeyword",
				editorThinking: "thinkingText",
				editorThinkingHigh: "thinkingHigh",
			},
		};
		const rendered = renderEditorMetadataFormat(
			"$model $model_id $model_name $provider $thinking $session_name literal",
			values,
			makeTheme(),
			config,
		);
		expect(rendered).toContain("[success]Model Label");
		expect(rendered).toContain("[success]model-id");
		expect(rendered).toContain("[success]Model Name");
		expect(rendered).toContain("[syntaxKeyword]Provider");
		expect(rendered).toContain("[thinkingHigh]high");
		expect(rendered).toContain("[dim]Session");
		expect(rendered).toContain("[dim] literal");
	});

	it("falls back to the shared thinking color", () => {
		const config = {
			...defaultConfig,
			colors: { ...defaultConfig.colors, editorThinking: "thinkingText" },
		};
		expect(
			renderEditorMetadataFormat("$thinking", { ...values, thinking: "low" }, makeTheme(), config),
		).toBe("[thinkingText]low");
	});

	it.each([
		[
			{
				editorThinking: "thinkingText",
				editorThinkingXhigh: "thinkingXhigh",
				editorThinkingMax: "thinkingMax",
			},
			"thinkingMax",
		],
		[{ editorThinking: "thinkingText", editorThinkingXhigh: "thinkingXhigh" }, "thinkingXhigh"],
		[{ editorThinking: "thinkingText" }, "thinkingText"],
	] as const)("resolves max thinking through its compatibility chain", (colors, expected) => {
		const config = {
			...defaultConfig,
			colors: { ...defaultConfig.colors, ...colors },
		};
		expect(
			renderEditorMetadataFormat("$thinking", { ...values, thinking: "max" }, makeTheme(), config),
		).toBe(`[${expected}]max`);
	});

	it.each(["opencode", "opencode-copy-friendly"] as const)(
		"plumbs usage metadata through the %s frame",
		(style) => {
			const config = structuredClone(defaultConfig);
			config.components.editor.style = style;
			config.components.editor.styles[style].metadataFormat = "$context $tokens $cache_hit";
			const frame = renderPolishedEditorFrame({
				width: 120,
				editorLines: ["typed text"],
				uiTheme: makeTheme(),
				config,
				modelMeta: {
					modelLabel: values.model,
					providerLabel: values.provider,
					contextPercent: values.contextPercent,
					contextWindow: values.contextWindow,
					inputTokens: values.inputTokens,
					outputTokens: values.outputTokens,
					cacheHitRate: values.cacheHitRate,
				},
			});
			const rendered = frame.join("\n");
			expect(rendered).toContain("26.8%/272k");
			expect(rendered).toContain("↑76k ↓1.6k");
			expect(rendered).toContain("73.4%");
		},
	);

	it("sanitizes literals and values without collapsing ordinary spaces", () => {
		const rendered = render(
			"\u001b]8;;https://example.com/$provider\u0007lit\u001b]8;;\u0007  x\n\ty:$model",
			{
				model: "\u001b]8;;https://example.com\u0007bad\u001b]8;;\u0007\r\n  model\u0000",
			},
		);
		expect(rendered).toBe("[dim]lit  x y:[accent]bad   model");
		expect(rendered).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
	});
});

describe("editor metadata zones", () => {
	it("keeps no-fill rendering byte-for-byte equivalent", () => {
		const format = "$model( · $provider)(nested $fill)";
		const legacy = renderEditorMetadataFormat(format, values, makeTheme(), defaultConfig);
		const zones = renderZones(format, values, makeTheme(), defaultConfig);
		expect(zones).toEqual({ left: legacy, middle: "", right: "" });
		expect(composeEditorMetadataLine(zones, undefined, 5)).toBe(legacy);
	});

	it("keeps nested fill non-structural when a top-level fill creates zones", () => {
		expect(renderZones("$model$fill(nested $fill)", values, makeTheme(), defaultConfig)).toEqual({
			left: "[accent]Model Label",
			middle: "",
			right: "",
		});
	});

	it("aligns one-fill left and right zones", () => {
		expect(
			composeEditorMetadataLine({ left: "left", middle: "", right: "right" }, undefined, 12),
		).toBe("left   right");
	});

	it("centers the middle within the available gap", () => {
		expect(
			composeEditorMetadataLine({ left: "LLLLLLLLLL", middle: "MMM", right: "R" }, undefined, 20),
		).toBe("LLLLLLLLLL   MMM   R");
	});

	it("drops conditional empty zones and keeps content after extra fills on the right", () => {
		const conditional = renderZones(
			"$model$fill( · $session_name)$fill($context)",
			{ ...values, sessionName: "" },
			makeTheme(),
			defaultConfig,
		);
		expect(conditional).toEqual({
			left: "[accent]Model Label",
			middle: "",
			right: "[dim]26.8%/272k",
		});

		const extra = renderZones(
			"$model$fill$provider$fill$thinking$fill$session_name",
			values,
			makeTheme(),
			defaultConfig,
		);
		expect(extra).toEqual({
			left: "[accent]Model Label",
			middle: "[muted]Provider",
			right: "[warning]high[dim]Session",
		});
	});

	it("omits an unfittable middle instead of truncating it", () => {
		const line = composeEditorMetadataLine(
			{ left: "left", middle: "middle", right: "right" },
			undefined,
			11,
		);
		expect(line).toBe("left  right");
		expect(line).not.toContain("middle");
	});

	it("reserves operational right status, then configured left, then configured right", () => {
		const wide = composeEditorMetadataLine(
			{ left: "left", middle: "", right: "right" },
			"INSERT",
			24,
		);
		expect(visibleWidth(wide)).toBe(24);
		expect(wide.endsWith("right INSERT")).toBe(true);

		expect(
			stripVTControlCharacters(
				composeEditorMetadataLine(
					{ left: "left-long", middle: "middle", right: "configured-right" },
					"INSERT",
					12,
				),
			),
		).toBe("left- INSERT");
		expect(
			stripVTControlCharacters(
				composeEditorMetadataLine({ left: "left", middle: "", right: "right" }, "INSERT", 4),
			),
		).toBe("INSE");
	});

	it("keeps ANSI, CJK, combining marks, and emoji within the cell budget", () => {
		const line = composeEditorMetadataLine(
			{
				left: "\x1b[31m界e\u0301👩‍💻abcdef\x1b[0m",
				middle: "中🙂",
				right: "右🙂tail",
			},
			"INSERT",
			22,
		);
		expect(visibleWidth(line)).toBeLessThanOrEqual(22);
		const plain = stripVTControlCharacters(line);
		expect(plain).toContain("界e\u0301👩‍💻");
		expect(plain).toContain("INSERT");
		expect(plain).not.toContain("�");
	});

	it.each([
		["opencode", 2, 0, "regular-left", "regular-right"],
		["opencode-copy-friendly", 1, 1, "copy-left", "copy-right"],
	] as const)(
		"uses the %s metadata format and its chrome budget",
		(style, chromeWidth, endWidth, expectedLeft, expectedRight) => {
			const config = structuredClone(defaultConfig);
			config.components.editor.style = style;
			config.components.editor.styles.opencode.metadataFormat =
				"regular-left$" + "{fill}regular-right";
			config.components.editor.styles["opencode-copy-friendly"].metadataFormat =
				"copy-left$" + "{fill}copy-right";
			const width = 40;
			const frame = renderPolishedEditorFrame({
				width,
				editorLines: ["draft"],
				uiTheme: makeAnsiTheme(),
				config,
				modelMeta: { modelLabel: "model", providerLabel: "provider" },
			});
			const metadata = frame.find(
				(line) => line.includes(expectedLeft) && line.includes(expectedRight),
			);
			expect(metadata).toBeDefined();
			const plain = stripVTControlCharacters(metadata ?? "");
			expect(plain.indexOf(expectedLeft)).toBe(chromeWidth);
			// Both edges keep the same margin, so the row lines up with the draft.
			expect(plain.length).toBe(width - endWidth);
			expect(plain.endsWith(expectedRight)).toBe(true);
		},
	);
});

describe("sanitizeEditorMetadataText", () => {
	it("removes SGR and BEL while preserving regular spaces", () => {
		expect(sanitizeEditorMetadataText("a  b\r\n\tc\u0000\u0007\u001b[31md\u001b[0m")).toBe(
			"a  b cd",
		);
	});

	it("preserves hyperlink labels between ST-terminated OSC 8 sequences", () => {
		expect(
			sanitizeEditorMetadataText(
				"before \u001b]8;;https://example.com\u001b\\visible label\u001b]8;;\u001b\\ after",
			),
		).toBe("before visible label after");
	});

	it("removes C1 OSC, DCS, and CSI payloads", () => {
		expect(
			sanitizeEditorMetadataText(
				"a\u009d8;;https://example.com\u009cb\u0090hidden payload\u009cc\u009b31md",
			),
		).toBe("abcd");
	});

	it("resumes after CAN or SUB cancels ESC-prefixed control sequences", () => {
		expect(sanitizeEditorMetadataText("safe\u001b]8;;url\u0018 visible")).toBe("safe visible");
		expect(sanitizeEditorMetadataText("safe\u001bPpayload\u001a visible")).toBe("safe visible");
		expect(sanitizeEditorMetadataText("safe\u001b[31\u0018 visible")).toBe("safe visible");
		expect(sanitizeEditorMetadataText("safe\u001b[31\u001a visible")).toBe("safe visible");
	});

	it("resumes after CAN or SUB cancels C1 control sequences", () => {
		expect(sanitizeEditorMetadataText("safe\u009d8;;url\u001a visible")).toBe("safe visible");
		expect(sanitizeEditorMetadataText("safe\u0090payload\u0018 visible")).toBe("safe visible");
		expect(sanitizeEditorMetadataText("safe\u009b31\u0018 visible")).toBe("safe visible");
		expect(sanitizeEditorMetadataText("safe\u009b31\u001a visible")).toBe("safe visible");
	});

	it("drops unterminated control sequences conservatively", () => {
		expect(sanitizeEditorMetadataText("safe\u001b]8;;https://example.com/unsafe")).toBe("safe");
		expect(sanitizeEditorMetadataText("safe\u0090unsafe payload")).toBe("safe");
		expect(sanitizeEditorMetadataText("safe\u009b31")).toBe("safe");
	});

	it("normalizes NEL, line separators, and paragraph separators", () => {
		expect(sanitizeEditorMetadataText("a\u0085\u2028\u2029b  c")).toBe("a b  c");
	});
});

describe("Opencode conditional join separator", () => {
	it.each(["opencode", "opencode-copy-friendly"] as const)(
		"joins both entry paths and the %s frame without legacy sep output",
		(style) => {
			const config = structuredClone(defaultConfig);
			config.components.editor.style = style;
			config.components.editor.styles[style].metadataFormat = "$session_name$join_sep$model_name";
			for (const [sessionName, modelName, expected] of [
				["Session", "", "Session"],
				["", "Model", "Model"],
				["Session", "Model", "Session · Model"],
				["", "", ""],
			]) {
				const inputs = { ...values, sessionName, modelName };
				const output = renderEditorMetadataFormat(
					config.components.editor.styles[style].metadataFormat,
					inputs,
					makeAnsiTheme(),
					config,
				);
				expect(stripVTControlCharacters(output)).toBe(expected);
				expect(
					renderZones(
						config.components.editor.styles[style].metadataFormat,
						inputs,
						makeAnsiTheme(),
						config,
					),
				).toEqual({ left: output, middle: "", right: "" });
				const frame = renderPolishedEditorFrame({
					width: 100,
					editorLines: ["draft"],
					uiTheme: makeAnsiTheme(),
					config,
					modelMeta: { modelLabel: "", modelName, providerLabel: "", sessionName },
				});
				if (expected) expect(stripVTControlCharacters(frame.join("\n"))).toContain(expected);
				else expect(stripVTControlCharacters(frame.join("\n"))).not.toContain("·");
			}
			expect(
				renderEditorMetadataFormat(
					"$session_name$sep$separator$model_name",
					{ ...values, modelName: "Model" },
					makeTheme(),
					config,
				),
			).toBe("[dim]Session[accent]Model");
			expect(
				renderEditorMetadataFormat(
					"$session_name$join_sep$model_name",
					{ ...values, modelName: "Model" },
					makeTheme(),
					config,
				),
			).toBe("[dim]Session[dim] · [accent]Model");
		},
	);

	it("preserves custom SGR/hyperlinks and drops styled whitespace in nested local joins", () => {
		const config = structuredClone(defaultConfig);
		config.components.editor.styles.opencode.variables = { build: "pkg.build", blank: "pkg.blank" };
		const custom = "\x1b[32m\x1b]8;;https://example.com/\x07界\x1b]8;;\x07\x1b[0m";
		const inputs = {
			...values,
			customVariables: new Map([
				["pkg.build", custom],
				["pkg.blank", "\x1b[31m \x1b[0m"],
			]),
			provider: "",
			thinking: "off",
		};
		const output = renderEditorMetadataFormat(
			"$session_name$join_sep($provider$join_sep($blank$join_sep$build))$join_sep$thinking",
			inputs,
			makeAnsiTheme(),
			config,
		);
		expect(stripVTControlCharacters(output)).toBe("Session · 界");
		expect(output).toContain(custom);
		expect(
			renderEditorMetadataFormat("before( $join_sep )after", inputs, makeAnsiTheme(), config),
		).toBe("\x1b[31mbefore\x1b[39m\x1b[31mafter\x1b[39m");
		expect(
			stripVTControlCharacters(
				renderEditorMetadataFormat("(literal$join_sep other)", inputs, makeAnsiTheme(), config),
			),
		).toBe("literal ·  other");
		expect(
			stripVTControlCharacters(
				renderEditorMetadataFormat(
					"$session_name($join_sep$build)",
					inputs,
					makeAnsiTheme(),
					config,
				),
			),
		).toBe("Session界");
		const zones = renderZones(
			"$session_name$join_sep$fill$join_sep$build$fill$blank$join_sep",
			inputs,
			makeAnsiTheme(),
			config,
		);
		expect(
			Object.fromEntries(
				Object.entries(zones).map(([name, text]) => [name, stripVTControlCharacters(text)]),
			),
		).toEqual({ left: "Session", middle: "界", right: "" });
	});
});

describe("adaptive editor thinking colors", () => {
	function adaptiveConfig(style: "opencode" | "opencode-copy-friendly" = "opencode") {
		const config = structuredClone(defaultConfig);
		config.components.editor.style = style;
		config.components.editor.borderColorMode = "adaptive";
		return config;
	}

	function renderFrame(
		config: PolishedTuiConfig,
		thinkingLevel: string,
		borderColor?: (text: string) => string,
		shellMode = false,
	): string {
		return renderPolishedEditorFrame({
			width: 80,
			editorLines: ["draft"],
			uiTheme: makeTheme(),
			config,
			modelMeta: { modelLabel: "Model Label", providerLabel: "Provider" },
			thinkingLevel,
			borderColor,
			shellMode,
		}).join("\n");
	}

	it.each(["opencode", "opencode-copy-friendly"] as const)(
		"keeps adaptive %s borders and thinking labels on the same theme callback",
		(style) => {
			const config = adaptiveConfig(style);
			config.colors = {
				...config.colors,
				editorBorder: "error",
				editorThinkingHigh: "success",
			};
			const adaptive = renderFrame(config, "high", (text) => `\x1b[36m${text}\x1b[0m`);
			expect(adaptive).toContain("\x1b[36m─");
			expect(adaptive).toContain("\x1b[36mhigh\x1b[0m");
			expect(adaptive).not.toContain("[success]high");

			const staticConfig = structuredClone(config);
			staticConfig.components.editor.borderColorMode = "static";
			const staticFrame = renderFrame(staticConfig, "high", (text) => `\x1b[36m${text}\x1b[0m`);
			expect(staticFrame).toContain("[success]high");
			expect(staticFrame).not.toContain("\x1b[36mhigh");
		},
	);

	it("falls back to the static border color when the adaptive callback fails", () => {
		const config = adaptiveConfig();
		config.colors = {
			...config.colors,
			editorBorder: "error",
			editorThinkingHigh: "success",
		};
		for (const failedBorderColor of [
			undefined,
			() => {
				throw new Error("adaptive color failed");
			},
			(() => 42) as unknown as (text: string) => string,
		]) {
			const fallback = renderFrame(config, "high", failedBorderColor);
			expect(fallback).toContain("[error]high");
			expect(fallback).not.toContain("[success]high");
		}
	});

	it.each(["opencode", "opencode-copy-friendly"] as const)(
		"uses terminal adaptive colors for %s borders and thinking labels",
		(style) => {
			const config = adaptiveConfig(style);
			config.components.editor.colorSource = "terminal";
			for (const [level, ansi] of [
				["high", "\x1b[33m"],
				["max", "\x1b[91m"],
				["persistent", "\x1b[1;33m"],
			] as const) {
				const output = renderFrame(config, level, (text) => `[theme]${text}`);
				expect(output).toContain(`${ansi}─`);
				expect(output).toContain(`${ansi}${level}\x1b[0m`);
				expect(output).not.toContain("[theme]");
			}
		},
	);

	it("uses configured terminal adaptive thinking colors for borders and labels", () => {
		const config = adaptiveConfig();
		config.components.editor.colorSource = "terminal";
		config.colors = { ...config.colors, editorThinkingMax: "bright-purple" };
		const output = renderFrame(config, "max");
		expect(output).toContain("\x1b[95m─");
		expect(output).toContain("\x1b[95mmax\x1b[0m");
	});

	it.each(["opencode", "opencode-copy-friendly"] as const)(
		"keeps an explicit empty terminal adaptive thinking style unstyled in %s",
		(style) => {
			const config = adaptiveConfig(style);
			config.components.editor.colorSource = "terminal";
			config.colors = { ...config.colors, editorThinkingMax: "" };
			const output = renderFrame(config, "max");
			expect(output).toContain("max");
			expect(output).not.toMatch(/\x1b\[[0-9;]*mmax/);
			expect(output.split("\n")[0]).toBe("─".repeat(80));
		},
	);

	it.each(["opencode", "opencode-copy-friendly"] as const)(
		"uses the shell color in shell mode for terminal adaptive %s borders and labels",
		(style) => {
			const config = adaptiveConfig(style);
			config.components.editor.colorSource = "terminal";
			config.components.editor.colors = { shellRail: "bright-green" };
			const output = renderFrame(config, "high", undefined, true);
			expect(output).toContain("\x1b[92m─");
			expect(output).toContain("\x1b[92mhigh\x1b[0m");
			expect(output).not.toContain("\x1b[33mhigh");
		},
	);

	it.each(["", "off"])(
		"keeps terminal adaptive borders static and omits inactive thinking level %s",
		(thinkingLevel) => {
			const config = adaptiveConfig();
			config.components.editor.colorSource = "terminal";
			const output = renderFrame(config, thinkingLevel, (text) => `[theme]${text}`);
			expect(output).toContain("\x1b[90m─");
			expect(output).not.toContain("[theme]");
			expect(output).not.toContain("off");
		},
	);
});
