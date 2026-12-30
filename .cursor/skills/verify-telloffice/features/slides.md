# Slides

A person adds a title slide, types a title, and that exact title is still there after a reload.

Recipe: slides
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Slide.tsx, apps/web/src/slides/TextEdit.tsx, packages/format-slides/src/deck.ts, apps/server/src/content.ts

## Sub-features

- `slides-create` starts a blank deck.
- `slides-add` adds a title slide.
- `slides-edit` types `Verify deck` into the title.
- `slides-persist` keeps that title after reload.

## How to get to it (user POV)

- On Home, choose **Slides** under Start blank.
- Choose **Add a title slide**.
- Double-click the title and type the new text.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** Start a blank deck. The empty-deck message appears.
- **Add.** Choose Add a title slide. The Slides list shows `Slide 1: Title`.
- **Edit.** Double-click the title, type `Verify deck`, and press Escape. The list shows `Slide 1: Verify deck`, and the stage shows `Verify deck`.
- **Reload.** Reload the page. The list and the stage still show `Verify deck`.

## Gotchas

- A new deck has no slides until you add one or the agent writes some.
- The starter title is `Title`. The recipe must replace that text.
- Present mode, themes, layouts and print are in `slides-present`.
