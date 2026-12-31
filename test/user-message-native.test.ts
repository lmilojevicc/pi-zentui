import { stripVTControlCharacters } from "node:util";
import {
	getMarkdownTheme,
	initTheme,
	type Theme,
	UserMessageComponent,
} from "@earendil-works/pi-coding-agent";
import {
	Box,
	getCapabilities,
	type Markdown,
	resetCapabilitiesCache,
	Text,
	visibleWidth,
} from "@earendil-works/pi-tui";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
	defaultConfig,
	USER_MESSAGE_STYLES,
	type UserMessageStyle,
} from "../extensions/zentui/config";
import { installUserMessageStyle } from "../extensions/zentui/user-message";

// Pi themes bake capabilities during initialization; native ESM dependencies can
// have a separate cache from Vitest's imports. Set the environment before either
// module graph loads, including terminal hints for hosts predating PI_* flags.
const restoreEnvironment = vi.hoisted(() => {
	const overrides = {
		PI_HYPERLINKS: "1",
		PI_TRUE_COLOR: "1",
		COLORTERM: "truecolor",
		TERM: "xterm-256color",
		TERM_PROGRAM: "kitty",
		TMUX: undefined,
	};
	const previous = Object.fromEntries(Object.keys(overrides).map((key) => [key, process.env[key]]));
	for (const [key, value] of Object.entries(overrides)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	return () => {
		for (const [key, value] of Object.entries(previous)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	};
});
initTheme("dark", false);
const cleanups: Array<() => void> = [];
afterEach(() => {
	for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});
afterAll(() => {
	restoreEnvironment();
	resetCapabilitiesCache();
});
const plain = (rows: readonly string[]) => stripVTControlCharacters(rows.join("\n"));
type Transform = (
	text: string,
	context: { messageType: string; isStreaming: boolean; availableWidth: number },
) => string;
function message(text: string, transformers: Transform[] = [], markdownTheme = getMarkdownTheme()) {
	return Reflect.construct(UserMessageComponent, [
		text,
		markdownTheme,
		1,
		transformers,
	]) as UserMessageComponent;
}
function install(style: UserMessageStyle, theme?: Theme) {
	const config = structuredClone(defaultConfig);
	config.components.userMessages.style = style;
	cleanups.push(
		installUserMessageStyle(
			() => theme,
			() => config,
		),
	);
	return config;
}
function nativeMarkdownChild(result: UserMessageComponent): Markdown {
	const child = result.children[0];
	// Pi 1.0 renders Markdown directly; older Pi wraps it in a Box.
	const markdown = child.constructor.name === "Markdown" ? child : (child as Box).children[0];
	expect(markdown.constructor.name).toBe("Markdown");
	return markdown as Markdown;
}
const nativeOptions = Reflect.get(nativeMarkdownChild(message("test")), "options");
const supportsNativeOptions = Boolean(nativeOptions);
const supportsNativeTransform = typeof nativeOptions?.transform === "function";
// Markdown's direct option and UserMessage's registered chain are separate APIs.
const supportsMarkdownTransform = (() => {
	const renderProbe = message("probe");
	const child = nativeMarkdownChild(renderProbe);
	const options = Reflect.get(child, "options");
	if (!options) return false;
	let called = false;
	options.transform = () => {
		called = true;
		return "probe";
	};
	renderProbe.render(40);
	return called;
})();

describe("native user-message adapter", () => {
	it("initializes generated hyperlinks and theme truecolor independently of the runner terminal", () => {
		expect(getCapabilities()).toMatchObject({ hyperlinks: true, trueColor: true });
		const output = message("[docs](https://markdown.example)").render(80).join("\n");
		expect(output).toMatch(/\x1b\]8;;https:\/\/markdown\.example(?:\x07|\x1b\\)/);
		expect(output).toMatch(/\x1b\[38;2;[0-9;]+m/);
	});
	it("draws a Slab message again when its padding changes", () => {
		const config = install("slab", {
			fg: (_: string, text: string) => text,
			bg: (_: string, text: string) => `\x1b[44m${text}\x1b[49m`,
			getBgAnsi: () => "\x1b[44m",
		} as unknown as Theme);
		const shown = message("fix it");
		expect(plain(shown.render(40))).toContain("▄");
		config.components.userMessages.styles.slab.padded = true;
		expect(plain(shown.render(40))).not.toMatch(/[▄▀]/);
	});
	it.each(USER_MESSAGE_STYLES)("preserves lists and literal escapes in %s", (style) => {
		const source = "7. seven\n3. three\n\n\\*star\\* and \\backslash";
		const native = plain(message(source).render(80));
		install(style);
		const rendered = plain(message(source).render(80));
		for (const text of ["7. seven", "3. three", "\\*star\\*", "\\backslash"]) {
			if (supportsNativeOptions) expect(native).toContain(text);
			expect(rendered).toContain(text);
		}
	});

	it.skipIf(!supportsNativeTransform)(
		"delegates the registered transform chain, error continuation, and exact content width",
		() => {
			const calls: Array<[string, number]> = [];
			const transformers: Transform[] = [
				(text, context) => {
					calls.push([text, context.availableWidth]);
					expect(context.messageType).toBe("user");
					expect(context.isStreaming).toBe(false);
					return text.replace("TOKEN", "FIRST");
				},
				(text, context) => {
					calls.push([text, context.availableWidth]);
					throw new Error("extension failed");
				},
				(text, context) => {
					calls.push([text, context.availableWidth]);
					return text.replace("FIRST", "FINAL");
				},
			];
			const native = message("TOKEN", transformers);
			expect(plain(native.render(40))).toContain("FINAL");
			expect(calls).toEqual([
				["TOKEN", 38],
				["FIRST", 38],
				["FIRST", 38],
			]);
			calls.length = 0;
			install("labeled");
			const styled = message("TOKEN", transformers);
			expect(plain(styled.render(40))).toContain("FINAL");
			expect(calls).toEqual([
				["TOKEN", 36],
				["FIRST", 36],
				["FIRST", 36],
			]);
			styled.render(40);
			expect(calls).toHaveLength(3);
			styled.render(20);
			expect(calls.slice(3)).toEqual([
				["TOKEN", 16],
				["FIRST", 16],
				["FIRST", 16],
			]);
		},
	);

	it("retains native Markdown theme, highlighting, resizing and invalidation", () => {
		let color = "\x1b[31m";
		const highlightCode = vi.fn((text: string) => [`${color}${text}\x1b[0m`]);
		const markdownTheme = { ...getMarkdownTheme(), highlightCode, codeBlockIndent: " " };
		install("compact");
		const styled = message("```ts\nconst value = '界🙂';\n```", [], markdownTheme);
		const first = styled.render(40);
		expect(highlightCode).toHaveBeenCalled();
		expect(first.join("\n")).toContain("\x1b[31m");
		color = "\x1b[32m";
		expect(styled.render(40)).toEqual(first);
		styled.invalidate();
		expect(styled.render(40).join("\n")).toContain("\x1b[32m");
		expect(styled.render(12).every((row) => visibleWidth(row) <= 12)).toBe(true);
		styled.setOutputPad?.(0);
		expect(styled.render(40).join("\n")).toContain("const value");
	});

	it.skipIf(!supportsNativeTransform)(
		"sanitizes source and transformed controls and emits only owned OSC zones",
		() => {
			const seen = vi.fn((source: string) => `${source}\x1b]52;c;c2VjcmV0\x07\x1b]133;A\x07 FINAL`);
			install("compact");
			const rows = message("\x1b[2J\x1b]133;A\x07TOKEN", [seen]).render(40);
			expect(seen.mock.calls[0]?.[0]).toBe("TOKEN");
			expect(rows.join("\n")).not.toContain("c2VjcmV0");
			expect(rows.join("\n")).not.toContain("\x1b[2J");
			for (const zone of ["A", "B", "C"])
				expect(rows.join("\n").split(`\x1b]133;${zone}\x07`)).toHaveLength(2);
			expect(plain(rows)).toContain("TOKEN FINAL");
		},
	);

	it("fails open for unfamiliar trees and preserves predecessor ownership", () => {
		const original = UserMessageComponent.prototype.render;
		const predecessor = vi.fn(() => ["predecessor"]);
		UserMessageComponent.prototype.render = predecessor;
		try {
			install("compact");
			const unknown = { children: [{ text: "not a native Markdown" }] };
			expect(UserMessageComponent.prototype.render.call(unknown, 40)).toEqual(["predecessor"]);
			const cleanup = cleanups.pop();
			cleanup?.();
			expect(UserMessageComponent.prototype.render).toBe(predecessor);
		} finally {
			UserMessageComponent.prototype.render = original;
		}
	});

	it("invalidates when the native child is rebuilt or its text changes", () => {
		install("compact");
		const styled = message("before");
		styled.render(40);
		const child = nativeMarkdownChild(styled);
		child.setText("after");
		expect(plain(styled.render(40))).toContain("after");
	});
});

const rawOpen = "\x1b]8;;custom:raw-source\x07";
const rawSgr = "\x1b[38;2;1;2;3m";
const unsafeSource = `before ${rawOpen}RAW_LINK\x1b]8;;\x07 ${rawSgr}RAW_SGR\x1b[0m [docs](https://markdown.example) **BOLD** after`;
const shapes = ["canonical", "paddingX", "box sibling", "root sibling"] as const;
function shapedMessage(
	source: string,
	shape: (typeof shapes)[number],
	transforms: Transform[] = [],
) {
	const result = message(source, transforms);
	const markdown = nativeMarkdownChild(result);
	if (shape === "paddingX" || shape === "box sibling") {
		// These deliberately rejected Box trees must stay Box-wrapped on Pi 1.0 too.
		let box = result.children[0] as Box;
		if (result.children[0] === markdown) {
			box = new Box(1, 1);
			Reflect.set(markdown, "paddingX", 0);
			Reflect.set(markdown, "paddingY", 0);
			result.clear();
			box.addChild(markdown);
			result.addChild(box);
		}
		if (shape === "paddingX") Reflect.set(markdown, "paddingX", 1);
		else box.addChild(new Text("SIBLING", 0, 0));
	}
	if (shape === "root sibling") result.addChild(new Text("SIBLING", 0, 0));
	return { result, markdown };
}

describe("native user-message source boundary independent of framing", () => {
	it.each(shapes)("sanitizes %s without losing Markdown, theme or predecessor layout", (shape) => {
		const { result, markdown } = shapedMessage(unsafeSource, shape);
		const original = UserMessageComponent.prototype.render;
		const predecessor = vi.fn(function (this: UserMessageComponent, width: number) {
			expect(this).toBe(result);
			expect(width).toBe(200);
			return [...original.call(this, width), "PREDECESSOR"];
		});
		const cleanSource = "before RAW_LINK RAW_SGR [docs](https://markdown.example) **BOLD** after";
		const expected = plain(shapedMessage(cleanSource, shape).result.render(200));
		// Prime an unsafe native cache before installation as well.
		result.render(200);
		const textDescriptor = Object.getOwnPropertyDescriptor(markdown, "text");
		const optionsDescriptor = Object.getOwnPropertyDescriptor(markdown, "options");
		UserMessageComponent.prototype.render = predecessor;
		try {
			install("compact");
			const rows = result.render(200);
			const output = rows.join("\n");
			expect(output).not.toContain(rawOpen);
			expect(output).not.toContain(rawSgr);
			for (const text of ["RAW_LINK", "RAW_SGR", "docs", "BOLD", "before", "after"])
				expect(plain(rows)).toContain(text);
			expect(output).toMatch(/\x1b\]8;;https:\/\/markdown\.example(?:\x07|\x1b\\)/);
			expect(output).toMatch(/\x1b\[38;2;[0-9;]+m/);
			for (const zone of ["A", "B", "C"])
				expect(output.split(`\x1b]133;${zone}\x07`)).toHaveLength(2);
			if (shape !== "canonical") {
				expect(plain(rows)).toBe(`${expected}\nPREDECESSOR`);
				expect(predecessor).toHaveBeenCalledOnce();
			}
			expect(Object.getOwnPropertyDescriptor(markdown, "text")).toEqual(textDescriptor);
			expect(Object.getOwnPropertyDescriptor(markdown, "options")).toEqual(optionsDescriptor);
			expect(result.render(200)).toEqual(rows);
			cleanups.pop()?.();
			expect(UserMessageComponent.prototype.render).toBe(predecessor);
			expect(result.render(200).join("\n")).toContain(rawOpen);
		} finally {
			cleanups.pop()?.();
			UserMessageComponent.prototype.render = original;
		}
	});

	it.skipIf(!supportsNativeTransform)(
		"preserves transform order, errors, widths and cache invalidation on rejected trees",
		() => {
			const calls: Array<[string, number]> = [];
			const { result, markdown } = shapedMessage(`${rawSgr}TOKEN`, "paddingX", [
				(source, ctx) => {
					calls.push([source, ctx.availableWidth]);
					return source.replace("TOKEN", "FIRST");
				},
				(source, ctx) => {
					calls.push([source, ctx.availableWidth]);
					throw new Error("extension failed");
				},
				(source, ctx) => {
					calls.push([source, ctx.availableWidth]);
					return `${source.replace("FIRST", "FINAL")}${rawOpen}LINK\x1b]8;;\x07`;
				},
			]);
			install("compact");
			const rows = result.render(40);
			expect(calls).toEqual([
				["TOKEN", 36],
				["FIRST", 36],
				["FIRST", 36],
			]);
			expect(plain(rows)).toContain("FINALLINK");
			expect(rows.join("\n")).not.toContain(rawOpen);
			expect(result.render(40)).toEqual(rows);
			expect(calls).toHaveLength(3);
			result.invalidate();
			result.render(40);
			expect(calls).toHaveLength(6);
			markdown.setText("CHANGED");
			expect(plain(result.render(40))).toContain("CHANGEDLINK");
			result.render(20);
			expect(calls.at(-1)).toEqual(["CHANGED", 16]);
			cleanups.pop()?.();
			expect(result.render(20).join("\n")).toContain(rawOpen);
		},
	);

	it.each(["render", "transform"])(
		"restores source/options after a throwing %s, or native continuation when transforms are unsupported",
		(failure) => {
			const { result, markdown } = shapedMessage(unsafeSource, "root sibling");
			const options = Reflect.get(markdown, "options");
			const transform = vi.fn(function (this: object, source: string, width: number) {
				expect(this).toBe(options);
				expect(source).not.toContain(rawOpen);
				expect(width).toBe(38);
				throw new Error("failure");
			});
			if (failure === "transform") options.transform = transform;
			else
				markdown.render = function () {
					expect(this).toBe(markdown);
					throw new Error("failure");
				};
			const descriptors = ["text", "options"].map((key) =>
				Object.getOwnPropertyDescriptor(markdown, key),
			);
			install("compact");
			if (failure === "transform" && !supportsMarkdownTransform) {
				// Pi 0.80.5 Markdown has options but does not execute transform.
				// Unsupported callbacks must not be invented by the source adapter.
				const output = result.render(40).join("\n");
				expect(transform).not.toHaveBeenCalled();
				expect(output).not.toContain(rawOpen);
				expect(output).not.toContain(rawSgr);
				expect(plain([output])).toContain("RAW_LINK RAW_SGR");
				expect(plain([output])).toContain("SIBLING");
			} else {
				expect(() => result.render(40)).toThrow("failure");
				if (failure === "transform") expect(transform).toHaveBeenCalledOnce();
			}
			expect(
				["text", "options"].map((key) => Object.getOwnPropertyDescriptor(markdown, key)),
			).toEqual(descriptors);
			if (failure === "transform" && supportsMarkdownTransform) {
				options.transform = (source: string) => `${source}${rawOpen}AFTER_FAILURE\x1b]8;;\x07`;
				const continued = result.render(40).join("\n");
				expect(continued).not.toContain(rawOpen);
				expect(continued).not.toContain(rawSgr);
				expect(plain([continued])).toContain("AFTER_FAILURE");
				expect(
					["text", "options"].map((key) => Object.getOwnPropertyDescriptor(markdown, key)),
				).toEqual(descriptors);
			}
		},
	);
});

describe("source boundary fallback ownership", () => {
	it("keeps a rejected native tree and Markdown semantics when the theme getter fails", () => {
		const { result, markdown } = shapedMessage(unsafeSource, "root sibling");
		cleanups.push(
			installUserMessageStyle(
				() => {
					throw new Error("theme unavailable");
				},
				() => defaultConfig,
			),
		);
		const rows = result.render(200);
		expect(plain(rows)).toContain("SIBLING");
		expect(rows.join("\n")).toContain("https://markdown.example");
		expect(rows.join("\n")).not.toContain(rawOpen);
		expect(rows.join("\n")).not.toContain(rawSgr);
		expect(Reflect.get(markdown, "text")).toBe(unsafeSource);
	});

	it("fails open for arbitrary predecessor shapes, preserving generated links/theme and source ownership", () => {
		const original = UserMessageComponent.prototype.render;
		const unknown = { children: [{ text: unsafeSource }] };
		const generated =
			"\x1b]8;;https://predecessor.example\x07docs\x1b]8;;\x07 \x1b[31mtheme\x1b[0m";
		const predecessor = vi.fn(function (this: unknown, width: number) {
			expect(this).toBe(unknown);
			expect(width).toBe(80);
			return [generated, "SIBLING\x1b[2J"];
		});
		UserMessageComponent.prototype.render = predecessor;
		try {
			cleanups.push(
				installUserMessageStyle(
					() => {
						throw new Error("theme unavailable");
					},
					() => defaultConfig,
				),
			);
			expect(UserMessageComponent.prototype.render.call(unknown, 80)).toEqual([
				generated,
				"SIBLING",
			]);
			expect(unknown.children[0].text).toBe(unsafeSource);
			expect(predecessor).toHaveBeenCalledOnce();
		} finally {
			cleanups.pop()?.();
			UserMessageComponent.prototype.render = original;
		}
	});
});

describe("Pi >=1.0 direct-Markdown user message shape", () => {
	it("applies Zentui styling when Markdown is a direct, padded child without Box", () => {
		const result = message("hello world");
		const markdown = nativeMarkdownChild(result);
		Reflect.set(markdown, "paddingX", 1);
		Reflect.set(markdown, "paddingY", 1);
		result.clear();
		result.addChild(markdown);
		install("labeled");
		const rows = plain(result.render(40));
		expect(rows).toContain("hello world");
		expect(rows).toContain("User");
	});
});
