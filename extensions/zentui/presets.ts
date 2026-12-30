import {
	type EditorComponentConfig,
	type EditorStyle,
	type FooterComponentConfig,
	hasUnsupportedComponentStyle,
	type SlabMessageOptions,
	type UserMessagesComponentConfig,
	type UserMessageStyle,
	type ZentuiConfig,
} from "./config.ts";

export type PresetId =
	| "opencode-filled"
	| "opencode"
	| "opencode-copy-friendly"
	| "slab"
	| "flex"
	| "chips"
	| "rail"
	| "double-rail"
	| "minimalist";
export type ComponentPreset = Readonly<{
	id: PresetId;
	label: string;
	components: Readonly<{
		editor: Readonly<Pick<EditorComponentConfig, "enabled" | "style">>;
		footer: Readonly<Pick<FooterComponentConfig, "style">>;
		userMessages: Readonly<Pick<UserMessagesComponentConfig, "enabled" | "style">> & {
			/** Only with the Slab style, whose padding is part of the look. */
			readonly styles?: Readonly<{ slab: Readonly<SlabMessageOptions> }>;
		};
	}>;
}>;

const slabMessages = (padded: boolean) =>
	({ enabled: true, style: "slab", styles: { slab: { padded } } }) as const;

/** An editor with the messages that look like it, above the Starship Footer. */
function pair(
	id: PresetId,
	label: string,
	editor: EditorStyle,
	messages: UserMessageStyle,
): ComponentPreset {
	return {
		id,
		label,
		components: {
			editor: { enabled: true, style: editor },
			footer: { style: "starship" },
			userMessages: messages === "slab" ? slabMessages(false) : { enabled: true, style: messages },
		},
	};
}

export const componentPresets: readonly ComponentPreset[] = [
	pair("opencode-filled", "OpenCode", "opencode-filled", "opencode-filled"),
	pair("opencode", "OpenCode Outline", "opencode", "framed"),
	pair(
		"opencode-copy-friendly",
		"OpenCode Outline (copy-friendly)",
		"opencode-copy-friendly",
		"framed-copy-friendly",
	),
	pair("slab", "Slab", "slab", "slab"),
	pair("flex", "Flex", "flex", "slab"),
	pair("chips", "Chips", "chips", "slab"),
	pair("rail", "Accent Rail", "accent-rail", "compact"),
	pair("double-rail", "Double rail", "double-rail", "slab"),
	{
		id: "minimalist",
		label: "Minimalist",
		components: {
			editor: { enabled: true, style: "minimalist" },
			footer: { style: "hidden" },
			// Like Pi's own messages, plus the time.
			userMessages: slabMessages(true),
		},
	},
];

export function getComponentPreset(id: string): ComponentPreset | undefined {
	return componentPresets.find((preset) => preset.id === id);
}

/** Match configured selections, not live ownership or options a preset does not list. */
export function matchingComponentPreset(config: ZentuiConfig): ComponentPreset | undefined {
	const { editor, footer, userMessages } = config.components;
	const owners = ["editor", "footer", "userMessages"] as const;
	if (owners.some((owner) => hasUnsupportedComponentStyle(config, owner))) return undefined;
	return componentPresets.find(({ components: preset }) => {
		const slab = preset.userMessages.styles?.slab;
		return (
			editor.enabled === preset.editor.enabled &&
			editor.style === preset.editor.style &&
			footer.style === preset.footer.style &&
			userMessages.enabled === preset.userMessages.enabled &&
			userMessages.style === preset.userMessages.style &&
			(!slab || userMessages.styles.slab.padded === slab.padded)
		);
	});
}
