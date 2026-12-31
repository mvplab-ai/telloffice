# Doc checklists

A person makes a checklist from the toolbar, ticks a box, and the agent stores the same ticks. Reload keeps the ticked state. Markdown and HTML downloads show the exact marks.

Recipe: docs-check
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx, apps/web/src/doc/doc.css, packages/format-doc/src/model.ts, packages/format-doc/src/text.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/docx.ts

## Sub-features

- `docs-check-hand`, `docs-check-agent`, `docs-check-reload`, `docs-check-export`, `docs-check-bounds`.

## How to get to it (user POV)

- Click **Checklist**, or type `[ ] ` at the start of a normal paragraph.

## Driving it with Playwright

- **Hand.** Checklist `Buy milk` and `Call Sam`. Tick `Buy milk`.
- **Agent.** Insert and tick checklist items. Reload keeps `true,false,true,true`.
- **Export.** Markdown is the GitHub task list. HTML `data-checked` matches.
- **Bounds.** Heading `[ ] Plan` stays a heading. Numbered `[ ] Second` stays numbered text.
