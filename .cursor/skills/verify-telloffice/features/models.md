# Models

Launch connects the demo model. The Models screen shows that scripted model, and the API lists it.

Recipe: models
Covers: apps/web/src/Models.tsx, apps/server/src/app.ts, apps/server/src/demo-model.ts

## Sub-features

- `models-demo` shows the connected demo model.

## How to get to it (user POV)

- Open **Models** from the top bar.

## Driving it with Playwright

Preconditions: launch added the demo provider.

- **Open.** Go to `/models`. The heading Models appears.
- **See.** The page shows `scripted` and `a fixed script`.
- **API.** `GET /api/providers` includes `kind` `mock` and model `scripted`.

## Gotchas

- Paid providers, ChatGPT, OpenRouter and Copilot need outside accounts. They are untested. See inventory.md.
