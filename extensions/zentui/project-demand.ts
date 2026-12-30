import type { ZentuiConfig } from "./config.ts";

/** References include both wide and responsive compact formats, but only owned surfaces. */
export function projectDemand(
	config: ZentuiConfig,
	references: ReadonlySet<string>,
	/** What the visible editor's templates refer to; empty while the editor is not Zentui's. */
	editorReferences: ReadonlySet<string>,
) {
	const starship = config.components.footer.styles.starship;
	const { editor } = config.components;
	const has = (...names: string[]) => names.some((name) => references.has(name));
	const git =
		has(
			"git_branch",
			"git_status",
			"git_state",
			"git_commit",
			"git_tag",
			"git_metrics",
			"git_added",
			"git_deleted",
		) || ["git_branch", "git_status"].some((name) => editorReferences.has(name));
	const root =
		(references.has("cwd") && starship.pathDisplay.mode === "repository") ||
		(editor.style === "minimalist" &&
			editorReferences.has("cwd") &&
			editor.styles.minimalist.pathDisplay === "project");
	const runtime = has("runtime");
	const packageVersion = has("package", "package_version");
	return {
		active: git || root || runtime || packageVersion,
		git,
		root,
		runtime,
		packageVersion,
		gitOptions: {
			readStash: has("git_status"),
			readOperationState: has("git_state"),
			readExactTag: (has("git_commit") && starship.gitCommit.showTag) || has("git_tag"),
			readMetrics: has("git_metrics", "git_added", "git_deleted"),
			ignoreSubmodules: starship.gitMetrics.ignoreSubmodules,
		},
	};
}
