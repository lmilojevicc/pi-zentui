import {
	FOOTER_FORMAT_ALIASES,
	FOOTER_FORMAT_VARIABLES,
	isRailEditorStyle,
	type TemplateVariableConfig,
	type ZentuiConfig,
} from "./config.ts";
import { normalizeTemplateVariables } from "./custom-variable-format.ts";
import { editorPositionReferences, editorTemplateVariables } from "./editor-templates.ts";
import { compiledFooterFormat } from "./footer-format.ts";
import {
	minimalistDemandsCustomVariable,
	minimalistTemplateReferences,
	normalizeMinimalistVariables,
} from "./minimalist-template.ts";

/**
 * Built-in variables the editor shows. An alias with the same name wins, so it needs no built-in data.
 * Configuration demand only; callers separately prove current surface ownership.
 */
export function editorMetadataReferences(config: ZentuiConfig): ReadonlySet<string> {
	const editor = config.components.editor;
	if (!editor.enabled) return new Set();
	if (isRailEditorStyle(editor.style)) return new Set(editor.codexQuota ? ["codex_quota"] : []);
	const [references, aliases] =
		editor.style === "minimalist"
			? [
					minimalistTemplateReferences(editor.styles.minimalist),
					normalizeMinimalistVariables(editor.styles.minimalist.variables),
				]
			: [
					editorPositionReferences(config, editor.style),
					editorTemplateVariables(config, editor.style).variables,
				];
	return new Set([...references].filter((name) => !Object.hasOwn(aliases, name)));
}

function demands(
	style: TemplateVariableConfig,
	references: ReadonlySet<string>,
	reserved: readonly string[],
	key?: string,
): boolean {
	return Object.entries(normalizeTemplateVariables(style.variables, reserved)).some(
		([name, target]) => references.has(name) && (key === undefined || key === target),
	);
}

export function editorDemandsCustomVariable(config: ZentuiConfig, key?: string): boolean {
	const editor = config.components.editor;
	if (!editor.enabled || isRailEditorStyle(editor.style)) return false;
	if (editor.style === "minimalist")
		return minimalistDemandsCustomVariable(editor.styles.minimalist, key);
	const references = editorPositionReferences(config, editor.style);
	if (references.has("extensions")) return true;
	return Object.entries(editorTemplateVariables(config, editor.style).variables).some(
		([name, target]) => references.has(name) && (key === undefined || key === target),
	);
}

export function footerDemandsCustomVariable(config: ZentuiConfig, key?: string): boolean {
	const footer = config.components.footer;
	if (footer.style !== "starship") return false;
	const style = footer.styles.starship;
	const references = new Set(compiledFooterFormat(style.format).references);
	if (style.responsive)
		for (const name of compiledFooterFormat(style.compactFormat).references) references.add(name);
	return demands(
		style,
		references,
		[...FOOTER_FORMAT_VARIABLES, ...Object.keys(FOOTER_FORMAT_ALIASES)],
		key,
	);
}
