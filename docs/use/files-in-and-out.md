---
title: Files in and out
description: Open Word, Markdown, text, Excel and CSV files in TellOffice, download your work in each format, and know what each format keeps.
section: Use TellOffice
order: 6
---

TellOffice can open files from other programs and can download your work for other programs. This page shows how, and it lists what each format keeps and does not keep.

## Open a file from your computer

1. Open the Home screen.
2. Below **Start blank**, click **Open a file**.
3. Select the file on your computer.

TellOffice makes a new file with the same name and opens it. Your original file on the computer does not change.

| File type | Opens as |
| --- | --- |
| `.docx` (Word) | Doc |
| `.md` (Markdown) | Doc |
| `.txt` (plain text) | Doc |
| `.xlsx` (Excel) | Sheet |
| `.csv` | Sheet |
| `.pptx` (PowerPoint) | Slides |

A file can have a maximum size of 30 MB. If TellOffice cannot open a file, a message below the instruction box on the Home screen gives the cause. Refer to [Troubleshooting](../troubleshooting.md).

> **Note:** TellOffice does not open old Office files (`.doc`, `.xls`, `.ppt`) or PDF files. Save an old Office file as `.docx`, `.xlsx` or `.pptx` first.

## Download a doc

Open the doc, and click **File** in the menu bar.

| Menu item | Result |
| --- | --- |
| **Download as Word (.docx)** | A Word file with the page size, the orientation and the margins of the doc. A doc with no setting uses Letter and margins of 1 inch. |
| **Download as Markdown (.md)** | A Markdown text file. |
| **Download as web page (.html)** | 1 HTML file. The pictures are inside the file, so you can send it to other people. The page size, the orientation and the margins of the doc are in the file. |
| **Download as plain text (.txt)** | The text only, with an empty line between blocks. |
| **Print or save as PDF** | The print window of the browser. Select the option of your browser that saves a PDF. |

The downloaded file has the name of the TellOffice file.

## Download a sheet

Open the sheet, and click **File** in the menu bar.

| Menu item | Result |
| --- | --- |
| **Download as Excel (.xlsx)** | An Excel workbook with all sheets of the tab. |
| **Download as CSV** | A CSV file with the values of the open sheet, as you see them. |

If the workbook has more than 1 sheet, the CSV item is **Download this sheet as CSV**, and the file name includes the sheet name. The toolbar also has a **Download as CSV** button.

## Download a deck of slides

All downloads are in the **File** menu of a slides tab.

| Menu item | What you get |
| --- | --- |
| **Download as PowerPoint (.pptx)** | A PowerPoint file with each slide, its text, shapes, pictures and tables, and the speaker notes. |
| **Download as PDF (.pdf)** | A PDF with one page for each slide. Each page is 960 by 540 points. The browser draws the slide as the editor draws it. Latin words are text that you can select. |
| **Download pictures (.zip)** | A zip with one PNG for each slide, numbered in slide order. Each picture is 1920 by 1080 pixels. |
| **Print, or save as PDF** | The print window of the browser, with one slide on each page. |

To open a PowerPoint file, use **Open a file** on the Home screen. For what the file keeps, see [File formats](../reference/file-formats.md#powerpoint-pptx).

## What a Word file keeps

This list applies in both directions: when you open a `.docx` file and when you download one.

TellOffice keeps these items:

- Titles, headings and subheadings
- Paragraphs, with alignment, line spacing, indents and paragraph spacing
- Bold, italic, underline, strikethrough, superscript and subscript
- Fonts, font sizes, text colours and highlights
- Lists with bullets and lists with numbers
- Links
- Tables, with their header row and cell colours
- Pictures, with their size

When you open a Word file, TellOffice keeps a page break as a page break.

When you open a Word file, TellOffice does not keep these items:

- Headers and footers
- Page numbers
- Footnotes
- Tracked changes
- Text boxes
- The comments of Word
- Page size and margins

Content that the Doc editor has no block for comes in as plain paragraphs. Thus a file with unusual content opens, but some of its layout is not kept.

When you download a Word file, the file does not include the comments of TellOffice.

## What a Markdown file keeps

When you open a `.md` file, TellOffice reads these items: headings, paragraphs, lists, quotes, code blocks, dividers, tables, links and pictures. Markdown has 6 heading levels, and a doc has 3. Levels 4, 5 and 6 thus become subheadings.

A Markdown file does not keep fonts, sizes, colours, highlights, alignment or line spacing.

In a downloaded Markdown file, each picture is an address on your TellOffice server. The pictures show only where that server is available.

## What a text file keeps

A `.txt` file keeps the characters only. When you open one, an empty line starts a new paragraph.

## What an Excel file keeps

This list applies in both directions: when you open an `.xlsx` file and when you download one.

TellOffice keeps these items:

- All sheets, with their names and order
- Values and formulas
- Number formats
- Text formats: font, size, bold, italic, underline, strikethrough and colour
- Cell formats: fill colour, borders, alignment and wrapped text
- Column widths and row heights
- Merged cells
- Frozen rows and columns
- The filter
- Conditional formatting rules

TellOffice does not keep these items:

- Charts
- Pictures
- Comments
- Data validation and dropdown lists
- Pivot tables
- Data bars and icon sets

> **Caution:** If you download a sheet with charts as an Excel file, the charts are not in the file. They stay in TellOffice.

### Formulas with functions that TellOffice does not have

If a formula in an Excel file uses a function that TellOffice does not have, TellOffice keeps the number that Excel saved in the cell. The cell then holds a fixed value, not a formula. It does not calculate again when other cells change.

### Limits for Excel files

- The file can have a maximum size of 30 MB.
- The file can unpack to a maximum of 300 MB.
- The workbook can have a maximum of 400,000 filled or formatted cells.
- TellOffice does not open a workbook that has a password.

## What a CSV file keeps

A CSV file holds values only. It has no formulas, no formats and only 1 sheet.

When you open a `.csv` file, TellOffice does these things:

- It finds the separator: a comma, a semicolon or a tab.
- It reads each field as if you typed it into a cell. Thus `1,200` becomes a number, `15%` a percent and `2026-12-31` a date.
- It keeps a code with a zero at the start as text, for example the postcode `01234`.
- It keeps a number with 16 or more digits as text, so that no digit changes.
- Where semicolons separate the fields, it reads a comma as the decimal mark. Thus `3,5` becomes 3.5.
- It makes the first row bold if that row is clearly a header.

A CSV file can have a maximum of 702 columns, 50,000 rows and 400,000 filled cells.

When you download a CSV file, each cell holds the value as you see it in the sheet, with its number format. Formulas become their results.

## More detail

The full tables for each format are in [File formats](../reference/file-formats.md). All limits are in [Limits](../reference/limits.md).
