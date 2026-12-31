# Doc screen pages

A person sees a long doc on separate pages that match print. The status line shows the page count. Pagination writes nothing to the stored doc.

Recipe: docs-pages
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/pages.ts, apps/web/src/doc/doc.css

## Sub-features

- `docs-pages-letter` checks Letter portrait screen pages against `page.pdf()`.
- `docs-pages-a4` checks A4 landscape screen pages against `page.pdf()`.
- `docs-pages-break` checks that a manual page break starts the next screen page.
- `docs-pages-status` asserts the status line page count with exact values.
- `docs-pages-live` checks that the count updates after an edit and in a second editor.
- `docs-pages-table` checks a table, a tall row and a long list against `page.pdf()`.

## How to get to it (user POV)

- Open a doc. The page area shows separate pages with a gap between them.
- Read the status line at the bottom left of the page area.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Letter.** Create a doc with 40 paragraphs `P01 Letter page line.` through `P40 Letter page line.`. Screen page count is 2. The status line is `Page 1 of 2 · 160 words`. Each screen page starts with the same `Pnn` token as the same `page.pdf()` page. A gap between pages has a height of at least 20 px.
- **A4 landscape.** `set_page` A4 landscape with 0.5 inch margins. Screen page count equals the `page.pdf()` page count. Each screen page starts with the same `Pnn` token as print. The status line is `Page 1 of N · 160 words`.
- **Manual break.** A doc with `BEFORE PAGE`, a page break and `AFTER PAGE` has 2 screen pages. Page 1 starts with `BEFORE PAGE`. Page 2 starts with `AFTER PAGE`. The status line is `Page 1 of 2 · 4 words`. A click in `AFTER PAGE` changes the status line to `Page 2 of 2 · 4 words`.
- **Live.** Type ` MORE` after `AFTER PAGE`. The status line becomes `Page 2 of 2 · 5 words`. Stored parts stay `paragraph`, `page_break`, `paragraph` with text `AFTER PAGE MORE`. A second editor shows `Page 1 of 2 · 5 words`.
- **Table.** A Letter doc with 20 paragraphs `P01 Short line.` through `P20 Short line.` and a 40-row table of `R<n>A` / `R<n>B` has the same page count as `page.pdf()`. Page 2 starts with `R4A`. No page gap sits inside a table cell. Row `R4A` is shorter than 80 px.
- **List.** A Letter doc with 18 short paragraphs and a 40-item list `L01 list item` through `L40 list item` has the same page count as `page.pdf()`. Page 2 starts with `L08 list item`.
- **Tall row.** A Letter doc with `Before tall row`, one table row of `Tall line 1` through `Tall line 80`, and `After tall row` has 4 pages. Page 3 starts with `Tall line 31`.

## Gotchas

- Compare wrap and page starts with `page.pdf()`, not print-media emulation.
- Ignore the visible `Page break` label when you read the first text of a screen page.
