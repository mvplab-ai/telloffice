# TellOffice verification map

This directory is the maintained source for verifying TellOffice. Read this index, then run the matching recipe. Each recipe names the source paths it covers.

## Baseline preconditions

- Launch with `node .cursor/skills/verify-telloffice/helpers/control.mjs launch`.
- The server uses a temp data folder, a free port, `TELLOFFICE_DEMO_MODEL=1`, and the demo provider.
- Run `control.mjs doctor` before driving.
- Never drive an instance that this run did not start.

## Driving conventions

- Start from a fresh file unless the recipe says otherwise.
- Prefer ARIA roles and accessible names.
- Browser recipes go through Playwright. API and MCP recipes use those interfaces, then confirm in the browser when a person would see the result.
- Keep evidence after cleanup.

## Proof and skip reporting

- Assert the outcome: persisted content, a formula result, or a refused request.
- Record at 1280x800 with a caption on each step.
- Report a failed recipe with the assertion that failed.
- Features that need paid keys or outside accounts are listed in [inventory.md](../inventory.md) as untested.

## Feature entry contract

Each feature file starts with an H1 and one paragraph. It then uses `Sub-features`, `How to get to it (user POV)`, `Driving it with Playwright`, and `Gotchas`. Each file also has a `Recipe:` id and a `Covers:` list of source paths.

## Features

- [Docs](./docs.md) types in a doc, zooms the page, checks the print layout, and checks the text after reload.
- [Sheets](./sheets.md) enters a SUM formula and checks the result.
- [Slides](./slides.md) adds a title slide and checks it after reload.
- [Agent runs](./agent-runs.md) runs the demo model, then Undo and Keep.
- [Files](./files.md) makes a second doc, then renames and deletes a file from Home.
- [Models](./models.md) checks that the demo model is connected.
- [Comments](./comments.md) leaves a note and checks it after reload.
- [Templates](./templates.md) starts from a template and checks the content.
- [Tabs](./tabs.md) adds a second tab and checks it after reload.
- [Sharing and access](./sharing-access.md) makes a read-only key and refuses a write and a cross-site request.
- [HTTP API](./api.md) writes a doc through the API and opens it in the browser.
- [MCP](./mcp.md) writes a sheet through MCP and checks the total.
- [Doc formatting](./docs-format.md) applies bold, italic, a heading, Lora, a table row and a picture.
- [Doc table font](./docs-table-font.md) checks that a new table takes the font of the doc.
- [Doc blocks](./docs-blocks.md) adds lists, a quote, a code block, a divider, a link and an outline heading.
- [Doc checklists](./docs-check.md) makes a checklist by hand and through the agent, ticks items, and checks Markdown and HTML.
- [Doc find and replace](./docs-find.md) finds text, counts matches, replaces every match and undoes that replace.
- [Doc named styles](./docs-styles.md) changes the Heading style, updates it by hand, and checks two headings, one paragraph, direct colour, undo, reload, the HTML download and the Home thumbnail.
- [Doc page setup](./docs-page.md) changes page size, orientation and margins by hand and through the agent, then checks print, Word, HTML, the Home thumbnail, undo and reload.
- [Doc indents and paragraph spacing](./docs-indent.md) sets left, right, first-line and hanging indents and spacing before and after, then checks measured boxes, Word, HTML, undo and reload.
- [Doc page break](./docs-break.md) inserts a manual page break by hand and through the agent, then checks print, Word, HTML, undo and reload.
- [Doc columns](./docs-columns.md) sets two and three columns by hand and through the agent, then checks column boxes, typing inside the stretch, print, PDF, Word, HTML, undo and reload.
- [Sheet tools](./sheets-tools.md) adds a sheet, a filter, a rule and a chart.
- [Sheet filter headers](./sheets-filter-header.md) keeps the filter button clear of aligned header text.
- [Sheet charts follow the grid](./sheets-chart-grid.md) moves a chart when a row above it or a column to its left is resized.
- [Sheet formats](./sheets-format.md) formats currency, merges, freezes, sorts, fills, copies, wraps and fits a column.
- [Slides present](./slides-present.md) changes layout and theme, presents, and prints each distinct slide in order.
- [Slides edit](./slides-edit.md) writes notes, duplicates a slide, edits a table, and adds, orders, moves and deletes parts and slides.
- [Slides PDF and pictures](./slides-pdf.md) downloads a deck as a PDF and as one PNG for each slide.
- [Slides table from a sheet](./slides-sheet.md) links a table on a slide to a sheet range and checks the live values.
- [Slides chart from a sheet](./slides-chart.md) links a chart on a slide to a sheet range and checks the live values.
- [Comments that ask the agent](./comments-agent.md) starts a run from a comment.
- [Comment threads](./comments-thread.md) replies, resolves and reopens a note.
- [Sheet and slides templates](./templates-formats.md) starts Monthly budget and Pitch deck.
- [Rename and delete a tab](./tabs-edit.md) renames a tab and deletes it.
- [Import and export](./import-export.md) opens CSV, Word and Excel, and downloads PowerPoint, HTML and plain text.
- [Convert and fill](./convert-fill.md) converts a file and fills a template.
- [Home prompt](./home-prompt.md) starts a run from Home.
- [Restore](./restore.md) restores the version before a run after a restart.
- [Stop](./stop.md) stops a run in progress.
- [Browser password](./password.md) refuses a wrong password and admits the right one.

The concurrent-edit, upgrade, monkey, property and touched-recipe checks are in `../checks/` and `scripts/touched_recipes.mjs`. `scripts/factory_check.sh` runs them. CI shards the recipes.
