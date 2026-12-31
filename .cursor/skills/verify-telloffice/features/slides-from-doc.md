# Slides from a doc

A person builds a deck from a doc with a title, headings, nested bullets, a picture and a table. The agent tool and the demo ask `make a deck from this doc` do the same. The source doc stays the same.

Recipe: slides-from-doc
Covers: packages/format-slides/src/from-doc.ts, apps/server/src/runs.ts, apps/server/src/app.ts, apps/web/src/FilePage.tsx, apps/server/src/demo-model.ts

## Sub-features

- `from-doc-hand` and `from-doc-ask` make a deck by hand and from the agent panel.

## How to get to it (user POV)

- Open a doc, select **Deck from a doc**, then **New deck from this doc**.
- Or send `make a deck from this doc` in the agent panel.

## Driving it with Playwright

- Write the sample doc. Convert by hand. `GET /slides` has 4 slides, titles `Spring plan`, `Goals`, `Goals`, `Goals`, body `- Plant more\n- Water\n  - Daily`, picture alt `Beds`, table Tea/4. The PDF has those strings.
- The tool route makes a second matching deck. Append makes the first deck hold 8. The doc parts JSON is unchanged.
- An empty doc is refused. A file-scoped key cannot read another file's doc.
- Send `make a deck from this doc`. A third slides tab appears. The source doc is unchanged.
- Convert Heading 1 `Long` plus 800 words. At least 3 slides keep the title `Long`, and no `.sl-text` box overflows.

## Gotchas

- The first Heading 1 is the title slide only.
