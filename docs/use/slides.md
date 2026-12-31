---
title: Slides
description: Make a deck of slides with the agent or by hand, with layouts, themes, text that fits its box, pictures, tables, speaker notes, Present mode, a PowerPoint download, a PDF download and pictures of each slide.
section: Use TellOffice
order: 4
---

A slides tab holds a deck: a list of slides that you show to other people. Each slide is a page with a fixed shape, 16 wide and 9 high.

You can tell the agent what the deck is about, and the agent builds the slides. You can also make and change each slide by hand. The agent and you use the same operations.

> **Note:** Slides came after version 0.2.0. It is in the image `ghcr.io/mvplab-ai/telloffice:edge` and in the source. The next release has it.

## Make a deck

| To start with | Do this |
| --- | --- |
| An instruction | On the Home screen, select **Slides** below the instruction box. Write what the deck is about, and send it. |
| An empty deck | On the Home screen, select **Slides** under **Start blank**. |
| A template | On the Home screen, select one of the 8 deck templates. See [Templates](templates.md). |
| A deck in a file that you have | In the file, select **+** next to the tabs, and select **Slides**. |

## The screen

| Part | What it is |
| --- | --- |
| The list of slides | On the left. It shows each slide small, with its number. |
| The slide | In the middle. You select, move and change its parts here. |
| Speaker notes | Below the slide. The audience does not see the notes. |
| The toolbar | Above the slide. It has the tools for slides, parts and text. |
| The instruction box | At the bottom. You tell the agent what to do here. |

## Tell the agent what to make

Write what you want in plain words. These instructions are examples:

- "Make a 7-slide pitch for a bike repair shop. Put what I say in the notes."
- "Add a slide with our three prices as a table, after slide 4."
- "Change slide 2 to a comparison: today on the left, with us on the right."
- "Make each slide shorter. At most 4 bullets."
- "Use the theme Midnight."

To limit the agent to one part, select the part first. The instruction box then shows the selection. See [Instruct the agent](instruct-the-agent.md).

The agent cannot get pictures. For a picture, it makes a place for the picture and writes what the picture must show. You add the picture.

Each run of the agent is one entry in the **Activity** list. A red dot in the list of slides marks each slide that the run changed. Select **Keep** or **Undo**.

## Layouts

A layout puts the parts of a slide in their places. Thus a title is at the same place on each slide, the margins are equal, and you do not move boxes by hand. TellOffice has 16 layouts.

| Layout | What it has |
| --- | --- |
| Title | A large title and a line below it. For the first slide. |
| Section | A title on the accent colour. For a break between the parts of a deck. |
| Title and content | A title, and text or a list. |
| Two columns | A title and 2 blocks of text. |
| Comparison | 2 columns, each with a heading. |
| Picture on the right | A title and text on the left, a picture on the right half. |
| Picture on the left | A picture on the left half, a title and text on the right. |
| Picture | A title, one large picture and a caption. |
| Big number | One large number, a label and a short text. |
| Quote | A sentence that a person said, and the name of the person. |
| Cards | A title and 2 to 4 cards, each with a heading and a few words. |
| Steps | A title and 3 to 5 steps with numbers. |
| Table | A title and a table. |
| Title only | A title. The rest of the page is free. |
| Closing | A few words in the middle. For the last slide. |
| Blank | An empty page. |

To add a slide with a layout, select **New slide** (the plus icon) on the toolbar, and select a layout.

To give a slide a different layout, select the slide, select **Layout of this slide** on the toolbar, and select a layout. The slide keeps its words. Words that the new layout has no place for stay on the slide as a free part.

## Themes

A theme sets the fonts and the colours of the full deck. Each slide follows the theme. TellOffice has 8 themes.

| Theme | Look |
| --- | --- |
| Plain | White, with black text and a blue accent. |
| Editorial | Off-white, with serif titles and a deep red accent. |
| Midnight | Dark navy, with white text and a cyan accent. |
| Forest | Soft green-grey, with serif titles and a green accent. |
| Signal | White and black, with heavy titles and a yellow accent. |
| Studio | Light grey, with rounded titles and a violet accent. |
| Clay | Warm sand, with display titles and a rust accent. |
| Slate | Dark charcoal, with white text and a lime accent. |

To change the theme, select **Theme of the deck** on the toolbar, and select a theme.

A part that you gave its own colour or font keeps it when the theme changes.

## Work with slides

| To do this | Do this |
| --- | --- |
| Open a slide | Select it in the list. Or press the Up and Down arrow keys in the list. |
| Add a slide | Select **New slide**, and select a layout. The new slide comes after the open slide. |
| Copy a slide | Select **Slide > Duplicate slide**. |
| Delete a slide | Select **Slide > Delete slide**. Or press Delete in the list. |
| Move a slide | Drag it in the list. Or press Alt and the Up or Down arrow key in the list. |

## Work with parts

A part is one thing on a slide: a text, a shape, a picture or a table.

| To do this | Do this |
| --- | --- |
| Select a part | Click it. Or press Tab on the slide to go from part to part. |
| Move a part | Drag it. Or press an arrow key. With Shift, the part moves 10 steps. |
| Change the size | Drag one of the 8 small squares on the edge of the part. |
| Change the text | Double-click the part, or press Enter. Press Esc when you are done. |
| Copy and paste | Press Ctrl+C and Ctrl+V (⌘C and ⌘V on a Mac). |
| Put a part in front or behind | Select **Bring to front** or **Send to back** on the toolbar. |
| Delete a part | Press Delete. |

While you drag a part, it catches on the middle and the margins of the page. A pink line shows where it caught.

To add a part, use the toolbar or the **Insert** menu: **Text box**, **Shape**, **Picture** or **Table**. The shapes are rectangle, rounded rectangle, ellipse, line and arrow.

### Text

While you change a text, the toolbar has **Bold**, **Italic**, **Bulleted list** and **Numbered list**. In a list, press Tab to move an item one level in.

For a selected part, the toolbar sets the font, the size, the colour, the fill colour, and where the text is in its box.

### Text that fits its box

The parts of a layout make long text smaller, so that the text stays in its box. The size goes down to 60% of the usual size, and not below 12 points. Text on a slide must be easy to read from far away.

If the text is too long also at the smallest size, it goes out of the box. Use fewer words, or put some of the text on a new slide. The agent gets a message when a text is too long, and it shortens the text.

To set a fixed size for a part, select a size on the toolbar. To let the text fit its box again, select **Auto**.

## Pictures

To add a picture, select **Picture** on the toolbar and select a file. You can also drag a picture file onto the slide, or paste a picture.

A layout with a picture shows a place for the picture, with a broken line around it. Double-click the place to select a file.

A picture fills its box, and the edges that do not fit are cut. The picture keeps its shape.

The file types are PNG, JPEG, GIF, WebP and SVG. A picture can be 10 MB at most. TellOffice keeps the picture on your server.

## Tables

To add a table, select **Table** on the toolbar, or use the layout **Table**.

| To do this | Do this |
| --- | --- |
| Change a cell | Double-click the cell and type. Press Tab to go to the next cell. |
| Add or remove a row | Select the table. Then select **+R** or **−R** on the toolbar. |
| Add or remove a column | Select the table. Then select **+C** or **−C** on the toolbar. |

A table can have 8 columns and 12 rows at most. A table on a slide is for a few numbers that the audience reads. For calculations, use a sheet tab.

### A table from a sheet

To put a table that follows a sheet, select **Insert > Table from a sheet**. Choose the sheet tab, the sheet and the range, then select **Insert the table**.

The table shows the cells as the sheet shows them, including the number format. When the sheet changes, the table changes. The link uses the tab, so a rename of the sheet tab keeps the link. A table can follow only a sheet tab of the same file. A linked table shows 12 rows and 8 columns at most. If the range is larger, the table says so. If the tab, the sheet or the range is missing, empty or not valid, the table says that and the deck still opens.

You cannot type in a linked table. Select the table, then select **Change the sheet link** or **Keep this table without the sheet**. After you keep the table without the sheet, the cells stay as they are and you can edit them. The agent adds the same table with `add_element` and `from_tab` and `from_range`. `read_slides` shows the link and the current cells.

### A chart from a sheet

To put a chart that follows a sheet, select **Insert > Chart from a sheet**. Choose the sheet tab, the sheet, the range and the chart type, then select **Insert the chart**. The types are Column, Stacked column, Bar, Line, Area, Pie, Doughnut and Scatter.

The chart is drawn like the chart of a sheet for the same cells and type. When the sheet changes, the chart changes. The link uses the tab, so a rename of the sheet tab keeps the link. A chart can follow only a sheet tab of the same file. A chart draws 5000 points and 24 series at most. If the range is larger, the chart says so. If the tab, the sheet or the range is missing, empty or not valid, or if the cells have no numbers, the chart says that and the deck still opens.

Select the chart, then select **Change the sheet link** or **Keep this chart without the sheet**. After you keep the chart without the sheet, the picture stays as it is. The agent adds the same chart with `add_element`, `kind` `chart`, `from_tab`, `from_range` and `chart`. `read_slides` shows the link, the type and the current values.

## Speaker notes

Write what you say on a slide in **Speaker notes**, below the slide. Each slide has its own notes. To show or hide the notes, select **View > Speaker notes**.

## Present

1. Select **Present** at the right of the toolbar. The slide fills the screen.
2. Press the Right arrow key or Space for the next step, or for the next slide when the slide has no more steps.
3. Press Esc to end.

| Key | What it does |
| --- | --- |
| Right arrow, Down arrow, Space, Enter, Page Down, or a click | The next step, or the next slide |
| Left arrow, Up arrow, Page Up, Backspace | The step before, or the slide before |
| Home | The first slide |
| End | The last slide |
| S | Shows or hides the speaker view |
| Esc | Ends the show |
| F5 | Starts at slide 1 |
| Ctrl+Enter (⌘Enter on a Mac) | Starts at the open slide |

The speaker view shows the slide, the next slide, your notes and the time since the start. Use it when you present from one screen and only you see that screen.

**View > Present from the first slide** starts at slide 1. The **Present** button starts at the open slide.

Each slide has a transition: **none**, **fade** or **slide**. A slide with no stored transition uses fade. Select **Slide** and then the transition. The agent sets the same value with `set_slide`. If the computer asks for less motion, the slide appears with no animation.

A step is a part that appears when you go forward, and hides when you go back. Select the part, select **Slide**, and select **Show this part as a step**. The agent sets the list of part ids with `set_slide`.

## Download as PowerPoint

Select **File > Download as PowerPoint (.pptx)**.

The file has each slide with its text boxes, shapes, pictures and tables at the same places and sizes. You can change them in PowerPoint, Keynote or Google Slides. The speaker notes are in the file.

Know these limits:

- The file names the fonts of the theme, but it does not contain them. On a computer that does not have a font, the program shows a different font. The fonts of TellOffice are free fonts that you can install.
- A WebP or SVG picture is not in the file. The file has an empty box with the description of the picture in its place.
- The project checked the file with the viewer of macOS. The project did not check the file in each version of PowerPoint.

TellOffice cannot open a PowerPoint file. See [File formats](../reference/file-formats.md).

## Download as PDF, or as pictures

Select **File > Download as PDF (.pdf)**. The browser draws each slide as the editor draws it. The file has one page for each slide. Each page is 960 by 540 points. Latin words are text that you can select. Other writing and emoji are in the picture of the slide.
Select **File > Download pictures (.zip)**. The zip has the name of the deck and one PNG for each slide, numbered `01.png`, `02.png`, and so on. A deck with 100 slides or more uses three digits, such as `001.png`. Each picture is 1920 by 1080 pixels.

## Print, or save as PDF

Select **File > Print, or save as PDF**. The print window of the browser opens. Each slide is one page. To get a PDF, select **Save as PDF** as the printer.

## What Slides does not have yet

- TellOffice cannot open `.pptx` files.
- A slide has no charts. Make a chart in a sheet tab. A table can follow a sheet range.
- You cannot turn a part, and you cannot put parts in a group.
- A line goes from the top left to the bottom right of its box.
- A comment is for a full slide or a part. The slide does not mark the commented part.

The [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md) has a row for most of these.
