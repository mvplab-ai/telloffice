---
title: Architecture
description: How TellOffice is built, the packages of the repository, the live document, and what occurs during an agent run.
section: Contribute
order: 1
---

TellOffice is one Node program and one browser app. The program serves the browser app, keeps the data, keeps open tabs in step, and runs the agent. This page tells you how the parts work together, so that you know where to make a change.

## The main idea

The agent edits the live document on the server. It does not write a file that replaces the document, and it does not send a list of changes to the browser.

Each tab is one shared document. The browser of each person and the agent on the server change the same document through small operations. All people see the work of the agent while it occurs, and they can continue to type.

The decision record gives the reasons for this design: [The agent edits the live document on the server](https://github.com/mvplab-ai/telloffice/blob/main/docs/decisions/0001-agent-edits-the-live-document-on-the-server.md).

## The parts

```text
 Browser app (React)                        Server (one Node process, one port)
 ---------------------                      ------------------------------------
 Home, Models, file page   -- HTTP /api -->  API routes          (app.ts)
 Doc editor, Sheet grid    <-- WebSocket ->  Live sync           (sync.ts)
                               /sync         Agent runs          (runs.ts)
                                             Store               (store.ts, db.ts)
                                                  |
                                             Data folder: telloffice.db, secret.key, assets/

 Agent runs  -- HTTPS -->  the model provider that you connect
```

The server uses these libraries:

| Job | Library |
| --- | --- |
| HTTP routes | Hono |
| Shared documents | Yjs |
| Live sync through a WebSocket | Hocuspocus |
| Database | SQLite, through the `node:sqlite` module of Node |
| Calls to language models | AI SDK |
| Input checks | zod |

The browser app uses React, Vite and Tiptap. Tiptap is the editor for docs. The sheet grid is code of the project, not a library.

## The repository

The repository is a pnpm workspace. All the code is TypeScript.

| Folder | Package | What it holds |
| --- | --- | --- |
| `packages/kernel` | `@telloffice/kernel` | The types that all parts share, the contract for a format, comments, and the fonts and colours. |
| `packages/agent` | `@telloffice/agent` | The agent loop, and the connections to model providers. It knows nothing about formats. |
| `packages/format-doc` | `@telloffice/format-doc` | The Doc format: its data model, its agent tools, its templates, and Word, Markdown and text files. |
| `packages/format-sheet` | `@telloffice/format-sheet` | The Sheet format: its data model, the formula engine, its agent tools, charts, and Excel and CSV files. |
| `packages/format-slides` | `@telloffice/format-slides` | The Slides format: its data model, the layouts, the themes, the text size calculation, its agent tools, its templates, and PowerPoint files. |
| `apps/server` | `@telloffice/server` | The server: API routes, live sync, agent runs, the store and the sign-ins. |
| `apps/web` | `@telloffice/web` | The browser app. |
| `docker` | | The Dockerfile. |
| `docs` | | This documentation. |
| `scripts` | | The script that makes the generated reference pages. |

The packages import each other in one direction:

```text
kernel  <--  agent
kernel  <--  format-doc, format-sheet, format-slides
kernel, agent, format-doc, format-sheet, format-slides  <--  server
kernel, format-doc, format-sheet, format-slides         <--  web
```

A format package has no server code and no React code. Thus the server and the browser can use the same data model and the same file code.

## The live document

### One tab is one Yjs document

A file has 1 to 20 tabs. Each tab has a format, and each tab is one Yjs document. Yjs lets many programs change the same document at the same time, and it merges the changes without a conflict.

Each format decides the shape of its document:

| Format | Top-level name in the Yjs document | Type |
| --- | --- | --- |
| Doc | `default` | An XML fragment, in the shape that the Tiptap editor uses |
| Sheet | `book` | A map |

Comments are in a separate top-level map with the name `comments`. No format owns that map. Thus the undo of an agent run and the restore of a version do not remove a comment.

### How the document moves

1. The browser opens a WebSocket on the path `/sync` and gives the id of the tab.
2. Hocuspocus loads the document from the database, or uses the copy that is already in memory.
3. Each change of each person goes to the server and then to each other browser.
4. The server saves the document to the database a short time after a change: 0.8 seconds after the last change, and 4 seconds at most.

The server saves the full state of the document in the table `documents`. It also saves a short preview text and the data for the small picture on the Home screen.

## An agent run

A run is the work that the agent does for one instruction. The file `apps/server/src/runs.ts` controls a run.

1. The browser sends the instruction to `POST /api/tabs/:id/runs`.
2. The server makes a run record with the status `running`, and answers immediately.
3. The server opens the live document of the tab in its own memory. It uses a direct connection to Hocuspocus, not a WebSocket.
4. The server saves a snapshot of the document.
5. The server calls `prepare` of the format. For example, the Doc format gives each block an id.
6. The server makes the prompt. The prompt has the outline of the tab, the instruction, and a note about the selection.
7. The agent loop sends the prompt and the tool descriptions to the model.
8. The model answers with tool calls. The server runs each tool on the live document.
9. Each tool result goes back to the model. Steps 7 to 9 repeat until the model has no more tool calls, or until 30 steps.
10. The server records the result. The run gets the status `done`, `failed` or `stopped`.

### A tool call is one transaction

The function `applyTool` in `packages/kernel/src/kit.ts` runs a tool:

1. It checks the input with the zod schema of the tool.
2. It runs the tool in one Yjs transaction. The transaction has the run as its origin.
3. If the tool throws an error, it changes the error into a message for the model.

A tool never throws an error at the model. It returns a sentence that tells the model what was wrong, so that the model can correct its call.

Because a tool changes the live document, each open browser shows the change immediately.

### Keep, Undo and Restore

The server makes one Yjs undo manager for each run. The undo manager records only the transactions that have the run as their origin.

| Action | What the server does |
| --- | --- |
| **Keep** | It discards the undo manager. The changes stay. |
| **Undo** | It undoes only the transactions of the run. Changes that people made in the same time stay. |
| **Restore the version before** | It saves a snapshot of the current document. Then it puts the content of the snapshot from before the run back. Later changes are removed too. |

The undo manager is in the memory of the server. After the server starts again, **Undo** is not available for an earlier run, and only the restore is possible.

### Progress

When the state of a run changes, the server sends the run record to each browser that has the tab open. It uses a stateless message of Hocuspocus on the same WebSocket. The browser shows the label of the current tool, for example "Writing".

### Other tabs

When a file has more than one tab, the server adds one more tool for the run: `read_other_tab`. The agent can read a different tab of the same file, but it cannot change it.

## The format contract

A format is one object of the type `FormatKit`, in `packages/kernel/src/kit.ts`. The server knows a format only through this object.

| Field | What it gives |
| --- | --- |
| `format` | The id of the format, for example `doc`. |
| `roots` | The top-level names in the Yjs document that the format owns. |
| `tools` | The agent tools. |
| `system` | The system prompt for the agent in this format. |
| `outline` | The tab as text for the model, with the ids that the tools take. |
| `init` | The first content of an empty tab. Optional. |
| `prepare` | Repairs before a run, for example missing ids. Optional. |
| `scopeNote` | The prompt lines that keep the agent in a selection. Optional. |
| `preview` | A short text for the file card. |
| `thumb` | Data for the small picture of the tab. |
| `templates` | The templates. A template is a list of tool calls. |
| `exports` | The file types for download. Optional. |
| `imports` | The file types that the format can open. Optional. |

A template is not a saved document. It is a list of tool calls that the server runs on an empty document. Thus a template can contain only what the agent can make, and the tests of the tools also test the templates.

The file `apps/server/src/formats.ts` lists the formats that the server has. See [Add a format](add-a-format.md) and [Add an agent tool](add-an-agent-tool.md).

## The agent package

The package `@telloffice/agent` has 2 jobs.

**The loop.** The file `run.ts` gives the model the prompt and the tools, and repeats until the model is done. It uses the AI SDK. It knows nothing about docs or sheets. It gets a list of tools, each with a name, a description, a schema and a function.

**The model connections.** The other files make a model object from a connected provider:

| File | Provider types |
| --- | --- |
| `models.ts` | `anthropic`, `openai` and `openai-compatible`. It also lists the models of a provider and tests a model. |
| `chatgpt.ts` | `chatgpt`: a ChatGPT plan that a person signed in to. |
| `copilot.ts` | `copilot`: GitHub Copilot through an add-on that is not installed by default. This type has its own loop. |

## The server

| File in `apps/server/src` | What it does |
| --- | --- |
| `index.ts` | Reads the settings and starts the server. |
| `server.ts` | Puts the parts together: the HTTP server, the browser app files, live sync and the store. |
| `app.ts` | The API routes, the checks on each request (password, access key, other websites, repeats), and the routes for files, runs, models, access keys, convert and fill. |
| `content.ts` | The API routes that read and write the content of a tab: cells, parts, many changes, and calculate. |
| `keys.ts` | What a request with an access key can do. |
| `mcp.ts` | The MCP server on `/mcp`, for other agents. Each of its tools is a request to an API route. |
| `oauth.ts` | Sign-in for assistants: the 2 documents that an assistant reads, the page where the person answers, and the tokens. |
| `clients.ts` | Reads the document that describes an assistant, only from the public internet. |
| `hosts.ts` | The names that a request can use for the server, against DNS rebinding. |
| `fill.ts` | Fills the fields of a template with data. |
| `sync.ts` | Live sync, and the rule about requests from other websites. |
| `runs.ts` | Agent runs: start, stop, keep, undo and restore. Also the changes that a program makes through the API, which use the same tools and the same undo. |
| `store.ts` | All reads and writes of the database. |
| `db.ts` | Opens the database and changes its layout to the current version. |
| `secret.ts` | Encrypts and decrypts model keys with `secret.key`. |
| `assets.ts` | Stores and reads pictures. |
| `connect.ts` | The sign-ins with OpenRouter and ChatGPT. |
| `formats.ts` | The list of formats, and the code that opens and downloads files. |
| `demo-model.ts` | The demo model. |

### The database

The database is one SQLite file. The file `db.ts` holds its layout.

| Table | What it holds |
| --- | --- |
| `files` | The files. |
| `tabs` | The tabs of each file. |
| `documents` | The saved state of each tab, with its preview. |
| `snapshots` | The copies of a tab from before each run and each restore. |
| `runs` | The agent runs. |
| `providers` | The connected models, with their encrypted keys. |

The database has a layout version. To change the layout, add a new step at the end of the list of steps in `db.ts`. Do not change a step that is already released. The server runs the new steps when it starts.

## The browser app

| File in `apps/web/src` | What it does |
| --- | --- |
| `App.tsx` | The frame of the app and the pages. |
| `Home.tsx` | The Home screen: files, templates and the first instruction. |
| `FilePage.tsx` | The page of one file: tabs, the instruction box and the **Activity** panel. |
| `Models.tsx` | The **Models** screen. |
| `Comments.tsx` | The comments panel. |
| `views.tsx` | The list of formats in the browser. Each format gives its editor and its texts. |
| `live.ts` | The live connection to one tab. |
| `DocEditor.tsx` and `doc/` | The Doc editor. |
| `sheet/` | The Sheet grid, the formula bar, the panels and the charts. |

The browser app has no state library. The live document is the state. A component reads the Yjs document and draws again when the document changes.

## Design rules

These rules explain most of the code. The full list is in [CONTRIBUTING.md](https://github.com/mvplab-ai/telloffice/blob/main/CONTRIBUTING.md).

- **Agent first.** A feature is an agent tool with a test before it is a button.
- **One store.** The agent and the person change the same data. A button in the browser and an agent tool must write the same thing.
- **Tests run with no model.** A test calls a tool directly.
- **Simple to run.** One process, one port, one data folder. A change must not add a second service.
