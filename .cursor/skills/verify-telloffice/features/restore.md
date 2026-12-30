# Restore

A person writes a sentence, runs the demo model, restarts the server, and restores the version before the run. The earlier sentence returns and Demo draft is gone.

Recipe: restore
Covers: apps/web/src/FilePage.tsx, apps/server/src/runs.ts, apps/server/src/store.ts

## Sub-features

- `restore-restart` loses the in-memory undo after a restart.
- `restore-before` puts back `Keep this sentence.` and removes Demo draft.

## How to get to it (user POV)

- After a restart, open Activity and choose **Restore the version before**.

## Driving it with Playwright

Preconditions: this recipe starts its own server so it can restart on the same data folder. Drive uses the recorded page.

- **Write.** Type `Keep this sentence.` Run the demo model. Demo draft appears.
- **Restart.** Stop the server and start it on the same data folder. Open the file. Demo draft is still there. Restore the version before appears.
- **Restore.** Choose it. Demo draft is gone. `Keep this sentence.` remains after reload.

## Gotchas

- Undo is not available after the restart. The recipe must use Restore the version before.
- `drive restore --record` must capture this page, not a second browser.
