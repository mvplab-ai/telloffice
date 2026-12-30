# Slides present

A person gives two slides distinct titles, changes a layout, sets the Midnight theme, opens Present on the second slide, and prints one page per slide. The layout and theme remain after a reload.

Recipe: slides-present
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Present.tsx, apps/web/src/slides/Slide.tsx, packages/format-slides/src/themes.ts, packages/format-slides/src/layouts.ts

## Sub-features

- `slides-layout` changes a title slide to Title and content.
- `slides-theme` sets Midnight.
- `slides-show` opens Present on slide 2 of 2 and ends with Escape.
- `slides-print` prints two distinct slides as two pages, in order.

## How to get to it (user POV)

- Use **Layout of this slide**, **Theme of the deck**, **Present** and **File > Print, or save as PDF**.

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Layout.** Add a title slide named `Opening talk`, add a second slide named `Agenda items` with body `First point`.
- **Theme.** Choose Midnight. The slide background is `rgb(14, 22, 40)`.
- **Present.** Choose Present. The dialog is `Slide 2 of 2`. Escape closes it.
- **Print.** Choose Print, or save as PDF. Frame 1 shows `Opening talk` and `Subtitle`. Frame 2 shows `Agenda items` and `First point`. Each frame breaks after the page.
- **Reload.** The body `First point` and the Midnight background remain.

## Gotchas

- Present requests full screen. Headless Chromium still shows the dialog.
- Headless Chromium does not open a print dialog. The recipe stubs `window.print` and asserts the print layout.
