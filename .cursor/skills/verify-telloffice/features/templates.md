# Templates

A person starts a file from a template. The template content is in the editor after the file opens.

Recipe: templates
Covers: apps/web/src/Home.tsx, packages/format-doc/src/templates.ts, apps/server/src/app.ts

## Sub-features

- `templates-start` creates a file from a template card.
- `templates-content` shows non-empty content after open and reload.

## How to get to it (user POV)

- On Home, choose a card under Start from a template.

## Driving it with Playwright

Preconditions: Home lists templates.

- **Start.** Choose the first template card.
- **Content.** The doc editor has text.
- **Reload.** Reload. The editor still has text.

## Gotchas

- Sheet and slides templates are deferred to PR C.
