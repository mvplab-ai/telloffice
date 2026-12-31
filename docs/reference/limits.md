---
title: Limits
description: The fixed limits of TellOffice for files, tabs, sheets, docs, pictures and agent runs, with the source file that holds each limit.
section: Reference
order: 7
---

TellOffice has fixed limits. They keep the server and the browser fast, and they stop a damaged file. This page lists each limit and the source file that holds it.

You cannot change a limit with a setting. To change a limit, you must change the code. A limit can change in a later version.

## Files and tabs

| Limit | Value | Source file |
| --- | --- | --- |
| Tabs in one file | 20 | `apps/server/src/app.ts` |
| File name | 200 characters | `apps/server/src/app.ts` |
| Tab name | 80 characters | `apps/server/src/app.ts` |
| Preview text of a file on the Home screen | 600 characters | `apps/server/src/formats.ts` |

TellOffice has no limit on the number of files. The disk space of the data folder is the only limit.

## Files that you open

| Limit | Value | Source file |
| --- | --- | --- |
| Size of a file that you open | 30 MB | `apps/server/src/app.ts` |
| Word file: size of each part after it is unpacked | 40 MB | `packages/format-doc/src/docx.ts` |
| Word file: size of each picture | 10 MB | `packages/format-doc/src/docx.ts` |
| Excel file: size after it is unpacked | 300 MB | `packages/format-sheet/src/xlsx.ts` |
| Excel file: filled or formatted cells in the workbook | 400,000 | `packages/format-sheet/src/xlsx.ts` |
| Excel file: merged ranges that are read in one sheet | 20,000 | `packages/format-sheet/src/xlsx.ts` |
| Excel file: rows with their own height that are read in one sheet | 20,000 | `packages/format-sheet/src/xlsx.ts` |
| Excel file: conditional formatting rules that are read in one sheet | 500 | `packages/format-sheet/src/xlsx.ts` |
| CSV file: rows | 50,000 | `packages/format-sheet/src/xlsx.ts` |
| CSV file: columns | 702 | `packages/format-sheet/src/xlsx.ts` |
| CSV file: filled cells | 400,000 | `packages/format-sheet/src/xlsx.ts` |
| PowerPoint file: size after it is unpacked | 80 MB | `packages/format-slides/src/from-pptx.ts` |
| PowerPoint file: parts in the zip | 2,000 | `packages/format-slides/src/from-pptx.ts` |
| PowerPoint file: slides | 300 | `packages/format-slides/src/deck.ts` |
| PowerPoint file: size of each picture | 10 MB | `packages/format-slides/src/from-pptx.ts` |

If a file is larger than a size limit or a cell limit, TellOffice does not open it. A message tells you which limit the file is over.

For what TellOffice keeps from each file type, see [File formats](file-formats.md).

## Pictures

| Limit | Value | Source file |
| --- | --- | --- |
| Size of one picture | 10 MB | `apps/server/src/assets.ts` |
| Picture types | PNG, JPEG, GIF, WebP and SVG | `apps/server/src/assets.ts` |

## Docs

| Limit | Value | Source file |
| --- | --- | --- |
| Rows in one table | 200 | `packages/format-doc/src/table.ts` |
| Columns in one table | 26 | `packages/format-doc/src/table.ts` |
| Heading levels | 3 | `packages/format-doc/src/model.ts` |

TellOffice has no fixed limit on the length of a doc.

## Slides

| Limit | Value | Source file |
| --- | --- | --- |
| Size of the page | 960 by 540 points | `packages/format-slides/src/types.ts` |
| Slides in one deck | 300 | `packages/format-slides/src/deck.ts` |
| Parts on one slide | 80 | `packages/format-slides/src/deck.ts` |
| Text of one part | 4,000 characters | `packages/format-slides/src/tools.ts` |
| Speaker notes of one slide | 10,000 characters | `packages/format-slides/src/tools.ts` |
| Table on a slide | 8 columns and 12 rows | `packages/format-slides/src/tools.ts` |
| Items of the layouts Cards and Steps | 4 and 5 | `packages/format-slides/src/layouts.ts` |
| Smallest size that text gets to fit its box | 60% of its size, and not below 12 points | `packages/format-slides/src/text.ts` |
| Levels of a list | 2 | `packages/format-slides/src/text.ts` |

The limits on text, notes and tables apply to the agent tools. A person can type more.

## Sheets

### Size of a sheet

| Limit | Value | Source file |
| --- | --- | --- |
| Columns in one sheet | 702 (A to ZZ) | `packages/format-sheet/src/ref.ts` |
| Rows in one sheet | 50,000 | `packages/format-sheet/src/ref.ts` |
| Sheets in one workbook | 50 | `packages/format-sheet/src/tools.ts` |
| Sheet name | 60 characters | `packages/format-sheet/src/tools.ts` |

> **Note:** Excel permits only 31 characters in a sheet name. When you download a workbook as `.xlsx`, TellOffice cuts each longer name to 31 characters.

### Columns and rows

| Limit | Value | Source file |
| --- | --- | --- |
| Column width | 28 to 600 pixels. The default is 100. | `packages/format-sheet/src/book.ts` |
| Row height | 16 to 400 pixels. The default is 24. | `packages/format-sheet/src/book.ts` |
| Frozen rows | 50 | `packages/format-sheet/src/extras.ts` |
| Frozen columns | 20 | `packages/format-sheet/src/extras.ts` |

### One agent step

These limits apply to one use of one agent tool. The agent can use a tool more than one time, so a larger job is possible in parts.

| Limit | Value | Source file |
| --- | --- | --- |
| Cells that one step writes, fills, formats or merges | 20,000 | `packages/format-sheet/src/tools.ts` |
| Cells in a range that one step sorts | 200,000 | `packages/format-sheet/src/tools.ts` |
| Cells in a range that gets a filter | 400,000 | `packages/format-sheet/src/tools.ts` |
| Rows that one step gives a height | 5,000 | `packages/format-sheet/src/tools.ts` |
| Rows or columns that one step adds or removes | 1,000 | `packages/format-sheet/src/tools.ts` |

See [Sheet agent tools](sheet-agent-tools.md).

### Charts

| Limit | Value | Source file |
| --- | --- | --- |
| Points in one chart | 5,000 | `packages/format-sheet/src/charts.ts` |
| Series in one chart | 24 | `packages/format-sheet/src/charts.ts` |

### Formulas

| Limit | Value | Source file |
| --- | --- | --- |
| Repeats in `REPT` | 10,000 | `packages/format-sheet/src/functions.ts` |
| Days between the 2 dates of `NETWORKDAYS` | 40,000 | `packages/format-sheet/src/functions.ts` |

See [Formula functions](formula-functions.md).

## Agent runs

| Limit | Value | Source file |
| --- | --- | --- |
| Length of one instruction | 20,000 characters | `apps/server/src/app.ts` |
| Steps in one run | 30 | `packages/agent/src/run.ts` |
| Parts in one selection that you send with an instruction | 500 | `apps/server/src/app.ts` |
| Selected text that goes with an instruction | 4,000 characters | `apps/server/src/app.ts` |
| Text of a different tab that the agent reads in one step | 60,000 characters | `apps/server/src/runs.ts` |
| Runs that the **Activity** panel lists for one tab | 100 | `apps/server/src/store.ts` |

A step is one answer of the model, with the tools that it uses in that answer. When a run gets to 30 steps, it stops. Give a new instruction to continue the work.

> **Note:** **Undo** for a run is kept in the memory of the server. After the server starts again, use **Restore the version before** for an earlier run.

## The API for programs

| Limit | Value | Source file |
| --- | --- | --- |
| Cells that one request reads or works out | 200,000 | `apps/server/src/content.ts` |
| Cells that one request writes | 20,000 | `packages/format-sheet/src/tools.ts` |
| Parts that one request adds to a doc | 2,000 | `apps/server/src/content.ts` |
| Markdown text in one request | 2,000,000 characters | `apps/server/src/content.ts` |
| Changes in one request to `/api/tabs/:id/changes` | 200 | `apps/server/src/content.ts` |
| Results in one request to `/api/tabs/:id/calculate` | 500 | `apps/server/src/content.ts` |
| Items of data in one request to `/api/fill` | 500 | `apps/server/src/app.ts` |
| Size of a file that you send to `/api/convert` | 30 MB | `apps/server/src/app.ts` |
| Writes through the API that one tab keeps ready for undo | 20 | `apps/server/src/runs.ts` |
| Cells in one answer of the MCP tool `read_cells` | 5,000 | `apps/server/src/mcp.ts` |
| Time that the MCP tool `ask_agent` waits for a run | 50 seconds | `apps/server/src/mcp.ts` |
| Size of one request to the MCP server | 4 MB | `@modelcontextprotocol/server` |
| Items in one page of a list | 500 | `apps/server/src/app.ts` |
| Length of an idempotency key | 200 characters | `apps/server/src/app.ts` |
| Time that the server keeps the answer for an idempotency key | 24 hours | `apps/server/src/store.ts` |
| Files in the list of one access key | 500 | `apps/server/src/app.ts` |
| Name of an access key | 80 characters | `apps/server/src/app.ts` |

TellOffice has no limit on the number of requests, and no limit on the number of access keys.

## Sign-in for assistants

| Limit | Value | Source file |
| --- | --- | --- |
| Time that an access token is good for | 1 hour | `apps/server/src/store.ts` |
| Time to answer on the sign-in page | 10 minutes | `apps/server/src/oauth.ts` |
| Wrong passwords on one sign-in page | 5 | `apps/server/src/oauth.ts` |
| Time that the assistant has to change the code for tokens | 2 minutes | `apps/server/src/oauth.ts` |
| Time that a replaced refresh token is accepted one more time | 1 minute | `apps/server/src/store.ts` |
| Time after which a sign-in that is not in use ends | 90 days | `apps/server/src/store.ts` |
| Size of the document that describes an assistant | 64 KB | `apps/server/src/clients.ts` |
| Time that the server waits for that document | 5 seconds | `apps/server/src/clients.ts` |

## Models

| Limit | Value | Source file |
| --- | --- | --- |
| Name of a connected model on the **Models** screen | 80 characters | `apps/server/src/app.ts` |
| Model name | 200 characters | `apps/server/src/app.ts` |
| Time for a model test | 30 seconds. 60 seconds for GitHub Copilot. | `packages/agent/src/models.ts`, `apps/server/src/app.ts` |
| Time for one sign-in | 10 minutes | `apps/server/src/connect.ts` |

Your model provider has its own limits, for example on the number of requests and on the length of the text. TellOffice does not control those limits.

## Things that have no limit in TellOffice

- The number of files.
- The number of people who have the same tab open.
- The number of connected models.
- The number of requests from one address.

The memory and the disk of your server decide how much is possible.
