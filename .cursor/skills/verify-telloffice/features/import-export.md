# Import and export

A person opens a CSV, downloads CSV and Excel, opens the Excel file again, downloads Word, Markdown, HTML and plain text, opens the Word file, downloads a PowerPoint file, and opens a PowerPoint file as a deck.

Recipe: import-export
Covers: apps/web/src/Home.tsx, apps/server/src/app.ts, packages/format-doc/src/docx.ts, packages/format-sheet/src/xlsx.ts, packages/format-slides/src/pptx.ts, packages/format-slides/src/from-pptx.ts, packages/format-slides/src/index.ts

## Sub-features

- `io-csv` opens prices.csv and downloads the same values.
- `io-xlsx` downloads Excel that contains Tea, 4.5, Cake and 3, then opens it again with Tea still on the grid.
- `io-docx` downloads Word, Markdown, HTML and plain text that contain `Exported sentence.`, then opens the Word file.
- `io-pptx` downloads a PowerPoint file that contains `Export deck`.
- `io-pptx-open` opens a `.pptx` as a deck with the fixture text, picture, places and notes.
- `io-pptx-round` keeps inherited title look, layout bullets, a cropped PNG, a table, WebP and SVG through Home, the API and MCP.

## How to get to it (user POV)

- On Home, choose **Open a file**. In a file, use the **File** menu downloads.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **CSV.** Open prices.csv with Tea 4.5. The grid shows Tea and 4.5. The CSV download contains `Tea,4.5`.
- **Excel.** Download xlsx. Import those bytes and read the cells. The sheet holds Tea, 4.5, Cake and 3. Open that file. The grid shows Tea.
- **Word.** Type `Exported sentence.`, download docx, md, html and txt. Each download contains that sentence. Open the docx. The editor shows that sentence.
- **PowerPoint.** Title a slide `Export deck` and download pptx. The file contains `Export deck`.
- **Open PowerPoint.** Build a two-slide `.pptx` under 50 KB. Import it through `POST /api/import` and through MCP `import_file`. Each import makes 2 slides. Slide 1 text is `**Hello** *world*` at 28 pt and `#C00000`, at x 56, y 44, w 400, h 80. Slide 1 has 1 picture at x 500. Notes are `Say hello`. Slide 2 text is `Inside group` at x 110, y 220. `skipped` is 2. Home shows `2 items were not imported: 1 picture, 1 chart`. Open the deck: the stage shows `Hello` and the notes field is `Say hello`. A clean `.pptx` shows no such notice. A damaged file, a `.ppt` header, and an empty zip are refused with status 400, and the file list does not grow. Export the imported deck and import it again: 2 slides, the same plain text, 1 picture, places within 1 point.
- **Faithful PowerPoint.** Import a `.pptx` whose title has no run properties. The title is 44 pt, bold and `#C00000`. The body line is `- First point` at 20 pt. The cropped PNG is 2 by 2 after import, read from the stored asset. The table is `Item` `Price` / `Tea` `4` at x 300. WebP and SVG pictures stay pictures. Home shows `Inherit me` and `Tea`. Export writes `.webp` and `.svg` parts and `p:pic`, not a placeholder box. Re-import keeps 3 pictures and the same table. MCP `import_file` stores the same title size and table.

## Gotchas

- The PowerPoint fixture is built in the recipe. A zip header alone is not a pass. Read the stored slides.
- CSV download may start with a BOM. Strip it before the content check.
- A zip header alone is not a pass. Read the workbook cells or the document text.
