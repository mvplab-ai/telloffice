# Doc find and replace

A person finds text in a doc, sees the match count, replaces every match, undoes that replace, and the replacement is still there after a reload.

Recipe: docs-find
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/find.tsx, apps/web/src/doc/doc.css, packages/format-doc/src/find.ts, packages/format-doc/src/tools.ts

## Sub-features

- `docs-find-open` opens find from the toolbar and from Ctrl+F, and closes it with Escape.
- `docs-find-count` shows the match count, highlights matches and moves to the next match.
- `docs-find-options` changes matches with Match case and Whole word.
- `docs-find-replace` replaces every match. Undo restores the original text. The replacement remains after reload.

## How to get to it (user POV)

- Open a doc. Press Ctrl+F, or choose **Find and replace** on the toolbar or in the **Edit** menu.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Open.** Type `cat and Cat and catalog`. Open find from the toolbar. The find bar is visible.
- **Count.** Find `cat`. The count is `1 of 3` and the editor shows 3 highlights. Next match shows `2 of 3`.
- **Options.** Whole word shows `1 of 2`. Match case then shows `1 of 1`.
- **Close.** Escape hides the find bar. Ctrl+F opens it again. Find `zzz`. The count is `No matches`.
- **Replace.** Find `cat` with both options off. Replace changes the current match to `cats`, so the doc reads `cats and Cat and catalog` and the count moves to `2 of 3`. Undo restores the original. Replace all with `dog` makes `dog and dog and dogalog`. Undo restores the original. Replace all again. After reload the doc still reads `dog and dog and dogalog`. Then type `Say ` plus bold `hello` plus ` there`. Replace `hello` with `hi`. The editor HTML still contains `<strong>hi</strong>`.

## Gotchas

- Leave more than 500 ms between typing and Replace all so Undo treats them as two steps. Assert the match-count text and the highlight count, not only that the find bar is open.
