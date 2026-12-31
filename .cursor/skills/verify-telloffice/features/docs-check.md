# Doc checklists

A person makes a checklist from the toolbar, ticks and unticks a box, and the agent stores the same ticks. Reload keeps the ticked state. Markdown and HTML downloads show the exact marks.

Recipe: docs-check
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx, apps/web/src/doc/doc.css, packages/format-doc/src/model.ts, packages/format-doc/src/text.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/docx.ts

## Sub-features

- `docs-check-hand` makes a checklist from the toolbar and ticks one item.
- `docs-check-agent` creates a checklist and ticks an item through doc tools.
- `docs-check-reload` keeps the ticked state after reload.
- `docs-check-export` writes GitHub task marks in Markdown and checkboxes in HTML.

## How to get to it (user POV)

- Click **Checklist** on the toolbar, or **Format > Checklist**.
- Type `[ ] ` at the start of a paragraph.
- Ask the agent to insert a `checklist` block.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Hand.** Make a checklist with `Buy milk` and `Call Sam`. Tick `Buy milk`. The first box is checked and the second is not.
- **Agent.** Insert `checklist` items `[ ] Pack bag` and `[x] Book train`. `read_document` shows those marks. Replace the block so `Pack bag` is ticked.
- **Reload.** The editor still shows the same checked boxes.
- **Export.** Markdown is exactly the GitHub task list. HTML has a checked box for each ticked item.

## Gotchas

- A checklist is stored as a bullet list with `check="list"`. Ordinary bullets stay bullets.
- Leave 600 ms between setup typing and Undo.
