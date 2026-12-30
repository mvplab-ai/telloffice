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

- **Add.** Add a Sheet tab. The sheet grid appears.
- **Count.** `GET /api/files/:id` lists 2 tabs.
- **Reload.** Reload. The file still has 2 tabs.

## Gotchas

- A file needs at least one tab. This recipe does not delete a tab.
