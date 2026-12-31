# Doc page break

A person inserts a page break from Insert > Page break. The agent inserts and removes the same stored break. The marker is visible, print starts a new page after it, and Word export and import keep the break.

Recipe: docs-break
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx, apps/web/src/doc/doc.css, packages/format-doc/src/model.ts, packages/format-doc/src/docx.ts, packages/format-doc/src/text.ts

## Sub-features

- `docs-break-hand` inserts a break from Insert > Page break and shows the marker.
- `docs-break-key` inserts a break with Ctrl+Enter.
- `docs-break-agent` inserts and removes a break through `insert_blocks` and `delete_blocks`.
- `docs-break-print` checks Letter and A4, portrait and landscape, from `page.pdf()` text.
- `docs-break-word` checks Word export and import with exact block types.
- `docs-break-html` checks that the HTML download prints a new page at the break.
- `docs-break-live` shows the marker in a second editor.
- `docs-break-undo` undoes the hand insert in one step.
- `docs-break-reload` keeps the break after reload.

## How to get to it (user POV)

- Choose **Insert** > **Page break**, or press Ctrl+Enter.
- Ask the agent, or a program, to insert a `page_break` block.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Hand.** Type `BEFORE PAGE`, insert a page break, type `AFTER PAGE`. The editor shows the visible label `Page break` with a non-zero box.
- **Print.** For Letter portrait, Letter landscape, A4 portrait and A4 landscape, `page.pdf()` text has `BEFORE PAGE` on page 1 and `AFTER PAGE` on page 2.
- **Agent.** `read_document` shows `page_break`. `delete_blocks` removes it. Insert it again.
- **Word.** The `.docx` contains `w:type="page"`. Opening that file restores `page_break` between the two sentences.
- **HTML.** The download contains `data-break="page"`. Printing it puts `AFTER PAGE` on page 2.
- **Live, undo, reload.** A second editor shows the marker. Undo removes the Ctrl+Enter insert. Reload keeps the remaining break.

## Gotchas

- Leave 600 ms between the typed sentences and the tested Undo.
- A no-break download of `Line one` and `Line two` is exactly `Line one\n\nLine two`.
- Ctrl+Enter inside a list stores a top-level `page_break` after the list.
