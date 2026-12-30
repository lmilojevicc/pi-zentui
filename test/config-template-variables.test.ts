import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	mergeConfig,
	savePolishedCopyFriendlyEditorStylePatch,
	savePolishedEditorStylePatch,
	saveStarshipFooterStylePatch,
} from "../extensions/zentui/config";

const key = "@scope/usage:quota";
describe("owner-local template aliases", () => {
	it("normalizes each style independently and rejects reserved Footer aliases", () => {
		const config = mergeConfig({
			components: {
				editor: {
					styles: {
						opencode: {
							variables: { quota: key, model: key, join_sep: key },
							extensionColorMode: "zentui",
						},
						"opencode-copy-friendly": { variables: { jobs: "@scope/jobs:queue", join_sep: key } },
					},
				},
				footer: {
					styles: {
						starship: {
							variables: { quota: key, branch: key, cost: key, extensions: key, join_sep: key },
						},
					},
				},
			},
		});
		expect(config.components.editor.styles.opencode.variables).toEqual({ quota: key });
		expect(config.components.editor.styles["opencode-copy-friendly"].variables).toEqual({
			jobs: "@scope/jobs:queue",
		});
		expect(config.components.footer.styles.starship.variables).toEqual({ quota: key });
		expect(config.components.footer.styles.starship.extensionColorMode).toBeUndefined();
	});
	it("saves only the edited positions and deletes them on reset", () => {
		const dir = mkdtempSync(join(tmpdir(), "zentui-editor-formats-"));
		const path = join(dir, "zentui.json");
		try {
			const read = () => JSON.parse(readFileSync(path, "utf8")).components.editor.styles.opencode;
			savePolishedEditorStylePatch({ formats: { topRight: "$cost", topMiddle: "" } }, path);
			expect(read().formats).toEqual({ topRight: "$cost", topMiddle: "" });
			// An unrelated save must not turn the other defaults into saved positions.
			savePolishedEditorStylePatch({ completionMenu: "native" }, path);
			expect(read().formats).toEqual({ topRight: "$cost", topMiddle: "" });
			savePolishedEditorStylePatch({ formats: { topRight: null, topMiddle: null } }, path);
			expect(read().formats).toBeUndefined();
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
	it("does not freeze the format copy-friendly takes from Opencode", () => {
		const dir = mkdtempSync(join(tmpdir(), "zentui-shared-format-"));
		const path = join(dir, "zentui.json");
		try {
			savePolishedEditorStylePatch({ metadataFormat: "$model A" }, path);
			const { styles } = savePolishedEditorStylePatch({ metadataFormat: "$model B" }, path)
				.components.editor;
			expect(styles["opencode-copy-friendly"].metadataFormat).toBe(
				mergeConfig({}).components.editor.styles.opencode.metadataFormat,
			);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
	it("saves and resets aliases without enabling consumers or rewriting other owners", () => {
		const dir = mkdtempSync(join(tmpdir(), "zentui-template-aliases-"));
		const path = join(dir, "zentui.json");
		try {
			const initial = {
				future: 1,
				components: {
					editor: { enabled: false },
					footer: { style: "hidden", future: "keep" },
					workingLine: { enabled: false },
				},
			};
			writeFileSync(path, JSON.stringify(initial));
			const read = () => JSON.parse(readFileSync(path, "utf8"));
			savePolishedEditorStylePatch(
				{ variables: { quota: key, join_sep: key }, extensionColorMode: "zentui" },
				path,
			);
			expect(read().components.footer).toEqual(initial.components.footer);
			expect(read().components.editor.enabled).toBe(false);
			expect(read().components.editor.styles.opencode.variables).toEqual({ quota: key });
			const editor = read().components.editor;
			saveStarshipFooterStylePatch(
				{ variables: { quota: key, join_sep: key }, extensionColorMode: "original" },
				path,
			);
			expect(read().components.editor).toEqual(editor);
			expect(read().components.footer.style).toBe("hidden");
			expect(read().components.footer.styles.starship.variables).toEqual({ quota: key });
			saveStarshipFooterStylePatch({ variables: { quota: null }, extensionColorMode: null }, path);
			expect(read().components.footer.styles.starship.variables).toBeUndefined();
			expect(read().components.footer.styles.starship.extensionColorMode).toBeUndefined();
			savePolishedCopyFriendlyEditorStylePatch({ variables: { copy: key, join_sep: key } }, path);
			savePolishedEditorStylePatch({ variables: { quota: null }, extensionColorMode: null }, path);
			expect(read().components.editor.styles.opencode.variables).toBeUndefined();
			expect(read().components.editor.styles["opencode-copy-friendly"].variables).toEqual({
				copy: key,
			});
			expect(read().components.workingLine).toEqual(initial.components.workingLine);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
