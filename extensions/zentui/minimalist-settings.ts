import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type {
	EditorFormatsPatch,
	MinimalistEditorStylePatch,
	PanelEditorStyle,
	PanelEditorStylePatch,
	PolishedEditorStylePatch,
	ZentuiConfig,
} from "./config.ts";
import {
	editorPositionSlots,
	inheritedEditorFormat,
	panelEditorStyle,
	positionedEditorStyle,
	savedEditorFormats,
} from "./editor-templates.ts";
import { prepareEditorTextForCustomUi } from "./editor-transfer.ts";
import {
	effectiveMinimalistFormats,
	MINIMALIST_FORMAT_SLOTS,
	type MinimalistFormatSlot,
	normalizeMinimalistVariables,
} from "./minimalist-template.ts";
import type { SessionLifecycle } from "./session-lifecycle.ts";

type MinimalistSettingsDeps = {
	sessionLifecycle: SessionLifecycle;
	getConfig(): ZentuiConfig;
	setMinimalist(patch: MinimalistEditorStylePatch, ctx: ExtensionContext): void;
	setPolished(patch: PolishedEditorStylePatch, ctx: ExtensionContext): void;
	setPanelEditor(
		style: PanelEditorStyle,
		patch: PanelEditorStylePatch,
		ctx: ExtensionContext,
	): void;
	requestRender(): void;
};

type EditorTemplates = {
	name: string;
	slots: readonly MinimalistFormatSlot[];
	saved(slot: MinimalistFormatSlot): string | undefined;
	inherited(slot: MinimalistFormatSlot): string;
	save(formats: NonNullable<EditorFormatsPatch["formats"]>): void;
};

const PANEL_NAMES: Record<PanelEditorStyle, string> = {
	"opencode-filled": "OpenCode",
	slab: "Slab",
	flex: "Flex",
	chips: "Chips",
};

/** The selected style's positions, or nothing for a style without metadata. */
function selectedTemplates(
	ctx: ExtensionContext,
	deps: MinimalistSettingsDeps,
): EditorTemplates | undefined {
	const config = deps.getConfig();
	const { style, styles } = config.components.editor;
	if (style === "minimalist") {
		return {
			name: "Minimalist",
			slots: MINIMALIST_FORMAT_SLOTS,
			saved: (slot) => styles.minimalist.formats?.[slot],
			inherited: (slot) => effectiveMinimalistFormats(styles.minimalist)[slot],
			save: (formats) => deps.setMinimalist({ formats }, ctx),
		};
	}
	const positioned = positionedEditorStyle(style);
	if (!positioned) return undefined;
	const panel = panelEditorStyle(style);
	return {
		name: panel ? PANEL_NAMES[panel] : "OpenCode Outline",
		slots: editorPositionSlots(positioned),
		saved: (slot) => savedEditorFormats(config, positioned)[slot],
		inherited: (slot) => inheritedEditorFormat(config, positioned, slot),
		save: (formats) =>
			panel ? deps.setPanelEditor(panel, { formats }, ctx) : deps.setPolished({ formats }, ctx),
	};
}

/** Editing and reset remain sparse, owner-local transactions; cancellation never saves. */
export async function editEditorTemplates(
	ctx: ExtensionContext,
	deps: MinimalistSettingsDeps,
): Promise<void> {
	const generation = deps.sessionLifecycle.currentGeneration();
	const current = () => ctx.hasUI && deps.sessionLifecycle.isCurrent(generation);
	if (!current()) return;
	try {
		while (current()) {
			const templates = selectedTemplates(ctx, deps);
			if (!templates) return;
			prepareEditorTextForCustomUi(ctx.ui);
			const selected = await ctx.ui.select(`${templates.name} metadata templates`, [
				...templates.slots,
			]);
			if (!current() || selected === undefined) return;
			const slot = templates.slots.find((value) => value === selected);
			if (!slot) return;
			const local = templates.saved(slot);
			prepareEditorTextForCustomUi(ctx.ui);
			const action = await ctx.ui.select(
				`${slot}: ${local === undefined ? "inherit" : local === "" ? "hidden" : local}`,
				["Edit template", "Reset / inherit"],
			);
			if (!current() || action === undefined) return;
			if (action === "Reset / inherit") {
				templates.save({ [slot]: null });
			} else if (action === "Edit template") {
				prepareEditorTextForCustomUi(ctx.ui);
				const value = await ctx.ui.editor(
					`${slot} — template; empty = hidden, Esc = cancel`,
					local ?? templates.inherited(slot),
				);
				if (!current()) return;
				if (value === undefined) continue;
				templates.save({ [slot]: value });
			} else return;
			deps.requestRender();
			ctx.ui.notify(`${templates.name} ${slot} saved`, "info");
		}
	} catch (error) {
		if (current()) ctx.ui.notify(`Could not update metadata templates: ${String(error)}`, "error");
	}
}

export async function editMinimalistVariables(
	ctx: ExtensionContext,
	deps: MinimalistSettingsDeps,
): Promise<void> {
	const generation = deps.sessionLifecycle.currentGeneration();
	const current = () => ctx.hasUI && deps.sessionLifecycle.isCurrent(generation);
	if (!current()) return;
	try {
		prepareEditorTextForCustomUi(ctx.ui);
		const action = await ctx.ui.select("Minimalist custom variable aliases", [
			"Edit aliases",
			"Reset aliases",
		]);
		if (!current() || action === undefined) return;
		const before = deps.getConfig().components.editor.styles.minimalist.variables ?? {};
		let aliases: Record<string, string> = {};
		if (action === "Edit aliases") {
			prepareEditorTextForCustomUi(ctx.ui);
			const edited = await ctx.ui.editor(
				"Aliases JSON: variable name → publisher key",
				JSON.stringify(before, null, 2),
			);
			if (!current() || edited === undefined) return;
			let value: unknown;
			try {
				value = JSON.parse(edited);
			} catch {
				ctx.ui.notify("Invalid JSON; custom aliases unchanged.", "warning");
				return;
			}
			aliases = normalizeMinimalistVariables(value);
			if (
				!value ||
				typeof value !== "object" ||
				Array.isArray(value) ||
				Object.keys(value).length !== Object.keys(aliases).length
			) {
				ctx.ui.notify(
					"Use at most 16 non-reserved variable names and publisher keys up to 64 characters without whitespace; aliases unchanged.",
					"warning",
				);
				return;
			}
		} else if (action !== "Reset aliases") return;
		const patch: Record<string, string | null> = Object.fromEntries(
			Object.keys(before).map((name) => [name, null]),
		);
		Object.assign(patch, aliases);
		deps.setMinimalist({ variables: patch }, ctx);
		deps.requestRender();
		ctx.ui.notify("Minimalist custom aliases saved", "info");
	} catch (error) {
		if (current()) ctx.ui.notify(`Could not update Minimalist aliases: ${String(error)}`, "error");
	}
}
