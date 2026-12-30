# Slides edit

A person writes speaker notes, duplicates a slide, types in a table cell, adds a text box and a picture, brings a part to the front, moves a slide and deletes a slide. Those results remain after a reload.

Recipe: slides-edit
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/TextEdit.tsx, packages/format-slides/src/deck.ts

## Sub-features

- `slides-notes` stores `Say the opening line.`
- `slides-duplicate` adds Slide 2.
- `slides-table` types `Owner` in a table cell.
- `slides-textbox` adds `Back box` and `Front box`.
- `slides-picture` inserts a PNG.
- `slides-order` brings `Back box` to the front.
- `slides-move` moves `Move slide` above `Keep slide`.
- `slides-delete` deletes a spare slide.

## How to get to it (user POV)

- Type in **Speaker notes**, choose **Slide > Duplicate slide**, then **Table**, **Text box**, **Picture**, **Bring to front**, **Move slide up** and **Delete slide**.

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Notes.** Add a title slide and write `Say the opening line.`
- **Duplicate.** Duplicate the slide. Slide 2 appears.
- **Table.** Insert a table on slide 2 and type `Owner` in the first cell.
- **Reload.** Slide 1 still has those notes. Slide 2 still shows `Owner`.
- **Parts.** Name the slides `Keep slide` and `Move slide`. Add text boxes `Back box` and `Front box`. Bring `Back box` to the front. Insert a picture.
- **Move.** Move `Move slide` up. It becomes slide 1.
- **Delete.** Add a spare slide and delete it. Two slides remain.
- **Reload.** Slide 1 is `Move slide` with the text boxes and picture. Slide 2 is `Keep slide`.

## Gotchas

- Speaker notes belong to the open slide. After reload, open slide 1 before reading the notes.
