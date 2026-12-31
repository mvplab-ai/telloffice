# Doc named styles

A program changes the Heading style of a doc. Two Heading blocks take the new colour, size and Lora font. A Normal text block takes the Normal colour. Direct colour on one heading still wins. A person then updates Heading to match from the Format menu, the other Heading follows, and Undo restores the earlier style. The HTML download carries the named-style CSS and a bold-off mark. The Home thumbnail follows that doc, and a second doc keeps its own thumbnail. The result remains after a reload.

Recipe: docs-styles
Covers: apps/web/src/DocEditor.tsx, packages/format-doc/src/styles.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/kit.ts, packages/format-doc/src/docx.ts

## Sub-features

- `docs-styles-set` changes the Heading and Normal text styles through the API tool path.
- `docs-styles-match` shows the new look on two Heading blocks.
- `docs-styles-font` shows the Lora family stack on a Heading.
- `docs-styles-normal` shows the Normal text colour on a paragraph.
- `docs-styles-direct` keeps a direct colour on one heading.
- `docs-styles-reload` keeps the named styles after a reload.
- `docs-styles-hand` updates Heading to match from the Format menu, shows the change on the other Heading, and undoes that update.
- `docs-styles-html` downloads HTML that carries the Heading and Normal CSS and a bold-off mark.
- `docs-styles-thumb` shows the Heading look on the Home thumbnail, and a second doc keeps its own thumbnail.

## How to get to it (user POV)

- Ask the agent, or a program, to change a named style of the open doc.
- Click in a Heading, change its look, then choose **Format** > **Update Heading to match**.
- Choose **Format** > **Reset Heading** to restore the built-in Heading look.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Write.** Create a doc. Add Heading `Alpha`, Heading `Beta` and Normal text `Body line`.
- **Direct.** Set the colour of `Beta` to `#B42318` with the format tool.
- **Style.** Call `set_style` for Heading with colour `#1D4ED8`, size 22 and font Lora. Call `set_style` for Normal text with colour `#0F766E`.
- **Match.** `Alpha` has colour `rgb(29, 78, 216)`, font size 22pt and font family `"Lora Variable", Lora, Georgia, serif`. `Beta` still has colour `rgb(180, 35, 24)`. `Body line` has colour `rgb(15, 118, 110)`.
- **Reload.** Reload the page. The same computed styles are still there.
- **Hand.** Click `Alpha`. The toolbar size is 22. Select `Alpha` and set the size to 28. Choose **Format** > **Update Heading to match**. `Alpha` and `Beta` have font size 28pt. `Beta` still has colour `rgb(180, 35, 24)`. `Body line` still has colour `rgb(15, 118, 110)`.
- **Undo.** Undo. `Beta` has font size 22pt again. `Alpha` keeps the direct 28pt size that the update removed. Reload. The same sizes remain.
- **HTML.** Click `Alpha` and turn Bold off. Download the web page. The file contains `h2{font-family:"Lora Variable", Lora, Georgia, serif;font-size:22pt;color:#1D4ED8}` and `body>p,li>p,td p,th p{color:#0F766E}`. It contains `data-font-weight="off"` and `font-weight: 400`. It keeps `#B42318` on `Beta`.
- **Thumbnail.** Open Home. The Named styles card heading `Alpha` has colour `rgb(29, 78, 216)` and font `"Lora Variable", Lora, Georgia, serif`. Create Other styles with Heading `Zeta` and Heading colour `#B42318`. Home still shows Named styles in `rgb(29, 78, 216)`. Other styles shows `Zeta` in `rgb(180, 35, 24)`.

## Gotchas

- Assert computed colour, font size and font family of the block text, not a stored JSON field.
- Heading in the editor is heading level 2. Do not remap Title or Subheading.
- Leave 600 ms between the size change, the style update and Undo so they are separate undo steps.
