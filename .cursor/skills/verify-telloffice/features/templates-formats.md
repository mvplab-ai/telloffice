# Sheet and slides templates

A person starts the Monthly budget sheet and the Pitch deck. The budget total `$4,200.00` and the pitch title Company name remain after a reload.

Recipe: templates-formats
Covers: apps/web/src/Home.tsx, packages/format-sheet/src/templates.ts, packages/format-slides/src/templates.ts

## Sub-features

- `templates-sheet` opens Monthly budget with `$4,200.00`.
- `templates-slides` opens Pitch deck with Company name on Midnight.

## How to get to it (user POV)

- On Home, choose **Start from the Monthly budget template** or **Start from the Pitch deck template**.

## Driving it with Playwright

Preconditions: Home lists templates. Choose Show all if the card is hidden.

- **Budget.** Start Monthly budget. The grid shows `Monthly budget` and `$4,200.00`. Reload. Both remain.
- **Pitch.** Start Pitch deck. Slide 1 is `Company name`. The background is Midnight `rgb(14, 22, 40)`. Reload. Slide 1 is still `Company name`.

## Gotchas

- The gallery first shows 8 templates. Open Show all when the card is not visible.
- Do not accept any non-empty grid. The values must match this template.
