---
name: verify-telloffice
description: Drive a local TellOffice in the browser with Playwright, run the feature-map recipes, and keep screenshots and 1280x800 recordings. Use when you need to prove TellOffice behavior without paid keys or the network.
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

`drive` runs one recipe from `recipes/run.mjs`. `run.mjs` runs every recipe named in `features/*.md`. Set `FACTORY_RECIPE_SHARD=1/4` to run one shard. Prefer ARIA names from the feature map. Browser flows go through Chromium at 1280x800. Every recipe, including `password` and `restore`, drives the recorded page. Local runs record each recipe. CI records a recipe only after it fails. `control.mjs drive <recipe> --record` still records one recipe.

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

## PR B checks

These scripts live in `checks/` and run from `scripts/factory_check.sh`. Each writes `factory-evidence/<name>.json`.

| Check | Command | What it asserts |
| --- | --- | --- |
| Concurrent edit | `node .cursor/skills/verify-telloffice/checks/concurrent.mjs` | Two contexts converge. Person typing overlaps a demo run and survives Undo. Content remains after a restart on the same data folder. Sheets and slides keep both edits after reload. |
| Upgrade | `node .cursor/skills/verify-telloffice/checks/upgrade.mjs` | Files written by v0.2.0 stay intact and editable on this build. Evidence records whether the image or the tag build wrote those files. |
| Monkey | `node .cursor/skills/verify-telloffice/checks/monkey.mjs` | Seeded clicks, typing, undo, tab switches and reloads. Fails on a page error, a crash, a stuck save after Undo, lost text after reload, or divergence. Default seed `20261230`. Override with `MONKEY_SEED`. The seed is printed on failure. |
| Property | `node .cursor/skills/verify-telloffice/checks/property.mjs` | Concurrent sync edits converge. Undo of a run restores prior state. Malformed API input never returns 5xx, except the known invalid-JSON case in inventory.md. Default seed `20261230`. Override with `PROPERTY_SEED`. |
| Touched recipes | `node scripts/touched_recipes.mjs` | On a pull request, every recipe whose `Covers:` path changed must have `- recipe-id: pass` in the PR body. |

## Touched-recipe body format

```
- docs: pass
- sheets: pass
```
