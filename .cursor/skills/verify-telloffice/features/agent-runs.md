# Agent runs

A person asks the demo model to write, then undoes one run and keeps another. Undo removes only that run. Keep leaves the text after reload.

Recipe: agent-runs
Covers: apps/web/src/FilePage.tsx, apps/server/src/runs.ts, apps/server/src/demo-model.ts, apps/server/src/app.ts

## Sub-features

- `runs-demo` starts a run with the demo model.
- `runs-undo` removes the demo draft.
- `runs-keep` keeps a later draft after reload.

## How to get to it (user POV)

- Open a file, type an instruction, and choose Send.
- In Activity, choose **Undo** or **Keep**.

## Driving it with Playwright

Preconditions: the demo provider is connected.

- **Run.** Open a blank doc. Send `Write a short demo draft`. The heading Demo draft appears.
- **Undo.** Open Activity and choose Undo. The run reads Undone and the heading Demo draft is gone.
- **Keep.** Send the instruction again, choose Keep, reload. The heading Demo draft is still in the doc.

## Gotchas

- The demo model writes a fixed draft. It does not follow the instruction text.
- Undo is in the Activity panel. The toolbar Undo is the person's own edit history.
- The Home prompt is in `home-prompt`. Restore is in `restore`. Stop is in `stop`.
