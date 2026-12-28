# Tool display reference and attribution

Edits and writes in Tool display are drawn with code adapted from
[pi-tool-display 0.5.0](https://github.com/MasuRii/pi-tool-display/tree/91cef7580078371f8dc49a8607222807ad6a424d).
The code is part of Zentui; it does not import upstream and never reads or writes its
configuration. The looks around the diffs (Cards, Blocks and Tidy) are Zentui's own.

## Adapted files

- `diff-renderer.ts`: split, unified, compact and summary diffs, headers, gutters,
  statistics, row and word backgrounds, syntax colors, anchors, frames and hints.
- `ansi-utils.ts`, `diff-presentation.ts`, `line-width-safety.ts`, `render-utils.ts`:
  presentation helpers.
- `changes.ts`, `pending.ts`, `pending-arguments.ts`: what a running or finished change
  shows. Files are read only for a running call, and only with the limits in
  [Tool display](./tool-display.md#preview-diff-and-bash-settings).

## Approved differences

- **Whole characters.** Upstream can put the background of a changed word inside a
  character made of several code points, such as an emoji. Zentui moves it to the
  character's edge.
- **Writes without the old file.** A finished write whose old content was never read says
  `↳ written` above the new lines. Upstream says `↳ created`, even for a file that existed.
- **Running calls** show the arguments as they arrive, under `↳ proposed write (file not
  compared)`, until the file was read.

## How this is checked

`test/tool-display-diff-parity.test.ts` draws 14,058 edits and writes in Pi's own tool row
and compares every row, colors included, with rows recorded from unchanged upstream source
at the commit above: three themes, seven widths, open and closed, and every diff setting.

The recording was made with `test/generate-tool-display-parity.mjs`, which was removed
together with the presets that drew the rest of upstream's cards. It is in the repository
at tag `v0.36.0`, with the full fixture, the hashes of the upstream files, and the patch for
the first difference above. `test/fixtures/tool-display-diff-parity.json.gz` keeps the
edits and writes of that fixture, and the hashes.

## Upstream MIT notice

MIT License

Copyright (c) 2026 MasuRii

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Oracle generation verifies every pinned upstream source hash against the checked-in
manifest before importing reference code. Registered raw MCP server/tool labels
and public namespaces are independent fixture metadata, not derived by the
candidate split rule. Row/slot components retain parsed/highlighted work across
unchanged paints and width changes; meaningful config/theme/result/preimage changes
rebuild them. Source bounds helpers are in the leaf bounds module; algorithm
assertions exercise the production engine, with only a thin test fixture adapter.

Cached result keys compare content length, content/details identities, the first256
text/image block values, and known consumed details fields, without cloning payloads.
String equality work is bounded to the1MiB presentation prefix; changes beyond that
prefix cannot change the capped preview. For inventories over256blocks, every public
result callback refreshes the inner component to pick up uninspected tail mutations,
including when references remain unchanged. Between callbacks, unchanged paints and
width changes retain it; bounded value, config/theme, expansion and preimage changes
still invalidate on paint. Ordinary inventories retain value-aware detection of
same-length in-place text mutations without requiring a callback. Bash timers always
update the current slot target so expansion/config/theme rebuilds preserve
frame/elapsed state instead of updating a detached component.
