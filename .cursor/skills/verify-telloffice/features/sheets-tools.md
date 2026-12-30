# Sheet tools

A person adds a second sheet, hides a row with a filter, adds a conditional rule, and inserts a titled chart. Those results remain after a reload.

Recipe: sheets-tools
Covers: apps/web/src/sheet/SheetView.tsx, apps/web/src/sheet/Charts.tsx, apps/web/src/sheet/Panels.tsx, packages/format-sheet/src/charts.ts, packages/format-sheet/src/extras.ts

## Sub-features

- `sheets-extra` adds Sheet 2.
- `sheets-filter` hides the Cake row.
- `sheets-rule` adds Greater than 5 on the Cost column.
- `sheets-chart` inserts a column chart titled Verify sales.

## How to get to it (user POV)

- Use **Add a sheet**, **Create a filter**, **Conditional formatting** and **Insert a chart of the selected cells**.

## Driving it with Playwright

Preconditions: a blank sheet is open.

- **Table.** Enter Item/Cost with Tea 4 and Cake 9.
- **Sheet.** Add a sheet. The tab Sheet 2 appears. Return to Sheet 1.
- **Filter.** Create a filter and hide Cake. Tea stays on the grid. Cake is gone.
- **Rule.** Add a Greater than 5 rule. The panel shows `Greater than 5`.
- **Chart.** Insert a chart of A1:B3 and set the title `Verify sales`. The chart image is named `Column chart: Verify sales`.
- **Reload.** Sheet 2, the chart title, Tea, the hidden Cake row and the rule remain.

## Gotchas

- Create the filter with the caret in the table. A filter needs a header row and rows under it.
- Cake must disappear from the grid. A filter button alone is not a pass.
