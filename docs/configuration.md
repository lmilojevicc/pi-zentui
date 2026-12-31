# Zentui configuration reference

[Back to README](../README.md) · [Footer format template](./footer-format.md)

Zentui reads optional user configuration from `~/.pi/agent/zentui.json` in Pi, or `~/.omp/agent/zentui.json` in Oh My Pi. The active host/profile agent-directory override is respected. Missing or invalid known values fall back to defaults. Unknown fields are ignored at runtime but preserved on disk by component save operations where they are user-owned migration or future-style data.

## Refresh and cache freshness

- Settings telemetry checks file signatures on each demanded sync, including inode, size, modification and change times. Ordinary edits, replacements and trust changes reload the snapshot; untrusted project settings are never inspected. Signature equality assumes normal filesystem metadata updates, not content hashing. Read failures retry.
- Session usage reuses one event-owned snapshot under Pi's append-only session contract. Session/leaf changes and message, agent, settlement, tree and compaction boundaries refresh totals. Silent same-leaf history edits outside those boundaries are not detected by this fast path; the generic usage helper remains mutation-safe.
- Repository path rendering uses the latest controlled project refresh. Creating or removing a `.git` marker becomes visible on the next demanded event, explicit or interval refresh, not every render. Disabling polling leaves event/explicit refreshes active.
- Runtime and package discovery share one asynchronous filesystem snapshot per refresh; manifests are read fresh. Runtime versions retain the bounded 32-project cache, 60-second successful-version lifetime and 5-second failure retry, with marker and environment changes invalidating earlier results.
- Footer syntax uses a 32-entry exact-format cache. Format and alias edits are observed immediately; theme, width, status and quota output are never cached with syntax.

Disabled, native and unowned surfaces do not demand these probes on behalf of Zentui. Pi and other extensions may perform their own work.

## Start with minimal overrides

Do not copy the complete defaults into your file. Omitted fields keep defaults and source-aware inheritance. New installs enable the OpenCode Outline Editor and messages, Zentui selector borders, Starship Footer, and Working line with Border placement; Thinking and Tool display are disabled. All presets inherit these Working-line defaults without overriding saved choices.

Change just one surface:

```json
{
	"components": {
		"footer": { "colors": { "cwd": "bold green" } }
	}
}
```

To adopt only User messages while leaving the other default-enabled surfaces native or predecessor-controlled:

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

Native releases Zentui's ownership; Hidden hides Footer metrics, path, and model segments but keeps allowed extension statuses on one line below the editor. With no nonempty allowed statuses, it renders no rows. Disabling a component preserves its dormant preferences. See [color overrides and inheritance](#component-color-overrides-and-inheritance) and [explicit migration](#compatibility-and-migration) before snapshotting legacy settings.

## `/zentui` settings

The interactive `/zentui` menu is split into eight component-oriented sections. Use `Tab` and `Shift+Tab` to switch sections. Selection/Change/Back/Close hints follow injected host keybindings (with older-host defaults when unavailable). Narrow help retains Change, Sections, and Back (on child pages) or Close guidance:

1. **Appearance** — component Preset; selector-border enablement, informational fixed style, and colors; icon mode.
2. **Editor** — enablement, style, colors, Codex quota, model label, border behavior, viewport indicators, Live Markdown, settings for the selected editor style, and a static synthetic preview.
3. **User messages** — enablement, style, colors, and a static synthetic Markdown preview.
4. **Thinking** — Calm tail, Steps, Rail, or Streaming, and the mark before the title. Turning it on needs a restart; styles and icons change live. The private renderer may break after Pi updates.
5. **Working line** — ownership, settled Turn summary, spinner and text speeds, optional spinner-color motion, text animation, color source, custom messages, Tool/Elapsed/Thinking time/Tokens/Token rate segments, and animated preview.
6. **Tool display** — disabled by default; the Cards, Blocks and Tidy presets, a look for each kind of tool, status icons, preview and collapse limits, and diff layout. Requires a supported public renderer API, not another package. See [Tool display](./tool-display.md).
7. **Footer** — Native, Starship, or Hidden. Starship additionally exposes colors, Codex quota, model label, responsive layout, separator, context style, and path display.
   - **Segments →** — visibility toggles for non-Git Starship segments.
   - **Git →** — Starship Footer Git segment and probe controls, not Editor Git controls.
8. **Extension statuses** — one Default placement and each observed/saved extension's placement and color. Off controls visibility; positions are saved per Footer mode.

The two Footer child entries appear only with Starship selected. Child headings show their scope (for example, **Footer > Git**). The configured cancel key returns to Footer focused on the originating child entry; at the top level it still closes settings. `Tab` / `Shift+Tab` remain available on child pages to move to the next / previous top-level section relative to Footer. Visiting or backing out of a page does not save settings or change component ownership.

Editor, User messages, Thinking, and Working line retain independent configuration. Editor, User-message, and Thinking previews remain visible while their component is disabled. Only the Working-line preview owns an animation timer. Footer’s Starship-specific rows are shown only while Starship is selected; Extension statuses offers the same unprefixed placement/color rows in every Footer style. Native saves dormant Starship position/color preferences without changing Pi's layout. Footer Color overrides remain available for preconfiguration under every Footer style and say **Saved for Starship** when inactive. Native and Hidden hide the two child entries without changing their saved preferences. Other dormant choices explain their scope without rewriting values. Auto icons assume a Nerd Font without detecting one; ASCII replaces icons only, not all borders or UI glyphs.

Free-form values such as custom formats, the older OpenCode Outline `metadataFormat`, and previously unseen, unsaved extension keys remain JSON-only. Component raw colors are editable through each component’s **Color overrides** action, with explicit **Reset / inherit**. Editor and Starship Footer also offer **Individual custom value colors**, listing current publishers, valid alias targets, and saved publisher overrides. Working-line speed accepts validated custom milliseconds in `/zentui`.

Every section and Footer child page has a direct route and completion:

```text
/zentui appearance
/zentui editor
/zentui user-messages
/zentui thinking
/zentui working-line
/zentui tool-display
/zentui footer
/zentui segments
/zentui git
/zentui extensions
```

`/zentui segments` and `/zentui git` open the corresponding **Footer > …** child page when Starship is active. Under Native or Hidden, they instead open Footer with a requires-Starship explanation; they do not show active child controls, enable Starship, or write configuration. `/zentui extensions` always opens the independent Extension statuses section.

`messages` and `thinking-steps` remain section aliases; Footer also accepts the aliases below. Useful slash-command shortcuts:

```text
/zentui migrate
/zentui editor enable
/zentui editor disable
/zentui editor toggle
/zentui messages enable
/zentui messages disable
/zentui messages toggle
/zentui user-messages
/zentui working-line
/zentui statusline enable
/zentui statusline disable
/zentui statusline toggle
/zentui viewport-indicators enable
/zentui viewport-indicators disable
/zentui viewport-indicators toggle
/zentui format "$cwd on branch $git_branch$git_status using $runtime $fill $context"
/zentui format clear
```

`footer`, `statusline`, `status`, and `status line` are aliases. Enable selects Starship, disable selects Native, and toggle selects Native only from Starship; Native or Hidden toggle to Starship.

### Component presets

Use the first **Appearance → Preset** row, or one of these exact commands:

```text
/zentui preset opencode-filled
/zentui preset opencode
/zentui preset opencode-copy-friendly
/zentui preset slab
/zentui preset flex
/zentui preset chips
/zentui preset rail
/zentui preset double-rail
/zentui preset minimalist
```

| Preset ID                | Name                             | `components.editor`                                | `components.footer.style` | `components.userMessages`                                     |
| ------------------------ | -------------------------------- | -------------------------------------------------- | ------------------------- | ------------------------------------------------------------- |
| `opencode-filled`        | OpenCode                         | `enabled: true`, `style: "opencode-filled"`        | `"starship"`              | `enabled: true`, `style: "opencode-filled"`                   |
| `opencode`               | OpenCode Outline                 | `enabled: true`, `style: "opencode"`               | `"starship"`              | `enabled: true`, `style: "framed"`                            |
| `opencode-copy-friendly` | OpenCode Outline (copy-friendly) | `enabled: true`, `style: "opencode-copy-friendly"` | `"starship"`              | `enabled: true`, `style: "framed-copy-friendly"`              |
| `slab`                   | Slab                             | `enabled: true`, `style: "slab"`                   | `"starship"`              | `enabled: true`, `style: "slab"`, `styles.slab.padded: false` |
| `flex`                   | Flex                             | `enabled: true`, `style: "flex"`                   | `"starship"`              | `enabled: true`, `style: "slab"`, `styles.slab.padded: false` |
| `chips`                  | Chips                            | `enabled: true`, `style: "chips"`                  | `"starship"`              | `enabled: true`, `style: "slab"`, `styles.slab.padded: false` |
| `rail`                   | Accent Rail                      | `enabled: true`, `style: "accent-rail"`            | `"starship"`              | `enabled: true`, `style: "compact"`                           |
| `double-rail`            | Double rail                      | `enabled: true`, `style: "double-rail"`            | `"starship"`              | `enabled: true`, `style: "slab"`, `styles.slab.padded: false` |
| `minimalist`             | Minimalist                       | `enabled: true`, `style: "minimalist"`             | `"hidden"`                | `enabled: true`, `style: "slab"`, `styles.slab.padded: true`  |

These are one-time, atomic selection patches, not ongoing profiles. Only the listed leaves are written, with the existing obsolete copy-friendly/Footer-enabled migration flags removed when their styles are explicitly selected. Colors and color sources, other per-style options, icons, Footer segments/templates/path settings, all other components, and unknown fields remain untouched. Unsupported future style IDs are preserved unless the preset explicitly replaces that style. Existing legacy option resolution continues to work.

**Custom** is a derived display state, not a selectable preset or a saved key. Matching checks only the listed leaves, not colors, other options or current runtime ownership. Unsupported active selected styles do not match. Hand-editing or individually changing a selection can show Custom; returning to a matching combination restores the preset label. No `preset` config key is used, and nothing is automatically reapplied on startup. New-install defaults remain unchanged and match OpenCode Outline.

The existing Minimalist editor stays enabled with its saved metadata/options. Hidden owns a status-only Footer (no rows when no allowed statuses remain), whereas Native releases Zentui's Footer to Pi or a predecessor; `/zentui statusline disable` still selects Native, not Hidden.

Selecting presets keeps the settings panel open and preserves its focus. Config, Footer, and User messages update immediately; editor installation waits until the panel closes and Pi restores the draft. Only the latest editor settings are reconciled on exit, and shutdown cancels pending installation. With public editor-text APIs available, opening settings expands nonempty drafts before Pi snapshots them, preserving collapsed paste contents; this can move the cursor to the end and add an undo step. Empty drafts are untouched. Older hosts without these APIs retain Pi's existing draft-restoration behavior. Saves fail without changing active settings or overwriting corrupt/unreadable JSON. Live application reconciles only Editor, User messages, Footer, and dependent timers. Editor ownership restrictions are reported as saved-but-not-applied/reload-required; Footer host failures retain existing fail-open behavior. Direct preset commands also save in non-TUI modes without installing TUI components. Unknown IDs, missing IDs, and extra arguments do not change settings.

### Extension-status visibility

`/zentui extensions` is available with Native, Hidden, or Starship Footer. It shows **Default placement**, then each observed or saved extension's **placement** and **color** (Original, Zentui). Both placement controls offer only Left, Middle, Right, Off, in that order. No separate visibility rows or mode prefixes are shown. Unset or inherited placements display their effective position or Off, not a selectable Default value. Off hides statuses via `components.extensionStatuses`. A positive per-extension placement saves a matching Show, which shows that key even when the default is Off; a placement saved without a Show override still inherits a global Off. Choosing Off stores `visibility: "hide"` for that key and clears the current mode's placement, so a stale position cannot revive a hidden status. Other modes keep their own saved placements. Choices save atomically; merely opening the panel does not rewrite config:

```json
{
	"components": {
		"extensionStatuses": {
			"defaultVisibility": "show",
			"visibility": { "github-pr": "hide" }
		}
	}
}
```

Off suppresses observed publications through Pi's public `setStatus` method. A visible choice passes the original text through; the current Footer still controls rendering. Hidden renders nonempty allowed statuses on one minimal line below the editor, preserving incoming colors by default and Pi's key ordering within each placement, with safe single-line text and width truncation. Default Off hides inherited keys; per-key Off hides that key. Both apply to the Starship footer as well: a per-key `hide` wins over any positive Starship placement, and a global Off hides inherited keys there too. The panel always shows the choice that actually renders, so Off is never displayed while the status keeps rendering. No remaining statuses means no blank row. Starship's local `off` placement still omits a shown status only in Starship, never in Hidden. Starship placement/color preserve their existing Footer-owned preferences; they do not route or recolor Hidden or native/third-party footers. Native positive placements save dormant Starship preferences and Show visibility but never move Pi's native statuses. Historical Starship `off` settings never become global Off in Native or Hidden.

With Hidden selected, default placement starts at Left. To restore inheritance in config, remove the key's visibility and Hidden placement overrides; its color can remain saved. These sparse preferences live in `components.extensionStatuses.hidden`, independently of Starship and visibility:

```json
{
	"components": {
		"extensionStatuses": {
			"hidden": {
				"defaultPlacement": "left",
				"placements": { "github-pr": "right", "sync": "middle" },
				"colorModes": { "github-pr": "zentui" }
			}
		}
	}
}
```

Each color under Hidden offers Original (the default) or Zentui. Original keeps the extension's supplied styling and safe links. Zentui shows plain text in the active Pi theme's `muted` color, independently of Starship's palette and color-source settings. Choices are saved in `components.extensionStatuses.hidden.colorModes`; selecting Original removes only that key's override. Color changes do not alter visibility or placement.

Left and Right anchor to the edges; Middle is terminal-centered, then clamped between them. Crowded zones share space fairly and truncate safely with at least one separating cell. At widths too narrow for all zones, Left, Middle, then Right take priority. Original mode preserves incoming styles and safe links; resets prevent colors/backgrounds/links from leaking into padding or another status. Off and explicit positions change visibility; no choice changes Footer style. Hidden never inherits Starship's `off`, placement, or colors. Switching Footer style retains both sets of preferences; Native keeps native positioning.

Discovery is best-effort and session-scoped: observed raw keys and saved visibility/Hidden/Starship keys remain editable, with already-owned Starship or Hidden Footer data supplementing discovery only, never suppression/replay provenance. Hidden also applies visibility to those provider statuses when rendering; it does not republish them. Zentui never installs a Footer just to discover statuses. **No observed statuses** does not mean no extensions are running. Publications before observation, cached setters, separate UI contexts, and nondelegating successor extensions may bypass these controls. Unsupported/frozen setter shapes fail open. Cleanup restores only safely owned suppression and does not overwrite a successor setter or replay uncertain stale values. This controls keyed status visibility, not extension enablement or Working-line integrations.

### Extension-status hyperlinks

An extension's **Original** color mode preserves SGR styling and HTTP/HTTPS
OSC 8 hyperlinks supplied by that extension. For example, set
`components.footer.styles.starship.extensionStatuses.colorModes.github-pr` to
`"original"` to retain a PR link from a GitHub status extension. Hidden's color choice is separate, under `components.extensionStatuses.hidden.colorModes`, and defaults to Original. Open it with
your terminal's link-opening gesture. Other URL schemes and unrelated terminal
controls (including clipboard, title, and cursor commands) are removed.

Zentui color mode continues to show plain status text. Zentui does not infer a
URL when an extension supplies only a label.

## Complete default configuration

Reference only—not a starter file. Prefer the minimal overrides above. Optional editor source-aware overrides such as `editorRail`, `editorGitBranch`, and `editorThinkingMax` are intentionally omitted.

<details>
<summary>Expand the complete defaults</summary>

```json
{
	"projectRefreshIntervalMs": 30000,
	"components": {
		"editor": {
			"enabled": true,
			"codexQuota": false,
			"style": "opencode",
			"colorSource": "terminal",
			"borderColorMode": "static",
			"modelLabel": "id",
			"viewportIndicators": true,
			"liveMarkdown": false,
			"styles": {
				"opencode-filled": {
					"copyFriendly": false,
					"rail": "thin"
				},
				"slab": {},
				"flex": {},
				"chips": {},
				"opencode": {
					"metadataFormat": "$model( $provider)( · $thinking)( · $fast_mode)( · $codex_quota)",
					"completionMenu": "palette"
				},
				"opencode-copy-friendly": {
					"metadataFormat": "$model( $provider)( · $thinking)( · $fast_mode)( · $codex_quota)",
					"completionMenu": "palette"
				},
				"accent-rail": {
					"rail": "▍",
					"asciiRail": "|",
					"transparent": false
				},
				"double-rail": {},
				"minimalist": {
					"formats": {
						"bottomLeft": "$session_name$join_sep($git_branch)"
					},
					"pathDisplay": "compact",
					"contextFormat": "percent-total",
					"contextGauge": false,
					"showSessionName": false,
					"showTimer": false,
					"showCost": true,
					"showCacheHit": false,
					"showGit": true,
					"contextThresholds": {
						"warning": 70,
						"error": 90
					},
					"separator": "dash"
				}
			}
		},
		"userMessages": {
			"enabled": true,
			"style": "framed",
			"colorSource": "terminal",
			"styles": {
				"opencode-filled": {
					"copyFriendly": false,
					"rail": "thin"
				},
				"framed": {},
				"framed-copy-friendly": {},
				"slab": {
					"padded": false
				},
				"folder": {},
				"hatched": {},
				"messenger": {},
				"compact": {},
				"labeled": {}
			}
		},
		"toolDisplay": {
			"enabled": false,
			"style": "blocks",
			"registerToolOverrides": {
				"read": true,
				"write": true,
				"edit": true,
				"bash": true,
				"grep": true,
				"find": true,
				"ls": true
			},
			"looks": {},
			"compatibleToolSources": {},
			"customToolOverrides": {},
			"bashSyntax": "semantic",
			"statusIcons": "material",
			"runningIcon": "icon",
			"previewLines": 8,
			"expandedPreviewMaxLines": 4000,
			"bashCommandPreviewLines": 0,
			"bashCollapsedLines": 10,
			"diffViewMode": "auto",
			"diffIndicatorMode": "bars",
			"diffSplitMinWidth": 120,
			"diffCollapsedLines": 24,
			"diffWordWrap": true
		},
		"thinkingSteps": {
			"enabled": false,
			"mode": "steps",
			"icon": "none"
		},
		"workingLine": {
			"enabled": true,
			"placement": "border",
			"turnSummary": true,
			"turnSummaryFormat": "Turn took $turn_duration$join_sep(thought for $thought_duration)$join_sep(↑$input_tokens ↓$output_tokens)$join_sep$token_rate$join_sep(cache hit $cache_hit)",
			"spinner": "star-bloom",
			"spinnerIntervalMs": 100,
			"animateSpinnerColor": false,
			"textIntervalMs": 60,
			"textAnimation": "classic",
			"colorSource": "terminal",
			"messages": {
				"custom": true,
				"values": [
					"Sautéing…",
					"Cooking…",
					"Ionizing…",
					"Zigzagging…",
					"Razzle-dazzling…",
					"Photosynthesizing…",
					"Nucleating…",
					"Brewing…",
					"Combobulating…",
					"Boogieing…",
					"Befuddling…",
					"Alchemizing…",
					"Conjuring…",
					"Baking…",
					"Simmering…",
					"Blanching…"
				]
			},
			"segments": {
				"tool": true,
				"elapsed": true,
				"thought": true,
				"tokens": true,
				"tokenRate": true
			}
		},
		"extensionStatuses": {
			"defaultVisibility": "show",
			"visibility": {}
		},
		"selectorBorders": {
			"enabled": true,
			"style": "zentui",
			"colorSource": "terminal"
		},
		"footer": {
			"style": "starship",
			"codexQuota": false,
			"colorSource": "terminal",
			"modelLabel": "id",
			"styles": {
				"starship": {
					"format": "",
					"responsive": true,
					"compactFormat": "$cwd$wrap(in $session_name)$wrap(on $git_branch) $git_status$wrap$context$wrap_sep$tokens$wrap_sep($codex_quota)",
					"compactMaxLines": 2,
					"separator": "pipe",
					"contextStyle": "text",
					"contextThresholds": {
						"warning": 70,
						"error": 90
					},
					"pathDisplay": {
						"mode": "basename",
						"depth": 0
					},
					"segments": {
						"cwd": true,
						"sessionName": true,
						"gitBranch": true,
						"gitStatus": true,
						"gitCounts": false,
						"runtime": true,
						"modelInfo": false,
						"context": true,
						"tokens": true,
						"cost": true,
						"sessionDuration": false,
						"username": false,
						"time": false,
						"os": false,
						"packageVersion": false,
						"gitCommit": false,
						"gitMetrics": false
					},
					"gitBranch": {
						"maxLength": "full"
					},
					"gitCommit": {
						"hashLength": 7,
						"onlyDetached": true,
						"showTag": true
					},
					"gitMetrics": {
						"onlyNonzero": true,
						"ignoreSubmodules": false
					},
					"extensionStatuses": {
						"defaultPlacement": "right",
						"placements": {},
						"colorModes": {}
					}
				}
			}
		}
	},
	"icons": {
		"mode": "auto",
		"cwd": "",
		"git": "",
		"ahead": "↑",
		"behind": "↓",
		"diverged": "⇕",
		"conflicted": "=",
		"untracked": "?",
		"stashed": "$",
		"modified": "!",
		"staged": "+",
		"renamed": "»",
		"deleted": "✘",
		"typechanged": "T",
		"cacheHit": "󰆼",
		"editorPrompt": "",
		"rail": "│",
		"username": "",
		"time": "",
		"os": "",
		"package": ""
	},
	"colors": {
		"cwd": "bold cyan",
		"sessionName": "bold green",
		"gitBranch": "bold purple",
		"gitStatus": "bold red",
		"contextNormal": "bright-black",
		"contextWarning": "bold yellow",
		"contextError": "bold red",
		"tokens": "bright-black",
		"cost": "bold green",
		"extensionStatus": "bright-black",
		"separator": "bright-black",
		"runtimePrefix": "",
		"sessionDuration": "yellow",
		"packageVersion": "208",
		"gitCommit": "bold green",
		"gitMetricsAdded": "bold green",
		"gitMetricsDeleted": "bold red",
		"username": "bold yellow",
		"time": "bold yellow",
		"os": "bold white"
	}
}
```

</details>

## Core configuration

- Style values accept Starship/terminal strings such as `bold purple`, `fg:202`, `#89b`, `#89b4fa`, and `bg:blue fg:bright-green`, or Pi theme tokens such as `accent`, `borderMuted`, and `thinkingHigh`. Short `#rgb` values expand to `#rrggbb`.
- `projectRefreshIntervalMs` controls project-status polling, not opt-in quota refresh. `0` disables project polling. Values `1..4999` clamp to the five-second minimum; invalid or non-finite values use `30000`.
- `components.editor` owns Editor enablement, `opencode-filled | opencode | opencode-copy-friendly | slab | flex | chips | accent-rail | double-rail | minimalist` style selection, color source, border mode, model label, viewport indicators, and the configuration of each style.
- Pi's own short status messages (`working`, `compaction`, `retry` and `branchSummary`) use Pi's editor-status contract. OpenCode Outline and Minimalist show compaction, retry and branch summaries in their top border, in place of the Working line; every other editor style, narrow widths and undecorated fallbacks show them in a row above the editor. A Working line in the border replaces Pi's working message; otherwise Pi's working message follows the same placement rules. Disabling Editor leaves Pi's default editor behavior intact, and OMP keeps its own composer status model. While one of Pi's selectors or dialogs replaces the editor, a compaction, retry or branch summary shown by the editor is hidden until the editor returns, as with Pi's default editor; the working message moves to a row above the dialog.
- Editor `modelLabel` uses `id` by default; `name` uses the display name with ID fallback. Footer has an independent `modelLabel` control.
- `components.userMessages` owns User-message enablement, `opencode-filled | framed | framed-copy-friendly | slab | folder | hatched | messenger | compact | labeled` style selection, and color source. Disabling it delegates byte-for-byte to Pi's native renderer.
- `components.toolDisplay` independently owns opt-in tool-call/result rendering. `bashSyntax` (`semantic | pi`, default `semantic`) colors commands only; presets never change it. `style` is `cards`, `blocks` (default) or `tidy`; `looks` changes one kind of tool, `statusIcons` sets the marks and `runningIcon` can animate the one for running calls. Styles from 0.36 (`opencode`, `balanced`, `verbose`, `native`) move over by themselves. Unsupported hosts stay native; saved preferences remain dormant. Only this owner is persisted by its settings edits, and no pi-tool-display config is read or written. See [Tool display](./tool-display.md).
- `components.thinkingSteps` independently owns opt-in **Thinking** display. It defaults to `{ "enabled": false, "mode": "steps", "icon": "none" }`. Modes are `tail | steps | rail | streaming`; icons are `none | star | dot | edge`. The former `tree` is read as `steps` and the former `streaming-experimental` as `streaming`; both are saved under the new name.
- All modes decorate Pi's private host renderer and are tested on the minimum supported Pi and the newest one in the lockfile. Styles and icons switch live. First enable and re-enable after a live disable require restart; live disable restores native thinking. Changes while disabled only preconfigure.
- `components.workingLine.enabled` is the sole Working-line ownership switch. Thinking never enables, configures, or owns the Working line and leaves the existing **Thinking time** option unchanged.
- `components.workingLine.placement` (`above | border`) selects a floating row or the top border of Minimalist and OpenCode Outline (default). OpenCode, Slab, Flex, Chips, Accent Rail and Double rail are filled and support only Above. Disabled, native, unavailable, or unsafe/narrow editors and Pi versions without working-row visibility control fall back to Above without changing saved choices. Legacy `input` normalizes to `above`; the prompt remains available for typing.
- `components.selectorBorders` owns selector-border enablement, fixed `zentui` style, and color source. Disable it for native Pi behavior.
- `components.footer` owns `native | starship | hidden` style selection, color source, model label, and Starship options. Hidden hides its main segments, retaining only allowed extension statuses; an empty status line occupies no rows.
- Starship's package-version segment reads the project manifest and is distinct from the runtime segment, which reports the installed toolchain.
- `components.extensionStatuses` independently controls Show/Hide for observed `ctx.ui.setStatus()` publications. It also owns Hidden-only placement under `hidden`; Starship retains its own placement and color modes. A per-key Hide wins over any positive Starship placement.
- Editor, User messages, Footer, selector borders, and Working line default to `terminal` colors. Explicit saved `theme` choices remain unchanged. Omit optional `editor*` overrides to preserve source-aware defaults.

### Codex account quota

`components.editor.codexQuota` and `components.footer.codexQuota` are independent booleans, both `false` by default. Enable either from its **Codex quota** settings row, or merge these leaves into your existing file:

```json
{
	"components": {
		"editor": { "codexQuota": true },
		"footer": { "codexQuota": false }
	}
}
```

This example enables only Editor quota, without changing any component's style or enablement. Minimalist with Hidden Footer is supported. Footer quota requires Starship. Neither toggle enables another surface or changes a color source, and presets preserve both choices.

- Two sources are eligible. **Polled:** the exact active provider `openai-codex` with native Codex API and ChatGPT-origin model/provider routing; resolved-auth routing overrides must also use the ChatGPT origin. **Passive:** the exact active provider `openai` ("Sign in with ChatGPT") with model and provider routing both at `https://api.openai.com/v1`, described below. Proxies (including same-ID overrides) and similarly named models are never eligible. API billing balances are not supported.
- **Official `openai` sign-in is header-only.** Zentui listens to Pi's `after_provider_response` event and reads `x-codex-primary-used-percent`/`x-codex-secondary-used-percent` with their `-window-minutes` (and optional `-reset-at`) companions, matched case-insensitively, as emitted by OpenAI's Codex client protocol. Windows are labeled by duration (300 and 10,080 minutes); values that are missing, non-numeric, or outside 0–100 are ignored. Zentui never reads the `openai` credential, makes no auth lookup, and sends no request for this provider, because that token is scoped to `https://api.openai.com/v1`. Without headers (including Pi versions that do not emit the event) nothing is shown; values appear after the first response that carries them and update on each later one. They are marked `stale` after 30 minutes or once a reported reset time passes, and are cleared on session change or when the active model leaves the official `openai` route.
- Values are **remaining**, rounded percentages: `5h 80% | week 60%`. Only exact 18,000-second and 604,800-second windows are recognized, independently of response ordering. Other durations stay unknown rather than acquiring incorrect labels.
- `--` means unavailable, including a missing window, unsupported auth API/account, or no successful request. `0%` means exhausted. A newer partial response replaces the previous snapshot completely.
- Transient HTTP/network/schema failures and refresh deadlines (including slow authentication lookups) retain successful values with a textual `stale` warning. Values older than two minutes also become stale. Missing, failed, or rejected authentication clears the cache, as do account changes, provider changes, loss of all consumers, and teardown. Credentials and quota are never persisted by Zentui.
- One shared poller refreshes roughly every minute, including idle time, only in a TUI session with an owned, enabled eligible consumer. Both toggles off means no quota auth lookup or request. Editor templates without `$codex_quota` do not create demand; Footer considers both wide and responsive compact paths. HTTP 429 can delay the next request via `Retry-After`. Each refresh has a ten-second deadline; late uncancelable auth results are ignored.
- OpenCode Outline variants include quota conditionally in their shipped metadata defaults. Minimalist adds it beside context when space allows. Accent Rail and Double rail add one editor-owned row beneath input and viewport indicators, before autocomplete. At narrow widths quota is omitted as a unit rather than clipping away labels or `stale`. Input text and Working line are unaffected.
- Quota reuses the selected component's `contextNormal`, `contextWarning`, and `contextError` color roles. Remaining quota at or below 50% uses warning, at or below 20% uses error; stale values use at least warning. Editor never borrows Footer overrides. Settings previews use synthetic values only.

**Custom templates remain authoritative.** Saved nonempty formats are never rewritten or augmented outside the template. Add `( · $codex_quota)` to any Editor position, `($sep$codex_quota)` to a Footer wide `format`, or `$wrap_sep($codex_quota)` to `compactFormat`. Tokens remain empty when the corresponding quota toggle is off or the provider is ineligible. Unlike ordinary Footer `segments` flags, quota consent cannot be bypassed by a template.

**Compatibility and privacy:** Zentui uses Pi's public active-model metadata, `modelRegistry.getProvider("openai-codex")`, and `getProviderAuth("openai-codex")` (and, for header-sourced `openai` quota, `modelRegistry.getProvider("openai")`), available on every supported Pi version. Hosts without safe model/provider routing metadata do not collect or display quota; unavailable auth shows placeholders. There is no fallback to private storage or older credential APIs; the Pi minimum is 1.10.0. Auth is sent only to `https://chatgpt.com/backend-api/wham/usage`, with redirects rejected. JWT decoding is limited to the account-routing claim and is not identity verification. An opaque credential change invalidates cached data conservatively.

The endpoint is undocumented and may change or reject some plans. Its path and seconds-based window field are corroborated by [OpenAI's Codex client](https://github.com/openai/codex/blob/rust-v0.98.0/codex-rs/backend-client/src/client.rs); this is not a public API guarantee. The header names follow [`codex-api/src/rate_limits.rs`](https://github.com/openai/codex/blob/main/codex-rs/codex-api/src/rate_limits.rs) in the same repository and are likewise not a public API guarantee. Automated verification uses synthetic responses, not a live account. No reset times, countdowns, alerts, or quota history are provided.

### Footer layout authority

Under `components.footer.styles.starship`, `segments` toggles choose the **built-in wide layout** when `format` is empty. An explicit wide `format` chooses its own variables instead. With `responsive` enabled, Zentui tries the wide layout, then reflows it, then uses the independent `compactFormat` template if it still cannot fit. `compactMaxLines` limits compact rows, not their segment selection.

Templates can show a disabled built-in segment or omit an enabled one: disabling Current directory and enabling Session cost can hide cwd and show cost at wide widths, while the default compact template still shows `$cwd` and omits `$cost`. Edit `format` or `compactFormat` to change those templates; `/zentui format clear` resets only the wide layout. Git counts remain a formatting choice for git-status values in both built-in and template layouts. `/zentui` segment descriptions disclose these boundaries; toggles never rewrite templates.

### Footer path display

`components.footer.styles.starship.pathDisplay.mode` accepts `basename`, `full`, or the opt-in `repository`; the unchanged default is `basename`. Repository mode removes the repository directory name: at `/repo` it renders `.`, and at `/repo/extensions/zentui` it renders `extensions/zentui`. Zentui finds the nearest ancestor with a `.git` directory or worktree `.git` file without starting an extra Git process.

For `full` and `repository`, `depth` is the number of final components to retain. `0` is unlimited. Repository mode first creates the path relative to the repository root, then applies depth, so `/repo/packages/core/src` with `depth: 2` renders `…/core/src`; repository root remains `.` at every depth. `/zentui` exposes **Repository** as a separate Footer path-display choice and keeps the depth control for both modes.

Repository roots are associated with the cwd that produced them. While the current root is missing, stale, outside the cwd, still being refreshed, or unavailable after a lookup failure or Git-to-non-Git transition, Zentui silently renders the unlimited `full` path, including `~` home abbreviation. Built-in and custom `$cwd` layouts use the same result at wide and compact widths. These options belong only to the Starship Footer; Minimalist Editor path semantics are unchanged.

### Component color overrides and inheritance

Use sparse `components.<owner>.colors` objects to change only one surface:

```json
{
	"colors": { "editorAccent": "blue", "cwdText": "bold cyan" },
	"components": {
		"editor": { "colors": { "accent": "fg:202", "gitBranch": "bold blue" } },
		"userMessages": { "colors": { "accent": "", "border": "bright-black" } },
		"selectorBorders": { "colors": { "border": "borderMuted" } },
		"footer": { "colors": { "cwd": "bold green" } },
		"workingLine": { "colors": { "high": "bold cyan" } }
	}
}
```

Resolution is **component override → historical shared `colors` fallback → existing selected-source default**, both before and after explicit migration. Absent overrides preserve historical output. Shared colors remain optional live fallbacks indefinitely: changing a shared fallback can affect every owner that still inherits it. An override never changes another owner or its color source. There is no generated palette or resolved ANSI snapshot in these objects.

Empty strings and whitespace-only strings mean deliberately **unstyled**, not missing. **Reset / inherit** deletes the local key; hand-deleting a key does the same. Unsupported values are ignored at runtime, while invalid and unknown future JSON keys remain preserved on disk. The settings editor validates supported style strings, distinguishes Escape from an empty submission, and offers role selection within one **Color overrides** action per component (selector borders use Appearance). Thinking and Tool display have no raw color object or control; Tool display uses Pi semantic theme colors.

| Owner              | Local keys                                                                                                                                                                                                                                                                               | Historical shared fallback                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `footer`           | `cwd`, `sessionName`, `gitBranch`, `gitStatus`, `contextNormal`, `contextWarning`, `contextError`, `cost`, `sessionDuration`, `tokens`, `separator`, `runtimePrefix`, `extensionStatus`, `packageVersion`, `gitCommit`, `gitMetricsAdded`, `gitMetricsDeleted`, `username`, `time`, `os` | Same-named shared key                                                                                                                                                         |
| `editor`           | `cwd`, `sessionName`, `gitStatus`, `contextNormal`, `contextWarning`, `contextError`, `cost`, `sessionDuration`                                                                                                                                                                          | Same-named shared key; used by Minimalist metadata and quota                                                                                                                  |
| `editor`           | `cacheHit`                                                                                                                                                                                                                                                                               | Optional shared `cacheHit`, then Editor `contextNormal`; used only by Minimalist cache-hit metadata                                                                           |
| `editor`           | `gitBranch`                                                                                                                                                                                                                                                                              | `editorGitBranch`, then explicitly configured shared `gitBranch` / `git`; never the generated Footer branch default                                                           |
| `editor`           | `accent`, `border`, `prompt`, `rail`, `shellRail`, `model`, `provider`, `thinking`, `thinkingMinimal`, `thinkingLow`, `thinkingMedium`, `thinkingHigh`, `thinkingXhigh`, `thinkingMax`                                                                                                   | `editorAccent`, `editorBorder`, `editorPrompt`, `editorRail`, `editorShellRail`, `editorModel`, `editorProvider`, `editorThinking`, and matching `editorThinking*` level keys |
| `userMessages`     | `accent`, `border`, `rail`                                                                                                                                                                                                                                                               | `editorAccent`, `editorBorder`; `rail` follows `accent`                                                                                                                       |
| `selectorBorders`  | `border`                                                                                                                                                                                                                                                                                 | No shared raw key: defaults to theme `borderMuted` / terminal `bright-black`; never inherits `editorBorder`                                                                   |
| `workingLine`      | `low`, `mid`, `high`                                                                                                                                                                                                                                                                     | `workingLineLow`, `workingLineMid`, `workingLineHigh`                                                                                                                         |
| `editor`, `footer` | `prNumber`, `prUrl`, `ci`, `tokenRate`                                                                                                                                                                                                                                                   | No shared raw keys; existing neutral border/extension-status fallback                                                                                                         |
| `workingLine`      | `tokenRate`                                                                                                                                                                                                                                                                              | No shared raw key; Static-only override, otherwise inherits mid; Classic/KITT use whole-row tiers                                                                             |

Shared aliases `cwdText → cwd` and `git → gitBranch` remain accepted. Footer model/provider are plain text and the detected runtime label uses its runtime module's style, not invented Footer color keys.

Role-specific defaults and chains remain intact:

- The prompt of copy-friendly OpenCode Outline uses explicit prompt → configured accent → the existing theme `accent` / terminal `blue` fallback. Model's constant fallback does **not** inherit a configured accent. Minimalist retains its distinct model/thinking defaults.
- In shell-command mode (`!` or `!!`), OpenCode Outline's left rail and model label share `shellRail` → configured `accent` → theme `bashMode` / terminal `bright-cyan`. With the `terminal` color source, adaptive borders and thinking labels in OpenCode Outline and Minimalist use that same shell style. Normal model coloring is unchanged.
- Accent Rail and Double rail use only `rail` / `editorRail`, then warm theme `syntaxNumber` / terminal `215`; they do not inherit `accent`. In shell-command mode Double rail takes `shellRail` → theme `bashMode` / terminal `bright-cyan`; Accent Rail keeps its color.
- Hatched header and Compact messages draw their rail in `components.userMessages.colors.rail`, then the messages' `accent`. The rails of OpenCode and OpenCode Outline follow `accent` alone.
- Minimalist branch defaults to theme `bold syntaxKeyword` / terminal `bold blue` when no local or explicit shared branch style exists.
- Minimalist's built-in `Cache NN%` label and `$cache_hit` use Editor `cacheHit` → optional shared `colors.cacheHit` → Editor `contextNormal` (local, then shared/default). The normal tier stays stable even at warning/error context usage. Configure it through `/zentui` → Editor → **Color overrides** → `cacheHit`; **Reset / inherit** resumes the chain. The selected Editor color source applies throughout; no cache-hit palette is generated or saved, and other owners are unchanged.
- Thinking levels use their level key then generic `thinking`; Max uses `thinkingMax → thinkingXhigh → thinking`. Static metadata uses that configured level style; adaptive borders and their thinking-level labels share the same adaptive color, and theme-adaptive borders still defer to Pi's thinking-border callback. With the `terminal` source, active levels without a configured style use the built-in level palette; other active levels such as OMP `persistent` use `bold yellow`.
- Working-line defaults remain theme `dim`, `muted`, `bold accent`, or terminal `bright-black`, `cyan`, `bold cyan`. Both animated rows and summaries consume local overrides. New persisted Turn summaries snapshot the effective high style; when no safe SGR prefix exists (including an unstyled high override), they retain the safe bold-cyan substitute. Existing persisted summaries keep their recorded style; legacy version-1 summaries use current high styling.
- The rail icon belongs to each style as `styles.<style>.railGlyph`. See [Rail glyphs](#rail-glyphs).

## Rail glyphs

Each style that draws a rail has an icon of its own, so choosing one leaves every other style alone:

| Surface       | Styles                       | Default             | ASCII icon mode |
| ------------- | ---------------------------- | ------------------- | --------------- |
| Editor        | `accent-rail`, `double-rail` | `▍`                 | ASCII pipe      |
| User messages | `hatched`, `compact`         | `▍`                 | ASCII pipe      |
| Editor        | `opencode`                   | shared `icons.rail` | shared          |
| User messages | `framed`                     | shared `icons.rail` | shared          |

```json
{
	"components": {
		"editor": { "styles": { "double-rail": { "railGlyph": "┃" } } },
		"userMessages": { "styles": { "compact": { "railGlyph": "▌" } } }
	}
}
```

`/zentui` changes `railGlyph` of the selected style as **Rail icon**; **Default** removes it. It applies in every icon mode.

Common glyphs are `│` (light vertical), `┃` (heavy vertical), `▎`, `▍` and `▌` (left quarter, three-eighths and half block), and `|` (ASCII pipe). Block glyphs fill the whole height of the cell, so they keep the rail connected between rows in terminals that draw thin box characters shorter than the line box.

A glyph must occupy exactly one terminal cell. Terminal control sequences are stripped, surrounding whitespace is ignored, longer values are cut to their first cell, and values that cannot be drawn as one cell (wide characters, empty or blank strings) are ignored.

Older keys still work for styles without a `railGlyph`:

- `components.editor.rail` and `components.userMessages.rail` cover all styles of their surface that draw a rail. `asciiRail` beside them replaces them while the effective icon mode is `ascii`. `/zentui` stores `"railGlyph": "default"` when you return a style to its default while one of these or the next keys are set, so the style ignores them.
- `components.editor.styles["accent-rail"].rail` and its `asciiRail` come next. A saved `"rail": "▎"` counts as not chosen: it was the default, and every editor change used to save it. Set `railGlyph` to have that icon. Unlike the other keys, these keep leading spaces, so a blank value hides the rail.
- A customized `icons.rail` also covers `compact`.

The `opencode-filled` styles have their own `rail` choice and ignore all of these. The other styles draw no rail.

## Editor styles

### Accent Rail

Set `components.editor.style` to `accent-rail` or select **Accent Rail** in `/zentui`. Each input row has the style's [rail icon](#rail-glyphs), one blank cell before text, and Pi's neutral filled surface. By default it has no prompt glyph, metadata, enclosing border, or blank chrome row. Opt-in eligible Codex quota is the sole metadata exception, adding a separate row beneath input when it fits. Viewport counts appear only while content is clipped.

Known autocomplete rows retain Pi's native text, descriptions, and scrolling on the same full-width surface. The selected native `→` becomes the configured rail without replacing Pi's selected-text color. Ambiguous third-party editor layouts fail open using already-rendered native rows.

`transparent` defaults to `false`. In `/zentui editor`, select **Editor style → Accent Rail**, then **Editor background → transparent** directly below it. Choose **filled** to restore Zentui's background. The control changes only `components.editor.styles.accent-rail.transparent`, removing Zentui-owned input and autocomplete backgrounds while preserving geometry, rail/text colors, and native selection backgrounds. It is also available as a saved preference while Editor is disabled. The rail and gap are rendered decoration, not underlying prompt text; terminal drag or rectangular selection can still include them.

### Double rail

`double-rail` is Accent Rail with the same rail again at the right end of each row. It shows no metadata either; opt-in Codex quota and the counts of hidden rows work as in Accent Rail. The rails turn to `shellRail` in shell mode. The completion menu opens below the rails, on the terminal's own background. There is no transparent variant.

### Minimalist

Set `components.editor.style` to `minimalist` or select it in `/zentui`. By default, the rounded frame places viewport counts and Bash state at top left; cost, model, thinking, and percent/total context at top right; viewport count plus session name and Git branch at bottom left; and compact path at bottom right. Top-left session name and turn timer are off by default. Unnamed sessions add no placeholder.

Path examples are `src` (`compact`), `zentui/src` (`project`), and `~/Projects/zentui/src` (`full`). Context can render as `11%`, `11%/372k`, or, with the gauge enabled and enough room, `[█░░░░] 11%/372k`. Enable `showCacheHit` to append values such as `Cache 98.2%`; it defaults to `false`, omits missing data, yields before context at narrow widths, and remains independent of Footer. The gauge shortens or disappears before the context text at narrow widths. Generated metadata obeys the session name, timer, cost, cache hit rate, and Git toggles; template references remain explicit (set `formats.bottomLeft` to `""` to hide its default session/branch label); model, thinking, and context remain structurally stable. Metadata items are joined with dashes by default (`separator: "dash"`) or dots (`separator: "dot"`).

Autocomplete stays inside the frame when Pi output can be split safely. Unknown third-party layouts fail open. Footer visibility remains independently controlled by `components.footer.style`; Minimalist does not remove Pi's header.

### Minimalist metadata templates and custom values

Minimalist has six independently configurable border slots under
`components.editor.styles.minimalist.formats`: `topLeft`, `topMiddle`,
`topRight`, `bottomLeft`, `bottomMiddle`, and `bottomRight`. Missing `bottomLeft`
inherits `"$session_name$join_sep($git_branch)"`; other missing slots keep
Zentui's generated layout; an empty string hides that slot's configurable
metadata. No extra rows are added. Use **Editor → Metadata templates** in
`/zentui` to edit a slot or **Reset / inherit** to delete its override.

Templates use `$variable`, `${variable}`, literal text, conditional `( ... )`
groups, and the additive `$join_sep` marker. Layout is selected by the six slot names, not
`$fill`. Viewport counts, Bash mode, and an embedded Working line remain
operational indicators outside the templates. Explicit templates may show
metadata whose ordinary visibility toggle is off, but can never bypass Editor
Codex quota consent. Nothing is appended outside an explicit template.

Custom values are published by other extensions. Give them simple local names
with `variables`, then reference those names in any slot:

```json
{
	"components": {
		"editor": {
			"style": "minimalist",
			"styles": {
				"minimalist": {
					"variables": { "claude_quota": "@scope/usage:quota" },
					"formats": {
						"topMiddle": "$claude_quota",
						"bottomMiddle": "$session_name"
					},
					"extensionColorMode": "original"
				}
			}
		}
	}
}
```

**Editor → Custom variable aliases** edits the name-to-publisher-key JSON or
resets the aliases. Names use letters, digits, and underscores, start with a
letter or underscore, and cannot replace built-in/structural variables or
prototype names, except that a valid explicit `ci` alias retains precedence over the new GitHub builtin. At most 16 aliases are accepted; keys are nonempty, at most
64 UTF-16 code units, and contain no whitespace or terminal controls. Reset
removes only the edited overrides. Unrelated owners/styles and unknown raw
configuration remain untouched. These settings never enable Footer or Working
line.

Built-ins are `$model`, `$model_id`, `$model_name`, `$provider`, `$thinking`,
`$fast_mode`, `$session_name`, `$turn_duration`, `$cost`, `$context`, `$cache_hit`,
`$codex_quota`, `$cwd`, `$git_branch`, `$git_status`, `$tokens`, `$input_tokens`,
and `$output_tokens`. `$turn_duration` is current/completed interaction time,
not total session duration. Existing path, context, separator and color
preferences still apply. `$sep` (alias `$separator`) uses the configured
Minimalist dash/dot separator. `$join_sep` (or `${join_sep}`) joins only populated
fields with that same styled separator. For example, set `bottomLeft` to
`"$session_name$join_sep($git_branch $git_status)"` for a session-only, Git-only,
combined, or empty label; explicit references work even with `showSessionName`
off. Do not add padding around the marker. Legacy `$sep` and optional-group
formatting remain unchanged; see [conditional joining](./footer-format.md#conditional-joining)
for chains, nested scopes, preserved ANSI/link styling, and boundaries.

Pi supports `$pr_number`, `$pr_url`, `$ci`, and `$token_rate` (see [live metadata](#live-metadata)). These are separate from
publisher aliases and are not included in `$extensions`.

`$extensions` aggregates published custom values in deterministic key order.
The generated top-right layout includes it after cost; setting an explicit
slot lets you move or omit it. Values referenced through an alias anywhere in
the six effective templates are excluded from the aggregate, avoiding an
automatic duplicate. This is distinct from Footer's existing extension-status
integration. Custom values do not automatically consume `ctx.ui.setStatus()`.

Centers are terminal-centered and clamped between side labels; they disappear
whole when they cannot fit. Custom values yield whole before built-in side
metadata at narrow widths, rather than clipping quotas or activity labels.
Large aggregates yield as one unit. Literal separators are template-owned;
use conditional groups around optional values. Width cannot guarantee that
all configured metadata is visible.

**Custom value colors** offers Original (default) and Zentui. Original retains
safe SGR and HTTP(S) links from the publisher, with closing resets so styles
cannot leak into borders. Zentui strips publisher styling and applies the
Editor color source and extension-status fallback style. Newlines and other
terminal controls are sanitized; no publisher callbacks or commands run while
rendering.

#### Custom-value publisher protocol v1

The versioned event-bus protocol publishes data, not a location. Probe before
each refresh and keep the extension's normal fallback when inactive:

```typescript
const key = "@scope/usage:quota";
const capability = { supported: false, active: false, key };
pi.events.emit("zentui:variable-capability", capability);

if (capability.active) {
	pi.events.emit("zentui:variable", { key, text: "CC $459/1200" });
	ctx.ui.setStatus(key, undefined); // remove this publisher's own fallback
} else {
	ctx.ui.setStatus(key, "CC $459/1200");
}

// Remove a value on publisher shutdown or when no longer applicable.
pi.events.emit("zentui:variable", { key, text: undefined });
```

Zentui adds `version: 1` and `supported: true` to a mutable probe. Optional
`key` tests demand for that particular publication; without it, `active`
reports whether any custom value is demanded. Active requires the current TUI
session and either an owned, enabled, safely decorated editor other than Accent Rail and Double rail with a referencing alias or aggregate, or an owned Starship Footer with
a referencing alias in its wide or responsive compact template. Availability
is the union of independently owned consumers: disabling Editor never drops a
value still demanded by Footer. It is not a guarantee of visibility at the
current width. Startup probes may precede the first safe
editor render: probe again on the publisher's next refresh. This protocol
adds no Zentui poller and no capability-change notification.

Use stable package-qualified keys. The namespace is global by convention;
collisions are last-update-wins, and either publisher can remove a shared key.
At most 16 unique values are retained, with keys up to 64 and raw text up to
256 UTF-16 code units. Malformed/over-limit updates are ignored; existing
keys can still update at capacity. Empty text also removes. Positive updates
while inactive are ignored. Session replacement, shutdown, disable, loss of
ownership, or loss of template demand drops inactive values; publishers must
republish after reactivation. Publishers own their refresh resources, data
freshness, and stale markers. Zentui neither fetches account data nor persists
these values. Working-line protocol v1 remains unchanged.

### OpenCode and OpenCode Outline

`/zentui` shows two OpenCode looks, for the Editor and for messages:

| Name             | Editor style                         | Message style                    | Copy-friendly                                             |
| ---------------- | ------------------------------------ | -------------------------------- | --------------------------------------------------------- |
| OpenCode         | `opencode-filled`                    | `opencode-filled`                | Its own `copyFriendly` option                             |
| OpenCode Outline | `opencode`, `opencode-copy-friendly` | `framed`, `framed-copy-friendly` | The second id; the **Copy-friendly** switch picks between |

OpenCode is a filled panel with a rail, like OpenCode itself. Its options belong to one surface each, so the Editor and messages can differ:

```json
{
	"components": {
		"editor": {
			"style": "opencode-filled",
			"styles": { "opencode-filled": { "copyFriendly": false, "rail": "thin" } }
		},
		"userMessages": {
			"style": "opencode-filled",
			"styles": { "opencode-filled": { "copyFriendly": false, "rail": "solid" } }
		}
	}
}
```

- `rail`: `thin` (`┃`, OpenCode's own) or `solid` (`▐`). It follows `accent`, not the shared rail glyph. Explicit ASCII icon mode draws `|`.
- `copyFriendly: true` leaves out the rail and keeps two empty columns on both sides.
- The Editor uses Pi's `selectedBg` as its fill, messages use `userMessageBg`. A theme without a color for them gets no half-row edge below the Editor. The selected menu row is a little lighter or darker than the Editor.
- The completion menu opens above the draft and has no `completionMenu` choice.
- In shell mode the rail and a **Shell** label take `shellRail`, purple by default. The label replaces the bottom left position.
- `↑ n more` and `↓ n more` appear in the empty rows around the draft.

### Slab, Flex and Chips

Three filled panels without a rail. They differ in where the details are:

- `slab`: in a strip of a stronger color below the draft.
- `flex`: beside the draft while it fits on one line. A longer draft, a scrolled one or the completion menu opens a strip like Slab's.
- `chips`: each on a small label of its own below the draft, and in a row above it once you fill the top positions. Each variable is one chip with the words or units written beside it, such as `$output_tokens↓`. A `( ... )` group is one chip.

```text
▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄   Slab
  Fix the build
▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
  sonnet-5.6  high  Anthropic            41.2%/200k  $0.42
▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀

▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄   Flex
  Fix the build                        sonnet-5.6  high  41%
▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀
```

- The panel uses Pi's `selectedBg`, like the Slab message. The strip, the chips and the selected menu row are a little lighter or darker than that. A theme that leaves them to the terminal gets a thin line above and below the panel instead.
- The completion menu opens inside the panel, below the draft, and has no `completionMenu` choice.
- In shell mode a **Shell** label in `shellRail` joins the details.
- `↑ 12 ↓ 3 more` joins the details while part of the draft is out of view, or stays away when there is no room for it.
- Folder, branch, Git status, cost and duration take the same colors as in the Footer. Editor color overrides win.

### OpenCode Outline completion menu

Both variants default to `completionMenu: "palette"` and can be configured independently. The transparent palette keeps captured native rows and embedded backgrounds, removes only a recognized selected `→` while preserving native emphasis, omits a narrowly recognized trailing count row such as `(1/47)`, fills available width without adding a background, and adds a bottom separator plus `↑↓ Navigate   Enter Use   Esc Close`.

It intentionally has no results header, range, category column, selected background, or side borders because Pi does not expose that structured data through a stable public API. Set a variant to `"native"` to preserve Pi's trailing rows, moved only by your editor padding. Copy-friendly users who prioritize rectangular selection may prefer Native.

If autocomplete capture or frame provenance is ambiguous, Zentui returns the same native rows without rendering the editor again. Accent Rail and framed styles may therefore retain their reduced probe width on this rare fail-open path. Selected prefixes and trailing counts are rewritten only when they match narrow native patterns; unrecognized forms remain visible.

### Live Markdown

`components.editor.liveMarkdown` colors the Markdown of your draft while you type, in every editor style. It is off by default:

```json
{ "components": { "editor": { "liveMarkdown": true } } }
```

- It styles headings, `**bold**`, `*italic*`, `` `code` ``, fenced code, list markers, quotes and `@files`, and dims the characters that mark them.
- It adds only colors, bold and italic. The characters, line breaks and what you send stay the same.
- The colors are Pi's own Markdown colors, as in messages, whatever the Editor's color source is.
- Shell mode (`!` and `!!`, on OMP also `$`), drafts over 50,000 characters and text that already has a look, such as OMP's paste chips, stay as they are. So do lines over 2,000 characters outside code blocks.
- On OMP, where each colored word slows typing a little, a long draft full of Markdown is colored in larger parts, which can cover the look of a paste chip inside them. With even more Markdown it stays plain.

### Editor padding

Pi's `editorPaddingX` moves the draft, the metadata row and the completion menu together, with the same space on the right. At `0` they line up with each other and, in `opencode-copy-friendly`, with messages and the Footer at column one; `0` and `1` therefore look the same there. An `editorPrompt` icon keeps its own two columns.

### Editor metadata positions

Every style except Accent Rail and Double rail has positions for its metadata, with the same six names as in Minimalist:

| Style            | Top positions                               | Bottom positions                                                                                 |
| ---------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| OpenCode Outline | In the top border                           | Metadata row                                                                                     |
| OpenCode, Chips  | A row above the draft, only when it has any | Row below the draft                                                                              |
| Slab             | None                                        | The strip                                                                                        |
| Flex             | None                                        | `bottomRight` beside a one-line draft or in the strip; the other two only once the strip is open |

Edit them in `/zentui` → **Editor** → **Metadata templates**, or as `formats` in the config:

```json
{
	"components": {
		"editor": {
			"styles": {
				"opencode": {
					"formats": {
						"topLeft": "$cwd( · $git_branch $git_status)",
						"topRight": "$context",
						"bottomRight": "$cost"
					}
				}
			}
		}
	}
}
```

- Each style saves its own under its id. The two Outline variants share theirs, so switching to copy-friendly keeps them.
- A missing position keeps its default, listed below; the others start empty. An empty string hides a position.
- The Working line takes the top left and middle while it runs in the border. The top right stays if it fits.
- When space runs out the middle goes first. Then custom values, quota and the least important details go one by one: name, tokens and cache hits, folder, provider, Git, cost, thinking level, context. The model stays longest.

| Style                      | Default                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------- |
| OpenCode, OpenCode Outline | `bottomLeft`: `$model( $provider)( · $thinking)( · $fast_mode)( · $codex_quota)`        |
| Slab                       | `bottomLeft`: `$model(  $thinking)(  $provider)(  $fast_mode)(  $codex_quota)`          |
|                            | `bottomRight`: `$context(  $cost)`                                                      |
| Flex                       | `bottomRight`: `$model(  $thinking)(  $fast_mode)(  $codex_quota)(  $context_percent)`  |
| Chips                      | `bottomLeft`: `$model $thinking $cwd ($git_branch $git_status) $fast_mode $codex_quota` |
|                            | `bottomRight`: `$context_percent $cost`                                                 |

The syntax supports `$variable`, `${variable}`, literal text, spaces and conditional groups `( ... )` that disappear when every variable inside is empty. `$join_sep` joins populated fields with a gray `·`, for example `$model$join_sep$provider$join_sep$thinking`; it brings its own spaces, stays inside its group and never crosses positions. `$sep` / `$separator` render empty; write the spaces you want instead. In Chips both, outside a group, end one chip and start the next without a dot. See [conditional joining](./footer-format.md#conditional-joining).

| Token                             | Renders                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `$model`                          | label selected by `components.editor.modelLabel`                                                                    |
| `$model_id`                       | active Pi model ID                                                                                                  |
| `$model_name`                     | display name; empty when unset                                                                                      |
| `$provider`                       | formatted provider label                                                                                            |
| `$thinking`                       | current level; empty when `off`                                                                                     |
| `$fast_mode`                      | OMP's supported `fast` or `ultrafast` selection; empty when off, unsupported, or running Pi                         |
| `$session_name`                   | current Pi session name; empty when unnamed                                                                         |
| `$context`                        | current context usage and window, for example `26.8%/272k`                                                          |
| `$context_percent`                | context usage alone, for example `27%`; also in Minimalist                                                          |
| `$tokens`                         | cumulative session input/output tokens only, for example `↑76k ↓1.6k`                                               |
| `$input_tokens`, `$output_tokens` | the two counts separately                                                                                           |
| `$cache_hit`                      | latest assistant prompt cache-hit rate to one decimal; `0.0%` when unavailable                                      |
| `$cost`                           | session cost                                                                                                        |
| `$cwd`                            | working directory, last two folders                                                                                 |
| `$git_branch`, `$git_status`      | branch, and `*` `↑2` `↓1` for changes, commits ahead and behind                                                     |
| `$turn_duration`                  | duration of the current or last turn (Pi only)                                                                      |
| `$codex_quota`                    | remaining 5-hour/weekly account quota; requires Editor quota consent and active `openai-codex` or official `openai` |
| `$extensions`                     | published custom values that have no alias                                                                          |
| `$join_sep`                       | conditional join with a gray `·`                                                                                    |

Zentui reads Git, context and usage only while a visible template refers to them. `$context` follows the live response on the existing 250 ms render cadence; `$tokens` and `$cache_hit` update when the session does.

#### `metadataFormat`

The older `metadataFormat` still works and is read as the three bottom positions: one top-level `$fill` splits it into left and right, two into left, middle and right. A saved position wins over its part of `metadataFormat`.

```json
{ "metadataFormat": "$model( · $provider)$fill($session_name)$fill($context · $tokens)" }
```

Missing or empty values use the default above. So does a saved copy of the previous defaults, because every editor change used to store it. Copy-friendly uses its own customized format, otherwise the one from `opencode`. This option is JSON-only; `/zentui format` controls the Footer.

### Custom values in editor metadata

These styles can reference the same event-bus values used by Minimalist.
OpenCode, Slab, Flex and Chips each read only their own `variables` and `extensionColorMode`. The copy-friendly Outline
also uses those of `opencode` unless it sets its own:

```json
{
	"components": {
		"editor": {
			"styles": {
				"opencode-filled": {
					"variables": { "quota": "@scope/usage:quota" },
					"formats": { "bottomRight": "$quota" }
				},
				"opencode": {
					"variables": { "quota": "@scope/usage:quota" },
					"metadataFormat": "$model( · $quota)$fill($session_name)",
					"extensionColorMode": "original"
				},
				"opencode-copy-friendly": {
					"variables": { "quota": "@scope/usage:quota" },
					"metadataFormat": "$model$fill($quota)"
				}
			}
		}
	}
}
```

Aliases are JSON-only here. An alias keeps winning over a built-in name added later, such as
`$cost`. Missing color mode means Original; Zentui
uses Editor's color source and the historical extension-status fallback style.
Custom values yield whole before built-in metadata when the row cannot fit.
No value is automatically appended to an explicit format. Enabling/disabling
Editor or changing a format never changes Footer choices.

Starship independently supports aliases under
`components.footer.styles.starship.variables` and Original/Zentui under
`extensionColorMode`; both wide `format` and responsive `compactFormat` can
reference them. See [custom Footer values](./footer-format.md#custom-extension-values).
Native/Hidden Footer and existing `setStatus` placement/color choices are
unchanged. Footer's compact `$extensions` continues to mean Pi's keyed extension
statuses, not this new variable registry. Removing an alias/format reference
releases only that consumer's demand; values survive while any other owned
consumer still references them.

Model variables use Editor `colors.model` (legacy `editorModel`), provider uses `colors.provider` (legacy `editorProvider`, gray by default), and thinking uses the matching Editor level style (bold orange by default). With an adaptive border, the thinking label of OpenCode Outline and Minimalist takes the border's color instead, including the terminal shell color in shell-command mode. `$cwd`, `$git_branch`, `$git_status`, `$cost` and `$turn_duration` use the Editor's own `cwd`, `gitBranch`, `gitStatus`, `cost` and `sessionDuration` colors when set (without one, ahead is `success` and behind is `error` in the OpenCode styles); Slab, Flex and Chips otherwise use the shared ones, and OpenCode gray. `$context` and `$context_percent` are gray, then use `contextWarning` from 70% and `contextError` from 90%, like Minimalist. Everything else is gray. ANSI/VT sequences, controls, and line-breaking whitespace are sanitized without collapsing ordinary spaces.

OMP's current per-family service tier is checked against the active model's capabilities each render, so `/fast` and model changes do not leave stale indicators. A row whose templates show nothing stays as a blank row.

## User-message styles

- `opencode-filled` is a filled panel with a rail and the time at the end of the first line. Copy-friendly drops the rail and moves the time to the empty row above. See [OpenCode and OpenCode Outline](#opencode-and-opencode-outline).
- `framed` preserves a full-width bordered box with an accent rail.
- `framed-copy-friendly` keeps full-width horizontal borders and spacer rows, removes the copied rail, and retains a one-cell leading gutter.
- `slab` is a filled panel without a rail that starts and ends half a row beside its text, like the Slab editor.
- `folder` is a filled panel below a `You` tab in the accent color and a tab with the time.
- `hatched` has a `USER` badge and a `╱` strip in the border color above text beside a rail.
- `messenger` is a bubble at the right, as wide as its text needs, up to 78% of the terminal and 88 columns. A line, `You` and the time stand above it.
- `compact` uses only an accent rail with no surrounding border or padding rows.
- `labeled` uses a rounded box with fixed label `User`.
- `framed`, `hatched` and `compact` each have their own [rail icon](#rail-glyphs), independent of the Editor.
- Every style shows the time: at the end of the first text line (`opencode-filled`, `slab`, `compact`), in the top line (`framed`, `framed-copy-friendly`, `labeled`), at the end of the strip (`hatched`), in its tab (`folder`) or beside the name (`messenger`). It is left out when the terminal is too narrow for it.
- `slab` takes all its colors from Pi's theme, so the color source and the message colors do not change it.
- `opencode-filled` uses Pi's `userMessageBg`. The other fills are Pi's `selectedBg`, as in the Slab editor, and the time tab of `folder` is a little lighter or darker than that.
- `slab` has a `padded` option (**Padding** in `/zentui`): `components.userMessages.styles.slab.padded: true` draws an empty row above and below the text, as Pi's own messages have, instead of half ones.
- The time is the one Pi stored with the message, or when a new message was sent. A new message sent while User messages were disabled, and hosts that store no time, show none.
- Disabling styling delegates to Pi's native renderer; native is not a style ID.
- Zentui intentionally provides no custom `plain` style.

## Thinking

```json
{ "components": { "thinkingSteps": { "enabled": true, "mode": "steps", "icon": "none" } } }
```

| Mode               | While the model thinks                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| `tail` (Calm tail) | The current heading, the time, and the last three rows of text.                                      |
| `steps` (Steps)    | The headings as a tree, the last eight at most. Thinking without headings shows the last three rows. |
| `rail` (Rail)      | Calm tail beside a `┃` rail with a moving light in the theme's `accent`.                             |
| `streaming`        | Pi's own last five rows under `Thinking 7.1s`.                                                       |

```text
Calm tail                    Steps                              Rail
  Checking the config · 7s     Thinking · 7s · 3 steps          ┃ Checking the config · 7s
  the last three rows          ├─ Reading the request           ┃ the last three rows
  of what the model            ├─ Finding the setting           ┃ of what the model
  is thinking                  └─ Checking the config           ┃ is thinking
```

Calm tail and Rail keep one height, so nothing below them moves. When a stretch of thinking ends it folds to one row, such as `Thought for 12s · Checking the config`. Pi's own thinking key (`app.thinking.toggle`, Ctrl+T by default) opens and folds every stretch; a click opens or folds one in Calm tail, Steps and Rail. Opened thinking shows all of its text, laid out by Pi's Markdown. Text or a tool call between two stretches keeps them apart. With Pi's **Hide thinking** on, only the title row shows until you open it. Reopened sessions show no time, because Pi does not save when thinking ended.

Headings are lines such as `**Title**` or `# Title`. Outside code blocks, the last line waits until it is clear whether it is a heading.

`icon` is the mark before the title in Calm tail, Steps and Rail: `none`, `star` (`✻`), `dot` (`•`), or `edge`, which has no mark and starts in the column of Pi's answers. With a mark, Rail puts the title above the rail.

The saved value is read at session start, before the transcript is restored; a disabled start installs nothing. Turning the component on needs a restart. After that, styles and icons change live and repaint what is on screen. Every style uses the thinking key and one timer; turning the component off, or ending the session, releases both and restores Pi's own renderer. If Zentui cannot start, or Pi's private layout changes, native thinking shows. If a drawing fails, that stretch shows Pi's own rows. At most 256 messages are tracked; older ones return to native first.

The private matrix covers the minimum supported Pi and the newest one in the lockfile under dark, light and current themes, narrow and wide screens, and resizing, with live switches in inline and fullscreen mode. Private APIs may break after any Pi update. Thinking never owns or writes the Working line, including its **Thinking time** option, and does not own Footer, Editor, widgets, statuses, or model behavior.

## Individual custom value colors

Sparse `components.editor.customValueColors` and `components.footer.customValueColors`
are keyed by **publisher ID**, not template alias. All aliases for that publisher
and Minimalist's supported `$extensions` aggregate share the override within the
owner, across its styles. Footer's `$extensions` remains the existing status
protocol and is not affected. Working-line publisher segments are a separate
protocol and do not consume these maps.

```json
{
	"components": {
		"editor": { "customValueColors": { "vendor.package/value": "bold fg:202" } },
		"footer": { "customValueColors": { "vendor.package/value": "" } }
	}
}
```

Missing overrides retain the style's Original/Zentui behavior exactly. Explicit
styles strip publisher SGR and hyperlinks before styling through the selected
owner color source; empty/whitespace deliberately means unstyled. Reset deletes
one leaf and restores inheritance. Theme tokens, hex/256-color values and
Starship-style modifiers are supported. Normalization accepts up to 1024 own
properties and styles up to 4096 UTF-16 units; invalid keys/styles inherit.
Saves preserve unrelated raw JSON, invalid/future leaves and the other owner;
ordinary selection saves and `/zentui migrate` never snapshot these maps or
rewrite templates.

## Live metadata

Minimalist's six slots, the metadata positions of the other styles that have them, and Starship wide and
responsive compact templates support these explicit opt-in references:

| Variable                | Pi                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `$pr_number`, `$pr_url` | Open PR number and safe plain HTTPS URL for a non-default branch                                        |
| `$ci`                   | `CI passing`, `CI running`, `CI failed`, `CI no checks`, or `CI stale`                                  |
| `$token_rate`           | Completed model-work average for the current interaction, e.g. `48 tok/s avg`; unknown is `— tok/s avg` |

OMP does not supply these variables; they render empty there.

No default or saved template is rewritten. For example:

```json
{
	"components": {
		"editor": {
			"colors": { "ci": "bold blue", "tokenRate": "fg:202" },
			"styles": {
				"opencode": { "metadataFormat": "$model( · PR #$pr_number)( · $ci)( · $token_rate)" }
			}
		},
		"footer": {
			"styles": {
				"starship": {
					"format": "$cwd( · PR #$pr_number)( · $ci)$fill$context",
					"compactFormat": "$cwd$wrap(PR #$pr_number)$wrap($ci)$wrap($token_rate)"
				}
			}
		}
	}
}
```

A valid owner/style-local `variables.ci` mapping **wins over the builtin** and
creates only publisher demand. Remove that mapping to opt into GitHub CI. Other
builtin reservations are unchanged. Builtin colors use independent owner-local
`prNumber`, `prUrl`, `ci`, and `tokenRate` roles, not publisher color maps; CI has
one role, not an automatic severity palette.

GitHub collection is read-only via `gh`, asynchronous and outside render. It
runs immediately, then refreshes at the completed result's 30-second cache
expiry, only while an owned, enabled, supported consumer references PR/CI.
Expiry repaints CI as stale before awaiting the next fetch; failures without a
cache deadline retry after 30 seconds. Editor and Footer share one neutral snapshot but keep
independent settings/appearance. Each refresh verifies repository, branch,
remotes and local HEAD identity, including cache hits; observed project/tool and
host branch changes invalidate immediately. External changes are discovered on
the next demanded refresh, not instantaneously. Valid repo metadata lasts five
minutes; PR successes and negative results last 30 seconds. Identity/context
changes, demand loss and shutdown abort outstanding work. No auth commands,
credential reads, forge mutations or other forges are supported.

CI is qualified by the PR head: a local commit different from the remote PR head
is **stale**, never green. Dirty files alone do not change commit identity.
Expired CI is stale while refreshing; errors clear earlier results. Zero checks
or only skipped/neutral checks are **no checks**, not passing. Unknown/malformed
checks are never proof of success. No PR, closed/default/detached branches,
missing `gh`/read access or lookup errors are empty; optional groups hide labels.

Pi Editor/Footer `$token_rate` is a **completed model-work average**: sum of
provider-reported final output tokens divided by the sum of observed model-call
durations in the current interaction. Each interval starts when Zentui observes
public `turn_start` and ends at its matching accepted assistant `message_end`,
using a monotonic clock. This includes initial wait **and client preparation
before the provider call**; it is not pure backend decode speed. Tool execution,
between-call gaps and idle are excluded. For example, 120 output tokens over 4s
(including 2s initial wait), then 180 over 2s after a 10s tool gap, gives
`300 / 6 = 50 tok/s avg`, not an average of call rates or `300 / 16`.

The slot shows `— tok/s avg` before a trustworthy completed sample, never a
live-rate substitute. After each completed call it shows **completed calls so
far**, retaining the previous aggregate while another call in the same interaction
is in flight, through tools, `agent_end` and settlement. Continuation/retry
`agent_start` does not reset it; a genuinely new interaction does. If non-idle
settlement partitions an already-started run into a new interaction, only that
surviving run's completed work and any open call's original start are retained;
unknown coverage from settled runs is discarded, but surviving unknown coverage
remains unknown. Only accepted,
deduplicated finals contribute per-message output, never cumulative interaction
totals, last streaming usage or character estimates. Successful reported zero
output is included with its duration. Positive provider-reported partial/error
usage is included with a matching interval; all-zero error/abort placeholders
are unknown. Missing/invalid final usage or timing for any included call makes
the aggregate unknown until reset rather than silently showing a partial exact
average. This reflects final usage visible to Zentui's event handler, not a
history scan or independent verification of provider accounting.

Working line keeps its separate **recent live rate**, with `~` for estimates
and `— tok/s` before a usable measurement. It uses a bounded three-second
observation window and needs advancing output spanning at least 500ms, excluding
pre-output silence. The measurement expires after two seconds without advancing
output, but its display holds the last observed window rate while the Working row
remains active: between chunks, through response end, tools, between-call pauses,
continuations/retries and subsequent model turns in the same interaction. A fresh
usable live sample replaces it; a retained value is historical, not ongoing generation.
Text, thinking and tool-call argument deltas use the existing Unicode estimator;
source/usage corrections rebaseline rather than producing spikes. Final usage
never creates an instantaneous live sample. Working rate is independently opt-in;
a genuinely new interaction starts at `— tok/s` until its first usable measurement.
If non-idle settlement promotes an already-started run into a new interaction,
only that surviving run's observation is retained; an older run's value becomes
`— tok/s`. The whole Working row still disappears normally at idle/settlement.

Compaction, session/model/tree changes and loss of all rate demand clear both
metrics. After a mid-run model change, the next properly observed turn can
establish a new current-model aggregate without another `agent_start`. Repaint
polling is active only while streaming and demanded; retained rates and averages
need no idle timer. These live metrics add no latency measurement; persisted summaries have their own snapshot schema.

## Working line

When enabled, Zentui owns Pi's complete working-row message and indicator. Five fixed-width spinner presets are available: Braille Orbit, Star Bloom, ASCII Pinwheel, Claude-inspired, and three-cell Pulse.

`messages.custom` defaults on and selects once per model turn from an editable, materialized 16-message list. Turning it off keeps the row owned and displays animated `Working…`; an empty or invalid list uses the same fallback. Optional segments show the latest active Tool, interaction-wide Elapsed time, cumulative wall-clock Thinking time, and whole-interaction Tokens. **Token rate** defaults on (`segments.tokenRate: true`) when Working line is enabled; Working line defaults on with Border placement. Minimalist’s own timer defaults off; Working-line Elapsed stays on. Explicit saved choices remain unchanged. Set `segments.tokenRate: false` to hide the rate. Enable Working line without adopting Editor or Footer: `{"components":{"workingLine":{"enabled":true,"colors":{"tokenRate":"fg:202"}}}}`. It holds the last observed recent live Pi rate through tools and subsequent calls in the same interaction, not the completed average in Editor/Footer `$token_rate`. The row disappears normally at idle, and identity changes such as compaction clear the observation; see [live metadata](#live-metadata).

Committed totals stay provider-reported across tool loops, retries, compaction retries, and queued continuations. During a response, live output follows Pi's `↓N` convention whether usage is provider-reported or temporarily estimated. Final usage reconciles atomically; input is never estimated. Labels are sanitized and width-bounded.

When Pi settles, the default-on boolean **Turn summary** (`turnSummary`) appends a persistent context-free row such as `Turn took 56s · thought for 10s · ↑7.1k ↓779 · 42 tok/s avg · cache hit 98.9%`. Thought is cumulative wall-clock time from Pi's public thinking stream; overlaps count once and zero is omitted. Output already includes reasoning tokens, so reasoning is not added separately. The default template includes both token totals even when live Tokens or **Thinking time** is hidden or zero. Summaries are inactive while Working line is disabled.

`turnSummaryFormat` is a terminal-safe single-line template (maximum 2048 code units and eight nested optional groups). Missing, invalid, empty or whitespace-only values use the default shown above; use `turnSummary: false` to hide new summaries. Supported variables are `$turn_duration`, `$thought_duration`, `$input_tokens`, `$output_tokens`, `$token_rate`, and `$cache_hit`. Braced variables and optional `(groups)` use the existing format grammar; unknown names are empty. `$sep`/`$separator` emit `·`; `$join_sep` joins only nonempty fields. Zero thought is empty; known-zero counts remain `0`.

Summary `$token_rate` is a complete label such as `42 tok/s avg`, or empty when exact final usage/timing coverage is unavailable (never an unknown dash). It sums provider-reported final assistant output divided by summed observed `turn_start` → accepted `message_end` durations, including initial wait/client preparation and excluding tools/gaps, across the **whole settled interaction**, including model selections and continuations. Non-idle settlement includes only settled runs, not an already-running successor. Summary-only collection is passive: it does not enable live Token rate, Editor/Footer slots or sampling timers. Enabling collection late cannot claim a partial exact average.

Summary `$cache_hit` is a percentage to one decimal such as `98.9%`, or empty when the settled interaction reported no cache-read or cache-write tokens. It sums provider-reported final assistant `cacheRead` divided by summed `input` + `cacheRead` + `cacheWrite` across the settled interaction; non-idle settlement includes only settled runs. The default template places it after `$token_rate` as `cache hit $cache_hit` and omits the whole group when unavailable.

`components.workingLine.colors.turnSummary` styles only new static transcript summaries. Missing/invalid values inherit effective Working **high** (local then shared fallback); explicit empty/whitespace means unstyled. `/zentui` → Working line offers **Turn summary format** Edit/Reset and **Color overrides** → `turnSummary`; Reset deletes only that override. Format and resolved style are snapshotted in new entries, so changes never rewrite history. Legacy v1/v2/v3/v4 entries retain their original output without fabricated historical TPS or cache hit. OMP remains native.

Classic and KITT sweep across the entire row: Message, Tool, Elapsed, Thought, Tokens, Token rate (including `— tok/s`), and extension segments. A saved `colors.tokenRate` override never creates a fixed-color segment in animated modes; it applies only in Static (`textAnimation: "disabled"`). **Animate spinner color** optionally includes spinner cells and separator. Static uses the mid tier except for an explicit Token rate override; an omitted or invalid override inherits mid, while an empty style deliberately leaves Token rate unstyled. Static ignores text speed/spinner-color participation without changing saved values. Spinner glyph motion always remains active.

| Setting             | Default | Presets                                  | Applies to                |
| ------------------- | ------: | ---------------------------------------- | ------------------------- |
| `spinnerIntervalMs` |  100 ms | Fast 60 / Normal 100 / Slow 160 / Custom | glyph motion              |
| `textIntervalMs`    |   60 ms | Fast 40 / Normal 60 / Slow 100 / Custom  | Classic/KITT color motion |

Both speeds accept `30..1000` ms. Classic/KITT combine both cadences through one Pi Loader interval; exact cycles are used within 1024-frame/512-KiB limits. Pathological custom pairs use a bounded evenly distributed schedule with at most half a spinner-cycle and half a text-step rounding. Legacy `intervalMs` is accepted only as migration input for `spinnerIntervalMs` when the canonical field is absent.

Content reserves the complete Tokens and optional Token rate labels and active extension segments first, then Message, Thought, Elapsed, and Tool allocation, while preserving visual order **Message · Tool · Elapsed · Thought · Tokens · Token rate · Extensions** within the 80-column Loader-row contract. Active thought starts as `thinking 0s`; completed positive thought becomes `thought for Ns`. Rebuilds preserve spinner and visible color phase.

Pi's working-row APIs are global and unkeyed. While owning the row, Zentui reasserts its blank message on owned refreshes/reconciles (even with unchanged frames) and before a Border fallback reveals the Above row. A later external message write or reset can still win until the next such boundary; native spinner ticks alone do not repair it, and there is no added polling. Separate multiline widgets are unaffected; extensions sharing the working-message slot should use keyed segments below instead.

### Working-line extension integration

Third-party extensions can add dynamic text to Zentui's owned Working line through Pi's shared event bus. Protocol version 1 uses keyed segments that are sanitized, ordered by key, width-bounded, and included in the same Classic/KITT animation frames as Zentui's built-in content.

Probe the capability when an interaction starts so an extension can fall back to Pi's public `setWorkingMessage()` slot when Zentui's Working line is unavailable:

```typescript
const capability = { supported: false, active: false };
pi.events.emit("zentui:working-line-segment-capability", capability);

if (capability.active) {
	pi.events.emit("zentui:working-line-segment", {
		key: "@scope/my-extension:throughput",
		text: "24.3 tok/s · TTFT 820ms",
	});
}
```

Update a segment by emitting the same key with new text. Remove it when the interaction settles or the publishing extension shuts down:

```typescript
pi.events.emit("zentui:working-line-segment", {
	key: "@scope/my-extension:throughput",
	text: undefined,
});
```

All publishers share one global key namespace. Collisions are last-update-wins, and removal by either publisher removes the value for that key. Publishers must therefore use stable, package-qualified keys such as `@scope/package:segment`; each publisher owns removal and lifecycle cleanup for its keys. `text: ""` also removes a segment. Published state is scoped to the current session and Working-row ownership: Zentui discards it on a new session, disable, shutdown, or ownership release. Positive updates while capability is inactive are ignored rather than retained, so publishers must probe again and republish their current value after capability becomes active.

Zentui accepts at most 16 unique keys, keys up to 64 code units, and values up to 256 code units. Extra segments are omitted or truncated when the complete row reaches its fixed width. `supported` reports whether this Zentui version understands the protocol. Zentui also adds `version: 1` to the mutable capability response; probes that initialize only `supported` and `active`, as above, remain compatible. `active` additionally requires an enabled Working line in an active TUI session where Zentui successfully installed and still claims both required Pi working-row surfaces. Pi's unkeyed, last-writer-wins APIs provide no way to prove that another extension has not overwritten a surface after installation, so publishers should probe at each interaction and retain their normal fallback.

## Git status icons

| Icon | Meaning                            |
| ---- | ---------------------------------- |
| `!`  | Modified                           |
| `?`  | Untracked                          |
| `+`  | Staged                             |
| `✘`  | Deleted                            |
| `»`  | Renamed                            |
| `T`  | Type changed (`icons.typechanged`) |
| `=`  | Conflicted                         |
| `$`  | Stashed                            |
| `↑`  | Ahead                              |
| `↓`  | Behind                             |
| `⇕`  | Diverged                           |

## Icon Auto detection

`icons.mode: "auto"` preserves Auto in memory and on disk while deriving an effective mode for the current process. Exact `ZENTUI_NERD_FONTS=1` or `0` overrides Auto. Otherwise Auto selects Nerd glyphs when `TERM_PROGRAM` is `iTerm.app`, `WezTerm`, or `ghostty` (case-insensitive), or when `KITTY_WINDOW_ID` or `ALACRITTY_SOCKET` is nonempty. Unknown terminals, VS Code, and Windows Terminal default to ASCII-safe glyphs. Explicit `nerd` and `ascii` modes ignore the override and environment signals.

This is conservative terminal-environment detection, not font probing: terminal identity cannot prove that a Nerd Font is installed or configured. Use explicit mode or `ZENTUI_NERD_FONTS` when Auto chooses incorrectly. Custom icon overrides still win over either effective mode.

## Runtime detection

Runtime/language modules use Starship Nerd Font symbols and defaults such as `bold green` for Node.js. Theme mode maps those styles through Pi; Footer terminal mode uses the terminal colorscheme's ANSI colors. In Auto mode, runtime, OS, package, rail, and gauge symbols all use the same derived effective icon mode.

| Runtime/language | Detection examples                                           |
| ---------------- | ------------------------------------------------------------ |
| Buf              | `buf.yaml`, `buf.gen.yaml`, `buf.work.yaml`                  |
| Bun              | `bun.lock`, `bun.lockb`                                      |
| C                | `.c`, `.h` files                                             |
| C++              | `.cpp`, `.cc`, `.cxx`, `.hpp` files                          |
| CMake            | `CMakeLists.txt`, `CMakeCache.txt`                           |
| COBOL            | `.cbl`, `.cob` files                                         |
| Conda            | `CONDA_DEFAULT_ENV` environment                              |
| Crystal          | `.cr` files, `shard.yml`                                     |
| Dart             | `.dart` files, `pubspec.yaml`, `.dart_tool/`                 |
| Deno             | `deno.json`, `deno.jsonc`, `deno.lock`                       |
| .NET             | `.csproj`, `.fsproj`, `global.json`, `Directory.Build.*`     |
| Elixir           | `mix.exs`                                                    |
| Elm              | `.elm` files, `elm.json`, `elm-stuff/`                       |
| Erlang           | `rebar.config`, `erlang.mk`                                  |
| Fennel           | `.fnl` files                                                 |
| Fortran          | `.f`, `.f90`, `.f95`, `.f03`, `.f08`, `.f18`, `fpm.toml`     |
| Gleam            | `.gleam` files, `gleam.toml`                                 |
| Go               | `go.mod`                                                     |
| Gradle           | `build.gradle`, `build.gradle.kts`, `gradle/`                |
| Guix shell       | `GUIX_ENVIRONMENT` environment                               |
| Haskell          | `.hs`, `.cabal`, `stack.yaml`, `cabal.project`               |
| Haxe             | `.hx`, `.hxml`, `haxelib.json`, `.haxerc`                    |
| Helm             | `helmfile.yaml`, `Chart.yaml`                                |
| Java             | `.java-version`                                              |
| Julia            | `.jl` files, `Project.toml`, `Manifest.toml`                 |
| Kotlin           | `.kt`, `.kts` files                                          |
| Lua              | `.lua` files, `stylua.toml`, `.luarc.json`, `lua/` directory |
| Maven            | `pom.xml`                                                    |
| Meson            | `MESON_DEVENV=1` and `MESON_PROJECT_NAME`                    |
| Mojo             | `.mojo` files                                                |
| Nim              | `.nim`, `.nims`, `.nimble`, `nim.cfg`                        |
| Nix shell        | `IN_NIX_SHELL=pure` or `IN_NIX_SHELL=impure`                 |
| Node.js          | `package.json`, `.nvmrc`, `.node-version`                    |
| OCaml            | `.opam`, `.ml`, `.mli`, `dune`, `_opam/`, `esy.lock/`        |
| Odin             | `.odin` files                                                |
| OPA/Rego         | `.rego` files                                                |
| Perl             | `.pl`, `.pm`, `Makefile.PL`, `cpanfile`, `META.*`            |
| PHP              | `composer.json`                                              |
| Pixi             | `pixi.toml`, `pixi.lock`, `PIXI_ENVIRONMENT_NAME`            |
| Pulumi           | `Pulumi.yaml`, `Pulumi.yml`                                  |
| PureScript       | `.purs` files, `spago.dhall`, `spago.yaml`, `spago.lock`     |
| Python           | `pyproject.toml`, `requirements.txt`, `setup.py`, `Pipfile`  |
| R                | `.R`, `.Rmd`, `.Rproj`, `DESCRIPTION`, `.Rproj.user/`        |
| Raku             | `.raku`, `.rakumod`, `.p6`, `.pm6`, `META6.json`             |
| Red              | `.red`, `.reds` files                                        |
| Ruby             | `Gemfile`, `.ruby-version`                                   |
| Rust             | `Cargo.toml`                                                 |
| Scala            | `.scala`, `.sbt`, `build.sbt`, `.metals/`                    |
| Solidity         | `.sol` files                                                 |
| Spack            | `SPACK_ENV` environment                                      |
| Swift            | `.swift` files, `Package.swift`                              |
| Terraform        | `.tf`, `.tfplan`, `.tfstate`, `.terraform/`                  |
| Typst            | `.typ` files, `template.typ`                                 |
| Vagrant          | `Vagrantfile`                                                |
| V                | `.v` files, `v.mod`, `vpkg.json`                             |
| Xmake            | `xmake.lua`                                                  |
| Zig              | `.zig` files, `build.zig`                                    |

## Pi fullscreen mode

Pi has a native fullscreen TUI with sticky Editor and Footer plus an independently scrollable transcript:

```json
{
	"tuiMode": "fullscreen"
}
```

Save this in Pi's `~/.pi/agent/settings.json`, select fullscreen in Pi's `/settings`, or use `--tui-mode fullscreen`. Zentui does not enable it automatically. Pi owns layout and scrolling while Zentui supplies configured components. Zentui requires Pi 1.10.0 or newer.

## Pi editor-extension compatibility

Zentui wraps the editor factory that is active when its `session_start` handler runs. This allows
modal editors such as [`pi-vim`](https://github.com/lajarre/pi-vim) to keep their input behavior
while Zentui renders any of its Editor styles. Load `pi-vim` before `pi-zentui`; `pi-vim` does not
wrap an existing editor factory, so the reverse order replaces Zentui's Editor.

Every style except Minimalist shows the recognized mode. Pending
commands (`2d_`, `:w_`) are not repeated. Labels sharing a scroll indicator or the slash-command
menu keep the Zentui style and viewport counts. Unknown or malformed predecessor frames fail open
and remain untouched rather than being parsed as native editor chrome.

Minimalist removes the native label without adding a mode of its own. pi-vim emits
`pi-vim:mode-change` on `pi.events`, so a small user extension can publish the mode as a
[custom value](#minimalist-metadata-templates-and-custom-values):

```typescript
// ~/.pi/agent/extensions/vim-mode-for-zentui.ts
const KEY = "pi-vim:mode";
const LABELS: Record<string, string> = {
	insert: "INSERT",
	normal: "NORMAL",
	visual: "VISUAL",
	"visual-line": "V-LINE",
};

export default function (pi: any) {
	let mode = "insert"; // pi-vim starts in Insert and emits no event for it
	let retry: ReturnType<typeof setTimeout> | undefined;
	const publish = (attempt = 0) => {
		clearTimeout(retry);
		const probe = { supported: false, active: false, key: KEY };
		pi.events.emit("zentui:variable-capability", probe);
		if (probe.active) pi.events.emit("zentui:variable", { key: KEY, text: LABELS[mode] ?? mode });
		// Startup probes can precede the first safe editor render.
		else if (attempt < 20) retry = setTimeout(() => publish(attempt + 1), 250);
	};
	pi.events.on("pi-vim:mode-change", (event: { mode: string }) => {
		mode = event.mode;
		publish();
	});
	pi.on("session_start", () => publish());
	pi.on("session_shutdown", () => {
		clearTimeout(retry);
		pi.events.emit("zentui:variable", { key: KEY, text: undefined });
	});
}
```

Then alias and place it, for example
`"variables": { "vi_mode": "pi-vim:mode" }` with `"bottomRight": "$cwd$join_sep($vi_mode)"`.
`vim_mode` is a reserved OMP host variable, so pick another alias name. pi-vim reports EX command
entry as Normal, so this value never shows `EX`.

## Oh My Pi compatibility

OMP 19.2+ loads `omp.ts`, which registers one composer shape named **Zentui** through OMP's public `registerComposerShape()` API and selects it with `ctx.ui.composer.setShape()` while `components.editor.enabled` is true. The shape paints any configured Editor style with the same frame renderers Pi uses. OMP owns the input rows, cursor, autocomplete and selection.

The Footer is separate from the Editor. OMP ignores `ctx.ui.setFooter()`, so `starship` draws the shared footer in a keyed `ctx.ui.setWidget()` widget below the composer. OMP attaches its own status line to the composer, which gives these combinations:

| Footer     | Zentui Editor enabled                    | Zentui Editor disabled                           |
| ---------- | ---------------------------------------- | ------------------------------------------------ |
| `starship` | Zentui footer replaces OMP's status line | Zentui footer, below OMP's composer and its line |
| `native`   | OMP's status line, drawn under the frame | OMP unchanged                                    |
| `hidden`   | Neither                                  | OMP unchanged; it offers no way to hide its line |

When `composer.shape` in OMP's own settings is `claude`, `pi`, `borderless`, `rule`, `field` or `rail`, OMP also keeps its status bar under the composer in every row of this table. OMP always draws extension statuses itself.

`npm run omp:dev` launches with only this extension; `npm run omp:install-local` links the checkout with `omp plugin link`. The OMP entry does not import pi-tui; width helpers come from `@oh-my-pi/pi-tui` through `extensions/zentui/text-width-omp.ts`, and Pi registers its own through `text-width-pi.ts`.

`/zentui` in OMP supports `editor enable|disable|toggle`, `footer native|starship|hidden` and `preset <id>`. The interactive settings panel is Pi-only; edit `zentui.json` for other options, such as `liveMarkdown`, and restart OMP.

| Surface          | OMP behavior                                                                                                                                                                                                                                                                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editor           | All styles. Adaptive borders follow OMP's composer state with the `theme` color source, and Zentui's thinking and shell colors with `terminal`. Polished styles have no blank row above the input, no viewport indicators, and Minimalist loses one content column. Accent Rail and Double rail have no quota row. [Live Markdown](#live-markdown) works. |
| Fast mode        | `$fast_mode` is `fast` for supported priority service and `ultrafast` for supported OpenAI ultrafast service.                                                                                                                                                                                                                                             |
| Editor metadata  | Model, provider, thinking, fast mode, session name, context, tokens, cache hit rate, cost, folder, and Git branch/status/ahead/behind. Custom variables, `$codex_quota`, `$turn_duration`, PR/CI and `$token_rate` are Pi-only.                                                                                                                           |
| Footer           | Starship wide and compact layouts, with their segments, colors and formats. Custom variables, extension statuses, `$codex_quota`, PR/CI, `$token_rate` and `$auto_compaction` are Pi-only and render empty.                                                                                                                                               |
| Other components | User messages, Thinking, Working line, Tool display, and selector borders are not applied on OMP; their saved values are left untouched.                                                                                                                                                                                                                  |

## Compatibility and migration

Canonical `components` paths are the primary JSON interface. Ordinary component saves snapshot and normalize **only the edited owner**: that owner's current legacy-derived selections, sources, and style options become explicit, while unrelated raw JSON values and future styles remain untouched and legacy-derived. Unknown fields do not affect runtime behavior. Color overrides stay sparse and unrelated raw color values are never normalized on save.

Run **`/zentui migrate`** or **Appearance → Migrate component selections** for a separate, explicitly confirmed all-owner snapshot. The confirmation explains that component selections, color sources, and style options are frozen against future shared/root legacy selection edits, while shared raw color inheritance remains active. Migration reads the latest disk file after confirmation, preserves unknown fields, aliases and templates, writes atomically (including through a valid symlink), and is idempotent. It never copies generated color defaults or resolved ANSI into owner overrides. Cancellation, unavailable UI, stale session dialogs, corrupt/unreadable config, and failed atomic writes do not change the config. There is **no automatic startup or first-edit migration** and no version marker.

Snapshot saves remove the edited owners' obsolete nested copy-friendly/Footer-enabled flags after capturing their effective choices. Deliberately reintroducing an owner-local legacy alias is still an edit to that owner: for example, `components.userMessages.styles.framed.copyFriendly` retains its documented alias behavior with `style: "framed"`. This is distinct from shared/root legacy recoupling, which canonical snapshots prevent.

Legacy coupled saver APIs remain explicit multi-owner compatibility transactions; ordinary settings controls never use them. Presets remain sparse, selection-only combinations rather than migrations.

- Flat released inputs such as `editorStyle`, `features`, `footerFormat`, and `compactFooterFormat` remain accepted for migration.
- `components.footer.enabled` and `features.statusLine` migrate to Starship or Native when no valid Footer style exists; Hidden projects `features.statusLine: false`.
- `polished` and `polished-copy-friendly` are read-only aliases for `opencode` and `opencode-copy-friendly`.
- Legacy `features.copyFriendly` and old nested Editor/message `copyFriendly` fields are read-only migration inputs. Message copy-friendly `true` selects `framed-copy-friendly` rather than disabling rendering.
- Explicit Editor or User-message style saves remove only the corresponding obsolete nested flag. Raw released feature keys, unknown fields, and unknown style data remain preserved on disk.
- Explicit unsupported future style IDs are preserved on disk but fail open at runtime: Editor, User-message, and selector-border customization stay disabled, while Footer uses Native.
- Missing, empty, or malformed style values continue default and legacy migration behavior.

The flat properties returned by `mergeConfig`, `loadConfig`, and save helpers are deprecated compatibility output as of v0.20.2. They remain available throughout the 0.x release line; any removal requires a documented breaking release. This output deprecation is separate from accepted legacy flat JSON input.
