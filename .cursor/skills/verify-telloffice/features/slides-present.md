# Slides present

A person changes a slide layout, sets the Midnight theme, and opens Present. The layout and theme remain after a reload.

Recipe: slides-present
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Present.tsx, apps/web/src/slides/Slide.tsx, packages/format-slides/src/themes.ts, packages/format-slides/src/layouts.ts

## Sub-features

- `slides-layout` changes a title slide to Title and content.
- `slides-theme` sets Midnight.
- `slides-show` opens Present on slide 1 of 1 and ends with Escape.

## How to get to it (user POV)

- Use **Layout of this slide**, **Theme of the deck** and **Present**.

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Layout.** Add a title slide, then choose Title and content. The stage shows the starter body `Text`.
- **Theme.** Choose Midnight. The slide background is `rgb(14, 22, 40)`.
- **Present.** Choose Present. The dialog is `Slide 1 of 1`. Escape closes it.
- **Reload.** The body `Text` and the Midnight background remain.

## Gotchas

- Present requests full screen. Headless Chromium still shows the dialog.
