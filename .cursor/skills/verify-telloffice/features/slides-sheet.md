# Slides table from a sheet

A person links a table on a slide to a range of a sheet tab in the same file. The table shows the sheet values and follows a change from a second editor.

Recipe: slides-sheet
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Slide.tsx, packages/format-slides/src/deck.ts, packages/format-slides/src/tools.ts, packages/format-slides/src/outline.ts, packages/format-slides/src/types.ts, apps/server/src/server.ts, apps/server/src/runs.ts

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
- **Scope.** A file-scoped key is refused on the other sheet. POST `/changes` adds and retargets a same-file link.
