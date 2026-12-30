# Docs

A person writes in a doc, zooms the page, the print layout shows that text, and the text is still there after a reload.

Recipe: docs
Covers: apps/web/src/DocEditor.tsx, apps/web/src/FilePage.tsx, apps/web/src/Home.tsx, apps/web/src/live.ts, apps/server/src/sync.ts, apps/server/src/store.ts, apps/web/src/styles.css

## Sub-features

- `docs-create` starts a blank doc from Home.
- `docs-type` writes text in the editor.
- `docs-zoom` zooms the page to 125%.
- `docs-print` prints the doc and checks the print layout.
- `docs-persist` keeps that text after reload.

## How to get to it (user POV)

- On Home, choose **Doc** under Start blank.
- Click the page and type.
- Choose **File > Print or save as PDF**.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** Choose the Doc start button. The file page opens.
- **Type.** Click the Document editor and type `The quarterly plan is ready.`
- **Save.** Wait until the status changes to Saving and then back to Saved.
- **See.** The editor shows `The quarterly plan is ready.`
- **Zoom.** Choose View > Zoom in. The zoom control is `125` and the page zoom is `1.25`.
- **Print.** Choose Print or save as PDF. The print layout still shows `The quarterly plan is ready.` and hides the toolbar.
- **Reload.** Reload the page. The editor still shows `The quarterly plan is ready.`

## Gotchas

- A Saved label from before the edit is not proof. Wait for Saving, then Saved.
- The editor accessible name is `Document`.
- Headless Chromium does not open a print dialog. The recipe stubs `window.print` and asserts the print layout.
- Formatting, tables, pictures and fonts are in `docs-format`. Lists, links and the outline are in `docs-blocks`.
