# Slides from a doc

A person or the agent builds a deck from a doc. The source doc stays the same.

Recipe: slides-from-doc
Covers: packages/format-slides/src/from-doc.ts, packages/format-slides/src/text.ts, apps/server/src/runs.ts, apps/server/src/app.ts, apps/web/src/FilePage.tsx, apps/server/src/demo-model.ts

## Driving it with Playwright

- Convert the sample doc by hand, by the tool, and by the demo ask. Slide values, PDF text, and the unchanged doc match.
- Convert 800 words, 800 copies of `漢字`, and a checklist. The slide text is exact and no part overflows.
