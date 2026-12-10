---
title: Your first sheet
description: Tell the agent to build a sheet, read its formulas, change a value, add a chart, and download the result as an Excel file.
section: Get started
order: 4
---

In this tutorial, the agent builds a budget sheet for you. You then read a formula, change a value, add a chart and download an Excel file. The tutorial takes approximately 10 minutes.

Before you start, [install TellOffice](install.md) and [connect a model](connect-a-model.md).

## Step 1: Tell the agent what to build

1. Open the Home screen.
2. Below the text box, click **Sheet**.
3. Type this instruction in the box:

   ```text
   A monthly household budget with totals and a savings rate
   ```

4. Press Enter.

TellOffice makes a new file with 1 sheet tab and opens it. The agent starts immediately.

The agent fills the cells, writes the formulas and sets the formats. The grid follows the agent: it scrolls to the cells that the agent changes. The cells of an open run have an outline.

<!-- screenshot: a budget sheet immediately after the agent built it, with the changed cells outlined and the run in the Activity list -->

## Step 2: Keep the run

1. Let the run complete. The **Activity** list at the right shows a summary.
2. Look at the sheet.
3. Click **Keep**.

If the result is not what you want, click **Undo** and give a different instruction.

## Step 3: Read a formula

A cell with a formula shows the result. The formula bar shows the formula.

1. Click a cell that holds a total.
2. Look at the formula bar above the grid, next to **fx**. It shows the formula, for example `=SUM(B2:B9)`.

To have the agent explain the formulas, type this instruction in the instruction box:

```text
Explain the formulas in this sheet
```

The answer appears in the summary of the run, in the **Activity** list.

## Step 4: Change a value

1. Click a cell that holds a number, for example a rent amount.
2. Type a new number.
3. Press Enter.

Each formula that reads this cell shows a new result immediately. The selection moves 1 cell down.

To change a part of a cell, double-click the cell or press F2. Then edit the text and press Enter. To stop the edit without a change, press Escape.

## Step 5: See totals for a selection

1. Drag across 3 or more cells that hold numbers.
2. Look at the bottom right of the sheet.

The status line shows **Sum**, **Average** and **Count** for the selected cells.

## Step 6: Add a chart

You can add a chart by instruction or by hand.

By instruction:

1. Type this instruction in the instruction box, and press Enter:

   ```text
   Add a column chart of spending by category
   ```

2. Click **Keep** when the chart is correct.

By hand:

1. Select the cells for the chart. Include the header row and the label column.
2. Click **Insert** in the menu bar.
3. Click **Chart**.

A column chart appears on the sheet, and the chart editor opens next to it. In the editor you can change the chart type, the cells, the title and the colours. Click **Done** to close the editor.

To move the chart, drag it. To change its size, drag a corner.

## Step 7: Limit an instruction to cells

1. Select a block of cells with numbers.
2. Look at the instruction box. The first button shows **Selection:** and the range, for example **Selection: B2:B9**.
3. Type this instruction, and press Enter:

   ```text
   Format these as currency
   ```

The agent changes only the selected cells.

## Step 8: Download the sheet as an Excel file

1. Click **File** in the menu bar.
2. Click **Download as Excel (.xlsx)**.

The browser saves an `.xlsx` file. The file holds all sheets of the tab, with values, formulas and formats.

> **Caution:** The Excel file does not include the charts. Charts stay in TellOffice. Refer to [Files in and out](../use/files-in-and-out.md) for the full list.

## What you learned

- The agent can write formulas, and you can read each formula in the formula bar.
- You can change values by hand, and the formulas calculate again.
- A selection of cells limits the agent to those cells.
- A chart is a part of the sheet, and the agent and you can change it.

Next, read [Sheets](../use/sheets.md) for the full description of the editor.
