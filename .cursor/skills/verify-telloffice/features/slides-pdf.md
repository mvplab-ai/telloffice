# Slides PDF and pictures

A person downloads a deck as a PDF and as one PNG for each slide. The PDF has one 960 by 540 page per slide. The zip holds numbered PNGs at 1920 by 1080. The pictures match the editor, including a JPEG, an SVG, the Editorial theme, shapes, and non-Latin text.

Recipe: slides-pdf
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/export.ts

## Sub-features

- `slides-pdf-file` downloads a PDF with two pages of 960 by 540 and the titles `Export one` and `Export two`.
- `slides-png-zip` downloads a zip with `01.png` and `02.png`, each 1920 by 1080.
- `slides-png-match` compares the first PNG with the editor screenshot. At most 5% of pixels may differ by more than 12 after both images are scaled to 960 by 540.

## How to get to it (user POV)

- **File > Download as PDF (.pdf)** and **File > Download pictures (.zip)**.

## Driving it with Playwright

- Add a title slide, switch to Editorial, insert a JPEG and an SVG, add an ellipse, a rounded rectangle, an arrow, and the text `你好 😀`. Add a second slide. The PDF has 2 pages of 960 by 540 and those titles. The zip holds `01.png` and `02.png` at 1920 by 1080. The first PNG matches the editor within the stated tolerance. Reload keeps the titles.

## Gotchas
- The recipe reads PDF literal strings from the hidden text layer.
- Agent export is not in this part.
