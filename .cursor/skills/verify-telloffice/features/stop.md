# Stop a run

A person starts a demo run and stops it. Activity shows `Stopped before it finished.` after a reload.

Recipe: stop
Covers: apps/web/src/FilePage.tsx, apps/server/src/runs.ts, apps/server/src/demo-model.ts

## Sub-features

- `stop-run` ends a run in progress.
- `stop-persist` keeps the stopped summary after reload.

## How to get to it (user POV)

- While the agent works, choose **Stop the agent**.

## Driving it with Playwright

Preconditions: a blank doc is open and the demo model is connected.

- **Stop.** Send an instruction and choose Stop the agent as soon as that button appears.
- **See.** Activity shows `Stopped before it finished.`
- **Reload.** The same summary is still there.

## Gotchas

- The demo model is brief. Click Stop as soon as the button appears.
