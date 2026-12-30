# Files

A person creates a file, makes a second doc from the File menu, renames the first file, finds it on Home, and deletes it.

Recipe: files
Covers: apps/web/src/Home.tsx, apps/web/src/FilePage.tsx, apps/web/src/DocEditor.tsx, apps/server/src/app.ts, apps/server/src/store.ts

## Sub-features

- `files-new` makes a second doc from File > New doc.
- `files-rename` changes the file name.
- `files-list` shows the file on Home.
- `files-delete` removes the file after a second click.

## How to get to it (user POV)

- Start a blank file, edit the name in the header, return to Files, then delete the card.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** Start a blank doc.
- **Rename.** Set the file name to `Verify notes` and press Enter.
- **New doc.** Choose File > New doc. A new file named `Untitled doc` opens. Home lists both files.
- **List.** Open Files. The link Open Verify notes is present.
- **Delete.** Choose Delete Verify notes, then Delete Verify notes for good. The link is gone.

## Gotchas

- Delete needs two clicks. The second label is `Delete <name> for good`.
