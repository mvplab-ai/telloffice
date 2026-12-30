# Rename and delete a tab

A person adds a sheet tab, renames it to Budget, and deletes it. After a reload only the Doc tab remains.

Recipe: tabs-edit
Covers: apps/web/src/FilePage.tsx, apps/server/src/store.ts

## Sub-features

- `tabs-rename` changes the sheet tab title to Budget.
- `tabs-delete` removes that tab.

## How to get to it (user POV)

- Open the arrow on the tab, rename it, then delete it.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Add.** Add a Sheet tab.
- **Rename.** Rename it to Budget. Reload. The tab list still shows Budget.
- **Delete.** Delete the Budget tab. The Doc editor is open.
- **Reload.** Only Doc remains. Budget is gone.

## Gotchas

- Delete needs two clicks. The second label is `Delete this tab for good?`.
- A file must keep one tab.
