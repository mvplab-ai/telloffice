# Sheets

A person enters numbers and a formula. The sheet shows the calculated result, and the result is still there after a reload.

Recipe: sheets
Covers: apps/web/src/sheet/SheetView.tsx, apps/web/src/sheet/Grid.tsx, packages/format-sheet/src/formula.ts, apps/server/src/content.ts

## Sub-features

- `sheets-enter` writes values into cells.
- `sheets-formula` calculates `=SUM(A1:A2)`.
- `sheets-persist` keeps the result after reload.

## How to get to it (user POV)

- On Home, choose **Sheet** under Start blank.
- Select a cell, type a value or a formula, and press Enter.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** Start a blank sheet. The grid named Sheet cells appears.
- **Enter.** Put `10` in A1, `20` in A2, and `=SUM(A1:A2)` in A3.
- **Result.** `GET /api/tabs/:id/cells?range=A3` returns `30`.
- **Reload.** Reload the page. A3 is still `30`.

## Gotchas

- Use the name box to jump to a cell, then the formula bar to type.
- Assert the calculated value, not only that the grid is visible.
