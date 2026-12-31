# Slides table from a sheet

A person links a table on a slide to a range of a sheet tab in the same file. The table shows the sheet values, including currency, and follows a change from a second editor. Present mode, the PDF download and the PNG download show the same values.

Recipe: slides-sheet
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Slide.tsx, packages/format-slides/src/deck.ts, packages/format-slides/src/tools.ts, packages/format-slides/src/outline.ts, packages/format-slides/src/types.ts, apps/server/src/server.ts

## Sub-features

- `slides-sheet-insert` inserts a table from Budget A1:B2 that shows `Tea` and `$4.00`.
- `slides-sheet-live` shows `Cake` and `$9.00` after a second editor changes the sheet.
- `slides-sheet-range` changes the range to A1:A2, then back to A1:B2.
- `slides-sheet-export` finds `Cake` and `$9.00` in Present, the PDF and the PNG.
- `slides-sheet-unlink` keeps `Cake` after the sheet changes to `Pie`.
- `slides-sheet-cap` shows the cap notice. `slides-sheet-scope` refuses a file-scoped key.

## How to get to it (user POV)

- Add a sheet tab, fill the cells, then **Insert > Table from a sheet**.
- Change the sheet. The slide updates.
- Select the table and choose **Keep this table without the sheet** to unlink.

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Sheet.** Add a Sheet tab. Write Item, Cost, Tea and 4. Format the cost as currency. Rename the tab to Budget.
- **Link.** On the title slide, insert a table from Budget A1:B2. The slide shows `Item`, `Cost`, `Tea` and `$4.00`.
- **Live.** A second page changes Tea to Cake and 4 to 9. The first page shows `Cake` and `$9.00`, and does not show `Tea` or `$4.00`.
- **Range.** Change the link to A1:A2. `$9.00` leaves the table. Change it back to A1:B2. `$9.00` returns.
- **Present and download.** Present shows those cells. The PDF text layer holds `(Cake)` and `($9.00)`. The PNG matches the editor within 5% of pixels.
- **Reload.** Cake and $9.00 remain.
- **Unlink.** Keep the table without the sheet. Change the sheet to Pie. The slide still shows Cake.
- **Cap.** Link D1:D14. The notice `A table shows 12 rows and 8 columns at most.` is visible.
- **Scope.** A write key for this file gets 403 on the other sheet, cannot add that link, and GET slides has no `TOP-SECRET-CELL`.

## Gotchas

- The link uses the tab id, so a rename keeps it. A linked table is not edited cell by cell.
