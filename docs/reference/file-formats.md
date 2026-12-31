---
title: File formats
description: What TellOffice keeps and what it does not keep when you open or download Word, Markdown, text, HTML, PDF, Excel, CSV and PowerPoint files.
section: Reference
order: 6
---

TellOffice keeps your work in its own database, not in Word or Excel files. You can open a file from your computer, and you can download your work as a file. This page tells you what each file type keeps and what it does not keep.

For the steps to open and download a file, see [Files in and out](../use/files-in-and-out.md).

## Summary

| File type | Open | Download | Made by |
| --- | --- | --- | --- |
| Word (`.docx`) | Yes | Yes | The server |
| Markdown (`.md`) | Yes | Yes | Open: the server. Download: the browser. |
| Plain text (`.txt`) | Yes | Yes | Open: the server. Download: the browser. |
| Web page (`.html`) | No | Yes | The browser |
| PDF | No | Yes. A doc uses the print function of the browser. A deck of slides downloads a PDF file. | The browser |
| Excel (`.xlsx`) | Yes | Yes | The server |
| CSV (`.csv`) | Yes | Yes, one sheet at a time | Open: the server. Download: the browser. |
| PowerPoint (`.pptx`) | Yes | Yes | The server |
| Slide pictures (`.zip`) | No | Yes | The browser |

TellOffice does not open these file types:

- Old Word files (`.doc`) and old Excel files (`.xls`). Save the file as `.docx` or `.xlsx` first.
- Excel files that have a password.
- PDF files and web pages (`.html`).
- Old PowerPoint files (`.ppt`). Save the file as `.pptx` first.

A file that you open can be 30 MB at most. For the other limits, see [Limits](limits.md).

> **Note:** When you open a file, TellOffice makes a new TellOffice file from it. The file on your computer does not change. Later edits in TellOffice do not go back to that file.

## Word (`.docx`)

### When you open a Word file

TellOffice reads the main text of the document.

| Kept | Not kept |
| --- | --- |
| Headings. Levels higher than 3 become level 3. The Title style becomes level 1. | Headers and footers |
| Paragraphs | Footnotes and endnotes |
| Bullet lists and numbered lists, with their levels | Word comments |
| Quotes and code blocks, from the paragraph style | Formatting that comes only from a style, not from the text itself |
| Tables, with merged cells, header rows, cell fill and column widths | A table in a table cell. Its text becomes lines of that cell. |
| Pictures of the types PNG, JPEG, GIF, WebP and SVG, 10 MB at most | Pictures of other types. The text "[Picture: ...]" replaces each one. |
| Picture captions, from the caption style | Empty paragraphs |
| Bold, italic, underline, strikethrough, subscript and superscript | Page size and margins |
| Font, size, text colour and highlight | |
| Links to web, email and telephone addresses | Other types of link |
| Alignment and line spacing | |
| Left, right, first-line and hanging indents, and spacing before and after | |
| Page breaks | |
| Two or three columns, with an optional line between. A mixed file keeps the first count. | Four or more columns. The text stays. |

For a document with tracked changes, TellOffice keeps the inserted text and leaves out the deleted text.

TellOffice refuses a file that is not a Word document. It tells you why in a sentence.

### When you download a Word file

In a doc, select **File**, then **Download as Word (.docx)**.

| Kept | Not kept |
| --- | --- |
| Headings of levels 1 to 3 | Comments |
| Paragraphs | SVG and WebP pictures. The text "[Picture: ...]" replaces each one. |
| Bullet lists, numbered lists and checklists, with their levels. A checklist item keeps `[ ]` or `[x]` | |
| Quotes, code blocks, dividers and page breaks | |
| Tables, with merged cells, the header row, cell fill and column widths that you set | |
| Pictures of the types PNG, JPEG, GIF and BMP, with size, alignment, alternative text and caption | |
| Bold, italic, underline, strikethrough, subscript and superscript | |
| Font, size, text colour, highlight and inline code | |
| Links | |
| Alignment and line spacing | |
| Left, right, first-line and hanging indents, and spacing before and after | |
| Two or three columns, with an optional line between | |

The Word file uses the page size, the orientation and the margins of the doc. A doc with no setting has a US Letter page with margins of 1 inch. The default font is Georgia. Named styles of the doc go into the Word style definitions. Direct formatting still wins.

## Markdown (`.md`)

### When you open a Markdown file

| Kept | Not kept |
| --- | --- |
| Headings. Levels higher than 3 become level 3. | Pictures with a path on your computer. The text "[Picture: ...]" replaces each one. |
| Paragraphs | |
| Bullet lists and numbered lists, with their levels | |
| Checklists, written as `- [ ] item` and `- [x] item` | |
| Quotes | |
| Code blocks | |
| Dividers | |
| Page breaks, written as `<!-- page-break -->` | |
| Tables | |
| Pictures that are in the file itself as `data:` addresses. TellOffice stores them. | |
| Pictures with a web address. TellOffice keeps the address, not the picture. | |
| Bold, italic, strikethrough, underline, inline code and links | |

### When you download a Markdown file

In a doc, select **File**, then **Download as Markdown (.md)**.

Markdown has no fonts, sizes or colours. The download leaves them out. A checklist is written as `- [ ] item` and `- [x] item`. A picture stays in TellOffice, and the Markdown file has its full address. Thus the pictures show only while a reader can get to your TellOffice server.

## Plain text (`.txt`)

When you open a text file, each empty line starts a new paragraph. The file has no formatting, so the doc has none.

When you download a doc as text (**File**, then **Download as plain text (.txt)**), the file has only the text. An empty line is between the parts of the doc. A page break is the line `[page break]`. A checklist item starts with `[ ]` or `[x]`. All formatting, tables as tables, and pictures are not kept.

## Web page (`.html`)

In a doc, select **File**, then **Download as web page (.html)**. The download is one file. The pictures are in the file itself, so the file works without the server. The file uses the page size, the orientation and the margins of the doc. A doc with no setting keeps the earlier Letter layout. The file carries the named styles of the doc. Direct formatting still wins. Paragraph and heading indents and spacing are in the file. A page break starts a new page when the file is printed. A stretch in 2 or 3 columns keeps those columns. A checklist shows a checkbox for each item, ticked or not.

TellOffice does not open `.html` files.

## PDF

TellOffice makes a PDF through the print function of your browser.

1. In a doc, select **File**, then **Print or save as PDF**.
2. In the print window of the browser, select the PDF printer or **Save as PDF**.
3. Save the file.

The browser decides the page size, the margins and the page breaks. TellOffice does not open PDF files.

## Excel (`.xlsx`)

### What goes in both directions

These things are kept when you open an Excel file, and when you download one:

- The sheets and their names.
- Values: numbers, text, dates and true or false values.
- Formulas.
- Number formats.
- Text formatting and cell formatting, with borders.
- Column widths and row heights.
- Merged cells.
- Frozen rows and columns.
- The filter.
- Conditional formatting.

### What does not go in or out

| Not kept | Direction |
| --- | --- |
| Charts | Both |
| Pictures | Both |
| Comments | Both |
| Data validation | Both |
| Pivot tables | Both |
| Data bars and icon sets | Both |

### Formulas that TellOffice does not have

Excel has more functions than TellOffice. If a formula uses a function that TellOffice does not have, the cell gets the value that Excel saved in the file. The formula itself is not kept.

For the functions that TellOffice has, see [Formula functions](formula-functions.md).

### Size differences

- A TellOffice sheet has 702 columns and 50,000 rows at most. Cells outside that area are not read.
- A workbook that you open can have 400,000 filled or formatted cells at most.
- An Excel sheet name can have 31 characters at most. On download, TellOffice cuts a longer name.

### Files that TellOffice refuses

TellOffice refuses these files, and it tells you why in a sentence:

- An old Excel file (`.xls`).
- A file with a password.
- A damaged file.
- A Word or PowerPoint file with the wrong file name.

### Download

In a sheet, select **File**, then **Download as Excel (.xlsx)**. The download has all the sheets of the tab.

## CSV (`.csv`)

### When you open a CSV file

TellOffice makes one sheet from the file. It finds these things automatically:

- **The separator:** a comma, a semicolon or a tab.
- **The text encoding:** UTF-8, UTF-16 or Windows-1252.
- **Decimal commas:** when semicolons separate the values, a comma in a number is a decimal comma.
- **The header row:** if the first row is clearly a header, TellOffice makes it bold.

TellOffice keeps these values as text, so that they do not change:

- A code that starts with a zero, for example a postal code.
- A number with 16 digits or more, for example an account number.

A CSV file can have 50,000 rows, 702 columns and 400,000 filled cells at most.

### When you download a CSV file

In a sheet, select **File**, then **Download as CSV**. If the tab has more than one sheet, the command is **Download this sheet as CSV**.

- The file has only the current sheet.
- The file has the values as the sheet shows them. A formula becomes its result.
- The file has no formatting, no merged cells and no charts.
- The text encoding is UTF-8, with a mark at the start that Excel uses to read the encoding.

## PowerPoint (`.pptx`)

You can open a PowerPoint file as a new deck of slides, and you can download a deck as a PowerPoint file.

### When you open a PowerPoint file

TellOffice reads each slide in order.

Kept: text boxes with bold, italic, size and colour, including values from the placeholder, the layout or the master when the run has none; theme colours with tint, shade, lumMod and lumOff; bullets from the layout or the master; places scaled to 960 by 540; PNG, JPEG, GIF, WebP and SVG pictures inside the file; a PNG crop from `srcRect`; tables of at most 12 rows and 8 columns, with merged cells kept as a full grid and the text in the first cell; speaker notes; and text inside a group. Not kept: mixed run size or colour, rotation, linked pictures, charts, SmartArt, video, animations, and AlternateContent. A crop on a JPEG, GIF, WebP or SVG picture is listed as `crop`. A table larger than 12 rows or 8 columns is cut to that size and counted. If some parts were left out, Home says how many and of which kinds. `POST /api/import` has the same count in `skipped`. A password, damaged, empty or over-cap file is refused. No TellOffice file is made.

### What goes into the file

- Each slide, at the size 13.333 by 7.5 inches (16:9).
- Each text as a text box that you can change, with its font, size, colour, bold, italic, alignment, bullets, numbers and links.
- Each shape: rectangle, rounded rectangle, ellipse, line and arrow, with its fill and its outline.
- Each PNG, JPEG, GIF, WebP and SVG picture, cut to its box as on the slide. An SVG picture and a chart also have a PNG fallback.
- Each table as a PowerPoint table.
- The background of each slide.
- The speaker notes.
- The colours and the 2 fonts of the theme, as the theme of the file.

The text has the size that TellOffice calculated for its box. The file does not ask PowerPoint to fit the text again.

### What does not go into the file

- The fonts themselves. The file has the names of the fonts. A computer that does not have a font shows a different one.
- The layouts. Each slide in the file uses one blank layout, and its parts are free boxes.
- Comments and the **Activity** list.

The project checked the file with the viewer of macOS. The project did not check the file in each version of PowerPoint.

## PDF and pictures of a deck

A deck downloads as a PDF with one 960 by 540 page for each slide. The browser draws each slide with the same component as the editor, so pictures, theme fonts, shapes, other writing and emoji match the screen. Latin words are also in the file as text that you can select. A deck also downloads as a zip of PNG pictures, numbered in slide order, each 1920 by 1080 pixels. A deck with 100 slides or more uses three digits in the file names.
