# Sheets

A person enters numbers and a formula. The grid shows the calculated result 30, and 30 is still on the grid after a reload.

Recipe: sheets
Covers: apps/web/src/sheet/SheetView.tsx, apps/web/src/sheet/Grid.tsx, apps/web/src/sheet/Cells.tsx, packages/format-sheet/src/formula.ts, apps/server/src/content.ts

## Sub-features

- `sheets-enter` writes values into cells.
- `sheets-formula` calculates `=SUM(A1:A2)`.
- `sheets-persist` keeps the result 30 on the grid after reload.

## How to get to it (user POV)

- On Home, choose **Sheet** under Start blank.
- Select a cell, type a value or a formula, and press Enter.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** Start a blank sheet. The grid named Sheet cells appears.
- **Enter.** Put `10` in A1, `20` in A2, and `=SUM(A1:A2)` in A3. After each edit, wait until Saving appears and then Saved.
- **Result.** The grid shows `30`.
- **Reload.** Reload the page. The grid still shows `30`.

## Gotchas

- Use the name box to jump to a cell, then the formula bar to type.
- The formula bar of A3 shows the formula, not 30. Assert 30 on the grid.
- Charts, filters, rules and extra sheets are in `sheets-tools`. Currency, merge, freeze and sort are in `sheets-format`.
