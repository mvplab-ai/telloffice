# Doc named styles

A program changes the Heading style of a doc. Two Heading blocks take the new colour and size. A Normal text block keeps its look. Direct colour on one heading still wins. The result remains after a reload.

Recipe: docs-styles
Covers: apps/web/src/DocEditor.tsx, packages/format-doc/src/styles.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/kit.ts

## Sub-features

- `docs-styles-set` changes the Heading style through the API tool path.
- `docs-styles-match` shows the new look on two Heading blocks.
- `docs-styles-other` leaves a Normal text block unchanged.
- `docs-styles-direct` keeps a direct colour on one heading.
- `docs-styles-reload` keeps the named style after a reload.

## How to get to it (user POV)

- Ask the agent, or a program, to change a named style of the open doc.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Write.** Create a doc. Add Heading `Alpha`, Heading `Beta` and Normal text `Body line`.
- **Direct.** Set the colour of `Beta` to `#B42318` with the format tool.
- **Style.** Call `set_style` for Heading with colour `#1D4ED8` and size 22.
- **Match.** `Alpha` has colour `rgb(29, 78, 216)` and font size 22pt. `Beta` still has colour `rgb(180, 35, 24)`. `Body line` does not have colour `rgb(29, 78, 216)`.
- **Reload.** Reload the page. The same three computed styles are still there.

## Gotchas

- Assert computed colour and font size of the block text, not a stored JSON field.
- Heading in the editor is heading level 2. Do not remap Title or Subheading.
