import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import * as host from "@earendil-works/pi-coding-agent";
import type { Component, TUI } from "@earendil-works/pi-tui";
import { describe, expect, it, vi } from "vitest";
import {
	BASH_KIND_ROLES,
	BASH_TOKEN_KINDS,
	resolveBashPalette,
	tokenizeBashBatch,
} from "../extensions/zentui/tool-display/bash-highlight.js";
import { createToolDisplayController } from "../extensions/zentui/tool-display/controller.js";
import { toolDisplayHighlighter } from "../extensions/zentui/tool-display/host.js";
import type { ToolRenderers } from "../extensions/zentui/tool-display/host-contract.js";
import { PendingPreimages, type Preimage } from "../extensions/zentui/tool-display/pending.js";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import { createToolDisplayRenderers } from "../extensions/zentui/tool-display/renderers.js";
import type { ToolDisplayConfig } from "../extensions/zentui/tool-display/types.js";

interface Fixture {
	name: string;
	kind?: "generic" | "mcp";
	omitCustomOutputMode?: boolean;
	theme: string;
	width: number;
	expanded: boolean;
	clock: number;
	partial: boolean;
	error?: boolean;
	started?: boolean;
	elapsed?: number;
	argsComplete?: boolean;
	config: Partial<ToolDisplayConfig>;
	args: Record<string, unknown>;
	preimage?: Preimage;
	result: {
		content: { type: string; text?: string; data?: string; mimeType?: string }[];
		details: unknown;
	};
	mcpMetadata?: { rawServer: string; rawTool: string; label: string; namespace: { name: string } };
	rows: string[];
	bashSyntaxColorOnly?: boolean;
	upstreamBashRows?: string[];
	unicodeCorrected?: boolean;
	unchangedRows?: string[];
	mcpOpenCode?: boolean;
	nativeMcpRows?: string[];
	mcpArgsExpanded?: boolean;
	upstreamMcpRows?: string[];
	inlineMcpRows?: string[];
	upstreamGenericRows?: string[];
	upstreamWriteRows?: string[];
	upstreamSearchRows?: string[];
	presentationDivergence?: string;
}
const data = JSON.parse(
	gunzipSync(
		readFileSync(new URL("./fixtures/tool-display-parity.json.gz", import.meta.url)),
	).toString("utf8"),
) as {
	provenance: {
		commit: string;
		version: string;
		sdk: string;
		files: Record<string, string>;
		livePaletteSha256: string;
		unicodePatchSha256: string;
		bashSyntaxColorOnly: {
			vectors: number;
			rows: number;
			unchangedVectors: number;
			rationale: string;
		};
		genericInlineArgs: {
			vectors: number;
			rows: number;
			unchangedVectors: number;
			rationale: string;
		};
		mcpInlineArgs: { vectors: number; rows: number; unchangedVectors: number; rationale: string };
		writeContentWithoutPreimage: {
			vectors: number;
			rows: number;
			unchangedVectors: number;
			rationale: string;
		};
		searchResultSeparator: {
			vectors: number;
			rows: number;
			unchangedVectors: number;
			rationale: string;
		};
		mcpOpenCode: { vectors: number; rows: number; unchangedVectors: number; rationale: string };
		mcpArgsExpansion: {
			vectors: number;
			rows: number;
			unchangedVectors: number;
			rationale: string;
		};
		unicodeCorrection: {
			vectors: number;
			rows: number;
			upstreamMalformedRows: number;
			unchangedVectors: number;
		};
		liveTheme: { mode: string; ansi: Record<string, string>; styles: Record<string, string> };
	};
	themeDefinitions: Record<string, unknown>;
	cases: Fixture[];
};
// Real public-card assertions require the modern renderer contract, not older native hosts.
const exports = host as unknown as Record<string, unknown>;

const currentVersion: unknown = JSON.parse(
	readFileSync(
		new URL("../package.json", import.meta.resolve("@earendil-works/pi-coding-agent")),
		"utf8",
	),
).version;
const [major, minor, patch] =
	typeof currentVersion === "string" ? currentVersion.split(".").map(Number) : [0, 0, 0];
const modern =
	(major > 1 || (major === 1 && (minor > 0 || patch >= 3))) &&
	typeof exports.createReadToolDefinition === "function" &&
	typeof exports.ToolExecutionComponent === "function";
// pi-tui 1.5 wraps words without leaving a space or blank row where a wrap lands
// on whitespace. On those hosts the cards it reflows are compared exactly with
// a snapshot taken there, and must keep the oracle's words, order and widths.
// Refresh it with ZENTUI_UPDATE_WRAP_SNAPSHOT=1 on a Pi 1.5 host.
const tuiVersion = String(
	JSON.parse(
		readFileSync(new URL("../package.json", import.meta.resolve("@earendil-works/pi-tui")), "utf8"),
	).version,
);
const [tuiMajor, tuiMinor] = tuiVersion.split(".").map(Number);
// Pi 1.6 highlightCode colors text a grammar leaves unclassified with the theme's
// `text` token, so cards that show host-highlighted code (`pi`-mode Bash commands,
// diff bodies) gain foreground SGR there. On those hosts the cards it recolors are
// compared exactly with a snapshot taken there, and must keep the visible text of
// the oracle rows (or of the pi-tui 1.5 wrap snapshot, which they also reflow by).
// Refresh it with ZENTUI_UPDATE_HIGHLIGHT_SNAPSHOT=1 on Pi 1.6+.
const textDefaultHighlight = major > 1 || (major === 1 && minor >= 6);
const reflowingWrap = tuiMajor > 1 || (tuiMajor === 1 && tuiMinor >= 5);
const wrapSnapshotUrl = new URL(
	"./fixtures/tool-display-parity-pi-tui-1.5-wrap.json.gz",
	import.meta.url,
);
const updateWrapSnapshot =
	reflowingWrap && !textDefaultHighlight && process.env.ZENTUI_UPDATE_WRAP_SNAPSHOT === "1";
const wrapSnapshot: Record<string, string[]> =
	reflowingWrap && !updateWrapSnapshot
		? JSON.parse(gunzipSync(readFileSync(wrapSnapshotUrl)).toString("utf8"))
		: {};
const highlightSnapshotUrl = new URL(
	"./fixtures/tool-display-parity-pi-1.6-highlight.json.gz",
	import.meta.url,
);
const updateHighlightSnapshot =
	textDefaultHighlight && process.env.ZENTUI_UPDATE_HIGHLIGHT_SNAPSHOT === "1";
const highlightSnapshot: Record<string, string[]> =
	textDefaultHighlight && !updateHighlightSnapshot
		? JSON.parse(gunzipSync(readFileSync(highlightSnapshotUrl)).toString("utf8"))
		: {};
const sgrPattern = /\x1b\[[0-9;]*m/g;
const visibleWords = (rows: readonly string[]) =>
	rows
		.map((row) => row.replace(sgrPattern, ""))
		.join(" ")
		.split(/\s+/)
		.filter(Boolean);
const visibleText = (rows: readonly string[]) => rows.map((row) => row.replace(sgrPattern, ""));
const visibleWidths = (rows: readonly string[]) =>
	rows.map((row) => row.replace(sgrPattern, "").length);

// The pinned oracle's pending rows predate streamed arguments. For these short
// fixtures, check the exact new visible rows independently, then compare every
// remaining row to the original full-ANSI oracle as before.
function withoutStreamedArguments(
	rows: readonly string[],
	fixture: Fixture,
	label: string,
): string[] {
	if (
		!fixture.partial ||
		fixture.argsComplete ||
		(fixture.name !== "write" && fixture.name !== "edit")
	)
		return rows.slice();
	const payload: string[] = [];
	const append = (value: unknown, marker = "") => {
		if (typeof value !== "string") return;
		const lf = value.replace(/\r/g, "");
		if (!lf) return;
		for (const line of lf.replace(/\n$/, "").split("\n")) payload.push(`${marker}${line}`.trim());
	};
	if (fixture.name === "write") append(fixture.args.content);
	else {
		const edits = Array.isArray(fixture.args.edits) ? fixture.args.edits : [fixture.args];
		for (const { oldText, newText } of edits) {
			append(oldText, "- ");
			append(newText, "+ ");
		}
	}
	if (!payload.length) return rows.slice();
	const heading = `↳ proposed ${fixture.name} (file not compared)`;
	const text = visibleText(rows).map((line) => line.trim());
	const index = text.indexOf(heading);
	expect(index, label).toBeGreaterThan(0);
	const after = index + 1 + payload.length;
	expect(text.slice(index - 1, after), label).toEqual(["", heading, ...payload]);
	return [...rows.slice(0, index - 1), ...rows.slice(after)];
}

describe("tool-display pinned complete public-card parity", () => {
	it("records unchanged upstream provenance and real reference palette", () => {
		expect(data.provenance.commit).toBe("91cef7580078371f8dc49a8607222807ad6a424d");
		expect(data.provenance.version).toBe("0.5.0");
		const manifest = JSON.parse(
			readFileSync(
				new URL("./fixtures/tool-display-reference-hashes.json", import.meta.url),
				"utf8",
			),
		);
		expect(data.provenance.files).toEqual(manifest.files);
		expect(data.provenance.commit).toBe(manifest.commit);
		expect(data.provenance.livePaletteSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(data.provenance.unicodePatchSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(data.cases.filter((item) => item.unicodeCorrected).length).toBe(
			data.provenance.unicodeCorrection.vectors,
		);
		expect(data.cases.some((value) => value.theme === "reference-system")).toBe(true);
	});
	it("accounts for the intentional Bash-syntax-color-only domain with complete retained upstream rows", async () => {
		const { visibleWidth } = await import("@earendil-works/pi-tui");
		expect(data.provenance.bashSyntaxColorOnly).toMatchObject({
			vectors: 486,
			rows: 486,
			unchangedVectors: 20880,
		});
		expect(data.provenance.bashSyntaxColorOnly.rationale).not.toBe("");
		const changed = data.cases.filter((item) => item.bashSyntaxColorOnly);
		expect(changed).toHaveLength(486);
		let rows = 0;
		for (const fixture of changed) {
			expect(fixture.name).toBe("bash");
			const before = fixture.upstreamBashRows as string[];
			expect(before).toBeDefined();
			expect(fixture.rows).toHaveLength(before.length);
			expect(fixture.rows.map((row) => row.replace(/\x1b\[[0-9;]*m/g, ""))).toEqual(
				before.map((row) => row.replace(/\x1b\[[0-9;]*m/g, "")),
			);
			expect(fixture.rows.map(visibleWidth)).toEqual(before.map(visibleWidth));
			rows += fixture.rows.filter((row, index) => row !== before[index]).length;
		}
		expect(rows).toBe(486);
		expect(
			data.cases
				.filter((item) => item.name !== "bash")
				.every((item) => !item.bashSyntaxColorOnly && !item.upstreamBashRows),
		).toBe(true);
		// Complete ANSI replay below still asserts every candidate row, including Bash.
	});
	it("retains all oracle domains and omitted custom output-mode vectors", () => {
		expect(data.cases).toHaveLength(21366);
		expect(data.provenance.unicodeCorrection).toEqual({
			vectors: 1998,
			rows: 3123,
			upstreamMalformedRows: 2268,
			unchangedVectors: 19368,
		});
		expect(data.provenance.mcpArgsExpansion).toMatchObject({
			vectors: 1134,
			rows: 1134,
			unchangedVectors: 20232,
		});
		const argsExpanded = data.cases.filter((item) => item.mcpArgsExpanded);
		expect(argsExpanded).toHaveLength(data.provenance.mcpArgsExpansion.vectors);
		for (const fixture of argsExpanded) {
			expect(fixture.kind).toBe("mcp");
			expect(fixture.expanded).toBe(true);
			const upstream = fixture.inlineMcpRows as string[];
			const rows = fixture.nativeMcpRows as string[];
			const insertion = rows.findIndex((row, index) => row !== upstream[index]);
			expect(rows[insertion]).toContain("args: ");
			expect(rows).toHaveLength(upstream.length + 1);
			expect(rows.filter((_, index) => index !== insertion)).toEqual(upstream);
		}
		expect(
			data.cases
				.filter((item) => item.kind === "mcp" && !item.expanded)
				.every((item) => !item.mcpArgsExpanded),
		).toBe(true);
		for (const [domain, vectors, rows] of [
			["genericInlineArgs", 702, 702],
			["mcpInlineArgs", 2358, 6345],
			["writeContentWithoutPreimage", 2808, 2808],
			["searchResultSeparator", 702, 702],
		] as const) {
			expect(data.provenance[domain]).toMatchObject({
				vectors,
				rows,
				unchangedVectors: data.cases.length - vectors,
			});
			expect(data.provenance[domain].rationale).not.toBe("");
			const affected = data.cases.filter((value) => value.presentationDivergence === domain);
			expect(affected).toHaveLength(vectors);
			for (const fixture of affected) {
				const upstream =
					fixture.upstreamMcpRows ??
					fixture.upstreamGenericRows ??
					fixture.upstreamWriteRows ??
					fixture.upstreamSearchRows;
				expect(upstream).toBeDefined();
				const rows = fixture.nativeMcpRows ?? fixture.rows;
				expect(rows).not.toEqual(upstream);
				if (domain === "genericInlineArgs" || domain === "mcpInlineArgs") {
					expect(rows.slice(0, 2)).toEqual((upstream as string[]).slice(0, 2));
					expect(rows.slice(fixture.mcpArgsExpanded ? 4 : 3)).toEqual(
						(upstream as string[]).slice(3),
					);
				}
				if (domain === "writeContentWithoutPreimage") {
					const before = upstream as string[];
					const header = fixture.rows.findIndex((row, index) => row !== before[index]);
					expect(fixture.rows.filter((_, index) => index !== header)).toEqual(
						before.filter((_, index) => index !== header),
					);
				}
				if (domain === "searchResultSeparator") {
					const before = upstream as string[];
					const insertion = fixture.rows.findIndex((row, index) => row !== before[index]);
					expect(fixture.rows.filter((_, index) => index !== insertion)).toEqual(before);
				}
			}
		}
		expect(data.provenance.mcpOpenCode).toMatchObject({
			vectors: 2358,
			rows: 8274,
			unchangedVectors: 19008,
		});
		expect(data.provenance.mcpOpenCode.rationale).not.toBe("");
		const openCode = data.cases.filter((item) => item.mcpOpenCode);
		expect(openCode).toHaveLength(data.provenance.mcpOpenCode.vectors);
		let changedRows = 0;
		for (const fixture of openCode) {
			expect(fixture.kind).toBe("mcp");
			expect(fixture.nativeMcpRows).toBeDefined();
			expect(fixture.upstreamMcpRows).toBeDefined();
			expect(fixture.rows).not.toEqual(fixture.nativeMcpRows);
			const before = fixture.nativeMcpRows as string[];
			changedRows +=
				Math.max(before.length, fixture.rows.length) -
				fixture.rows.filter((row, index) => row === before[index]).length;
		}
		expect(changedRows).toBe(data.provenance.mcpOpenCode.rows);
		// All non-MCP domains keep their previous complete ANSI rows; no relaxed comparison.
		expect(
			data.cases
				.filter((item) => item.kind !== "mcp")
				.every((item) => !item.mcpOpenCode && !item.nativeMcpRows),
		).toBe(true);
		const omitted = data.cases.filter((item) => item.omitCustomOutputMode);
		expect(omitted).toHaveLength(108);
		expect(new Set(omitted.map((item) => item.name))).toEqual(
			new Set(["custom_mcp_gateway", "sandbox_echo"]),
		);
		for (const kind of ["generic", "mcp"])
			for (const expanded of [false, true])
				expect(
					omitted.some(
						(item) =>
							item.kind === kind &&
							item.expanded === expanded &&
							item.theme === "system" &&
							item.width === 112 &&
							item.config.mcpOutputMode === "hidden",
					),
				).toBe(true);
	});
	(modern ? it : it.skip)(
		"matches every complete ANSI/color/background/spacing row from the executable upstream oracle",
		async () => {
			// Load capability APIs only inside the modern-host oracle, not older-host imports.
			const tui = await import("@earendil-works/pi-tui");
			const previousCapabilities = tui.getCapabilities();
			// Resolve the SDK's declared Chalk dependency, not an ambient/global package.
			const sdkEntry = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent"));
			const chalkEntry = createRequire(sdkEntry).resolve("chalk");
			const { default: chalk } = await import(pathToFileURL(chalkEntry).href);
			const oldLevel = chalk.level;
			chalk.level = 3;
			const agent = mkdtempSync(join(tmpdir(), "zentui-parity-replay-"));
			const oldAgent = process.env.PI_CODING_AGENT_DIR;
			process.env.PI_CODING_AGENT_DIR = agent;
			mkdirSync(join(agent, "themes"));
			for (const [name, value] of Object.entries(data.themeDefinitions))
				writeFileSync(join(agent, "themes", `${name}.json`), JSON.stringify(value));
			vi.useFakeTimers();
			const ui = { requestRender() {} } as unknown as TUI;
			try {
				// Pin cached color capability without replacing ambient capability overrides.
				tui.setCapabilities({ ...previousCapabilities, trueColor: true });
				expect(data.provenance.liveTheme.mode).toBe("truecolor");
				expect(tui.getCapabilities().trueColor).toBe(true);
				const reflowed: Record<number, readonly string[]> = {};
				const highlighted: Record<number, readonly string[]> = {};
				for (const [index, fixture] of data.cases.entries()) {
					vi.setSystemTime(fixture.clock);
					host.initTheme(fixture.theme, false);
					const cfg = normalizeToolDisplayConfig({
						enabled: true,
						builtinRendererOverrides: { bash: true },
						...fixture.config,
						// Compare the uncollapsed command to the stored host highlightCode rows.
						...(fixture.name === "bash"
							? { bashSyntax: "pi" as const, bashCommandPreviewLines: 0 }
							: {}),
						customToolOverrides: fixture.kind
							? {
									[fixture.name]: {
										enabled: true,
										kind: fixture.kind,
										...(fixture.omitCustomOutputMode
											? {}
											: { outputMode: fixture.config.mcpOutputMode ?? "hidden" }),
										overrideExistingRenderers: true,
									},
								}
							: {},
					});
					const pending = new PendingPreimages();
					vi.spyOn(pending, "get").mockReturnValue(fixture.preimage);
					const factory =
						exports[`create${fixture.name[0].toUpperCase()}${fixture.name.slice(1)}ToolDefinition`];
					const native: ToolRenderers = fixture.kind
						? {}
						: (factory as (cwd: string) => ToolRenderers)(agent);
					const controller = createToolDisplayController(
						{
							getAllTools: () => [
								{
									name: fixture.name,
									namespace: fixture.mcpMetadata?.namespace,
									sourceInfo: { source: "builtin", path: `builtin:${fixture.name}` },
								},
							],
						},
						() => cfg,
						{
							nativeRenderers: { [fixture.name]: native },
							pending,
							highlighter: toolDisplayHighlighter,
						},
					);
					if (fixture.argsComplete && fixture.preimage) {
						const path = join(agent, fixture.args.path as string);
						if (fixture.preimage.exists) writeFileSync(path, fixture.preimage.content ?? "");
						else rmSync(path, { force: true });
					}
					const renderers = controller.resolver(fixture.name, () => native);
					const row = new host.ToolExecutionComponent(
						fixture.name,
						"fixture",
						fixture.args,
						{ showImages: false },
						renderers,
						ui,
						realpathSync(agent),
					);
					const before = JSON.stringify(fixture.result);
					if (fixture.theme === "reference-system") {
						let theme: host.Theme | undefined;
						new host.ToolExecutionComponent(
							"theme",
							"theme",
							{},
							{},
							{
								renderCall(_args: unknown, value: host.Theme) {
									theme = value;
									return {
										invalidate() {},
										render() {
											return [];
										},
									};
								},
							},
							ui,
							agent,
						);
						if (!theme) throw new Error("Theme callback missing");
						const samples = {
							bold: theme.bold("probe"),
							italic: theme.italic("probe"),
							inverse: theme.inverse("probe"),
							toolOutput: theme.fg("toolOutput", "probe"),
							toolSuccess: theme.bg("toolSuccessBg", "probe"),
						};
						expect(samples).toEqual(data.provenance.liveTheme.styles);
						expect(theme.getColorMode()).toBe(data.provenance.liveTheme.mode);
					}
					row.updateResult({ ...fixture.result, isError: fixture.error === true }, fixture.partial);
					if (fixture.argsComplete) row.setArgsComplete();
					row.setExpanded(fixture.expanded);
					if (fixture.started) row.markExecutionStarted();
					if (fixture.elapsed) vi.advanceTimersByTime(fixture.elapsed);
					const label = `fixture${index} ${fixture.name}/${fixture.theme}/${fixture.width} ${JSON.stringify(fixture.config)}`;
					const rendered = withoutStreamedArguments(row.render(fixture.width), fixture, label);
					const wrapped = reflowingWrap ? wrapSnapshot[index] : undefined;
					const baseline = wrapped ?? fixture.rows;
					if (updateWrapSnapshot || updateHighlightSnapshot) {
						if (JSON.stringify(rendered) !== JSON.stringify(baseline))
							(updateHighlightSnapshot ? highlighted : reflowed)[index] = rendered;
					} else {
						const highlightedRows = highlightSnapshot[index];
						if (highlightedRows) {
							expect(rendered, label).toEqual(highlightedRows);
							// Highlighting changes foreground SGR only, never text, wrapping or widths.
							expect(visibleText(rendered), label).toEqual(visibleText(baseline));
						} else {
							expect(rendered, label).toEqual(baseline);
						}
						if (wrapped) {
							expect(visibleWords(rendered), label).toEqual(visibleWords(fixture.rows));
							expect(rendered.length, label).toBeLessThanOrEqual(fixture.rows.length);
							expect(Math.max(...visibleWidths(rendered)), label).toBeLessThanOrEqual(
								Math.max(...visibleWidths(fixture.rows)),
							);
						}
					}
					for (const output of row.render(fixture.width))
						expect(Buffer.from(output, "utf8").toString("utf8")).toBe(output);
					if (fixture.unicodeCorrected) expect(fixture.rows).not.toEqual(fixture.unchangedRows);
					expect(JSON.stringify(fixture.result)).toBe(before);
					controller.dispose();
					expect(vi.getTimerCount()).toBe(0);
				}
				if (updateWrapSnapshot)
					writeFileSync(wrapSnapshotUrl, gzipSync(JSON.stringify(reflowed), { level: 9 }));
				if (updateHighlightSnapshot)
					writeFileSync(highlightSnapshotUrl, gzipSync(JSON.stringify(highlighted), { level: 9 }));
			} finally {
				tui.setCapabilities(previousCapabilities);
				vi.useRealTimers();
				chalk.level = oldLevel;
				if (oldAgent === undefined) delete process.env.PI_CODING_AGENT_DIR;
				else process.env.PI_CODING_AGENT_DIR = oldAgent;
				host.initTheme("dark", false);
				rmSync(agent, { recursive: true, force: true });
				expect(tui.getCapabilities()).toBe(previousCapabilities);
			}
		},
		60000,
	);
	(modern ? it : it.skip)(
		"declares the semantic Bash domain: geometry matches upstream and role colors replace the accent row",
		async () => {
			const tui = await import("@earendil-works/pi-tui");
			const previousCapabilities = tui.getCapabilities();
			const changed = data.cases.filter((item) => item.name === "bash" && item.bashSyntaxColorOnly);
			expect(changed).toHaveLength(data.provenance.bashSyntaxColorOnly.vectors);
			tui.setCapabilities({ ...previousCapabilities, trueColor: true });
			vi.useFakeTimers();
			try {
				for (const fixture of changed) {
					vi.setSystemTime(fixture.clock);
					host.initTheme(fixture.theme, false);
					const cfg = normalizeToolDisplayConfig({
						enabled: true,
						builtinRendererOverrides: { bash: true },
						...fixture.config,
						bashSyntax: "semantic",
						bashCommandPreviewLines: 0,
					});
					const baseRenderers = createToolDisplayRenderers("bash", () => cfg, {});
					const baseRenderCall = baseRenderers.renderCall;
					if (!baseRenderCall) throw new Error("bash renderer has no renderCall");
					// Capture the live theme so the semantic palette for this fixture can be
					// resolved without a second render.
					const captured: { theme?: host.Theme } = {};
					const renderers: ToolRenderers = {
						...baseRenderers,
						renderCall(args, theme, ctx) {
							captured.theme = theme;
							return baseRenderCall(args, theme, ctx);
						},
					};
					const row = new host.ToolExecutionComponent(
						"bash",
						"fixture",
						fixture.args,
						{ showImages: false },
						renderers,
						{ requestRender() {} } as unknown as TUI,
						"/sandbox",
					);
					row.updateResult({ ...fixture.result, isError: fixture.error === true }, fixture.partial);
					if (fixture.argsComplete) row.setArgsComplete();
					row.setExpanded(fixture.expanded);
					if (fixture.started) row.markExecutionStarted();
					if (fixture.elapsed) vi.advanceTimersByTime(fixture.elapsed);
					const upstream = fixture.upstreamBashRows as string[];
					const semantic = row.render(fixture.width);
					const stripAnsi = (row: string) => row.replace(/\x1b\[[0-9;]*m/g, "");
					expect(semantic).toHaveLength(upstream.length);
					expect(semantic.map(stripAnsi)).toEqual(upstream.map(stripAnsi));
					expect(semantic.map(tui.visibleWidth)).toEqual(upstream.map(tui.visibleWidth));
					// Semantic evidence, not an accent-only fallback or the `pi` host grammar:
					// the row must carry the colors this fixture's own semantic palette
					// resolved for the roles in the command.
					const painted = semantic.join("\n");
					const openings = new Set(
						painted.match(/\x1b\[(?:38;[25];[0-9;]+|3[0-7]|9[0-7])m/g) ?? [],
					);
					const command = typeof fixture.args.command === "string" ? fixture.args.command : "";
					const roles = new Set(
						tokenizeBashBatch(command)
							.kinds.map((kind) => BASH_KIND_ROLES[BASH_TOKEN_KINDS[kind]])
							.filter((role) => role !== null),
					);
					if (roles.size >= 2) {
						expect(openings.size).toBeGreaterThanOrEqual(2);
						const palette = resolveBashPalette(captured.theme as never);
						const expectedRoles = [...roles]
							.map((role) => palette.roles[role].ansi)
							.filter((ansi): ansi is string => ansi !== undefined);
						expect(expectedRoles.length).toBeGreaterThanOrEqual(2);
						for (const ansi of expectedRoles) expect(openings.has(ansi)).toBe(true);
					}
				}
			} finally {
				vi.clearAllTimers();
				vi.useRealTimers();
				tui.setCapabilities(previousCapabilities);
				host.initTheme("dark", false);
			}
		},
		60000,
	);
	(modern ? it : it.skip)(
		"acquires native default cards only for new owned rows and restores native self shells on rebuild",
		() => {
			host.initTheme("dark", false);
			const native = host.createEditToolDefinition("/sandbox") as unknown as ToolRenderers;
			let config = normalizeToolDisplayConfig({ enabled: true });
			const controller = createToolDisplayController(
				{
					getAllTools: () => [
						{ name: "edit", sourceInfo: { source: "builtin", path: "builtin:edit" } },
					],
				},
				() => config,
				{ nativeRenderers: { edit: native } },
			);
			const owned = controller.resolver("edit", () => native);
			expect(owned?.renderShell).toBe("default");
			expect(native.renderShell).toBe("self");
			const ui = { requestRender() {} } as unknown as TUI;
			const args = { path: "example.ts", oldText: "old", newText: "new" };
			const result = {
				content: [{ type: "text", text: "edited" }],
				details: { diff: "-1|old\n+1|new" },
				isError: false,
			};
			const baseline = new host.ToolExecutionComponent(
				"edit",
				"native",
				args,
				{ showImages: false },
				native,
				ui,
				"/sandbox",
			);
			baseline.updateResult(result);
			const row = new host.ToolExecutionComponent(
				"edit",
				"owned",
				args,
				{ showImages: false },
				owned,
				ui,
				"/sandbox",
			);
			row.updateResult(result);
			expect(row.render(80)).not.toEqual(baseline.render(80));
			config = normalizeToolDisplayConfig({ enabled: false });
			row.updateResult(result);
			// Callbacks relinquish, but a constructed default card cannot become a self shell.
			expect(row.render(80)).not.toEqual(baseline.render(80));
			expect(controller.resolver("edit", () => native)).toBe(native);
			const rebuilt = new host.ToolExecutionComponent(
				"edit",
				"rebuilt",
				args,
				{ showImages: false },
				controller.resolver("edit", () => native),
				ui,
				"/sandbox",
			);
			rebuilt.updateResult(result);
			expect(rebuilt.render(80)).toEqual(baseline.render(80));
			controller.dispose();
		},
	);
	(modern ? it : it.skip)(
		"delivers actual host component-owned predecessor partial/final cleanup even without paint",
		() => {
			vi.useFakeTimers();
			try {
				class Resource implements Component {
					timer?: ReturnType<typeof setInterval>;
					invalidate() {}
					render() {
						return ["resource"];
					}
				}
				const seen: (Component | undefined)[] = [];
				const predecessor: ToolRenderers = {
					renderResult(_result, opts, _theme, ctx) {
						seen.push(ctx.lastComponent);
						const current =
							ctx.lastComponent instanceof Resource ? ctx.lastComponent : new Resource();
						if (opts.isPartial && !current.timer) current.timer = setInterval(() => {}, 1000);
						if (!opts.isPartial && current.timer) {
							clearInterval(current.timer);
							current.timer = undefined;
						}
						return current;
					},
				};
				let cfg = normalizeToolDisplayConfig({
					enabled: true,
					customToolOverrides: { resource: { enabled: true, overrideExistingRenderers: true } },
				});
				const controller = createToolDisplayController({}, () => cfg, { nativeRenderers: {} });
				const row = new host.ToolExecutionComponent(
					"resource",
					"resource",
					{},
					{ showImages: false },
					controller.resolver("resource", () => predecessor),
					{ requestRender() {} } as unknown as TUI,
					"/sandbox",
				);
				cfg = normalizeToolDisplayConfig({ enabled: false });
				row.updateResult({ content: [{ type: "text", text: "partial" }], isError: false }, true);
				expect(vi.getTimerCount()).toBe(1);
				cfg = normalizeToolDisplayConfig({
					enabled: true,
					customToolOverrides: { resource: { enabled: true, overrideExistingRenderers: true } },
				});
				row.updateResult({ content: [{ type: "text", text: "final" }], isError: false }, false);
				expect(seen).toHaveLength(2);
				expect(seen[0]).toBeUndefined();
				expect(seen[1]).toBeInstanceOf(Resource);
				expect(vi.getTimerCount()).toBe(0);
				controller.dispose();
			} finally {
				vi.useRealTimers();
			}
		},
	);
});
