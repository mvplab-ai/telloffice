---
title: Sheets
description: Use each part of the Sheet editor: the grid, formulas, formats, sheets, sort, filter, charts, merged cells, frozen panes and conditional formatting.
section: Use TellOffice
order: 3
---

A sheet tab is a workbook: 1 or more sheets of cells with values and formulas. The Sheet editor works like a spreadsheet. This page describes each part. You can do each task by hand, and you can ask the agent to do it.

## Make a sheet

On the Home screen, do one of these:

- Type an instruction with **Sheet** selected, and press Enter. The agent builds the sheet.
- Below **Start blank**, click **Sheet**. You get an empty workbook with the name "Untitled sheet".
- Below **Start from a template**, click a sheet template. Refer to [Templates](templates.md).
- Click **Open a file**, and select an `.xlsx` or `.csv` file. Refer to [Files in and out](files-in-and-out.md).

## The layout

<!-- screenshot: the full Sheet editor with labels on the menu bar, toolbar, name box, formula bar, grid, sheet tabs, status line and instruction box -->

| Part | Where | What it does |
| --- | --- | --- |
| Menu bar | Header | **File**, **Edit**, **View**, **Insert**, **Format** and **Data**. |
| Toolbar | Below the header | Has the controls for fonts, formats, sort, filter and charts. |
| Name box | Left, above the grid | Shows the selected cell or range. |
| Formula bar | Above the grid, next to **fx** | Shows the content of the active cell. |
| Grid | Centre | Shows the cells. Columns have letters, and rows have numbers. |
| Sheet tabs | Below the grid | Show the sheets of the workbook. |
| Status line | Bottom right | Shows **Sum**, **Average** and **Count** for a selection. |
| Instruction box | Bottom | Sends an instruction to the agent. |

A sheet can have a maximum of 702 columns (A to ZZ) and 50,000 rows.

## Move and select

| To do this | Do this |
| --- | --- |
| Select a cell | Click the cell. |
| Select a range | Drag across the cells, or hold Shift and press the arrow keys. |
| Select a full column or row | Click the column letter or the row number. |
| Select the full sheet | Click the corner above the row numbers, or press Ctrl+A (⌘A). |
| Move 1 cell | Press an arrow key. |
| Go to the end of a block of filled cells | Hold Ctrl (⌘) and press an arrow key. |
| Move right or left | Press Tab or Shift+Tab. |
| Go to column A of the row | Press Home. |
| Go to cell A1 | Press Ctrl+Home. |
| Go to the last filled cell | Press Ctrl+End. |
| Move 1 screen | Press Page Down or Page Up. |
| Go to a named cell or range | Type it in the name box, for example `D40` or `Costs!A1:C9`, and press Enter. |

## Type values and formulas

### Type in a cell

1. Select the cell.
2. Type the value. The first key starts the edit and replaces the old content.
3. Press Enter. The selection moves 1 cell down.

Other keys while you type:

- Tab keeps the value and moves right.
- Shift+Enter keeps the value and moves up.
- Escape cancels the edit.

To change a part of the content, double-click the cell, or press F2 or Enter. You can also edit in the formula bar. Its placeholder is **Type a value, or = to start a formula**.

To empty the selected cells, press Delete or Backspace.

### What TellOffice makes of your text

| You type | The cell holds |
| --- | --- |
| `1200` or `1,200.50` | A number |
| `15%` | A percent |
| `$40` | An amount of money |
| `2026-12-31` | A date |
| `TRUE` or `FALSE` | A logical value |
| `=B2*C2` | A formula |
| `'0123` | The text `0123`. An apostrophe at the start keeps the content as text. |
| Other text | Text |

In a cell with the **Percent** format, a number that you type means that many percent. For example, `20` becomes 20%.

### Formulas

A formula starts with `=`. It can use numbers, cell addresses, ranges and functions.

```text
=B2*C2
=SUM(D2:D13)
=IF(E2>1000,"High","Low")
=VLOOKUP(A2,Rates!A2:B20,2,FALSE)
```

- A range is 2 cells with a colon between them: `D2:D13`.
- To read a cell on a different sheet, write the sheet name and `!`: `=Costs!B4`. If the name has a space, put it in single quotes: `='Q1 plan'!B4`.
- Put `$` before a column letter or row number to keep it the same when you copy the formula: `$B$1`.

While you type a formula, click a cell to put its address in the formula. Drag across cells to put a range in the formula.

TellOffice has 114 functions, for example `SUM`, `AVERAGE`, `COUNTIF`, `SUMIFS`, `IF`, `VLOOKUP`, `XLOOKUP`, `INDEX`, `MATCH`, `TEXT`, `DATE`, `TODAY`, `PMT` and `NPV`. The full list is in [Formula functions](../reference/formula-functions.md).

### Formula errors

| Error | Cause |
| --- | --- |
| `#DIV/0!` | A division by zero. |
| `#NAME?` | A function name that TellOffice does not know. |
| `#REF!` | A reference to a cell or sheet that does not exist. |
| `#VALUE!` | A value of the wrong type, for example text where a number is necessary. |
| `#N/A` | A lookup found no match. |
| `#NUM!` | A number that is not possible in the calculation. |
| `#CYCLE!` | A formula that reads its own cell, directly or through other cells. |
| `#ERROR!` | A formula that TellOffice cannot read. Examine the brackets and quotes. |

## The menus

### File

- **Download as Excel (.xlsx)**: saves the full workbook.
- **Download as CSV**: saves the values of the open sheet. If the workbook has more than 1 sheet, the item is **Download this sheet as CSV**.

### Edit

| Item | Windows and Linux | Mac |
| --- | --- | --- |
| **Undo** | Ctrl+Z | ⌘Z |
| **Redo** | Ctrl+Shift+Z | ⇧⌘Z |
| **Cut** | Ctrl+X | ⌘X |
| **Copy** | Ctrl+C | ⌘C |
| **Paste** | Ctrl+V | ⌘V |
| **Fill down** | Ctrl+D | ⌘D |
| **Fill right** | Ctrl+R | ⌘R |
| **Clear contents** | Delete | Delete |
| **Select all** | Ctrl+A | ⌘A |

The menu also has **Clear formatting**, **Clear everything**, and the items that remove the selected rows or columns.

**Undo** and **Redo** apply to your own edits by hand. To undo the work of the agent, use **Undo** in the **Activity** list.

### View

The **View** menu holds the freeze commands. Refer to [Freeze rows and columns](#freeze-rows-and-columns).

### Insert

- Insert rows above or below the selection
- Insert columns left or right of the selection
- **Chart**
- **New sheet**

### Format

- **Bold** (Ctrl+B, ⌘B), **Italic** (Ctrl+I, ⌘I), **Underline** (Ctrl+U, ⌘U) and **Strikethrough**
- Number formats: **Automatic**, **Number**, **Currency**, **Percent**, **Date** and **Plain text**
- **Currency in €**, **Currency in £**, **Currency in ₹** and **Currency in ¥**
- 5 date formats, for example **Date as yyyy-mm-dd**
- **Align to top**, **Align to middle**, **Align to bottom** and **Wrap text**
- **Merge cells** and **Unmerge cells**
- **Conditional formatting**
- **Clear formatting**

### Data

- **Sort A to Z by column** and **Sort Z to A by column**, with the letter of the active column
- **Create a filter**, or **Remove filter** when the sheet has one
- **Clear filter, show all rows**
- **Fit column width to content**

### The right-click menu

Right-click a cell, a column letter or a row number. The menu has these groups:

- Cut, copy and paste
- Insert and remove for rows and columns
- **Clear contents**
- Sort
- **Fit column width to content**
- Merge and filter
- **Comment on this cell** or **Comment on these cells**

## The toolbar

The toolbar has these controls, from left to right:

1. **Undo** and **Redo** for your own edits
2. **Font** and **Font size**
3. **Bold**, **Italic**, **Underline** and **Strikethrough**
4. **Text colour**, **Fill colour** and **Borders**
5. **Align left**, **Align centre**, **Align right**, **Wrap text** and **Merge cells**
6. **Format as currency**, **Format as percent**, **Fewer decimal places**, **More decimal places** and **Number format**
7. **Sort A to Z**, **Sort Z to A**, **Create a filter**, **Conditional formatting** and **Fit column width to content**
8. **Insert a chart of the selected cells**
9. **Download as CSV**

Hold the pointer on a button to see its name.

## Number formats

A number format changes how a value looks. It does not change the value.

| Format | Example | Start |
| --- | --- | --- |
| **Automatic** | 1234.5 | No fixed format |
| **Number** | 1,234.50 | 2 decimal places, with a separator for thousands |
| **Currency** | $1,234.50 | 2 decimal places, with the `$` sign |
| **Percent** | 15% | 0 decimal places |
| **Date** | 31 Dec 2026 | The pattern `d mmm yyyy` |
| **Plain text** | 00123 | The cell keeps what you type as text |

To set a format:

1. Select the cells.
2. Select the format in the **Number format** control, or in the **Format** menu.

To change the number of decimal places, click **Fewer decimal places** or **More decimal places**. The maximum is 10.

For a different currency sign, use **Format** > **Currency in €**, **£**, **₹** or **¥**. The date patterns in the **Format** menu are `yyyy-mm-dd`, `d mmm yyyy`, `mmm d, yyyy`, `m/d/yyyy` and `d/m/yyyy`.

## Cell formats

Select the cells, then use the toolbar.

- **Font** and **Font size**. The usual size is 10 points.
- **Bold**, **Italic**, **Underline** and **Strikethrough**.
- **Text colour** and **Fill colour**. **Automatic** and **No fill** remove the colour.
- **Borders**: **All borders**, **Outside border**, **Top border**, **Bottom border**, **Left border**, **Right border** or **No borders**.
- **Align left**, **Align centre** and **Align right**. Click the active button again to go back to the automatic alignment.
- **Wrap text** shows long text on more than 1 line in the cell. The row becomes taller.

If you select a full column, a format applies down to the last filled row. On an almost empty sheet it applies to row 100.

To remove formats, click **Format** > **Clear formatting**.

## Column width and row height

- Drag the edge of a column letter or a row number to set the size.
- Double-click the edge to fit the size to the content.
- Select the columns, and click **Fit column width to content**.

If you select more than 1 full column and drag the edge of one of them, all selected columns get the same width.

## Work with more than 1 sheet

The sheet tabs are below the grid.

| To do this | Do this |
| --- | --- |
| Add a sheet | Click the **Add a sheet** button (+) left of the tabs, or **Insert** > **New sheet**. |
| Go to a sheet | Click its tab. |
| Rename a sheet | Double-click its tab, type the name, and press Enter. |
| Copy a sheet | Click the options button right of the tabs, then **Duplicate**. |
| Change the order | Click the options button, then **Move left** or **Move right**. |
| Remove a sheet | Click the options button, then **Delete**. A workbook must keep 1 sheet. |

> **Caution:** **Delete** removes the sheet immediately. No message asks you first. To get the sheet back, click **Edit** > **Undo**.

A dot on a sheet tab shows that an open run of the agent changed that sheet.

## Insert and remove rows and columns

1. Select cells in the rows or columns. To insert 3 rows, select cells in 3 rows.
2. Right-click the selection, or open the **Insert** menu.
3. Click the item, for example **Insert 3 rows above**.

To remove rows or columns, select them and click the item in the **Edit** menu or the right-click menu, for example **Delete 3 rows**. Formulas that refer to moved cells follow the cells.

## Fill

### The fill handle

The fill handle is the small square at the bottom right corner of the selection.

1. Select the cell or cells to copy.
2. Drag the fill handle down, up, right or left.

TellOffice copies the values, formulas and formats. Formulas change their references to fit the new position. If you select 2 or more numbers with a regular step and drag down or right, TellOffice continues the series. For example, 1 and 2 give 3, 4 and 5.

### Fill down and fill right

- **Fill down** (Ctrl+D, ⌘D) copies the first row of the selection into the rows below it.
- **Fill right** (Ctrl+R, ⌘R) copies the first column of the selection into the columns right of it.

With 1 cell selected, **Fill down** copies the cell above, and **Fill right** copies the cell to the left.

## Copy and paste

Copy, cut and paste work with the usual keys.

- Inside TellOffice, a paste includes formulas and formats. Copied formulas change their references to fit the new position. Cut cells keep their references.
- From a different program, a paste brings the text of each cell. TellOffice reads each value as if you typed it.
- To a different program, a copy gives the values that you see.
- If the selection is larger than the copied block, and the block fits a whole number of times, TellOffice repeats the block.

> **Note:** If a filter hides rows, a copy leaves out the hidden rows. The paste then gives the visible rows as values.

## Sort

1. Click a cell in the column that sets the order.
2. Click **Sort A to Z** or **Sort Z to A** in the toolbar.

TellOffice sorts the table around the active cell and keeps each row together. If the first row looks like a header, it stays at the top. To sort only a part, select that range first.

If a merged cell is in the rows, TellOffice shows a message such as `Split the merged cell A1:C1 before sorting these rows.`

## Filter

A filter shows only the rows that you want. The other rows stay in the sheet, but you do not see them. A sheet can have 1 filter, and all people who open the file see the same filter.

### Create a filter

1. Click a cell in the table. The table must have a header row with rows below it.
2. Click **Create a filter** in the toolbar, or **Data** > **Create a filter**.

Each header cell gets a filter button. The header text stays clear of that button. If the text cannot fit, the cell clips it or shows an ellipsis. A number that fits the column stays visible. Print hides the filter buttons and prints the header text as it was before the filter clip.

### Select the rows to show

1. Click the filter button in a header cell. A panel opens for that column.
2. Do one or more of these:
   - Remove the tick from each value that you want to hide. **Select all** and **Clear** set all ticks. **Search values** finds a value in a long list.
   - Select a condition below **Show rows where this column**, type the value, and press Enter.
   - Click **Sort A to Z** or **Sort Z to A** to sort the table by this column.

The conditions are:

- **Has any value**, which sets no condition
- **Text contains** and **Text does not contain**
- **Is equal to** and **Is not equal to**
- **Greater than** and **Greater than or equal to**
- **Less than** and **Less than or equal to**
- **Is empty** and **Is not empty**

While a filter hides rows, the status line shows **Filter** and the count, for example "12 of 40 rows". **Sum**, **Average** and **Count** then use only the visible rows.

### Remove a filter

- **Clear this column's filter** in the panel removes the filter of 1 column.
- **Data** > **Clear filter, show all rows** shows all rows but keeps the filter buttons.
- **Remove filter** removes the filter fully.

## Charts

A chart sits on the sheet and reads its cells. When the cells change, the chart changes.

TellOffice has 8 chart types: **Column**, **Stacked column**, **Bar**, **Line**, **Area**, **Pie**, **Doughnut** and **Scatter**.

### Add a chart

1. Select the cells, with their headers and labels. If you select 1 cell, TellOffice uses the table around it.
2. Click **Insert a chart of the selected cells** in the toolbar, or **Insert** > **Chart**.

TellOffice adds a column chart and opens the chart editor.

### The chart editor

| Control | What it does |
| --- | --- |
| Chart type buttons | Set the type. |
| **Cells to draw** | Sets the range, for example `A1:D13`. Use a comma between blocks that are apart. |
| **Title** | Sets the title of the chart. |
| **First row holds the series names** | Tells TellOffice to read names from the first row. |
| **First column holds the labels** | Tells TellOffice to read labels from the first column. |
| **Write the amounts on the chart** | Shows the value on each bar, point or slice. |
| **Series run along** | **Automatic**, **Columns** or **Rows**. |
| **Legend** | **Automatic**, **None**, **Top**, **Bottom**, **Left** or **Right**. |
| **Bottom axis title**, **Side axis title** | Set the axis titles. Pie and doughnut charts do not have them. |
| **Colours** | Sets the colour palette. |
| **Delete chart** | Removes the chart. |
| **Done** | Closes the editor. |

### Change a chart

- To select a chart, click it.
- To move it, drag it. With the chart selected, the arrow keys also move it.
- To change its size, drag a corner.
- To open the editor, double-click the chart, click its **Edit** button, or press Enter.
- To remove it, select it and press Delete.
- When you change the height of a row above a chart, or the width of a column to its left, the chart moves with those cells. The chart stays on the same cell. Its size does not change.
- A chart that was already on the sheet before this change keeps its old place until you move it. After you move it, it follows the cells.
- A filter that hides a row above a chart also moves the chart up with the cells that remain.

### Ask the agent

```text
Add a line chart of revenue by month, with the title "Revenue 2026"
```

```text
Change the chart to a stacked column chart and put the legend at the bottom
```

> **Caution:** An Excel file from TellOffice does not include charts, and TellOffice does not read charts from an Excel file.

## Merged cells

A merged cell is 1 cell that covers a block of cells. It keeps the content of the top left cell. If that cell is empty, it takes the first content in the block.

> **Caution:** A merge empties all other cells of the block. Move content that you want to keep before you merge.

1. Select the block of cells.
2. Click **Merge cells** in the toolbar, or **Format** > **Merge cells**.

To divide it again, select the merged cell and click the same button. Its name is then **Unmerge cells**.

Limits:

- You cannot merge cells inside a table that has a filter. Remove the filter first.
- You cannot sort or filter rows that contain a merged cell. Divide the cell first.

## Freeze rows and columns

Frozen rows and columns stay in view while you scroll. Use them for header rows and label columns.

| Item in the **View** menu | What it does |
| --- | --- |
| **Freeze 1 row** | Freezes the first row. |
| **Freeze 1 column** | Freezes the first column. |
| **Freeze up to row** | Freezes all rows down to the row of the active cell. |
| **Freeze up to column** | Freezes all columns to the column of the active cell. |
| **Freeze rows and columns up to** | Freezes rows and columns to the active cell. |
| **Unfreeze** | Removes the freeze. |

You can freeze a maximum of 50 rows and 20 columns.

## Conditional formatting

Conditional formatting colours cells by their content. For example, it can make each late task red.

### Add a rule

1. Select the cells.
2. Click **Conditional formatting** in the toolbar. A panel opens at the side of the grid.
3. Click **Add a rule**.
4. Make sure that **Apply to cells** shows the correct range. **Use selection** puts the selected range in the field.
5. Select the condition below **Format cells if**.
6. Type the value or values, if the condition has them.
7. Below **Format them with**, set bold, italic, **Text colour** or **Fill colour**.
8. Click **Add rule**.

### The conditions

| Group | Conditions |
| --- | --- |
| Compare with a value | **Greater than**, **Greater than or equal to**, **Less than**, **Less than or equal to**, **Equal to**, **Not equal to**, **Between**, **Not between** |
| Text | **Text contains**, **Text does not contain** |
| Empty cells | **Is empty**, **Is not empty** |
| Position in the range | **Duplicate values**, **Top values**, **Bottom values**, **Above average**, **Below average** |
| Your own test | **Custom formula** |
| Colours by value | **Colour scale**, with 2 or 3 colours from the lowest value to the highest |

For **Top values** and **Bottom values**, type how many cells to mark. If you type no number, the rule marks 10 cells.

For **Custom formula**, write the formula for the first cell of the range. Put `$` before a column letter to keep the column the same. For example, `=$D2="Late"` colours each full row where column D holds "Late".

### Change the rules

The panel lists the rules of the sheet. Each rule has 4 buttons: **Move up**, **Move down**, **Change** and **Delete**. If 2 rules colour the same cell, the rule that is lower in the list wins.

### Ask the agent

```text
Colour each amount above 1000 green and each amount below 0 red
```

## Comments

Select cells, right-click, and click **Comment on these cells**. Refer to [Comments](comments.md).

## Templates

The Home screen has 6 sheet templates, for example **Monthly budget** and **Invoice**. Refer to [Templates](templates.md).

## What is not available in Sheets

These items are not built:

- Charts in Excel files
- Pivot tables
- Data validation and dropdown lists
- Named ranges
- Find and replace
- Print settings for sheets
- A new line inside a cell

The [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md) lists them.
