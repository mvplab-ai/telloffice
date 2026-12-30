# Doc formatting

A person makes a heading bold, sets the font to Lora, inserts a table and a picture, and those formats are still there after a reload.

Recipe: docs-format
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx, apps/web/src/ui.tsx, packages/format-doc/src/tools.ts

## Sub-features

- `docs-bold` makes selected text bold.
- `docs-heading` sets the Heading style.
- `docs-font` sets Lora.
- `docs-table` inserts a table and types in a cell.
- `docs-picture` inserts a PNG.

## How to get to it (user POV)

- Open a doc. Use the formatting toolbar for bold, style, font, table and picture.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Format.** Type `Format sample`. Make it bold and a Heading. Set the font to Lora. The heading is bold and its font family contains Lora.
- **Table.** Insert a 2 by 2 table and type `North` in the first cell.
- **Picture.** Insert `dot.png`. The editor shows an image.
- **Reload.** The heading, bold, Lora, `North` and the image are still there.

## Gotchas

- Select the sentence before Bold. A caret with no selection does not prove the stored mark.
- Assert Lora from the computed font family, not from the picker label alone.
