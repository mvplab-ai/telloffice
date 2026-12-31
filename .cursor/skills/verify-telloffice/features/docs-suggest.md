# Doc suggesting mode

Suggesting mode records insertions and deletions. Accepted text stays until a decision.

Recipe: docs-suggest
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/suggest.tsx, apps/web/src/doc/find.tsx, packages/format-doc/src/suggest.ts, packages/format-doc/src/model.ts

## Driving it with Playwright

- Type `Keep this.`, turn Suggesting mode on, type ` more`, delete `Keep`. Markdown is `Keep this.\n`.
- A second editor shows the marks. Accept the insertion and reject the deletion. Text is `Keep this. more`.
- Caret Backspace, Delete, Enter, cut and Replace leave accepted Markdown `Keep this.\n`.
