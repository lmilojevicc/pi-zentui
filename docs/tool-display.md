# Tool display

[Configuration](./configuration.md) · [Attribution](./tool-display-attribution.md)

Tool display draws tool calls and their output. It is **off by default**; turn it on in
`/zentui tool-display` or in `zentui.json`:

```json
{
	"components": {
		"toolDisplay": { "enabled": true, "style": "cards" }
	}
}
```

It changes only how calls look. How tools run, their arguments, and what the model sees
stay the same, and no other Zentui component is touched. It needs no other package, and
never reads or writes pi-tool-display's configuration.

It uses Pi's public `registerToolRenderer(resolver)` API, which every supported Pi version
has. On OMP it is not available, and saved settings stay as they are.

## Presets

| Preset | Commands and edits                                                             | Reads and searches                                                   | MCP and other tools                                                            | Codemode                               |
| ------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------- |
| Cards  | a slim card with the result in its top edge                                    | one edge with a start and an end, which opens into a card            | a slim card with the first rows of the result, or one edge when there are none | a slim card with the script and calls  |
| Blocks | commands on a filled block with a bar at the left; edits as a row and its diff | one row behind a quiet `┃`, which opens into a filled block          | the same as reads                                                              | one row, its calls below it, and diffs |
| Tidy   | one row; edits, failures and opened calls sit between two rules                | one row, opened between two rules, with a thin line above the output | the same as reads                                                              | the same as Blocks                     |

```text
╶─ ✓ read src/session.ts:1-40 ───────────────────────── 40 lines ─╴    Cards
┃ Read src/session.ts:1-40 · 40 lines                                  Blocks
 ✓ read src/session.ts:1-40  40 lines                                  Tidy
```

A command and its output always start in the same column, and file names are underlined.
Edits and writes show the same diff in every look, with all the diff settings below. In
Cards and Blocks a closed command shows its newest output, at most `bashCollapsedLines`
rows. A failed command shows its last rows in every look, because that is where the error
is. Your key for expanding tools (Ctrl+O unless you changed it) opens a call.

Choosing a preset changes only the look. Everything else on this page keeps its value.

### Coming from 0.36

The Opencode, Balanced and Verbose presets, which filled Pi's own boxes, are gone. Saved
setups move over by themselves:

| Saved `style`         | Now                                                                        |
| --------------------- | -------------------------------------------------------------------------- |
| `opencode`, or none   | Blocks                                                                     |
| `balanced`, `verbose` | Cards                                                                      |
| `native`              | off, as before; turning Tool display on in `/zentui` starts it with Blocks |

- Bash, MCP tools, codemode, and tools without a look of their own are now drawn too. Pick
  **Leave to Pi** for a kind to keep Pi's drawing.
- These settings no longer do anything and can be deleted: `readOutputMode`,
  `searchOutputMode`, `mcpOutputMode`, `bashOutputMode`, `builtinRendererOverrides`,
  `showTruncationHints`, and `kind` and `outputMode` inside `customToolOverrides`.
- Every other setting works as before.

### A look for each kind

`looks` changes one kind of tool and leaves the rest to the preset. The menu then shows
the preset as **Custom**; choosing a preset clears it.

```json
{
	"components": {
		"toolDisplay": {
			"enabled": true,
			"style": "cards",
			"looks": { "reads": "tidy", "codemode": "block", "mcp": "pi" }
		}
	}
}
```

| Kind       | Tools                                                       |
| ---------- | ----------------------------------------------------------- |
| `commands` | Bash                                                        |
| `edits`    | edit, write                                                 |
| `reads`    | read, grep, find, ls                                        |
| `mcp`      | MCP tools                                                   |
| `codemode` | codemode scripts and the calls they make                    |
| `other`    | tools with no look of their own, including ones now removed |

The looks are `card`, `block`, `tidy` and `pi`; codemode accepts `card`, `block` and `pi`.
`pi` (**Leave to Pi**) draws nothing, so the call looks as it would without Zentui.

Codemode does not keep the diffs of the edits its scripts make, so Zentui saves them in the
session as a custom entry (`zentui:script-diffs`) that the model does not see.

### Status icons

`statusIcons` sets the marks for finished, failed and running calls in these
looks. Presets never change it. Blocks shows them on failed rows and codemode; its
other rows start with the bar.

| `statusIcons`   | In the menu   | Finished, failed, running              |
| --------------- | ------------- | -------------------------------------- |
| `material`      | Material bold | bold check, thick cross, dot (default) |
| `omp`           | OMP           | check, cross, spinner                  |
| `codecompanion` | CodeCompanion | thin circles, spinner                  |
| `gh-dash`       | gh-dash       | filled circles, empty circle           |
| `kimi`          | Kimi Code     | `•` in green, red and the accent color |
| `qwen`          | Qwen Code     | `✓`, bold `x`, `>`                     |

The first four need a Nerd Font. Without one, when the icon mode resolves to
ASCII, they show `✓`, `×` and `•`. Kimi Code and Qwen Code are plain text and stay
the same.

`runningIcon` chooses what running calls show: `icon` (default) is the icon from
the set, `braille` a moving `⠋`. The animation works with every set and needs no
Nerd Font. Cards shows it next to "running", or in front of reads and searches, Blocks in place of the bar or next to
"running" for commands, and Tidy in front of the call.

## Preview, diff, and Bash settings

| Field                     | Default  | Accepted values                                        |
| ------------------------- | -------- | ------------------------------------------------------ |
| `previewLines`            | 8        | 1–80 closed output rows of MCP and other tools (Cards) |
| `bashCollapsedLines`      | 10       | 0–80 closed output rows of commands and scripts        |
| `bashCommandPreviewLines` | 0        | 0–80 closed command rows; 0 shows the full command     |
| `bashSyntax`              | semantic | semantic, pi                                           |
| `statusIcons`             | material | see [Status icons](#status-icons)                      |
| `runningIcon`             | icon     | icon, braille                                          |
| `expandedPreviewMaxLines` | 4000     | 0–20000; 0 uses the safety cap                         |
| `diffViewMode`            | auto     | auto, split, unified                                   |
| `diffIndicatorMode`       | bars     | bars, classic, none                                    |
| `diffSplitMinWidth`       | 120      | 70–240 columns                                         |
| `diffCollapsedLines`      | 24       | 4–240 visual rows                                      |
| `diffWordWrap`            | true     | boolean                                                |

The menu lists only rows that do something in the current setup. `diffIndicatorMode`,
`diffSplitMinWidth`, `diffWordWrap`, `expandedPreviewMaxLines` and `registerToolOverrides`
are for the file, and appear in the menu only while they differ from their default. Counts
set in the file are shown exactly. Numbers are rounded down and kept within their limits;
invalid values use the default.

Auto diffs are split side by side above the threshold. Narrow panes fall back to unified,
compact, or summary diffs even with split selected. Diffs wrap or clip long lines and say
when they leave something out. Their colors come from the current Pi theme.

When the Pi theme's added and removed colors are terminal colors (ANSI 0-15), diff backgrounds
are mixed from the colors your terminal reports, so they follow its theme, dark or light. Zentui
asks at session start and when you send a message. Themes with RGB colors, and terminals that do not
answer, keep the standard backgrounds.

Live write/edit preimages are bounded, workspace-scoped best-effort previews.
Symlinks, external, binary, special, unreadable, or oversized files are rejected.
While arguments stream or a preimage is unavailable, the running call shows
bounded `proposed write` content or `proposed edit` snippets from the arguments
alone. The `file not compared` label means it is not a diff against the file on
disk. Once a safe live preimage is available, the projected diff takes over; if
the edit does not fit that file, the warning replaces the label above the snippets.
Closed, the preview uses at most `diffCollapsedLines` visual rows.
Historical rendering never reads files to reconstruct an old preimage. For
completed writes without a preimage, `↳ written` precedes an addition-only content
grid (line numbers and configured addition indicators), sourced solely from call
arguments. This is not an old/new diff and never reads files. Real preimages keep the true `created`/`overwritten`
diff. Missing content and oversized inputs retain honest unavailable/omission notices. Preview caches are bounded and cleared across session,
tree, reload, shutdown, and release boundaries. These previews are not a security
sandbox against concurrent filesystem mutation.

Text input is capped at 1 MiB, diff parsing at 8000 lines, generated diffs at
4000 lines per side with bounded comparison work, and expanded text at 20000
logical lines. Before syntax highlighting or wrapping, each diff line is bounded
to 16384 characters and the remaining visual-row budget. Diff layout materializes
at most 8000 visual rows; normal previews also bound wrapping work before creating
rows. Limits are reported instead of silently implying full output. New and previous write sources and each line are bounded before splitting, highlighting
or detailed diff construction; capped write sources produce an honest omission
notice. Edit input-cap warnings are outside the parsed/collapsed body so they
survive source/render boundaries and unlimited expansion. Ordinary terminal
LF/blank meta rows retain upstream presentation. Omitted-row counts are lower
bounds when unrendered lines could wrap.

## Bash command syntax

`bashSyntax` chooses how commands are colored. `semantic` (the default) paints commands,
builtins, keywords, strings, numbers, options, paths and globs, variables, operators,
redirections and comments, each in a color from the current theme. `pi` (**Host** in the
menu) uses Pi's own Bash highlighter. Presets never change this choice.

Only colors change, never the text. The command is read as text: nothing is looked up,
expanded or run. A row over 1,024 characters with more than 256 parts keeps only its most
important colors, and stops coloring after 96 color changes.

On a color-poor theme, a role's candidate color that is already owned by the base
text or a higher-priority role is skipped. Variant A declares no merge groups:
redirect and quiet may borrow the resolved structural color, and otherwise a role
stays unpainted (terminal default) rather than silently repeating another color.
`variable` falls through to `syntaxVariable`/`mdLink`/`syntaxString`/`error` so
builtin light themes keep strings and variables readable (the builtin light theme
resolves no role to terminal default), and here-doc bodies use the literal color
while their terminators stay quiet.

Here-doc bodies and terminators render as one token per line, with quote-aware
delimiters, `$var` delimiters, `<<-` tab stripping, and CRLF-tolerant
terminators; they are never tokenized as commands. `[[ … ]]` comparisons,
`case` patterns, `for ((…))` headers, array literals and wrapper chains
(`sudo … env`, `time nice`, `timeout … xargs`) keep their real command word
armed so the verb color is accurate.

## Which tools are drawn

- **Pi's own tools**, Bash, MCP and codemode included.
- **Tools without a look of their own**, also ones that are no longer installed.
- A tool that brings its own look keeps it, unless you list it by name.

`registerToolOverrides` leaves a builtin tool alone when its entry is `false`: `read`,
`write`, `edit`, `bash`, `grep`, `find` or `ls`.

`customToolOverrides` lists tools from other extensions by exact name. `false` leaves a
tool alone; `overrideExistingRenderers: true` replaces the look the tool brings:

```json
{
	"components": {
		"toolDisplay": {
			"customToolOverrides": {
				"fetch_content": { "enabled": true, "overrideExistingRenderers": true },
				"my_lookup": false
			}
		}
	}
}
```

At most 100 names of up to 200 characters are accepted; builtin names are ignored here.

### Extensions that replace a builtin tool

A builtin tool that another extension replaced is left to that extension. If the
replacement takes the same arguments and gives the same results (for example a `bash` that
keeps long commands running in the background), `compatibleToolSources` draws it like the
builtin:

```json
{
	"components": {
		"toolDisplay": {
			"compatibleToolSources": { "bash": ["bash-improved"] }
		}
	}
}
```

An entry matches the tool's source path exactly, or is one whole part of it
(`bash-improved` matches `~/.pi/agent/extensions/bash-improved/index.ts`; `bash` and
`extensions/bash-improved` do not). Only list extensions whose arguments and results really
match the builtin's. The setting is JSON-only, takes at most 20 entries per tool, and
ignores `builtin:` paths.

If two extensions draw the same tool, the one Pi loaded first wins. A session started with
`npm run pi:dev -- --keep-extensions` also loads an installed `pi-zentui`, so two copies
compete; use `npm run pi:install-local` to check changes instead.

## Saving and reloading

The menu saves only the Tool display settings, and keeps fields it does not know. A
`zentui.json` that cannot be read is never overwritten.

Calls already on screen change at once when you switch between looks. Switching Tool
display or a kind on or off applies to new calls; `/reload` brings the older ones along.
