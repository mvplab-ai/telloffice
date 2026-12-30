# Docs

A person writes in a doc, the server saves it, and the text is still there after a reload.

Recipe: docs
Covers: apps/web/src/DocEditor.tsx, apps/web/src/FilePage.tsx, apps/web/src/Home.tsx, apps/server/src/sync.ts, apps/server/src/store.ts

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
- **Save.** Wait until the status reads Saved.
- **Reload.** Reload the page. The editor still contains `The quarterly plan is ready.`

## Gotchas

- Wait for Saved before reload. The server saves a short time after the last change.
- The editor accessible name is `Document`.
