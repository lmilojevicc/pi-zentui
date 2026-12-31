import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { mergeConfig } from "../extensions/zentui/config";
import {
	editorDemandsCustomVariable,
	editorMetadataReferences,
} from "../extensions/zentui/custom-variable-demand";
import { effectiveEditorPositions } from "../extensions/zentui/editor-templates";
import { editorHostReferences } from "../extensions/zentui/live-metadata-demand";
import {
	type EditorMeta,
	editorWantsContext,
	type PolishedEditorFrameOptions,
	renderPolishedEditorFrame,
} from "../extensions/zentui/polished-frame";
import { projectDemand } from "../extensions/zentui/project-demand";

const theme = {
	fg: (color: string, text: string) => `\x1b[38;5;${color.length}m${text}\x1b[39m`,
	bold: (text: string) => `\x1b[1m${text}\x1b[22m`,
	italic: (text: string) => text,
	underline: (text: string) => text,
} as unknown as Theme;

const meta: EditorMeta = {
	modelLabel: "sonnet-5.6",
	providerLabel: "Anthropic",
	cwd: "/srv/projects/zentui/src",
	branch: "main",
	dirty: true,
	ahead: 2,
	costLabel: "$0.42",
	contextPercent: 41.2,
	contextWindow: 200_000,
	inputTokens: 12_000,
	outputTokens: 900,
	agentDurationMs: 12_000,
};

type Style = "opencode" | "opencode-copy-friendly";
const styles: Style[] = ["opencode", "opencode-copy-friendly"];

function config(style: Style, opencode: Record<string, unknown> = {}, own = {}) {
	return mergeConfig({
		components: {
			editor: { style, styles: { opencode, "opencode-copy-friendly": own } },
		},
	});
}

function frame(
	style: Style,
	formats: Record<string, string> | undefined,
	options: Partial<PolishedEditorFrameOptions> = {},
): string[] {
	const width = options.width ?? 80;
	const rows = renderPolishedEditorFrame({
		width,
		editorLines: ["draft"],
		uiTheme: theme,
		config: config(style, formats ? { formats } : {}),
		modelMeta: meta,
		thinkingLevel: "high",
		...options,
	});
	for (const row of rows) expect(visibleWidth(row)).toBeLessThanOrEqual(width);
	return rows.map(stripVTControlCharacters);
}

const metadata = (rows: string[]) => rows.at(-2) ?? "";

const FULL = {
	topLeft: "$cwd( · $git_branch $git_status)",
	topMiddle: "$turn_duration",
	topRight: "$context",
	bottomMiddle: "$tokens",
	bottomRight: "$cost",
};

describe.each(styles)("%s positions", (style) => {
	it("keeps the plain border and OpenCode's metadata row without templates", () => {
		const rows = frame(style, undefined);
		expect(rows[0]).toBe("─".repeat(80));
		expect(metadata(rows).replace(/^[│|]/, "").trim()).toBe("sonnet-5.6 Anthropic · high");
	});

	it("shows all six positions", () => {
		const rows = frame(style, FULL);
		expect(rows[0]).toMatch(/^── …\/zentui\/src · main \* ↑2 ─+ 12s ─+ 41\.2%\/200k ──$/);
		expect(metadata(rows)).toMatch(/sonnet-5\.6 Anthropic · high +↑12k ↓900 +\$0\.42\s*$/);
		expect(rows[0]).toHaveLength(80);
	});

	it("drops the middle first, then details by importance, and the model last", () => {
		expect(metadata(frame(style, FULL, { width: 44 }))).toMatch(/Anthropic · high +\$0\.42/);
		expect(metadata(frame(style, FULL, { width: 30 }))).toMatch(/sonnet-5\.6 · high +\$0\.42/);
		expect(metadata(frame(style, FULL, { width: 20 }))).toMatch(/sonnet-5\.6 · high\s*$/);
		expect(metadata(frame(style, FULL, { width: 15 }))).toMatch(/sonnet-5\.6\s*$/);
		// A dropped folder must not leave its separator at the start of the border.
		expect(frame(style, FULL, { width: 40 })[0]).toMatch(/^── main \* ↑2 ─+ 41\.2%\/200k ──$/);
	});

	it("gives the Working line the top left and middle, and keeps the right while it fits", () => {
		const working = { workingLineFrame: "Thinking 12s" };
		expect(frame(style, FULL, working)[0]).toMatch(/^── Thinking 12s ─+ 41\.2%\/200k ──$/);
		expect(frame(style, FULL, { ...working, width: 30 })[0]).toMatch(/^── Thinking 12s ─+$/);
		const scrolled = frame(style, FULL, { ...working, viewport: { above: "3" } })[0];
		expect(scrolled).toMatch(/^── Thinking 12s ─── ↑ 3 more ─+ 41\.2%\/200k ──$/);
		expect(scrolled).toHaveLength(80);
	});

	it("starts after the scroll indicator", () => {
		expect(frame(style, FULL, { viewport: { above: "3" } })[0]).toMatch(
			/^─── ↑ 3 more ─ …\/zentui\/src/,
		);
	});

	it("reads $fill zones as the bottom positions until one is saved", () => {
		const metadataFormat = "$model$fill$cost$fill$context";
		const own = config(style, { metadataFormat, formats: { bottomMiddle: "" } });
		const rows = frame(style, undefined, { config: own });
		expect(metadata(rows)).toMatch(/sonnet-5\.6 +41\.2%\/200k\s*$/);
		expect(metadata(rows)).not.toContain("$0.42");
	});

	it("treats a saved copy of the previous default as not customized", () => {
		const previous = "$model  $provider(  $thinking)(  $fast_mode)(  $codex_quota)";
		const own = config(style, { metadataFormat: previous }, { metadataFormat: previous });
		expect(metadata(frame(style, undefined, { config: own }))).toContain(
			"sonnet-5.6 Anthropic · high",
		);
	});

	it.each([0, 1, 3])("aligns the draft, metadata and menu at padding %i", (paddingX) => {
		const rows = frame(style, undefined, {
			paddingX,
			editorLines: [`${" ".repeat(paddingX)}draft`],
			autocompleteLines: ["→ settings", "  files"],
		});
		const column = style === "opencode" ? 2 + paddingX : Math.max(1, paddingX);
		for (const text of ["draft", "sonnet-5.6", "settings", "files", "↑↓ Navigate"])
			expect(rows.find((row) => row.includes(text))?.indexOf(text)).toBe(column);
	});

	it("collects only what its positions refer to", () => {
		const plain = config(style);
		expect(editorWantsContext(plain)).toBe(false);
		expect(projectDemand(plain, new Set(), editorMetadataReferences(plain)).git).toBe(false);
		const full = config(style, {
			formats: { topLeft: "$git_branch", topRight: "$context_percent" },
		});
		expect(editorWantsContext(full)).toBe(true);
		expect(projectDemand(full, new Set(), editorMetadataReferences(full)).git).toBe(true);
		const hosted = config(style, { formats: { topLeft: "$pr_number" } });
		expect([...editorHostReferences(hosted)]).toEqual(["pr_number"]);
	});

	it("lets an existing alias win over a new built-in name", () => {
		const own = config(style, {
			variables: { cost: "@scope/usage:cost" },
			formats: { bottomRight: "$cost" },
		});
		expect(editorDemandsCustomVariable(own, "@scope/usage:cost")).toBe(true);
		const rows = frame(style, undefined, {
			config: own,
			modelMeta: { ...meta, customVariables: new Map([["@scope/usage:cost", "9 credits"]]) },
		});
		expect(metadata(rows)).toMatch(/9 credits\s*$/);
	});

	it("shows unnamed published values through $extensions", () => {
		const own = config(style, { formats: { bottomRight: "$extensions" } });
		expect(editorDemandsCustomVariable(own, "anything")).toBe(true);
		const rows = frame(style, undefined, {
			config: own,
			modelMeta: {
				...meta,
				customVariables: new Map([
					["b", "two"],
					["a", "one"],
				]),
			},
		});
		expect(metadata(rows)).toMatch(/one · two\s*$/);
	});
});

it.each([
	["$model · think: $thinking · ctx $context", 34, "sonnet-5.6 · ctx 41.2%/200k"],
	[
		"$model · think: $thinking · ctx $context · cost: $cost",
		45,
		"sonnet-5.6 · think: high · ctx 41.2%/200k",
	],
	["$model [$provider] <$thinking>", 26, "sonnet-5.6 <high>"],
	["$model · via $provider", 22, "sonnet-5.6"],
	["$model · ($provider) · $context", 32, "sonnet-5.6 · 41.2%/200k"],
	["$model · ($git_branch $git_status) · $cost", 25, "sonnet-5.6 · $0.42"],
	["\uf07b $cwd · \ue0a0 $git_branch", 22, "\ue0a0 main"],
	["$model <$provider>( · $thinking)", 24, "sonnet-5.6 · high"],
	["$cwd$join_sep$model", 20, "sonnet-5.6"],
	["$input_tokens↑ $output_tokens↓ $cost", 14, "12k↑ $0.42"],
	["$input_tokens↑ $output_tokens↓ $cost", 9, "$0.42"],
	["$model $context_percent% $cost", 18, "sonnet-5.6 41%%"],
	["($git_branch · )$cwd( · $cost)", 20, "main · $0.42"],
	["on $git_branch · $cwd · $cost", 18, "on main · $0.42"],
	["$cwd → $git_branch → $cost", 18, "main → $0.42"],
	["$cwd → $git_branch → $cost", 11, "$0.42"],
])(
	"drops the label, bracket or icon together with its value: %s",
	(bottomLeft, width, expected) => {
		const rows = frame("opencode", { bottomLeft }, { width });
		expect(metadata(rows).replace(/^[│|]/, "").trim()).toBe(expected);
	},
);

it("leaves no gap behind an empty last value", () => {
	const clean = { modelMeta: { ...meta, dirty: false, ahead: 0 } };
	const status = "$git_branch $git_status";
	const rows = frame("opencode", { topLeft: status, bottomRight: status }, clean);
	expect(rows[0]).toMatch(/^── main ─+$/);
	expect(metadata(rows)).toMatch(/ main$/);
});

it.each([
	"$model  $provider(  $thinking)",
	"$model  $provider(  $thinking)(  $codex_quota)",
	"$model  $provider(  $thinking)(  $fast_mode)(  $codex_quota)",
])("reads every shipped default as not customized: %s", (metadataFormat) => {
	const { metadataFormat: current } = mergeConfig({}).components.editor.styles.opencode;
	for (const raw of [
		{ components: { editor: { styles: { opencode: { metadataFormat } } } } },
		{ components: { editor: { styles: { polished: { metadataFormat } } } } },
		{ editorMetadataFormat: metadataFormat },
	])
		expect(mergeConfig(raw).components.editor.styles.opencode.metadataFormat).toBe(current);
});

it("keeps every alias of both variants", () => {
	const shared = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`v${i}`, `key${i}`]));
	const own = config(
		"opencode-copy-friendly",
		{ variables: shared },
		{ variables: { own: "key-own" }, metadataFormat: "$own" },
	);
	expect(editorDemandsCustomVariable(own, "key-own")).toBe(true);
});

it("an alias needs none of the data its built-in namesake would", () => {
	const names = ["git_branch", "cost", "turn_duration"];
	const own = config("opencode", {
		variables: Object.fromEntries(names.map((name) => [name, `my-${name}`])),
		metadataFormat: names.map((name) => `$${name}`).join(" "),
	});
	expect([...editorMetadataReferences(own)]).toEqual([]);
	expect(editorDemandsCustomVariable(own, "my-cost")).toBe(true);
});

it("copy-friendly follows the shared templates but keeps its own customized format", () => {
	const shared = { metadataFormat: "$model$fill$cost" };
	const previous = config("opencode-copy-friendly", shared, {
		metadataFormat: "$model  $provider(  $thinking)(  $fast_mode)(  $codex_quota)",
	});
	expect(effectiveEditorPositions(previous, "opencode-copy-friendly").bottomRight).toEqual([
		{ kind: "var", name: "cost" },
	]);
	const own = config("opencode-copy-friendly", shared, { metadataFormat: "$provider" });
	expect(effectiveEditorPositions(own, "opencode-copy-friendly").bottomLeft).toEqual([
		{ kind: "var", name: "provider" },
	]);
});

it("colors the metadata row like OpenCode unless the user picked colors", () => {
	const row = (raw: Record<string, unknown>) =>
		renderPolishedEditorFrame({
			width: 80,
			editorLines: [""],
			uiTheme: theme,
			config: mergeConfig({ components: { editor: raw } }),
			modelMeta: meta,
			thinkingLevel: "high",
		}).at(-2) ?? "";
	const terminal = row({ colorSource: "terminal" });
	expect(terminal).toContain("\x1b[90mAnthropic");
	expect(terminal).toMatch(/\x1b\[1;38;5;215mhigh|\x1b\[1m\x1b\[38;5;215mhigh/);
	expect(row({ colorSource: "terminal", colors: { thinking: "green" } })).toContain("\x1b[32mhigh");
});
