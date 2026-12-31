# Doc suggesting mode

Recipe: docs-suggest
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/suggest.tsx, apps/web/src/doc/find.tsx, packages/format-doc/src/suggest.ts, packages/format-doc/src/model.ts

- Type `Keep this.`, suggest ` more` and delete `Keep`. Markdown is `Keep this.\n`.
- A second editor types `Z` at the start. The insertion mark stays ` more`. Accept and reject leave `ZKeep this. more`.
- Caret Backspace, Delete, Enter, cut and Replace leave accepted Markdown `Keep this.\n`.
