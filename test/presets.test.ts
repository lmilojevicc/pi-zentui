import { describe, expect, it } from "vitest";
import { defaultConfig, EDITOR_STYLES, mergeConfig } from "../extensions/zentui/config";
import {
	componentPresets,
	getComponentPreset,
	matchingComponentPreset,
} from "../extensions/zentui/presets";

describe("component presets", () => {
	it("pairs every editor style with its messages and touches nothing else", () => {
		const pairs = componentPresets.map(({ id, label, components: { editor, ...rest } }) => {
			const { footer, userMessages, ...others } = rest;
			expect(others).toEqual({});
			expect(editor.enabled).toBe(true);
			return [id, label, editor.style, footer.style, userMessages];
		});
		const messages = (style: string) => ({ enabled: true, style });
		const slab = (padded: boolean) => ({ ...messages("slab"), styles: { slab: { padded } } });
		expect(pairs).toEqual([
			["opencode-filled", "OpenCode", "opencode-filled", "starship", messages("opencode-filled")],
			["opencode", "OpenCode Outline", "opencode", "starship", messages("framed")],
			[
				"opencode-copy-friendly",
				"OpenCode Outline (copy-friendly)",
				"opencode-copy-friendly",
				"starship",
				messages("framed-copy-friendly"),
			],
			["slab", "Slab", "slab", "starship", slab(false)],
			["flex", "Flex", "flex", "starship", slab(false)],
			["chips", "Chips", "chips", "starship", slab(false)],
			["rail", "Accent Rail", "accent-rail", "starship", messages("compact")],
			["double-rail", "Double rail", "double-rail", "starship", slab(false)],
			["minimalist", "Minimalist", "minimalist", "hidden", slab(true)],
		]);
		expect(new Set(pairs.map(([, , style]) => style))).toEqual(new Set(EDITOR_STYLES));
	});

	it("leaves defaults unchanged and matching OpenCode Outline", () => {
		expect(matchingComponentPreset(defaultConfig)?.id).toBe("opencode");
		expect(matchingComponentPreset(mergeConfig({}))?.id).toBe("opencode");
	});

	it.each(["", "custom", "default", "Opencode", "opencode_copy_friendly", "constructor"])(
		"rejects unknown ID %s",
		(id) => {
			expect(getComponentPreset(id)).toBeUndefined();
		},
	);

	for (const preset of componentPresets) {
		it(`matches ${preset.id} independent of colors, options, and unrelated components`, () => {
			const config = mergeConfig({ components: preset.components });
			config.colors.cwd = "red";
			config.icons.mode = "ascii";
			config.components.editor.colorSource = "terminal";
			config.components.editor.styles.minimalist.showGit = false;
			config.components.userMessages.colorSource = "terminal";
			config.components.footer.colorSource = "terminal";
			config.components.footer.styles.starship.format = "$cwd";
			config.components.footer.styles.starship.segments.context = false;
			config.components.workingLine.enabled = true;
			config.components.thinkingSteps.enabled = true;
			config.components.selectorBorders.enabled = false;
			expect(matchingComponentPreset(config)?.id).toBe(preset.id);
		});

		for (const owner of ["editor", "footer", "userMessages"] as const) {
			for (const [key, value] of Object.entries(preset.components[owner])) {
				if (key === "styles") continue;
				it(`detects ${preset.id} drift in ${owner}.${key} and restores matching after manual repair`, () => {
					const components = structuredClone(preset.components);
					Object.assign(components[owner], {
						[key]:
							typeof value === "boolean"
								? !value
								: owner === "footer"
									? "native"
									: owner === "editor"
										? "minimalist"
										: "labeled",
					});
					if (preset.id === "minimalist" && owner === "editor" && key === "style")
						Object.assign(components.editor, { style: "opencode" });
					expect(matchingComponentPreset(mergeConfig({ components }))).toBeUndefined();
					Object.assign(components[owner], { [key]: value });
					expect(matchingComponentPreset(mergeConfig({ components }))?.id).toBe(preset.id);
				});
			}
		}
	}

	it("counts Slab's padding as part of a preset with Slab messages, and of no other", () => {
		for (const preset of componentPresets) {
			const config = mergeConfig({ components: preset.components });
			const { slab } = config.components.userMessages.styles;
			slab.padded = !slab.padded;
			const expected = config.components.userMessages.style === "slab" ? undefined : preset.id;
			expect(matchingComponentPreset(config)?.id).toBe(expected);
		}
	});

	it.each(["editor", "footer", "userMessages"] as const)(
		"does not mistake unsupported active %s styles for defaults",
		(owner) => {
			expect(
				matchingComponentPreset(mergeConfig({ components: { [owner]: { style: "future" } } })),
			).toBeUndefined();
		},
	);
});
