# Tabs

A person adds a second tab to a file. Both tabs are still there after a reload.

Recipe: tabs
Covers: apps/web/src/FilePage.tsx, apps/server/src/app.ts, apps/server/src/store.ts

## Sub-features

- `tabs-add` adds a sheet tab to a doc file.
- `tabs-persist` keeps both tabs after reload.

## How to get to it (user POV)

- Open a file, choose **Add a tab to this file**, then **Sheet**.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Add.** Add a Sheet tab. The sheet grid appears, and the tab list shows Sheet.
- **Reload.** Reload. The sheet grid is still open, and the tab list still shows Doc and Sheet.

## Gotchas

- A file needs at least one tab. Rename and delete are in `tabs-edit`.
