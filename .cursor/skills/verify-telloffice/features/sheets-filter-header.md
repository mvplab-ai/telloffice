# Sheet filter headers

A person turns on a filter, right-aligns a header, and the filter button stays clear of the header text. The same holds for centred, left and numeric headers, including a narrow column.

Recipe: sheets-filter-header
Covers: apps/web/src/sheet/Cells.tsx, apps/web/src/sheet/sheet.css, apps/web/src/sheet/parts.ts

## Sub-features

- `sheets-filter-header-align` keeps the filter button off right, centre, left and default numeric header text.
- `sheets-filter-header-narrow` keeps that gap on a narrow column.
- `sheets-filter-header-clear` leaves a header with no filter button in the same place.

## How to get to it (user POV)

- Fill a header row, set the alignment, and click **Create a filter**.
- Drag a column narrower. The header text stays clear of the filter button.

## Driving it with Playwright

Preconditions: a blank sheet is open.

- **Headers.** Enter right-aligned, numeric, centred, left and wrapped headers, plus a header outside the table.
- **Filter.** Create a filter on the table. Each table header has a filter button.
- **Boxes.** The bounding box of each header text span ends at or before the left edge of its filter button, including after the columns are narrowed.
- **Clear.** The header outside the table keeps the same left edge after the filter is created.
- **Number.** At the default column width, `123456789` stays visible and is not replaced by `#`.
- **Print.** Print hides the buttons. Printed header text and span boxes match main: `Amount due`, `123456789`, `Centered heading`, `Left heading text` and `Wrap heading text`.
- **Click.** The filter button still opens the column panel.
- **Reload.** The header values remain.

## Gotchas

- Measure the header text span, not the formula bar. The formula bar still holds the full header.
- A narrow column must still show a clickable filter button.
