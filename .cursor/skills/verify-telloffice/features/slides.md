# Slides

A person adds a title slide to a deck. The slide is still there after a reload.

Recipe: slides
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Slide.tsx, packages/format-slides/src/deck.ts, apps/server/src/content.ts

## Sub-features

- `slides-create` starts a blank deck.
- `slides-add` adds a title slide.
- `slides-persist` keeps the slide after reload.

## How to get to it (user POV)

- On Home, choose **Slides** under Start blank.
- Choose **Add a title slide**.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** Start a blank deck. The empty-deck message appears.
- **Add.** Choose Add a title slide. The Slides list shows Slide 1.
- **Reload.** Reload the page. Slide 1 is still listed, and `GET /api/tabs/:id/slides` returns at least one slide.

## Gotchas

- A new deck has no slides until you add one or the agent writes some.
- Present mode is deferred to PR C.

## Unmapped in this recipe

Present mode, themes, and PowerPoint download wait for PR C.
