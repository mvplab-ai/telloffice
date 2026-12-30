# Coverage inventory

Each user-facing feature is covered by a core recipe, covered by an existing test, deferred to PR C, or untested because it needs paid keys or an outside account.

| Feature | Status | Proof or reason |
| --- | --- | --- |
| Docs: type and persist | covered | recipe `docs` |
| Sheets: formula result | covered | recipe `sheets` |
| Slides: add a title slide | covered | recipe `slides` |
| Agent runs, Keep and Undo | covered | recipe `agent-runs` |
| Files: rename, list, delete | covered | recipe `files` |
| Models: demo model | covered | recipe `models` |
| Comments: leave a note | covered | recipe `comments` |
| Templates: start a doc | covered | recipe `templates` |
| Tabs: add a tab | covered | recipe `tabs` |
| Sharing and access: read-only key, cross-site refuse | covered | recipe `sharing-access` |
| HTTP API: write a doc | covered | recipe `api` |
| MCP: write a sheet | covered | recipe `mcp` |
| Tests run with no model or network | covered | `pnpm test` |
| Generated reference pages match code | covered | `scripts/factory_check.sh` |
| Image runs as node and keeps /data | covered | Docker job `Build, check and publish the image` |
| Cross-site requests refused | covered | recipe `sharing-access` and `pnpm test` |
| Provider keys encrypted and never returned | covered | `apps/server/test/server.test.ts` |
| Server password | covered | `apps/server/test/password.test.ts` |
| Host header checks | covered | `apps/server/test/hosts.test.ts` |
| Doc formatting, tables, pictures, fonts | deferred to PR C | core recipe covers typing and persist only |
| Sheet charts, filters, rules, extra sheets | deferred to PR C | core recipe covers values and a formula |
| Slides present mode, themes, layouts | deferred to PR C | core recipe covers adding a slide |
| Comments that ask the agent | deferred to PR C | core recipe leaves a note |
| Sheet and slides templates | deferred to PR C | core recipe starts one doc template |
| Rename and delete a tab | deferred to PR C | core recipe adds a tab |
| Import and export Word, Excel, CSV, PowerPoint | deferred to PR C | |
| Convert and fill | deferred to PR C | |
| Home prompt that starts a run | deferred to PR C | agent-runs starts from an open file |
| Restore the version before a run | deferred to PR C | |
| Stop a running agent | deferred to PR C | |
| Password prompt in the browser | deferred to PR C | server password is covered by unit tests |
| OAuth sign-in for assistants | untested | needs an outside assistant client and a public callback |
| ChatGPT sign-in | untested | needs a ChatGPT account |
| OpenRouter sign-in | untested | needs an OpenRouter account |
| GitHub Copilot | untested | needs the Copilot add-on and a signed-in GitHub account |
| Paid model keys (Anthropic, OpenAI, others) | untested | needs a paid key and the network |
| Real-model checks `pnpm check:model` | untested | needs a real model |
| Concurrent edit and data loss | covered | `.cursor/skills/verify-telloffice/checks/concurrent.mjs` |
| Upgrade from v0.2.0 | covered | `.cursor/skills/verify-telloffice/checks/upgrade.mjs` |
| Seeded monkey breaker | covered | `.cursor/skills/verify-telloffice/checks/monkey.mjs` |
| Property checks | covered | `.cursor/skills/verify-telloffice/checks/property.mjs` |
| Mechanical touched-recipe check | covered | `scripts/touched_recipes.mjs` |
| Invalid JSON returns 500 | known issue | `POST` with a body that is not JSON, or an empty JSON body, returns 500 from `api.onError`. Repro: `curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:PORT/api/files -H 'content-type: application/json' --data '{nope'`. The property check records this case and still fails on any other 5xx. |

Changes that touch an untested feature wait for Deep.
