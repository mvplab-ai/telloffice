# Doc suggesting mode

A person turns on Suggesting mode, types an insertion and marks a deletion, sees the exact rendering, and accepts one suggestion and rejects the other. The accepted text stays unchanged until those decisions.

Recipe: docs-suggest
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/suggest.tsx, apps/web/src/doc/doc.css, packages/format-doc/src/suggest.ts, packages/format-doc/src/nodes.ts, packages/format-doc/src/model.ts

## Sub-features

- `docs-suggest-mode` turns Suggesting mode on from the toolbar and off from Edit.
- `docs-suggest-mark` shows an insertion and a deletion with author and time.
- `docs-suggest-decide` accepts one suggestion and rejects one.
- `docs-suggest-live` shows the marks in a second editor.

## How to get to it (user POV)

- Click **Suggesting mode** in the toolbar, or **Edit** > **Suggesting mode**.

## Driving it with Playwright

- Type `Keep this.` with the mode off. Turn Suggesting mode on. Type ` more`. Delete `Keep`.
- The insertion ` more` is `ins.sg-in`. The deletion `Keep` is `del.sg-out`. Author is `You`. Time is numeric. Markdown is exactly `Keep this.\n`.
- A second editor shows the same marks. Accept the insertion and reject the deletion. The editor text is exactly `Keep this. more`.

## Gotchas

- The accepted Markdown download leaves out pending insertions and keeps pending deletions.
