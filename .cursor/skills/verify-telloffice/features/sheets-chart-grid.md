# Sheet charts follow the grid

A person inserts a chart, resizes a row above it and a column to its left, and the chart moves with its anchor cell. A resize after the chart leaves it in place.

Recipe: sheets-chart-grid
Covers: apps/web/src/sheet/Charts.tsx, apps/web/src/sheet/Grid.tsx, apps/web/src/sheet/SheetView.tsx, apps/web/src/sheet/parts.ts, packages/format-sheet/src/charts.ts, packages/format-sheet/src/book.ts

## Sub-features

- `sheets-chart-grid-row` moves the chart down when a row above it is made taller.
- `sheets-chart-grid-col` moves the chart right when a column to its left is made wider.
- `sheets-chart-grid-after` leaves the chart still when a column to its right is resized.
- `sheets-chart-grid-undo` puts the chart back when the column resize is undone.
- `sheets-chart-grid-reload` keeps the chart on the same anchor cell after reload.

## How to get to it (user POV)

- Insert a chart, drag it down the sheet, then drag a row header edge and a column header edge.

## Driving it with Playwright

Preconditions: a blank sheet is open.

- **Place.** Enter Item/Cost with Tea 4 and Cake 9. Insert a chart of A1:B3 titled `Grid sales`. Drag the chart down by 120 pixels. The chart top is below row 1.
- **Row.** Drag the edge of row 1 down by 24 pixels. During the drag and after it, the chart top has moved by 24 pixels and keeps the same offset on its anchor row. The chart size stays 480 by 300.
- **Column.** Drag the edge of column A right by 40 pixels. During the drag and after it, the chart left has moved by 40 pixels and keeps the same offset on its anchor column.
- **Two columns.** Drag the edge of column B right by 40 pixels. The chart left has moved by another 40 pixels and keeps the same offset on its anchor column.
- **Undo.** Undo the last column resize. The chart box returns to its place before that resize.
- **After.** Drag the edge of column I, which sits right of the chart. The chart box stays where it was.
- **Filter.** Hide Cake. The chart moves up by 24 pixels.
- **Print.** The print layout keeps the chart on its anchor with the same width.
- **Reload.** After reload the chart box is unchanged.

## Gotchas

- Drag the chart after the editor is closed, or the drag starts on the editor.
- Wait for Saved after each resize. Pause between the row resize, the column resize and Undo so each is its own step.
- Measure `.sh-ch-box` and the column and row headers. A chart that only stays visible is not a pass.
