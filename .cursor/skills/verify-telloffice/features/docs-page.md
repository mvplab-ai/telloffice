# Doc page setup

A person changes page setup from File > Page setup. The agent path then changes orientation and margins. Screen width and margins match the setup. Print uses the same size, orientation and margins. Word export, HTML download and the Home thumbnail follow that setup. A second editor shows the change. Undo restores the earlier setup. Reload keeps it.

Recipe: docs-page
Covers: apps/web/src/DocEditor.tsx, apps/web/src/Home.tsx, apps/web/src/doc/doc.css, packages/format-doc/src/page.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/kit.ts, packages/format-doc/src/docx.ts, apps/server/src/store.ts

## Sub-features

- `docs-page-default` keeps Letter, portrait and 1 inch margins when the doc has no setting.
- `docs-page-hand` changes size and margins from File > Page setup.
- `docs-page-agent` changes orientation and margins through `set_page`.
- `docs-page-live` shows the same width and margins in a second editor.
- `docs-page-print` checks print CSS and that the first line matches the screen.
- `docs-page-undo` undoes the agent change.
- `docs-page-reload` keeps the setup after reload and rejects size Legal.
- `docs-page-export` checks Word section properties, the HTML download PDF and the Home thumbnail.

## How to get to it (user POV)

- Choose **File** > **Page setup**.
- Ask the agent, or a program, to change page size, orientation or margins.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Default.** Create a doc with one wrapping sentence. Width is 816 px. Each padding is 96 px. The first line is a proper prefix of the sentence.
- **Hand.** File > Page setup: A4, portrait, 0.75 inch margins. Width is 210 mm in CSS pixels. Each padding is 72 px. The first line changes.
- **Agent.** `set_page` landscape and margin 0.5. Width is 297 mm in CSS pixels. Each padding is 48 px. The first line changes.
- **Live.** A second page of the same file shows that width and top padding.
- **Print.** `page.pdf()` of A4 landscape with 0.5 inch margins has the same first line as the screen. A4 portrait with margins 0.5, 1.75, 1.25 and 0.35 also matches.
- **Undo.** Undo the agent change. Width and padding return to the hand A4 portrait values.
- **Reload.** The same width and padding remain. `read_page` returns `A4, portrait, margins 0.75 in top, 0.75 in right, 0.75 in bottom, 0.75 in left`. `set_page` with size Legal returns 400.
- **Export.** A doc with no setting writes Word `w:w="12240"` `w:h="15840"` and margins `1440`. HTML download keeps `max-width:6.5in`. After hand A4 portrait 0.75, Word is `11906` by `16838` with margins `1080`. HTML `page.pdf()` is A4 and the first line matches the editor print. `GET /api/files` keeps `thumb` as an array and returns `page.size` `a4`. The recipe then writes that array thumb again with no page info and loads Home. The thumbnail aspect ratio is 210/297. After `set_page` landscape 0.5, Word is landscape A4. Unequal margins 0.5, 1.75, 1.25 and 0.35 write twips `720`, `2520`, `1800` and `504`.

## Gotchas

- Assert computed width and padding of `article.doc`.
- Leave 600 ms between the agent change and Undo.
- A4 screen size is 594.96pt by 841.92pt, the size Chromium prints. Compare wrap with `page.pdf()`, not print-media emulation.
- Home reads page setup from `GET /api/files` `page`, not from the thumb array.
