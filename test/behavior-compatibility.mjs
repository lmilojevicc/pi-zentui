import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Matched, isolated package trees: never borrow the global or source node_modules.
const root = join(import.meta.dirname, "..");
const workspace = mkdtempSync(join(tmpdir(), "zentui-behavior-compatibility-"));
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error("Run through npm run test:behavior-compatibility");
const versions = process.env.ZENTUI_PI_VERSIONS?.split(",") ?? ["1.0.0", "1.0.3"];
const packages = ["pi-ai", "pi-coding-agent", "pi-tui"];
const tests = [
	"codex-quota.test.ts",
	"codex-quota-rendering.test.ts",
	"codex-quota-lifecycle.test.ts",
	"accent-rail-editor.test.ts",
	"editor-mouse.test.ts",
	"user-message-native.test.ts",
	"user-message-native-reduced-capabilities.test.ts",
	"settings-command.test.ts",
	"settings-keys.test.ts",
	"settings-list-selection.test.ts",
	"user-message-styles.test.ts",
	"user-message-osc.test.ts",
	"runtime.test.ts",
	"minimalist-editor.test.ts",
	"working-line.test.ts",
	"working-line-placement.test.ts",
	"working-line-editor-placement.test.ts",
	"working-line-lifecycle.integration.test.ts",
	"tool-display-lifecycle.integration.test.ts",
	"tool-display-controller.test.ts",
	"tool-display-config.test.ts",
	"tool-display-presets.test.ts",
	"tool-display-renderers.test.ts",
	"tool-display-presentation-text.test.ts",
	"tool-display-mcp-args.test.ts",
	"tool-display-diff.test.ts",
	"tool-display-pending.test.ts",
];
const vitest = JSON.parse(
	readFileSync(join(root, "node_modules/vitest/package.json"), "utf8"),
).version;
try {
	for (const version of versions) {
		// Match the host's public package family, not just its top-level entries:
		// Newer codemode can lose MCP_TYPESCRIPT_PREAMBLE before tests load.
		const installPackages = [
			...packages,
			"pi-agent-core",
			"chord",
			"pi-codemode",
			"pi-mcp",
			"pi-telemetry",
		];
		const cwd = join(workspace, version);
		mkdirSync(cwd);
		cpSync(join(root, "extensions"), join(cwd, "extensions"), { recursive: true });
		mkdirSync(join(cwd, "test"));
		cpSync(join(root, "test/fixtures"), join(cwd, "test/fixtures"), { recursive: true });
		for (const test of tests) cpSync(join(root, "test", test), join(cwd, "test", test));
		for (const file of ["vitest.config.ts", "test/setup-text-width.ts"])
			cpSync(join(root, file), join(cwd, file));
		cpSync(join(root, "test/tool-display-fixture.ts"), join(cwd, "test/tool-display-fixture.ts"));
		cpSync(
			join(root, "test/tool-display-context-fixture.ts"),
			join(cwd, "test/tool-display-context-fixture.ts"),
		);
		writeFileSync(join(cwd, "package.json"), JSON.stringify({ type: "module", private: true }));
		execFileSync(
			process.execPath,
			[
				npmCli,
				"install",
				"--ignore-scripts",
				"--no-package-lock",
				"--no-audit",
				"--no-fund",
				...installPackages.map((name) => `@earendil-works/${name}@${version}`),
				`vitest@${vitest}`,
			],
			{ cwd, stdio: "inherit", timeout: 180_000 },
		);
		for (const name of installPackages) {
			const installed = JSON.parse(
				readFileSync(join(cwd, "node_modules/@earendil-works", name, "package.json"), "utf8"),
			);
			if (installed.version !== version)
				throw new Error(`${name}: expected ${version}, got ${installed.version}`);
			console.log(`attested ${name}@${installed.version}`);
		}
		const agentDir = join(cwd, "agent");
		mkdirSync(agentDir);
		execFileSync(
			process.execPath,
			[join(cwd, "node_modules/vitest/vitest.mjs"), "run", "--testTimeout=30000"],
			{
				cwd,
				stdio: "inherit",
				timeout: 180_000,
				env: {
					...process.env,
					// Each matched host must resolve its own theme assets, not the caller's Pi root.
					PI_PACKAGE_DIR: undefined,
					PI_CODING_AGENT_DIR: agentDir,
					PI_OFFLINE: "1",
					PI_SKIP_VERSION_CHECK: "1",
				},
			},
		);
	}
} finally {
	rmSync(workspace, { recursive: true, force: true });
}
