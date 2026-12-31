# Doc indents and paragraph spacing

A person sets left, right, first-line and hanging indents, and spacing before and after, from Format > Paragraph. The agent stores the same values. The editor, HTML download and Word file keep those values. Lists stay as they were. Reload keeps the measured boxes.

Recipe: docs-indent
Covers: apps/web/src/DocEditor.tsx, packages/format-doc/src/format.ts, packages/format-doc/src/tools.ts, packages/format-doc/src/docx.ts

## Sub-features

- Hand, hang, agent, live, undo, reload, export, clear, and a landscape left indent of 10 in.

## How to get to it (user POV)

- Click in a paragraph or heading, then choose **Format** > **Paragraph**.
- Ask the agent, or a program, to set indents or paragraph spacing.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Hand.** Set left 0.5 in, right 0.25 in, first-line 0.5 in, space before 0.2 in and space after 0. Margins are 48 px, 24 px, text-indent 48 px, margin-top 19.2 px and margin-bottom 0.
- **Hang.** Set hanging 0.5 in. Text-indent is -48 px. The wrap line starts 48 px to the right of the first line.
- **Agent.** `format` the heading with left 0.5, first-line 0.25 and space before 0.1. `read_document` names those values.
- **Live.** A second page shows margin-left 48 px.
- **Undo.** Undo restores first-line 48 px.
- **Reload.** The hanging body keeps text-indent -48 px. The heading keeps first-line 24 px.
- **Export.** Print keeps those boxes. HTML has the data attributes and inch styles. Word has `w:left="720"`, `w:hanging="720"`, `w:firstLine="360"` and `w:before`. Markdown is unchanged.
- **Clear.** Clear restores margin-left 0. Negative spacing returns 400 and `Spacing before and after cannot be negative.`
- **Landscape.** Letter landscape with 0.25 in margins accepts left indent 10 in. The box is 960 px and Word has `w:left="14400"`.
## Gotchas

- Assert computed margin, text-indent and wrap positions, not a stored JSON field.
- Leave 600 ms between the hanging change and Undo.
