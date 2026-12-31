## What this app is

Zentui is a Pi extension package with independently configurable terminal UI components.

It shows useful session/project state at a glance:

- current directory
- git branch and git status
- detected runtime/language and version
- context usage
- input/output token counts
- running session cost
- model/provider in the editor frame

## How it works

Pi loads the package from `package.json` via:

```json
"pi": {
  "extensions": ["./extensions"]
}
```

The extension entry point is:

```text
extensions/zentui/index.ts
```

On `session_start`, Zentui installs:

- a custom footer (`footer.ts`)
- a custom editor (`ui.ts`)
- custom user-message styling (`user-message.ts`)
- a project refresh timer for git/runtime status

Most updates happen by syncing shared footer state and asking the TUI to re-render after Pi events like model changes, message completion, tool completion, and compaction.

## Product decision: TUI composability

Zentui is a set of independently selectable TUI components, not a bundled UI mode. Users can adopt User messages, Editor, Working line, selector borders, Footer, or future surfaces individually while leaving every other surface native or controlled by another extension.

- Enabling or configuring one component must never require, toggle, restyle, or silently rewrite another. Each feature needs its own canonical config choice (`enabled` and/or `style` as appropriate), settings control, install/reconcile/dispose lifecycle, and ownership boundary.
- Disabled or native must leave that surface alone. Shared infrastructure must remain behavior-neutral.
- Prefer public Pi APIs. Safely decorate, aggregate, or delegate where possible; clean up only owned state; and fail open to native or predecessor UI.
- Treat the unkeyed Working line as controlled exclusivity with best-effort release, not true aggregation.
- Every Working line segment, including new telemetry, participates in the shared Classic/KITT text animation. Per-segment color overrides apply only in Static mode; do not create fixed-color islands in animated rows.
- Keep `index.ts` orchestration-only.

## Important files

- `extensions/zentui/index.ts` — extension orchestration and Pi event wiring.
- `extensions/zentui/config.ts` — config file path, defaults, and config merging.
- `extensions/zentui/footer.ts` — footer/statusline rendering.
- `extensions/zentui/style.ts` — Starship-style terminal style rendering (`bold purple`, `fg:202`, `bg:blue`, etc.).
- `extensions/zentui/format.ts` — small formatting helpers for counts, labels, context, cwd, and runtime segments.
- `extensions/zentui/state.ts` — footer state shape and sync logic.
- `extensions/zentui/git.ts` — git porcelain parsing and status summary.
- `extensions/zentui/runtime.ts` — runtime/language detection and version lookup.
- `extensions/zentui/settings-command.ts` — `/zentui` settings UI for color-source preferences.
- `extensions/zentui/tool-display/bash-highlight.ts` — lexical Bash tokenizer, palette variant A (`semantic` command colors), and the foreground-only painter.
- `extensions/zentui/tool-display/controller.ts` — decides which tool calls Zentui draws.
- `extensions/zentui/tool-display/looks/` — the Cards, Blocks and Tidy looks: facts of a call (`facts.ts`), its rows (`draw.ts`, `codemode.ts`, `command.ts`), and the Pi renderers (`renderers.ts`).
- `extensions/zentui/tool-display/changes.ts`, `diff-renderer.ts` — edit and write diffs, which must match pi-tool-display (`test/tool-display-diff-parity.test.ts`).
- `extensions/zentui/ui.ts` — wraps Pi's editor and hands its rows to the selected style.
- `extensions/zentui/polished-frame.ts`, `minimalist-editor.ts`, `accent-rail-editor.ts`, `panel-editor.ts` — the editor styles. `panel-editor.ts` holds the filled ones: OpenCode, Slab, Flex, Chips and Double rail.
- `extensions/zentui/editor-templates.ts`, `editor-positions.ts` — which details an editor shows, and fitting them into a row.
- `extensions/zentui/live-markdown.ts` — colors the Markdown of a draft. It must never change text, width or line breaks.
- `extensions/zentui/user-message.ts` — patches Pi's user messages and finds their time.
- `extensions/zentui/user-message-styles.ts` — draws the message styles.
- `extensions/zentui/surface.ts`, `rail-glyph.ts` — filled rows with half-row edges, and the rail icon of each style.

## Config

User config is created at:

```text
~/.pi/agent/zentui.json
```

Use sparse `components.<owner>.colors` for owner-local Starship-style strings, hex/256-color values, or Pi theme tokens; shared `colors` remain historical fallbacks. Reset deletes an override to resume inheritance. Ordinary saves snapshot only the edited owner. `/zentui migrate` is the separate confirmed all-owner selection snapshot; it never disables shared color inheritance or copies generated palettes. Canonical color-source ownership is independent through `components.editor.colorSource`, `components.userMessages.colorSource`, `components.selectorBorders.colorSource`, and `components.footer.colorSource`. `components.toolDisplay.bashSyntax` independently selects the command colors: `semantic` (default, lexical palette variant A) or `pi`/Host (public host `highlightCode`). `/zentui` exposes separate controls for Editor, previous User messages, selector borders, and—while Starship is selected—the Footer; changing one does not change the others.

## Things to preserve

- Keep `index.ts` mostly orchestration; put rendering/formatting logic in focused modules.
- Preserve Nerd Font icons. Many are private-use Unicode characters and can be easy to accidentally replace with empty strings.
- Runtime color values should follow Starship's terminal style strings.
- `user-message.ts` intentionally patches `UserMessageComponent`; treat it as fragile and avoid changing it unless necessary.
- Silent fallbacks are intentional for git/runtime/config failures so the UI does not break the session.
- Relative imports in the shipped sources (`extensions/**` and `omp.ts`) must use explicit `.ts` specifiers (e.g. `./config.ts`). Pi loads this package through jiti, and extensionless or `.js` specifiers make it probe many candidate paths per import, which slows every session start. `test/import-specifiers.test.ts` guards this.
- Modules reachable from `omp.ts` must not import `@earendil-works/pi-tui` at runtime (OMP 19.2 refuses to load it). Import `visibleWidth`/`truncateToWidth` from `./text-width.ts`; `index.ts` registers the Pi implementation through `text-width-pi.ts` and `omp.ts` the OMP one through `text-width-omp.ts`. `test/omp-import-closure.test.ts` guards this.

## Development

Use these commands before shipping changes:

```bash
npm run fmt
npm run verify
npm run pack:check
```

For local Pi testing:

```bash
npm run pi:dev
npm run pi:install-local
```

## Commit style

Use conventional commit messages that match the existing history:

```text
feat: add user-facing capability
```

Keep the subject lowercase after the type, imperative, and concise. Do not use a trailing period.
