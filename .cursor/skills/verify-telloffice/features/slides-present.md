# Slides present

A person gives two slides distinct titles, changes a layout, sets the Midnight theme, marks a part as a step, sets a slide transition, presents in fullscreen, moves through the step and the slides, and prints one page per slide. The layout, theme, step and transition remain after a reload.

Recipe: slides-present
Covers: apps/web/src/slides/SlidesView.tsx, apps/web/src/slides/Present.tsx, apps/web/src/slides/Slide.tsx, apps/web/src/slides/slides.css, packages/format-slides/src/themes.ts, packages/format-slides/src/layouts.ts, packages/format-slides/src/deck.ts, packages/format-slides/src/tools.ts

## Sub-features

- `slides-layout` changes a title slide to Title and content.
- `slides-theme` sets Midnight.
- `slides-show` opens Present on slide 2 of 2, checks fullscreen and a 1280×720 slide, reveals a step, plays the slide transition, and ends with Escape.
- `slides-print` prints two distinct slides as two pages, in order.

## How to get to it (user POV)

- Use **Layout of this slide**, **Theme of the deck**, **Slide**, **Present**, **F5**, **Ctrl+Enter** and **File > Print, or save as PDF**.

## Driving it with Playwright

Preconditions: a blank deck is open.

- **Layout.** Add a title slide named `Opening talk`, add a second slide named `Agenda items` with body `First point`.
- **Theme.** Choose Midnight. The slide background is `rgb(14, 22, 40)`.
- **Step and transition.** Add a text box `Later point` on slide 2. Mark it as a step. Set Transition: slide.
- **Present.** Choose Present. The dialog is `Slide 2 of 2`. The show is fullscreen. The slide frame is 1280 by 720. `Later point` is hidden, then ArrowRight shows it, ArrowLeft hides it. ArrowLeft opens slide 1. ArrowRight returns to slide 2 with transition `slide` and animation `sl-slide`. With reduced motion the animation is `none`. Escape closes the show on slide 2. F5 starts at slide 1. Ctrl+Enter starts at slide 2.
- **Print.** Choose Print, or save as PDF. Frame 1 shows `Opening talk` and `Subtitle`. Frame 2 shows `Agenda items` and `First point`. Each frame breaks after the page.
- **Reload.** The body `First point`, the text `Later point` and the Midnight background remain. Present from slide 1, then ArrowRight, shows transition `slide`. `Later point` stays hidden until the step is revealed.

## Gotchas

- Present requests full screen. Headless Chromium grants it after the Present click.
- Headless Chromium does not open a print dialog. The recipe stubs `window.print` and asserts the print layout.
- The recipe viewport is 1280×800. A 16:9 slide that fills the width is 1280×720.
