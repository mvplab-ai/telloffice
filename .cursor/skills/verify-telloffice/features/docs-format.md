# Doc formatting

A person makes a heading bold, undoes and redoes that mark, sets italic and Lora, inserts a table, adds a row and a picture, and those formats are still there after a reload.

Recipe: docs-format
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx, apps/web/src/ui.tsx, packages/format-doc/src/tools.ts

## Sub-features

- `docs-bold` makes selected text bold.
- `docs-undo` undoes and redoes the bold mark.
- `docs-heading` sets the Heading style.
- `docs-font` sets Lora.
- `docs-italic` makes Font sample italic.
- `docs-table` inserts a table, types in a cell and inserts a row below.
- `docs-picture` inserts a PNG.

## How to get to it (user POV)

- Open a doc. Use the formatting toolbar for bold, style, font, table and picture.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Format.** Type `Format sample`. Make it bold and a Heading. Undo removes the bold. Redo restores it. Set the font to Lora and italic. The heading is bold, italic and its font family contains Lora.
- **Table.** Insert a 2 by 2 table and type `North` in the first cell. Insert a row below. The table has 3 rows.
- **Picture.** Insert `dot.png`. The editor shows an image.
- **Reload.** The heading, bold, italic, Lora, `North`, 3 table rows and the image are still there.

## Gotchas

- Select the sentence before Bold. A caret with no selection does not prove the stored mark.
- Assert Lora from the computed font family, not from the picker label alone.
