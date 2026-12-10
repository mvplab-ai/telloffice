---
title: Your first doc
description: Tell the agent to write a doc, review its work, keep or undo each run, limit an instruction to a selection, and download the result.
section: Get started
order: 3
---

In this tutorial, the agent writes a doc for you. You then change the doc with more instructions, undo one of them, and download the result as a Word file. The tutorial takes approximately 10 minutes.

Before you start, [install TellOffice](install.md) and [connect a model](connect-a-model.md).

## Step 1: Tell the agent what to make

1. Open TellOffice. The Home screen shows **What should the agent make?**
2. Make sure that **Doc** is the selected format below the text box.
3. Type this instruction in the box:

   ```text
   A launch plan for a new mobile app, with a timeline table and a budget
   ```

4. Press Enter.

TellOffice makes a new file and opens it. The agent starts immediately.

<!-- screenshot: the Home screen with an instruction in the box and the Doc format selected -->

## Step 2: Follow the work

While the agent works, you see 3 things:

- A status at the top right shows what the agent does at this moment, for example **Writing**.
- The text appears on the page. The parts that the agent changed have a colour tint.
- The **Activity** list at the right shows the run with the words **Working now**.

Each instruction makes 1 run. When the run is complete, the **Activity** list shows a short summary of the work. Below the summary you see your instruction and 2 buttons: **Keep** and **Undo**.

If you do not see the **Activity** list, click the **Activity** button at the top right.

## Step 3: Keep the run

1. Read the doc.
2. If the result is good, click **Keep** in the **Activity** list.

The tint goes away. The run stays in the list as a record.

**Keep** is a decision, not a save. TellOffice saves each change automatically, and the header shows **Saved**. Before you click **Keep**, the run is open, and you can undo it as one step.

## Step 4: Give a second instruction

The instruction box is at the bottom of the file. Its placeholder is **Tell the agent what to write or change**.

1. Click in the instruction box. As an alternative, press Ctrl+K (⌘K on a Mac).
2. Type this instruction:

   ```text
   Add a short summary at the top
   ```

3. Press Enter.

The agent reads the doc, then adds the summary. A new run appears at the top of the **Activity** list.

## Step 5: Undo a run

1. Type this instruction, and press Enter:

   ```text
   Rewrite the whole doc as a poem
   ```

2. Let the run complete.
3. Click **Undo** on that run in the **Activity** list.

The doc goes back to its state before the run. The run stays in the list with the word **Undone**. **Undo** removes only the changes of that run. Text that you typed after the run stays.

## Step 6: Limit an instruction to a selection

1. Select 1 paragraph of the doc with the mouse.
2. Look at the instruction box. The first button now shows **Selection:** and the first words of your selection.
3. Type this instruction, and press Enter:

   ```text
   Make this shorter
   ```

The agent changes only the selected paragraph. All other blocks stay as they are.

To give an instruction for the full doc while text is selected, click the **Selection:** button. It changes to **Whole doc**.

## Step 7: Change the doc by hand

You can edit the doc at all times, as in a word processor.

1. Click in the title, and change some words.
2. Select a word, and click the **Bold** button in the toolbar.

Your edits and the edits of the agent go into the same doc. The full description of the editor is in [Docs](../use/docs.md).

## Step 8: Give the file a name

1. Click the file name in the header, next to **Files**.
2. Type a new name.
3. Press Enter.

## Step 9: Download the doc

1. Click **File** in the menu bar.
2. Click **Download as Word (.docx)**.

The browser saves a `.docx` file with the name of your file. You can open it in Microsoft Word and in other word processors.

The **File** menu also has downloads as Markdown, as a web page and as plain text. For a PDF, click **Print or save as PDF**. Refer to [Files in and out](../use/files-in-and-out.md).

## What you learned

- An instruction on the Home screen makes a new file.
- Each instruction is 1 run, and each run is 1 step that you can keep or undo.
- A selection limits the agent to a part of the doc.
- The agent and you work in the same doc.

Next, make [your first sheet](your-first-sheet.md), or read [Instruct the agent](../use/instruct-the-agent.md).
