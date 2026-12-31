# Doc ruler

A person shows a horizontal ruler from the View menu and drags the left, first-line or hanging, and right markers. The drag stores the same indent values as Format > Paragraph and the agent. Reload, HTML and Word keep those values. The ruler is off until it is shown.

Recipe: docs-ruler
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/ruler.tsx, apps/web/src/doc/ruler-drag.ts, apps/web/src/doc/doc.css, packages/format-doc/src/format.ts

## Sub-features

- Default off, show, content width, left drag, click with no movement, mid-drag preview, Escape cancel, paused drag and one undo, first-line drag, right drag, hanging drag, undo, two paragraphs, live, reload, export, A4 width, hide.

## How to get to it (user POV)

- Choose **View** > **Show ruler**, click a paragraph, then drag a marker.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Default.** A new doc has no ruler. The body margin-left is 0.
- **Show.** View > Show ruler. The ruler reads `6.5 in`.
- **Left.** Drag Left indent to 0.5 in. margin-left is 48 px. `data-indent-left` is `0.5`.
- **Click.** Click each marker with no movement. Stored left stays `0.5`.
- **Hold.** Drag Left indent to 0.75 in and hold 800 ms. margin-left is 72 px while `data-indent-left` stays `0.5`. Escape restores margin-left 48 px and stored left `0.5`.
- **Pause.** Drag Left indent toward 1 in, pause 800 ms midway, finish, then Undo once. Stored left returns to `0.5`.
- **First.** Drag First-line or hanging indent to 1 in. text-indent is 48 px. `data-indent-first` is `0.5`.
- **Right.** Drag Right indent to 6.25 in. margin-right is 24 px. `data-indent-right` is `0.25`.
- **Hang.** Drag First-line or hanging indent to 0. text-indent is -48 px. `data-indent-hang` is `0.5`. `read_document` names left 0.5, hanging 0.5 and right 0.25.
- **Undo.** Undo restores first-line `0.5`.
- **Two.** Select both paragraphs and drag Left indent to 1 in. Both store `data-indent-left` `1`. The second margin-left is 96 px.
- **Live.** A second page stores `data-indent-left` `1`.
- **Reload.** The ruler stays shown. Stored left `1`, right `0.25` and first `0.5` remain, with boxes 96 px, 24 px and 48 px.
- **Export.** Each HTML paragraph is exactly `data-indent-left="1" data-indent-right="0.25" data-indent-first="0.5"` with style `margin-left: 1in; margin-right: 0.25in; text-indent: 0.5in`. Each Word paragraph is exactly `w:ind w:left="1440" w:right="360" w:firstLine="720"`.
- **A4.** A4 with 0.75 in margins shows `6.77 in`.
- **Hide.** Hide the ruler. The body keeps margin-left 96 px and `data-indent-left` `1`.

## Gotchas

- Assert stored data attributes, computed boxes, `read_document`, HTML and Word. Leave 600 ms before Undo. Hold 800 ms before asserting the live margin.
