# Slides PDF and pictures

A person downloads a two-slide deck as a PDF and as one PNG for each slide. The PDF has two pages of 960 by 540 and the slide titles as text. The zip holds `01.png` and `02.png` at 1920 by 1080.

Recipe: slides-pdf
Covers: apps/web/src/slides/SlidesView.tsx, packages/format-slides/src/picture.ts, packages/format-slides/src/index.ts, packages/format-slides/src/fonts.ts, apps/server/src/mcp.ts

## Sub-features

- `slides-pdf-file` downloads a PDF with two pages of 960 by 540 and the titles `Export one` and `Export two`.
- `slides-png-zip` downloads a zip with `01.png` and `02.png`, each 1920 by 1080.
- `slides-export-agent` gets the same files through the HTTP API and MCP `export_tab`.

## How to get to it (user POV)

- **File > Download as PDF (.pdf)** and **File > Download pictures (.zip)**.

## Driving it with Playwright

- Add slides `Export one` and `Export two`. The PDF has 2 pages of 960 by 540 and those titles. The zip holds `01.png` and `02.png` at 1920 by 1080. API and MCP give the same files. Reload keeps the titles.

## Gotchas
- The recipe reads PDF literal strings.
