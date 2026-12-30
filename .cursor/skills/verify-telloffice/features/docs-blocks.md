# Doc blocks

A person adds a heading, a bulleted item, a numbered item, a quote, a code block, a divider and a link. Those blocks remain after a reload.

Recipe: docs-blocks
Covers: apps/web/src/DocEditor.tsx, apps/web/src/doc/parts.tsx

## Sub-features

- `docs-list` makes a bulleted item.
- `docs-numbered` makes a numbered item.
- `docs-quote` makes a quote.
- `docs-code` makes a code block.
- `docs-divider` inserts a divider.
- `docs-link` turns selected text into `https://example.com`.
- `docs-outline` lists the heading in the outline.

## How to get to it (user POV)

- Set a heading, choose **Bulleted list**, **Numbered list**, **Quote**, **Insert > Code block** and **Divider**, then select text and choose **Link**.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Heading.** Type `Plan outline` as a Heading. The outline shows that heading.
- **List.** Add the item `First task`.
- **Numbered list.** Add the item `Second task`.
- **Quote.** Add `Quoted line`.
- **Code.** Add `code line`.
- **Divider.** Insert a divider. The editor shows a horizontal rule.
- **Link.** Select `example.com`, add the address `https://example.com`. The editor has that href.
- **Reload.** The heading, both lists, the quote, the code, the divider and the link remain.

## Gotchas

- A typed web address can become a link on its own. This recipe sets the link through the Link dialog and asserts the href.
