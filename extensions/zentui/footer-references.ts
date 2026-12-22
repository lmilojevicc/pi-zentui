import { FOOTER_FORMAT_ALIASES, type ZentuiConfig } from "./config.ts";
import { compiledFooterFormat } from "./footer-format.ts";

/** Template variables the configured Starship footer can show, in its wide or compact layout. */
export function activeFooterReferences(config: ZentuiConfig): Set<string> {
	const starship = config.components.footer.styles.starship;
	const references = starship.format
		? new Set(compiledFooterFormat(starship.format, FOOTER_FORMAT_ALIASES).references)
		: new Set<string>([
				...(starship.segments.cwd ? ["cwd"] : []),
				...(starship.segments.gitBranch ? ["git_branch"] : []),
				...(starship.segments.gitStatus ? ["git_status"] : []),
				...(starship.segments.gitBranch || starship.segments.gitStatus ? ["git_state"] : []),
				...(config.components.footer.codexQuota ? ["codex_quota"] : []),
				...(starship.segments.sessionName ? ["session_name"] : []),
				...(starship.segments.runtime ? ["runtime"] : []),
				...(starship.segments.gitCommit ? ["git_commit"] : []),
				...(starship.segments.gitMetrics ? ["git_metrics"] : []),
				...(starship.segments.packageVersion ? ["package"] : []),
				...(starship.segments.sessionDuration ? ["session_duration"] : []),
				...(starship.segments.time ? ["time"] : []),
				...(starship.segments.cost ? ["cost", "subscription"] : []),
				...(starship.segments.tokens ? ["tokens"] : []),
				...(starship.segments.context ? ["auto_compaction"] : []),
			]);
	if (starship.responsive) {
		for (const name of compiledFooterFormat(starship.compactFormat, FOOTER_FORMAT_ALIASES)
			.references) {
			references.add(name);
		}
	}
	return references;
}
