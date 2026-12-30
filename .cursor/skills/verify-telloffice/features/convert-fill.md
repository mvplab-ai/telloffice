# Convert and fill

A program converts Markdown to the exact text `Title` and `Some words.`, converts CSV to Excel, and fills `Dear {{name}}` so the browser shows `Dear Ada,`.

Recipe: convert-fill
Covers: apps/server/src/app.ts, apps/server/src/fill.ts, apps/server/src/content.ts, apps/web/src/DocEditor.tsx

## Sub-features

- `convert-txt` turns note.md into `Title\nSome words.\n` and saves no file.
- `convert-xlsx` turns prices.csv into an Excel zip.
- `fill-doc` fills `{{name}}` with Ada and opens the new file.

## How to get to it (user POV)

- A program calls `POST /api/convert` and `POST /api/fill`. A person opens the filled file.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Convert.** Markdown to txt returns exactly `Title\nSome words.\n`. CSV to xlsx returns a zip. The file list length does not change.
- **Fill.** Create a doc `Dear {{name}},`. Fill name Ada as `Letter to Ada`. Open it. The editor shows `Dear Ada,` and `Thank you.` Reload. `Dear Ada,` remains.

## Gotchas

- Convert must not add a file. Compare the file list before and after.
