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
- `docs-pages-table` checks generated tables, tall rows, lists, headings and images against `page.pdf()`.

## How to get to it (user POV)

- Open a doc. The page area shows separate pages with a gap between them.
- Read the status line at the bottom left of the page area.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Generated match.** Build Letter portrait, Letter landscape, A4 portrait, A4 landscape and A4 with unequal margins, plus headings, a list, a table, a 1000 px image, an image taller than a page, a manual break, and tall rows after a paragraph, at the top of the doc, and after a manual break. Screen page count equals `page.pdf()`, including empty pages. First text of every screen page equals the first text of the same printed page. No page gap sits inside a table cell. No image paints into a gap or outside the page content box.
- **Letter.** 40 paragraphs `P01 Letter page line.` through `P40 Letter page line.`. Screen page count is 2. Status is `Page 1 of 2 · 160 words`. Gap height is at least 20 px.
- **A4 landscape.** Status is `Page 1 of N · 160 words`.
- **Manual break.** `BEFORE PAGE`, a page break and `AFTER PAGE` has 2 pages. Status is `Page 1 of 2 · 4 words`. Click `AFTER PAGE` for `Page 2 of 2 · 4 words`.
- **Live.** Type ` MORE`. Status is `Page 2 of 2 · 5 words`. Stored text is `AFTER PAGE MORE`. A second editor shows `Page 1 of 2 · 5 words`.
- **Table / list / tall rows / images.** Page 2 of the table starts with `R4A`. Page 2 of the list starts with `L08 list item`. Tall mid has 4 pages. Displayed images stay inside the page content box.

## Gotchas

- Compare wrap and page starts with `page.pdf()`, not print-media emulation.
- Ignore the visible `Page break` label. Count empty PDF pages.
