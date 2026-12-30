<h1 align="center">Zentui</h1>

<p align="center">A modular terminal UI for <a href="https://pi.dev">Pi</a> and <a href="https://omp.sh">Oh My Pi</a>.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/pi-zentui"><img alt="npm version" src="https://shieldcn.dev/npm/pi-zentui.svg?variant=outline" /></a>
  <a href="https://www.npmjs.com/package/pi-zentui"><img alt="npm monthly downloads" src="https://shieldcn.dev/npm/dm/pi-zentui.svg?variant=outline" /></a>
  <a href="https://github.com/lmilojevicc/pi-zentui/actions/workflows/ci.yml"><img alt="CI status" src="https://shieldcn.dev/github/ci/lmilojevicc/pi-zentui.svg?workflow=ci.yml&amp;branch=main&amp;variant=outline" /></a>
  <a href="https://github.com/lmilojevicc/pi-zentui/graphs/contributors"><img alt="GitHub contributors" src="https://shieldcn.dev/github/contributors/lmilojevicc/pi-zentui.svg?variant=outline" /></a>
  <a href="https://github.com/lmilojevicc/pi-zentui/blob/main/LICENSE"><img alt="MIT license" src="https://shieldcn.dev/github/license/lmilojevicc/pi-zentui.svg?variant=outline" /></a>
</p>

![Screenshot of Zentui with a framed user message, spacious Opencode Editor, model metadata, and Starship Footer.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/main-cover.png)

## What is this?

Zentui lets you shape Pi’s interface one component at a time. Customize your editor, messages, progress display, and footer independently—use the pieces you want and leave the rest native.

- **Editor** — filled panels (OpenCode, Slab, Flex, Chips), lines (OpenCode Outline, Minimalist), and rails (Accent Rail, Double rail), with optional live Markdown colors
- **User messages** — OpenCode, OpenCode Outline, Slab, Folder, Hatched header, Messenger, Compact, and Labeled, each with the time it was sent
- **Thinking** — optional Calm tail, Steps, Rail, or Streaming private thinking renderers, without owning the Working line
- **Working line** — optional ownership of Pi's complete in-progress row and settled turn summary
- **Tool display** — opt-in looks for tool calls and their output, with side-by-side diffs ([reference](./docs/tool-display.md))
- **Footer** — Pi's native Footer, a Starship-style statusline, or Hidden (only allowed extension statuses)

Editor, User messages, Thinking, Working line, Tool display, and selector borders have independent `enabled` fields. Footer uses one `style`: `native`, `starship`, or `hidden`. Use `/zentui` to configure each component without coupling it to the others.

## Highlights

| Surface          | Default             | Available treatments                                                                  |
| ---------------- | ------------------- | ------------------------------------------------------------------------------------- |
| Editor           | `opencode`          | OpenCode, OpenCode Outline, Slab, Flex, Chips, Accent Rail, Double rail, Minimalist   |
| User messages    | `framed`            | OpenCode, OpenCode Outline, Slab, Folder, Hatched header, Messenger, Compact, Labeled |
| Thinking         | disabled (`steps`)  | Calm tail, Steps, Rail, Streaming                                                     |
| Working line     | enabled (border)    | Five spinner presets, live tool/time/thinking/token segments, turn summary            |
| Tool display     | disabled (`blocks`) | Cards, Blocks, Tidy                                                                   |
| Footer           | `starship`          | Native, Starship, Hidden                                                              |
| Selector borders | `zentui`            | Independent enablement and color source                                               |

The Starship Footer shows directory, Git, runtime, context, tokens, and cost. Optional segments include model/provider, package version, session duration, `user@host`, time, OS, Git commit, Git metrics, and third-party extension statuses. The layout is segment-driven by default and supports a complete Starship-style format template.

When the Working line is enabled, third-party extensions can publish keyed text segments through Pi's shared event bus. Zentui composes those segments into the owned row so Classic and KITT animate across them with the built-in content. See the [Working-line extension integration](https://github.com/lmilojevicc/pi-zentui/blob/main/docs/configuration.md#working-line-extension-integration) reference.

Zentui detects a broad set of runtime and language modules, preserves Nerd Font icons with an ASCII mode, and can source colors from the active Pi theme or directly from the terminal palette.

## Screenshots

### Editors

Most of the filled styles are newer than these pictures; `/zentui` previews every style before you leave it.

<h4 align="center"><code>opencode</code></h4>

![Zentui Opencode editor with an accent rail, model metadata, Nerd Font Git branch, and Starship footer.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/editor-opencode.png)

<h4 align="center"><code>opencode-copy-friendly</code></h4>

![Zentui copy-friendly Opencode editor with model metadata, Nerd Font Git branch, and Starship footer.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/editor-opencode-copy-friendly.png)

<h4 align="center"><code>accent-rail</code></h4>

![Zentui Accent Rail editor with a filled single-left-rail input and Starship footer.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/editor-accent-rail.png)

<h4 align="center"><code>minimalist</code></h4>

![Zentui Minimalist editor with session, cost, model, Git, and path metadata in a rounded frame with the Footer hidden.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/editor-minimalist.png)

### User messages

<h4 align="center"><code>framed</code></h4>

![Zentui Framed user-message style with horizontal borders, spacer rows, and an accent rail.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/user-message-framed.png)

<h4 align="center"><code>framed-copy-friendly</code></h4>

![Zentui copy-friendly Framed user-message style with horizontal borders, spacer rows, and a copyable left edge.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/user-message-framed-copy-friendly.png)

<h4 align="center"><code>compact</code></h4>

![Zentui Compact user-message style with a slim accent rail and no surrounding borders.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/user-message-compact.png)

<h4 align="center"><code>labeled</code></h4>

![Zentui Labeled user-message style in a rounded frame with the label User.](https://raw.githubusercontent.com/lmilojevicc/pi-zentui/main/assets/screenshots/user-message-labeled.png)

### Tool display

**`cards`**

```text
╶─ ✓ read src/session.ts:1-40 ────────────────────────────── 40 lines ─╴
╶─ ✓ grep resume in src ──────────────────────── 2 matches in 2 files ─╴
╭─ $ npm test -- session ─────────────────────────────────────── 2.1s ─╮
│  ✓ test/session.test.ts (14 tests)                                   │
│                                                                      │
│  Tests  14 passed (14)                                               │
╰──────────────────────────────────────────────────────────────────────╯
╭─ github/list_issues state=open ──────────────────────────── 2 items ─╮
│ number 12  title Resume old sessions                                 │
│ number 9  title Faster start                                         │
╰──────────────────────────────────────────────────────────────────────╯
```

**`blocks` (default; the lines with a bar sit on a filled background)**

```text
┃ Read src/session.ts:1-40 · 40 lines
┃ Grep resume in src · 2 matches in 2 files
┃
┃ $ npm test -- session
┃
┃  ✓ test/session.test.ts (14 tests)
┃
┃  Tests  14 passed (14)
┃
┃ github/list_issues state=open · 2 items
```

**`tidy`, with the command opened**

```text
 ✓ read src/session.ts:1-40  40 lines
 ✓ grep resume in src  2 matches in 2 files
─ ✓ bash ──────────────────────────────────────────────────────── 2.1s ─
 npm test -- session
 ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
  ✓ test/session.test.ts (14 tests)

  Tests  14 passed (14)
────────────────────────────────────────────────────────────────────────
 ✓ github/list_issues state=open  2 items
```

Saved setups from 0.36 move to these presets by themselves. See [Tool display](./docs/tool-display.md#coming-from-036).

## Install

```bash
# From npm
pi install npm:pi-zentui

# From git
pi install git:github.com/lmilojevicc/pi-zentui
```

### Oh My Pi

Requires OMP **19.2.0 or newer**. From this checkout:

```bash
# Try without changing installed plugins
npm run omp:dev

# Persistently link the development checkout
npm run omp:install-local
```

OMP loads `omp.ts` through the package's `omp.extensions` manifest; Pi keeps its existing entrypoint. Configuration is separate: `~/.omp/agent/zentui.json` by default, or the active OMP profile's agent directory.

On OMP, Zentui provides the **Editor** and the **Footer**, independently of each other. The editor is a **Zentui** composer shape in every style, with live Markdown; OMP keeps its own input and autocomplete. The Starship footer draws below the composer. User messages, Thinking, Working line, Tool display and selector borders are Pi-only, and saved values for them are not rewritten.

`/zentui` on OMP supports `editor enable|disable|toggle`, `footer native|starship|hidden`, and `preset <id>`. The interactive settings panel is Pi-only. See [OMP compatibility](./docs/configuration.md#oh-my-pi-compatibility) for the exact differences from Pi.

## Configure

Run `/zentui` inside Pi to configure Appearance, Editor, User messages, Thinking, Working line, Tool display, Footer, and Extension statuses. With Starship selected, Footer contains **Segments →** and **Git →** child pages. Use `Tab` and `Shift+Tab` to switch sections; compact help follows your configured selection keys. Every section has a direct route (for example, `/zentui footer`). `/zentui segments` and `/zentui git` open Footer child pages when Starship is active; under Native or Hidden they open Footer with a requires-Starship explanation. `/zentui extensions` always opens independent default/per-key status visibility, without changing Footer style or other keys' saved Starship placement/color preferences. Per-key Off hides that status in every Footer style, including Starship, and clears the key's placement in the current mode only, leaving other modes' saved placements untouched. The configured cancel key returns from a child to Footer; at the top level it closes settings. Extension statuses are published keyed Footer statuses, not extension management or Working line integrations. Inactive options retain their saved preferences. Most changes apply live. Thinking needs a restart when it is turned on; its styles and icons then change live. Configuration is saved to:

```text
~/.pi/agent/zentui.json
```

### Component presets

Choose **Appearance → Preset** in `/zentui`, or run `/zentui preset <id>`:

| ID                       | Editor (enabled)                 | Footer                 | User messages                    |
| ------------------------ | -------------------------------- | ---------------------- | -------------------------------- |
| `opencode-filled`        | OpenCode                         | Starship               | OpenCode                         |
| `opencode`               | OpenCode Outline                 | Starship               | OpenCode Outline                 |
| `opencode-copy-friendly` | OpenCode Outline (copy-friendly) | Starship               | OpenCode Outline (copy-friendly) |
| `slab`                   | Slab                             | Starship               | Slab                             |
| `flex`                   | Flex                             | Starship               | Slab                             |
| `chips`                  | Chips                            | Starship               | Slab                             |
| `rail`                   | Accent Rail                      | Starship               | Compact                          |
| `double-rail`            | Double rail                      | Starship               | Slab                             |
| `minimalist`             | Minimalist                       | Hidden (statuses only) | Slab with padding                |

Presets apply once, saving only these component selections and, with Slab messages, their padding. Colors, color sources, other style options, icons, Footer segments/formats, selector borders, Working line, and Thinking remain unchanged. Hidden suppresses main Footer segments, not allowed extension statuses; it is not Native.

The displayed preset is derived from your current selections: individual changes may show **Custom**, and returning to a matching combination restores its name. No `preset` config key is saved or reapplied at startup. Defaults are unchanged and match OpenCode Outline. Selecting a preset keeps settings open for further adjustments. Editor installation waits until the panel closes; if editor ownership prevents application, the saved choice may require reloading Pi.

### Minimal overrides

Installation enables the OpenCode Outline Editor and messages, Zentui selector borders, the Working line in the Editor's border, and Starship Footer. Thinking and Tool display remain disabled. Missing fields retain those defaults; there is no automatic migration. Auto icons use Nerd glyphs for iTerm2, WezTerm, Ghostty, Kitty, and Alacritty environment signals, and otherwise fall back to ASCII. Set `ZENTUI_NERD_FONTS=1` or `0` to override Auto. These environment heuristics cannot detect whether a Nerd Font is installed or configured; explicit `nerd` and `ascii` modes always win. ASCII changes icons, not the entire UI.

Change only what you need. For example, this changes only the Editor's accent:

```json
{
	"components": {
		"editor": { "colors": { "accent": "bold blue" } }
	}
}
```

Each owner's **Color overrides** action edits raw styles independently. **Reset / inherit** deletes the local key; an empty string intentionally removes styling. Shared `colors` remain live historical fallbacks before **and after** migration. Color sources remain independent too.

Each style that draws a rail has its own icon, so changing one leaves the others alone:

```json
{
	"components": {
		"editor": { "styles": { "accent-rail": { "railGlyph": "┃" } } },
		"userMessages": { "styles": { "compact": { "railGlyph": "▌" } } }
	}
}
```

Common glyphs are `│`, `┃`, `▎`, `▍`, `▌`, and `|`. Each glyph must fit one terminal cell; unusable values fall back to the default. `/zentui` has the same choice as **Rail icon** in the Editor and User messages sections. The older `components.<owner>.rail` and `asciiRail` keys still work. See [Rail glyphs](https://github.com/lmilojevicc/pi-zentui/blob/main/docs/configuration.md#rail-glyphs).

To adopt **only User messages**, explicitly leave the other default-enabled surfaces alone:

```json
{
	"components": {
		"editor": { "enabled": false },
		"userMessages": { "enabled": true, "style": "framed" },
		"selectorBorders": { "enabled": false },
		"footer": { "style": "native" }
	}
}
```

Disabled/Native leaves Pi or a predecessor in control. Hidden instead shows only allowed extension statuses below the editor, with no row when empty. Ordinary saves snapshot only the edited owner. `/zentui migrate` is a separate confirmed all-owner selection/source/style-option snapshot; it preserves aliases, unknown fields, and shared color inheritance, and never copies generated palettes. See the configuration reference for exact owner color keys and reset behavior.

Detailed reference:

- [Configuration, component styles, defaults, runtime detection, and compatibility](https://github.com/lmilojevicc/pi-zentui/blob/main/docs/configuration.md)
- [Footer format template and variables](https://github.com/lmilojevicc/pi-zentui/blob/main/docs/footer-format.md)

The Starship Footer path defaults to `basename`. Opt into `components.footer.styles.starship.pathDisplay.mode: "repository"` to omit the repository directory itself: the repository root renders `.`, while `/repo/extensions/zentui` renders `extensions/zentui`. `depth` keeps the final N components in `full` and `repository` modes; `0` is unlimited. Until a current, safely contained repository root is available, repository mode silently uses the unlimited `full` path with `~` home abbreviation.

Useful shortcuts:

```text
/zentui editor toggle
/zentui messages toggle
/zentui working-line
/zentui statusline toggle
/zentui viewport-indicators toggle
/zentui format "$cwd on branch $git_branch$git_status using $runtime $fill $context"
/zentui format clear
```

**Thinking** draws Pi's thinking in one of four styles. It is disabled by default, and turning it on needs a restart; styles and icons then change live.

- **Calm tail** keeps the current heading, the time and the last three rows.
- **Steps** lists the headings as a tree.
- **Rail** is Calm tail beside a rail with a moving light.
- **Streaming** keeps Pi's own last five rows.

Finished thinking folds to one row, such as `Thought for 12s · Checking the config`. Pi's thinking key (Ctrl+T by default) opens every stretch, and a click opens a single one in Calm tail, Steps and Rail. The component decorates a private Pi renderer, tested on the minimum supported Pi and the newest one in the lockfile. It may break after Pi updates, and then native thinking shows. It never changes the Working line, Footer or Editor. See the [configuration reference](./docs/configuration.md#thinking).

Pi also provides a native fullscreen TUI with a sticky editor and Footer. Both tested versions are covered by a fullscreen live-transition PTY smoke in addition to the standard matrix. Zentui does not enable fullscreen automatically; select it from Pi's `/settings`, set `"tuiMode": "fullscreen"` in Pi settings, or launch Pi with `--tui-mode fullscreen`.

**Codex quota (opt-in):** Show remaining 5-hour/weekly quota for `openai-codex` (polled) and official `openai` sign-in (from response headers) through independent Editor and Starship Footer settings, both off by default. See [configuration and private-endpoint limitations](./docs/configuration.md#codex-account-quota), including `$codex_quota` for custom templates.

Minimalist can also show the latest assistant prompt's cache hit rate in its top-right metadata. Enable **Editor → Minimalist → Cache hit rate** or set `components.editor.styles.minimalist.showCacheHit` to `true`; it is off by default and does not depend on Footer.

## Requirements

- [Pi](https://pi.dev) coding agent 1.10.0 or newer
- A [Nerd Font](https://www.nerdfonts.com/) for Nerd icons; Auto falls back to ASCII when no supported terminal signal is present

## Development

```bash
npm install
npm run fmt
npm run verify
npm run pack:check
```

Run Pi with only the local extension:

```bash
npm run pi:dev
```

Install the checkout as a local Pi package:

```bash
npm run pi:install-local
```

`pi` is resolved from `PATH` (macOS, Linux, Windows). Override it, or pass extra Pi
flags, when needed:

```bash
PI_BIN=/path/to/pi npm run pi:dev
npm run pi:dev -- --model provider/model
```

Add `--keep-extensions` to load the checkout alongside your installed extensions, for
example to resume a session that used an extension-provided model:

```bash
npm run pi:dev -- --keep-extensions -- --session <id>
```

`--keep-extensions` also loads any installed `pi-zentui`, so that session runs two copies
of the extension. Extension render resolvers compose in load order (Pi's
`resolveToolRenderers` makes the first-loaded resolver outermost) and both copies claim
the `$` row when `builtinRendererOverrides.bash` is true, so only the first-loaded one
owns it; the two copies also compete for `/zentui`, the footer and the editor. Disable
the installed copy, or use `npm run pi:install-local`, when verifying row changes.
See [CONTRIBUTING.md](https://github.com/lmilojevicc/pi-zentui/blob/main/CONTRIBUTING.md) for manual UI-test and pull-request expectations.

## Inspiration and credits

- [Starship](https://starship.rs/) — inspiration for the informative, segment-based Footer
- [Opencode](https://github.com/anomalyco/opencode) — inspiration for the Opencode editor treatment
- [Oh My Pi (`omp`)](https://github.com/can1357/oh-my-pi) by [Can Bölük](https://github.com/can1357) — visual inspiration for the filled, single-left-rail Accent Rail editor
- [Pi Custom Input](https://github.com/VinhLe1410/pi-custom-input) by [Vinh Le](https://github.com/VinhLe1410) — visual inspiration for Minimalist's framed, border-embedded session, model, context, Git, and path metadata
- [Pi Tidy](https://github.com/Andy8647/pi-tidy) by [Andy8647](https://github.com/Andy8647) — visual inspiration for the Tidy tool preset; Oh My Pi inspired Cards and Opencode inspired Blocks
- [Pi Thinking Steps](https://github.com/crustyhacker/pi-thinking-steps) by Marc Mironescu / FluxGear — the title and branches of Steps in Thinking, adapted under the MIT License
- Grok Build by xAI — visual inspiration for Rail in Thinking
- [Pi Thinking Fold](https://github.com/99percentpeople/pi-extensions/tree/master/extensions/thinking-fold) by [Zach Yuen](https://github.com/99percentpeople) — native rendered-row folding, timing, expand/refold behavior, and fail-open compatibility patterns; adapted in Thinking under the MIT License

Most Zentui implementations are independent; these credits acknowledge product and visual inspiration. Thinking also adapts MIT-licensed implementation work from Pi Thinking Steps and Pi Thinking Fold. Their complete copyright and permission notices are retained in the packaged [`thinking-looks.ts`](./extensions/zentui/thinking-looks.ts) and [`thinking-experimental.ts`](./extensions/zentui/thinking-experimental.ts) sources.

## License

Zentui is licensed under the MIT License. Wallpaper photo by [Mohammad Alizade](https://unsplash.com/@mohamadaz) on [Unsplash](https://unsplash.com/photos/SB5MIXFjJxs), used under the [Unsplash License](https://unsplash.com/license). The photograph appearing in showcase screenshots is not relicensed under MIT.
