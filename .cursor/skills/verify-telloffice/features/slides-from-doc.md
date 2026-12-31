# Slides from a doc

A person builds a deck from a doc with a title, headings, nested bullets, a picture and a table. The agent tool does the same with no model. The deck has 4 slides with those exact titles, bullets and part types. The PDF holds the titles. The source doc stays the same.

Recipe: slides-from-doc
Covers: packages/format-slides/src/from-doc.ts, apps/server/src/runs.ts, apps/server/src/app.ts, apps/web/src/FilePage.tsx

## Sub-features

- `from-doc-hand` makes a slides tab from **New deck from this doc**.
- `from-doc-tool` makes a second deck through `POST /api/tabs/:id/deck-from-doc`.

## How to get to it (user POV)

- Open a doc, select **Deck from a doc**, then **New deck from this doc**.

## Driving it with Playwright

- Write Heading 1 `Spring plan`, Heading 1 `Goals`, `Plant more`, bullets `Water` and nested `Daily`, a picture, and a table with `Tea`.
- Convert by hand. `GET /slides` has layouts title, content, picture, table; titles `Spring plan`, `Goals`, `Goals`, `Goals`; body `- Plant more\n- Water\n  - Daily`; picture alt `Beds`; table Tea/4.
- The PDF has 4 pages and `(Spring plan)`, `(Goals)`, `(Plant more)` and `(Tea)`.
- The tool route makes a second deck with the same 4 slides. Append makes the first deck hold 8. The doc parts JSON is unchanged.
- An empty doc returns `This doc is empty. There is nothing to put on slides.` A file-scoped key is refused with `A deck can only be made from a doc tab of this file.`

## Gotchas

- The first Heading 1 is the title slide only.
