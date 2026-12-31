# Slides chart from a sheet

A person links a chart on a slide to a range of a sheet tab in the same file. The chart shows the sheet values and follows a change from a second editor.

Recipe: slides-chart
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Slide.tsx, packages/format-slides/src/deck.ts, packages/format-slides/src/tools.ts, packages/format-slides/src/outline.ts, packages/format-slides/src/types.ts, packages/format-slides/src/pptx.ts, apps/server/src/server.ts

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Sheet.** Add a Sheet tab. Write Item, Cost, Tea, 4, Cake and 9. Rename the tab to Budget.
- **Link.** On the title slide, insert a column chart from Budget A1:B3. The slide shows `Tea`, `Cake`, `Tea · Cost: 4` and `Cake · Cost: 9`.
- **Live.** A second page changes Tea to Pie and 4 to 12. The first page shows `Pie` and `Pie · Cost: 12`, and does not show `Tea`.
- **Type and range.** Change the chart type to Bar. Change the link to A1:B2. `Cake` leaves the chart.
- **Present and download.** Present shows `Pie · Cost: 12` and `Cake · Cost: 9`. The PDF text layer holds `(Pie)`, `(Pie  Cost: 12)` and `(Cake  Cost: 9)`. The PNG matches the editor within 5% of pixels. The PowerPoint file holds a `p:pic` with `asvg:svgBlip`, a PNG fallback, and SVG text `Pie · Cost: 12` and `Cake · Cost: 9`.
- **Reload.** `Pie · Cost: 12` remains.
- **Unlink.** Keep the chart without the sheet. Change the sheet to Jam. The slide still shows Pie.
- **Cap.** Link A1:Z26 with 25 series. The notice `only the first 24 of 25 series are drawn` is visible.
- **Scope.** A file-scoped key is refused on the other sheet. POST `/changes` adds and retargets a same-file chart.
