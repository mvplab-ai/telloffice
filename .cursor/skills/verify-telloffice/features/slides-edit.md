# Slides edit

A person writes speaker notes, duplicates a slide, and types in a table cell. Those results remain after a reload.

Recipe: slides-edit
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/TextEdit.tsx, packages/format-slides/src/deck.ts

## Sub-features

- `slides-notes` stores `Say the opening line.`
- `slides-duplicate` adds Slide 2.
- `slides-table` types `Owner` in a table cell.

## How to get to it (user POV)

- Type in **Speaker notes**, choose **Slide > Duplicate slide**, then **Table**.

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Notes.** Add a title slide and write `Say the opening line.`
- **Duplicate.** Duplicate the slide. Slide 2 appears.
- **Table.** Insert a table on slide 2 and type `Owner` in the first cell.
- **Reload.** Slide 1 still has those notes. Slide 2 still shows `Owner`.

## Gotchas

- Speaker notes belong to the open slide. After reload, open slide 1 before reading the notes.
