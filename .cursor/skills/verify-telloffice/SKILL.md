---
name: verify-telloffice
description: Drive a local TellOffice in the browser with Playwright, run the core feature-map recipes, and keep screenshots and 1280x800 recordings. Use when you need to prove TellOffice behavior without paid keys or the network.
---

# Verify TellOffice

This skill starts an isolated TellOffice, drives it the way a person does, and keeps proof. Use it for browser flows, the HTTP API, and MCP. Do not drive a server you did not start with these helpers.

## Launch

From the repository root:

```sh
node .cursor/skills/verify-telloffice/helpers/control.mjs launch
```

Launch builds the app if needed, picks a free port, and starts `apps/server/dist/telloffice.mjs` with a temp data folder, `TELLOFFICE_DEMO_MODEL=1`, and the demo provider (`POST /api/providers` with `kind` `mock`). Ready means `GET /api/health` returns ok and the demo provider is connected.

State is in `factory-evidence/state.json`. Override with `TELLOFFICE_VERIFY_STATE` and `TELLOFFICE_VERIFY_EVIDENCE`.

Two instances can run side by side if each has its own state file, evidence folder, port and data folder.

## Doctor

```sh
node .cursor/skills/verify-telloffice/helpers/control.mjs doctor
```

Doctor checks that the recorded PID is alive, health answers, the demo model is on, and the port belongs to that PID when `ss` can see it.

## Drive

```sh
node .cursor/skills/verify-telloffice/helpers/control.mjs drive docs --record
node .cursor/skills/verify-telloffice/recipes/run.mjs
```

`drive` runs one recipe from `recipes/run.mjs`. `run.mjs` runs every recipe named in `features/*.md`. Prefer ARIA names from the feature map. Browser flows go through Chromium at 1280x800.

API and MCP recipes call those interfaces, then open the file in the browser to confirm the result.

## Evidence

Proof goes in `factory-evidence/` (gitignored):

- `<recipe>.webm` recording at 1280x800 with a caption on each step
- `<recipe>.png` screenshot
- `recipes.json` with pass or fail for each recipe
- server logs from launch

A proof types or clicks in the real UI, then checks the stored result after reload or through a second read. A page that only loads is not a pass.

## Cleanup

```sh
node .cursor/skills/verify-telloffice/helpers/control.mjs cleanup
```

Cleanup stops only the recorded PID, deletes the temp data folder, and leaves evidence in place. It refuses to kill a PID whose command line is not TellOffice.

## Helpers

| Command | What it does |
| --- | --- |
| `control.mjs launch` | Start an isolated server and write state |
| `control.mjs doctor` | Check that the instance is worth driving |
| `control.mjs drive <recipe> [--record]` | Run one recipe, with an optional recording |
| `control.mjs screenshot` | Capture the current Home screen |
| `control.mjs cleanup` | Stop the recorded PID and keep evidence |
| `recipes/run.mjs` | Run every mapped recipe |

The helper self-check is `scripts/verify_helpers_check.sh`. The full suite is `scripts/factory_check.sh`.
