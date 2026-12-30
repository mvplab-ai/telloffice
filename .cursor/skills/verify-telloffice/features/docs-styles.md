# Doc named styles

A program changes the Heading style of a doc. Two Heading blocks take the new colour, size and Lora font. A Normal text block takes the Normal colour. Direct colour on one heading still wins. The result remains after a reload.

Recipe: docs-styles
Covers: apps/web/src/DocEditor.tsx, packages/format-doc/src/styles.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/kit.ts

## Sub-features

- `docs-styles-set` changes the Heading and Normal text styles through the API tool path.
- `docs-styles-match` shows the new look on two Heading blocks.
- `docs-styles-font` shows the Lora family stack on a Heading.
- `docs-styles-normal` shows the Normal text colour on a paragraph.
- `docs-styles-direct` keeps a direct colour on one heading.
- `docs-styles-reload` keeps the named styles after a reload.

## How to get to it (user POV)

- Ask the agent, or a program, to change a named style of the open doc.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Write.** Create a doc. Add Heading `Alpha`, Heading `Beta` and Normal text `Body line`.
- **Direct.** Set the colour of `Beta` to `#B42318` with the format tool.
- **Style.** Call `set_style` for Heading with colour `#1D4ED8`, size 22 and font Lora. Call `set_style` for Normal text with colour `#0F766E`.
- **Match.** `Alpha` has colour `rgb(29, 78, 216)`, font size 22pt and font family `"Lora Variable", Lora, Georgia, serif`. `Beta` still has colour `rgb(180, 35, 24)`. `Body line` has colour `rgb(15, 118, 110)`.
- **Reload.** Reload the page. The same computed styles are still there.

## Gotchas

- Assert computed colour, font size and font family of the block text, not a stored JSON field.
- Heading in the editor is heading level 2. Do not remap Title or Subheading.
