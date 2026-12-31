---
title: Instruct the agent
description: Write instructions that give good results, limit the agent to a selection, and stop, keep, undo or restore a run.
section: Use TellOffice
order: 1
---

In TellOffice, you tell the agent what you want, and the agent does the work in the file. This page shows how to give instructions and how to control each run.

## Where you give an instruction

You can give an instruction in 3 places.

| Place | What it does |
| --- | --- |
| The box on the Home screen | Makes a new file and starts the first run in it. |
| The instruction box at the bottom of a file | Changes the tab that is open. |
| A comment | Changes the part that the comment is about. The agent answers in the comment. Refer to [Comments](comments.md). |

In each box, press Enter to send the instruction. Press Shift+Enter to start a new line. In a file, press Ctrl+K (⌘K on a Mac) to put the cursor in the instruction box.

An instruction can have a maximum of 20,000 characters.

<!-- screenshot: the instruction box at the bottom of a doc, with the Whole doc button, the Comment button, the model name and the send button -->

## How a run works

Each instruction makes 1 run. A run has these stages:

1. TellOffice saves a version of the tab from before the run.
2. The agent reads the tab.
3. The agent changes the tab through its tools. You see each change in the live file.
4. The agent writes a short summary.
5. The run waits for your decision: **Keep** or **Undo**.

While a run is in progress, the header shows a status such as **Thinking**, **Reading the document**, **Writing** or **Filling cells**. The **Activity** list shows the same run with the words **Working now**.

A tab can have only 1 run in progress at a time. The send button is not available until the run stops.

## Write a good instruction

A good instruction says what you want and where you want it.

- Say the result, not the method. Write `Add a totals row below the last month`, not `Use SUM`.
- Give the facts that the agent cannot know: names, dates, amounts, the audience and the tone.
- Give 1 task in 1 instruction. 2 small runs are easier to review than 1 large run.
- Name the place. Write `in the Budget table` or `in column D`.
- Say what must not change. Write `Do not change the headings`.

Examples for a doc:

```text
Write a one-page brief for a new website. The audience is the sales team.
```

```text
Add a table with 3 columns: task, owner and due date. Fill it from the list above.
```

```text
Set the whole doc in Inter, and make the title dark blue.
```

Examples for a sheet:

```text
Build a project tracker with task, owner, status and due date. Add 5 example rows.
```

```text
Add a column that shows the difference between planned and actual, as a percent.
```

```text
Freeze the header row, and colour each late task red.
```

## Use the suggested instructions

Above the instruction box, TellOffice shows 3 short suggestions. The suggestions change with the state of the tab.

| State | Doc | Sheet |
| --- | --- | --- |
| The tab is empty | **Draft an outline for this**, **Write a first version**, **Start with a summary** | **Build a monthly budget with totals**, **Make a project tracker with status and owner**, **Set up a simple invoice** |
| The tab has content | **Tighten the whole doc**, **Add a summary at the top**, **Set the whole doc in Inter** | **Add a totals row**, **Format the header row**, **Explain the formulas in this sheet** |
| You have a selection | **Make this shorter**, **Make this plainer**, **Highlight this in yellow** | **Sum these cells below**, **Format these as currency**, **Sort these rows** |

Click a suggestion to send it. In an empty doc, a click puts the suggestion in the box, and you then add your subject. The suggestions go away while you type and while a run is in progress.

## Limit the agent to a selection

When you select a part of the tab, the agent changes only that part.

In a doc:

1. Select text. The selection can be some words, 1 block or more than 1 block.
2. Make sure that the first button in the instruction box shows **Selection:**.
3. Type the instruction, and press Enter.

In a sheet:

1. Select 2 or more cells.
2. Make sure that the first button shows **Selection:** and the range, for example **Selection: B2:D10**.
3. Type the instruction, and press Enter.

With a selection, the placeholder of the box changes. In a doc it is **Tell the agent what to do with the selection**. In a sheet it is **Tell the agent what to do with the selected cells**.

To give an instruction for the full tab while a selection is active, click the **Selection:** button. It changes to **Whole doc** or **Whole sheet**. Click it again to go back to the selection.

> **Note:** In a sheet, 1 selected cell does not limit the agent. TellOffice tells the agent which sheet and which cell you are on. Words such as "here" and "this sheet" then mean that place.

## Stop a run

To stop a run in progress, do one of these:

- Click the send button in the instruction box. During a run, it is the **Stop the agent** button.
- Click **Stop** on the run in the **Activity** list.

The run ends with the summary **Stopped before it finished.** The changes that the agent made before the stop stay in the tab. You can click **Undo** to remove them, or **Keep** to accept them.

## Keep a run

Click **Keep** when the result of a run is good.

- The tint or outline on the changed parts goes away.
- The run stays in the **Activity** list as a record.
- You can no longer undo the run as one step.

You do not have to decide immediately. You can give more instructions and decide later. Each open run keeps its own **Keep** and **Undo** buttons.

## Undo a run

Click **Undo** to remove all changes of 1 run as one step.

- **Undo** removes only what that run changed.
- The edits that you or other runs made after it stay.
- The run stays in the list with the word **Undone**.

**Undo** in the **Activity** list is different from **Undo** in the **Edit** menu. The **Edit** menu undoes your own last edit by hand. It does not undo a run of the agent.

## Restore the version before a run

Sometimes a run has no **Keep** and **Undo** buttons, but shows **Restore the version before**. This occurs when TellOffice can no longer undo the run on its own, for example after the server started again.

**Restore the version before** puts the tab back to the version that TellOffice saved before the run.

> **Caution:** **Restore the version before** also removes all edits made after that run, by you and by the agent. Use **Undo** when it is available.

If you click **Undo** and see the message `This run can no longer be undone on its own. Restore the version from before it instead.`, use **Restore the version before**.

## Read the Activity list

Click the **Activity** button at the top right of a file to open or close the list. The newest run is at the top. Below the list is the reminder **Each agent run is one step you can undo.**

Each run shows these items:

| Item | What it means |
| --- | --- |
| **Working now** | The run is in progress. |
| The summary | What the agent says it did. |
| **You asked:** | Your instruction, and the selection if there was one. |
| **Could not finish** | The run failed. The line below gives the cause. |
| **Stopped before it finished.** | You stopped the run. |
| **Undone** | You removed the changes of the run. |
| The time | When the run ended, for example "5 minutes ago". |

## What the agent can do

The agent changes a file only through tools. It has 15 tools for docs and 17 tools for sheets.

In a doc, the agent can do these things:

- Read the doc
- Add, rewrite, move and remove blocks: headings, paragraphs, lists, quotes, code blocks, dividers, tables and pictures
- Change words inside a block and leave the other words as they are
- Set the font, size, colour, highlight, bold, italic, underline, strikethrough, superscript, subscript, alignment, line spacing, indents and paragraph spacing
- Change 1 cell, row or column of a table, and set its header row and cell colours
- Change the size, position, caption and alt text of a picture
- Read and change the named styles Title, Heading, Subheading, Normal text and Quote
- Read and change the page size, the orientation and the margins, and columns on a stretch of the doc. One doc uses one column count.

In a sheet, the agent can do these things:

- Read cells
- Write values and formulas, and fill a formula down a column
- Set number formats and cell formats
- Clear cells, and insert or remove rows and columns
- Sort a range, and set the size of columns and rows
- Add, rename, copy, move and remove sheets
- Merge cells, freeze rows and columns, and set a filter
- Add conditional formatting rules
- Add, change and remove charts

The full tool lists are in [Doc agent tools](../reference/doc-agent-tools.md) and [Sheet agent tools](../reference/sheet-agent-tools.md).

## What the agent cannot do

- The agent cannot change a tab that is not open. It can read the other tabs of the same file. Refer to [Tabs](tabs.md).
- The agent cannot read files on your computer or pages on the internet.
- The agent cannot make a picture. It can show a picture that is already in the doc or that has an `https://` address.
- The agent cannot make a new file, rename a file or remove a file.
- The agent does not remember earlier runs. In each run it reads the tab as it is at that moment. In a comment thread, it also reads the earlier messages of that thread.

A model can make mistakes. Read the result of each run before you click **Keep**, and make sure that numbers and facts are correct.

## The thinking setting

Some models think before they write. This can make a run slow to start. For a model that you connect through an OpenAI-compatible address, you can set how much the model thinks. These providers have the setting: Kimi, DeepSeek, OpenRouter, Ollama and **Other OpenAI-compatible**.

When you add the model, the field is **Thinking before writing**:

| Option | What it does |
| --- | --- |
| **Model's own default** | TellOffice does not send the setting. |
| **Less, starts writing sooner** | The model thinks less. |
| **Off, fastest** | The model does not think first. |

After you add the model, change the setting in the list of connected models. The control shows **Thinking: default**, **Thinking: less** or **Thinking: off**.

The setting has an effect only on models that think first. If a server rejects the setting, select the default of the model. The Ollama preset starts with **Less, starts writing sooner**.

## If a run fails

A failed run shows **Could not finish** and the cause. Frequent causes are a wrong key, a model that cannot call tools, and a usage limit. Refer to [Troubleshooting](../troubleshooting.md).

If no model is connected, the instruction box shows `No model is connected yet. Add one on the Models screen first.` with the link **Open Models**.
