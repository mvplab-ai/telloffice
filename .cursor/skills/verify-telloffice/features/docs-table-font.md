# Doc table font

A person sets a font on the doc, inserts a table, types in a cell, and the cell uses that font. An agent-inserted table in the same doc uses the same font. Both stay after a reload. A doc with the default font still inserts a default-font table. Choosing Default font on cell text sticks.

Recipe: docs-table-font
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx, packages/format-doc/src/format.ts, packages/format-doc/src/table.ts, packages/format-doc/src/tools.ts

## Sub-features

- `docs-table-font-hand` types in a hand-inserted table and sees the doc font.
- `docs-table-font-agent` sees the same font on a table the agent tools insert.
- `docs-table-font-reload` keeps that font after a reload.
- `docs-table-font-default` keeps the default font when the doc has no font.
- `docs-table-font-reset` keeps Default font on cell text after reload and further typing.

## How to get to it (user POV)

- Open a doc. Set a font. Insert a table. Type in a cell.
- Ask the agent, or a program, to add a table to that doc.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Default.** Start a blank doc. Type `Plain body`. Insert a 2 by 2 table. Type `Plain cell` in the first cell. The cell font family contains Newsreader and does not contain Lora.
- **Hand.** Start a blank doc. Type `Body in Lora`. Set the font to Lora. Insert a 2 by 2 table. Reload while the table is still empty. Type `North` in the first cell and `South` in a body cell. Both cells have a font family that contains Lora.
- **Reload.** Reload the page. `North` and `South` still have a font family that contains Lora.
- **Agent.** Add a table through `POST /api/tabs/:id/parts` with cell text `Agent cell`. The editor shows `Agent cell` in a font family that contains Lora.
- **Reset.** Select `North` and choose **Default font**. The cell font family contains Newsreader and does not contain Lora. Type `er` after `North`. `Norther` still has Newsreader. Reload. `Norther` still has Newsreader. Type `Later` in an empty cell. `Later` has Lora. Clear the font of `Agent cell` through `POST /api/tabs/:id/changes` with tool `format` and `font` `default`. The cell font family contains Newsreader and does not contain Lora. Reload. `Agent cell` still has Newsreader.

## Gotchas

- Assert the computed font family of the cell text, not the font picker label.
- A table inserted after an empty line still takes the font of the nearest text that has words.
