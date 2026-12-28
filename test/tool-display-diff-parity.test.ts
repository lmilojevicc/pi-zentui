import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import * as host from "@earendil-works/pi-coding-agent";
import { getCapabilities, setCapabilities, type TUI } from "@earendil-works/pi-tui";
import { expect, it, vi } from "vitest";
import {
	type Change,
	changeRows,
	finishedChange,
	pendingChange,
} from "../extensions/zentui/tool-display/changes.js";
import { toolDisplayHighlighter } from "../extensions/zentui/tool-display/host.js";
import type { ToolRenderers } from "../extensions/zentui/tool-display/host-contract.js";
import { PendingPreimages, type Preimage } from "../extensions/zentui/tool-display/pending.js";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import { useToolExpandKey } from "./app-keybindings-fixture.js";

useToolExpandKey();

/*
 * Diffs must look exactly like pi-tool-display 0.5.0's. The expected rows are complete Pi tool
 * cards recorded from that version; docs/tool-display-attribution.md says how and lists the
 * approved differences. `pools` holds inputs and rows that many cases share, by index.
 */
interface Case {
	name: "edit" | "write";
	theme: string;
	width: number;
	expanded: boolean;
	partial: boolean;
	config: number;
	args: number;
	preimage?: number;
	result: number;
	rows: number;
}
const data = JSON.parse(
	gunzipSync(
		readFileSync(new URL("./fixtures/tool-display-diff-parity.json.gz", import.meta.url)),
	).toString("utf8"),
) as {
	provenance: { commit: string; version: string; palette: { styles: Record<string, string> } };
	themeDefinitions: Record<string, unknown>;
	pools: {
		config: Record<string, unknown>[];
		args: Record<string, unknown>[];
		preimage: Preimage[];
		result: { content: { type: string; text?: string }[]; details: unknown }[];
		rows: string[][];
	};
	cases: Case[];
};
const plain = (row: string) => row.replace(/\x1b\[[0-9;]*m/g, "").trim();

it("records which pi-tool-display the expected diffs come from", () => {
	expect(data.provenance.commit).toBe("91cef7580078371f8dc49a8607222807ad6a424d");
	expect(data.provenance.version).toBe("0.5.0");
	expect(new Set(data.cases.map(({ theme }) => theme)).size).toBe(3);
	expect(data.cases.some(({ partial }) => partial)).toBe(true);
});

it(
	"draws every edit and write diff exactly like pi-tool-display",
	{ timeout: 60_000 },
	async () => {
		const previousCapabilities = getCapabilities();
		// Pi's own Chalk, so bold and inverse are real even without a terminal.
		const sdk = fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent"));
		const { default: chalk } = await import(
			pathToFileURL(createRequire(sdk).resolve("chalk")).href
		);
		const previousLevel = chalk.level;
		const previousAgent = process.env.PI_CODING_AGENT_DIR;
		const agent = mkdtempSync(join(tmpdir(), "zentui-diff-parity-"));
		mkdirSync(join(agent, "themes"));
		for (const [name, value] of Object.entries(data.themeDefinitions))
			writeFileSync(join(agent, "themes", `${name}.json`), JSON.stringify(value));
		try {
			chalk.level = 3;
			process.env.PI_CODING_AGENT_DIR = agent;
			setCapabilities({ ...previousCapabilities, trueColor: true });
			for (const [index, fixture] of data.cases.entries()) {
				const { name, width, expanded, partial } = fixture;
				host.initTheme(fixture.theme, false);
				const pending = new PendingPreimages();
				vi.spyOn(pending, "get").mockReturnValue(
					fixture.preimage === undefined ? undefined : data.pools.preimage[fixture.preimage],
				);
				const config = normalizeToolDisplayConfig({
					enabled: true,
					...data.pools.config[fixture.config],
				});
				const change = (rest: Pick<Change, "args" | "context" | "theme">): Change => ({
					...rest,
					name,
					config,
					resources: { pending, highlighter: toolDisplayHighlighter },
				});
				const nothing = { invalidate() {}, render: () => [] };
				const fitted = (component: ReturnType<typeof pendingChange>) =>
					component
						? { invalidate() {}, render: (room: number) => changeRows(component, room) }
						: nothing;
				const renderers: ToolRenderers = {
					renderCall: (args, theme, context) =>
						partial ? fitted(pendingChange(change({ args, theme, context }))) : nothing,
					renderResult: (result, _options, theme, context) =>
						partial
							? nothing
							: fitted(finishedChange(change({ args: context.args, theme, context }), result)),
				};
				const card = new host.ToolExecutionComponent(
					name,
					"fixture",
					data.pools.args[fixture.args],
					{ showImages: false },
					renderers,
					{ requestRender() {} } as unknown as TUI,
					agent,
				);
				card.updateResult(
					{ ...data.pools.result[fixture.result], isError: false } as never,
					partial,
				);
				if (partial) card.setArgsComplete();
				card.setExpanded(expanded);

				const label = `case ${index}: ${name}/${fixture.theme}/${width}`;
				const expected = [...data.pools.rows[fixture.rows]];
				// The recorded card also says "writing…" below a running change.
				if (partial)
					expect(plain(expected.splice(-2, 1)[0]), label).toMatch(/^(?:writ|edit)ing\.\.\./);
				// Pi puts one empty row above the card and one inside its top edge; the title follows.
				const body = card.render(width).slice(2);
				const title = expected.splice(0, expected.length - body.length);
				expect(title.map(plain).filter(Boolean).join(" "), label).toMatch(
					new RegExp(`^${name}\\b`),
				);
				expect(body, label).toEqual(expected);
				for (const row of body) expect(Buffer.from(row, "utf8").toString("utf8")).toBe(row);
			}
		} finally {
			setCapabilities(previousCapabilities);
			chalk.level = previousLevel;
			if (previousAgent === undefined) delete process.env.PI_CODING_AGENT_DIR;
			else process.env.PI_CODING_AGENT_DIR = previousAgent;
			host.initTheme("dark", false);
			rmSync(agent, { recursive: true, force: true });
		}
	},
);
