# Slides present

A person changes a slide layout, sets the Midnight theme, opens Present on the second slide, and prints one page per slide. The layout and theme remain after a reload.

Recipe: slides-present
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Present.tsx, apps/web/src/slides/Slide.tsx, packages/format-slides/src/themes.ts, packages/format-slides/src/layouts.ts

## Sub-features

- `slides-layout` changes a title slide to Title and content.
- `slides-theme` sets Midnight.
- `slides-show` opens Present on slide 2 of 2 and ends with Escape.
- `slides-print` prints two slides as two pages.

## How to get to it (user POV)

- Use **Layout of this slide**, **Theme of the deck**, **Present** and **File > Print, or save as PDF**.

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Layout.** Add a title slide, add a second slide, then choose Title and content. The stage shows the starter body `Text`.
- **Theme.** Choose Midnight. The slide background is `rgb(14, 22, 40)`.
- **Present.** Choose Present. The dialog is `Slide 2 of 2`. Escape closes it.
- **Print.** Choose Print, or save as PDF. The print layout shows two `.sl-frame` pages, each with `Title`, and each frame breaks after the page.
- **Reload.** The body `Text` and the Midnight background remain.

## Gotchas

- Present requests full screen. Headless Chromium still shows the dialog.
- Headless Chromium does not open a print dialog. The recipe stubs `window.print` and asserts the print layout.
