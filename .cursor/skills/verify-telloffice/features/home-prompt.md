# Home prompt

A person types a prompt on Home and starts a run. The demo draft is in the new file after a reload.

Recipe: home-prompt
Covers: apps/web/src/Home.tsx, apps/server/src/runs.ts, apps/server/src/demo-model.ts

## Sub-features

- `home-start` creates a file from the Home prompt.
- `home-draft` shows Demo draft after the run and after reload.

## How to get to it (user POV)

- On Home, type in **Describe what you need** and choose **Start**.

## Driving it with Playwright

Preconditions: the demo model is connected.

- **Start.** Send `Write a short demo draft`. The heading Demo draft appears.
- **Reload.** The heading is still there.

## Gotchas

- The Start button stays disabled until the prompt is not empty.
