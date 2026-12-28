import { KeybindingsManager, setKeybindings, TUI_KEYBINDINGS } from "@earendil-works/pi-tui";

/** Pi registers its `app.*` actions at startup; tests that render its real tool rows need them. */
export function useToolExpandKey(keys: "ctrl+o" | "alt+e" | [] = "ctrl+o"): void {
	setKeybindings(
		new KeybindingsManager({ ...TUI_KEYBINDINGS, "app.tools.expand": { defaultKeys: keys } }),
	);
}
