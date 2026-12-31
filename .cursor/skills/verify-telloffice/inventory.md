# Coverage inventory

Each user-facing feature is covered by a recipe, covered by an existing test, a known issue, or untested because it needs paid keys or an outside account.

| Feature | Status | Proof or reason |
| --- | --- | --- |
| Docs: type and persist | covered | recipe `docs` |
| Docs: print or save as PDF | covered | recipe `docs` |
| Docs: zoom | covered | recipe `docs` |
| Docs: formatting, tables, pictures, fonts, italic, undo, table rows | covered | recipe `docs-format` |
| Docs: font in new table cells | covered | recipe `docs-table-font` |
| Docs: lists, links, outline, numbered list, quote, code, divider | covered | recipe `docs-blocks` |
| Docs: checklists | covered | recipe `docs-check` |
| Docs: find and replace | covered | recipe `docs-find` |
| Docs: indents and paragraph spacing | covered | recipe `docs-indent` |
| Docs: ruler | covered | recipe `docs-ruler` |
| Sheets: formula result | covered | recipe `sheets` |
| Sheets: charts, filters, rules, extra sheets | covered | recipe `sheets-tools` |
| Sheets: charts follow row and column sizes | covered | recipe `sheets-chart-grid` |
| Sheets: filter button clear of header text | covered | recipe `sheets-filter-header` |
| Sheets: currency, merge, freeze, sort, fill, copy, wrap, fit column | covered | recipe `sheets-format` |
| Slides: add a title slide | covered | recipe `slides` |
| Slides: present mode, themes, layouts | covered | recipe `slides-present` |
| Slides: print or save as PDF | covered | recipe `slides-present` |
| Slides: PDF and pictures | covered | recipe `slides-pdf` |
| Slides: notes, duplicate, tables, delete, move, text box, picture, z-order | covered | recipe `slides-edit` |
| Slides: table from a sheet | covered | recipe `slides-sheet` |
| Slides: chart from a sheet | covered | recipe `slides-chart` |
| Agent runs, Keep and Undo | covered | recipe `agent-runs` |
| Home prompt that starts a run | covered | recipe `home-prompt` |
| Restore the version before a run | covered | recipe `restore` |
| Stop a running agent | covered | recipe `stop` |
| Files: rename, list, delete, New doc | covered | recipe `files` |
| Models: demo model | covered | recipe `models` |
| Comments: leave a note | covered | recipe `comments` |
| Comments that ask the agent | covered | recipe `comments-agent` |
| Comment reply, resolve, reopen | covered | recipe `comments-thread` |
| Templates: start a doc | covered | recipe `templates` |
| Sheet and slides templates | covered | recipe `templates-formats` |
| Tabs: add a tab | covered | recipe `tabs` |
| Rename and delete a tab | covered | recipe `tabs-edit` |
| Import and export Word, Excel, CSV, PowerPoint, HTML, plain text | covered | recipe `import-export` |
| Convert and fill | covered | recipe `convert-fill` |
| Sharing and access: read-only key, cross-site refuse | covered | recipe `sharing-access` |
| Password prompt in the browser | covered | recipe `password` |
| HTTP API: write a doc | covered | recipe `api` |
| MCP: write a sheet | covered | recipe `mcp` |
| Tests run with no model or network | covered | `pnpm test` |
| Generated reference pages match code | covered | `scripts/factory_check.sh` |
| Image runs as node and keeps /data | covered | Docker job `Build, check and publish the image` |
| Cross-site requests refused | covered | recipe `sharing-access` and `pnpm test` |
| Provider keys encrypted and never returned | covered | `apps/server/test/server.test.ts` |
| Server password | covered | `apps/server/test/password.test.ts` and recipe `password` |
| Host header checks | covered | `apps/server/test/hosts.test.ts` |
| Concurrent edit and data loss | covered | `.cursor/skills/verify-telloffice/checks/concurrent.mjs` |
| Upgrade from v0.2.0 | covered | `.cursor/skills/verify-telloffice/checks/upgrade.mjs` |
| Seeded monkey breaker | covered | `.cursor/skills/verify-telloffice/checks/monkey.mjs` |
| Property checks | covered | `.cursor/skills/verify-telloffice/checks/property.mjs` |
| Mechanical touched-recipe check | covered | `scripts/touched_recipes.mjs` |
| Invalid JSON returns 500 | known issue | `POST` with a body that is not JSON, or an empty JSON body, returns 500 from `api.onError`. Repro: `curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:PORT/api/files -H 'content-type: application/json' --data '{nope'`. The property check records this case and still fails on any other 5xx. |
| Chart still plots filtered-out rows | known issue | After a filter hides Cake, the grid shows `Filter 1 of 2 rows` and the chart still plots Cake. `readChart` in `packages/format-sheet/src/charts.ts` reads the stored range and does not skip `hiddenRows`. Copy, status figures and Excel export do skip hidden rows. Repro: recipe `sheets-tools` filter, then insert a chart of A1:B3. |
| OAuth sign-in for assistants | untested | needs an outside assistant client and a public callback. Source: `apps/server/src/oauth.ts`, `apps/web/src/Agents.tsx` |
| ChatGPT sign-in | untested | needs a ChatGPT account. Source: `apps/server/src/connect.ts`, `apps/web/src/Models.tsx` |
| OpenRouter sign-in | untested | needs an OpenRouter account. Source: `apps/server/src/connect.ts`, `apps/web/src/Models.tsx` |
| GitHub Copilot | untested | needs the Copilot add-on and a signed-in GitHub account. Source: `apps/server/src/connect.ts`, `packages/agent` |
| Paid model keys (Anthropic, OpenAI, others) | untested | needs a paid key and the network. Source: `apps/web/src/Models.tsx`, `apps/server/src/connect.ts` |
| Real-model checks `pnpm check:model` | untested | needs a real model. Source: `apps/server/scripts/model-check.ts`, `apps/server/scripts/model-check-sheet.ts` |

Changes that touch an untested feature wait for Deep.
