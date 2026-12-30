# Import and export

A person opens a CSV, downloads CSV and Excel, opens the Excel file again, downloads a Word file and opens it, and downloads a PowerPoint file that contains the slide title.

Recipe: import-export
Covers: apps/web/src/Home.tsx, apps/server/src/app.ts, packages/format-doc/src/docx.ts, packages/format-sheet/src/xlsx.ts, packages/format-slides/src/pptx.ts

## Sub-features

- `io-csv` opens prices.csv and downloads the same values.
- `io-xlsx` downloads Excel and opens it again with Tea still on the grid.
- `io-docx` downloads Word and opens it with `Exported sentence.`
- `io-pptx` downloads a PowerPoint file that contains `Export deck`.

## How to get to it (user POV)

- On Home, choose **Open a file**. In a file, use the **File** menu downloads.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **CSV.** Open prices.csv with Tea 4.5. The grid shows Tea and 4.5. The CSV download contains `Tea,4.5`.
- **Excel.** Download xlsx. The file starts with `PK`. Open that file. The grid shows Tea.
- **Word.** Type `Exported sentence.`, download docx and md. Open the docx. The editor shows that sentence.
- **PowerPoint.** Title a slide `Export deck` and download pptx. The file starts with `PK` and contains `Export deck`.

## Gotchas

- TellOffice cannot open a PowerPoint file. The pptx check reads the downloaded bytes.
- CSV download may start with a BOM. Strip it before the content check.
