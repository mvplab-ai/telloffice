# Doc blocks

A person adds a heading, a bulleted item and a link. The outline lists the heading, and the list and link remain after a reload.

Recipe: docs-blocks
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx

## Sub-features

- `docs-list` makes a bulleted item.
- `docs-link` turns selected text into `https://example.com`.
- `docs-outline` lists the heading in the outline.

## How to get to it (user POV)

- Set a heading, choose **Bulleted list**, then select text and choose **Link**.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Heading.** Type `Plan outline` as a Heading. The outline shows that heading.
- **List.** Add the item `First task`.
- **Link.** Select `example.com`, add the address `https://example.com`. The editor has that href.
- **Reload.** The heading, the list item and the link remain.

## Gotchas

- A typed web address can become a link on its own. This recipe sets the link through the Link dialog and asserts the href.
