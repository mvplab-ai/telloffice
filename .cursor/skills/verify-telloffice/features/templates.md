# Templates

A person starts the Project proposal template. The proposal headings are in the editor when the file opens and after a reload.

Recipe: templates
Covers: apps/web/src/Home.tsx, packages/format-doc/src/templates.ts, apps/server/src/app.ts

## Sub-features

- `templates-start` creates a file from the Project proposal card.
- `templates-content` shows the proposal headings after open and after reload.

## How to get to it (user POV)

- On Home, choose **Start from the Project proposal template**.

## Driving it with Playwright

Preconditions: Home lists templates.

- **Start.** Choose Start from the Project proposal template.
- **Content.** The editor shows the heading `A faster ordering system for wholesale customers` and the heading `The problem`.
- **Reload.** Reload. Both headings are still in the editor.

## Gotchas

- Sheet and slides templates are in `templates-formats`.
- Do not accept any non-empty editor text. The headings must match this template.
