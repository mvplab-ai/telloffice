# Import and export

A person opens a CSV, downloads CSV and Excel, opens the Excel file again, downloads Word, Markdown, HTML and plain text, opens the Word file, and downloads a PowerPoint file that contains the slide title.

Recipe: import-export
Covers: apps/web/src/Home.tsx, apps/server/src/app.ts, packages/format-doc/src/docx.ts, packages/format-sheet/src/xlsx.ts, packages/format-slides/src/pptx.ts

## Sub-features

- `io-csv` opens prices.csv and downloads the same values.
- `io-xlsx` downloads Excel that contains Tea, 4.5, Cake and 3, then opens it again with Tea still on the grid.
- `io-docx` downloads Word, Markdown, HTML and plain text that contain `Exported sentence.`, then opens the Word file.
- `io-pptx` downloads a PowerPoint file that contains `Export deck`.

## How to get to it (user POV)

- On Home, choose **Open a file**. In a file, use the **File** menu downloads.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **CSV.** Open prices.csv with Tea 4.5. The grid shows Tea and 4.5. The CSV download contains `Tea,4.5`.
- **Excel.** Download xlsx. Import those bytes and read the cells. The sheet holds Tea, 4.5, Cake and 3. Open that file. The grid shows Tea.
- **Word.** Type `Exported sentence.`, download docx, md, html and txt. Each download contains that sentence. Open the docx. The editor shows that sentence.
- **PowerPoint.** Title a slide `Export deck` and download pptx. The file contains `Export deck`.

## Gotchas

- TellOffice cannot open a PowerPoint file. The pptx check reads the downloaded bytes.
- CSV download may start with a BOM. Strip it before the content check.
- A zip header alone is not a pass. Read the workbook cells or the document text.
