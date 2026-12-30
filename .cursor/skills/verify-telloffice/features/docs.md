# Docs

A person writes in a doc, the server saves it, and the text is still there after a reload.

Recipe: docs
Covers: apps/web/src/DocEditor.tsx, apps/web/src/FilePage.tsx, apps/web/src/Home.tsx, apps/web/src/live.ts, apps/server/src/sync.ts, apps/server/src/store.ts

## Sub-features

- `docs-create` starts a blank doc from Home.
- `docs-type` writes text in the editor.
- `docs-persist` keeps that text after reload.

## How to get to it (user POV)

- On Home, choose **Doc** under Start blank.
- Click the page and type.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** Choose the Doc start button. The file page opens.
- **Type.** Click the Document editor and type `The quarterly plan is ready.`
- **Save.** Wait until the status changes to Saving and then back to Saved.
- **See.** The editor shows `The quarterly plan is ready.`
- **Reload.** Reload the page. The editor still shows `The quarterly plan is ready.`

## Gotchas

- A Saved label from before the edit is not proof. Wait for Saving, then Saved.
- The editor accessible name is `Document`.
- Formatting, tables, pictures and fonts are in `docs-format`. Lists, links and the outline are in `docs-blocks`.
