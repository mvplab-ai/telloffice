# Doc columns

A person sets two or three columns on a stretch from the Format menu, with an optional line between, and can return the stretch to one column. One doc uses one column count. The agent stores the same attributes. The editor, print, HTML and Word show the column boxes. Reload keeps them.

Recipe: docs-columns
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx, apps/web/src/doc/doc.css, packages/format-doc/src/columns.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/docx.ts, packages/format-doc/src/model.ts

## How to get to it (user POV)

- Select the blocks, or click in a block, then choose **Format** > **Two columns**, **Three columns**, or **One column**. Ask the agent to call `set_columns`.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Hand.** Select the stretch. Format > Two columns with a line. The editor keeps ProseMirror blocks as siblings, sets `column-count` 2, gap 48 px, `column-fill` balance, a solid column rule, the first block narrower than the page, and the last block to the right of the first.
- **Edit.** Click the heading, paragraph, list item, checklist item and table cell and type. Stored text of those blocks changes. AFTER stays `AFTER COLS`. Arrow Down from the heading types into the paragraph. Enter at the end of the paragraph inserts a new block that keeps `cols="2"`.
- **Undo.** Undo removes the typed edits and the column layout.
- **Three.** Format > Three columns. `column-count` is 3. Click and type in the heading, paragraph, list, checklist and table. Drag-select from the heading to the list includes both. Backspace at the heading start joins it with `BEFORE COLS` as `BEFORE COLSH3Inside head`. `AFTER COLS` stays.
- **Agent.** `set_columns` with count 2 and line true. `read_columns` and `read_document` name `2 columns, line between`. A second editor shows `data-run-cols="2"`.
- **Print, HTML, Word.** Print media keeps the two-column boxes. The PDF text includes `COLSTART`, `Milk` and `Tea`, and the text starts in two x positions. The HTML download wraps the stretch and shows the same boxes. Word export has `w:num="2"` and `w:val="continuous"`.
- **Reload, paste, clear.** Reload keeps two columns. Pasted HTML with CSS `column-count` and no `data-cols` stays one column. `set_columns` count 1 removes the column layout. Count 4 returns 400.
- **One count.** With two columns already set, Format > Three columns shows a message and leaves the stored count at 2. `set_columns` count 3 returns 400. A mixed Word file stores the first count, keeps every character, and editor, print, HTML and Word agree.

## Gotchas

- Assert computed `column-count`, gap, fill and the first and last stretch block boxes. Blocks stay direct children of the editor. Leave 600 ms between edits and Undo.
