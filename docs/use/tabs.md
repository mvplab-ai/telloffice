---
title: Tabs
description: Keep a doc and a sheet together in one file with tabs, add, rename and remove tabs, and let the agent read from other tabs.
section: Use TellOffice
order: 7
---

A file in TellOffice can hold more than 1 tab. Each tab is a doc or a sheet. Tabs let you keep the parts of 1 project together, for example a plan as a doc and its budget as a sheet.

A new file starts with 1 tab. A file can hold a maximum of 20 tabs.

## Where the tabs are

The tabs are in the header of a file, right of the menu bar. Each tab shows an icon for its format and its title. The open tab has a small arrow button.

<!-- screenshot: the header of a file with a Doc tab and a Sheet tab, and the menu that adds a tab -->

## Add a tab

1. Click the **+** button right of the tabs. A menu opens with the title **Add to this file**.
2. Click **Doc** or **Sheet**.

TellOffice adds an empty tab and opens it.

## Go to a different tab

Click the tab. Each tab has its own address in the browser, so you can keep a bookmark for it.

## Rename a tab

1. Open the tab.
2. Click the arrow button on the tab.
3. Type the new name in **Tab name**. It can have a maximum of 80 characters.
4. Click **Rename**, or press Enter.

## Remove a tab

1. Open the tab.
2. Click the arrow button on the tab.
3. Click **Delete tab**. The button changes to **Delete this tab for good?**
4. Click again.

> **Caution:** You cannot get a removed tab back. Its content, its comments and its run history go away with it.

You cannot remove the last tab of a file. To remove the last tab, remove the file on the Home screen.

## What belongs to a tab

Each tab has its own items:

- Its content
- Its **Activity** list, with the runs of the agent
- Its comments
- Its downloads in the **File** menu

The file name belongs to the full file. When a file has more than 1 tab, its card on the Home screen shows the number of tabs. The small picture on the card shows the first tab.

## How the agent works with tabs

The agent writes only in the tab that is open. It can read the other tabs of the same file.

This lets you build 1 tab from a different tab. For example, a file has a doc tab "Plan" and a sheet tab "Budget".

1. Open the "Budget" tab.
2. Type this instruction, and press Enter:

   ```text
   Read the Plan tab and build a budget with one row for each work package
   ```

The agent reads the "Plan" tab, then fills the sheet. Name the tab in your instruction so that the agent knows where to look.

The same works in the other direction:

1. Open the "Plan" tab.
2. Type this instruction, and press Enter:

   ```text
   Add a short section that summarises the totals from the Budget tab
   ```

Limits:

- The agent cannot change a tab that is not open. To change 2 tabs, give 1 instruction in each tab.
- The agent reads the other tab as text. For a long tab, it reads approximately the first 60,000 characters.
- The agent cannot read tabs of other files.

## Sheets inside a sheet tab

Do not confuse tabs with sheets. A sheet tab holds a workbook, and a workbook can hold more than 1 sheet. The sheets of a workbook are at the bottom of the grid. Formulas can read across the sheets of 1 workbook, but not across tabs. Refer to [Sheets](sheets.md).
