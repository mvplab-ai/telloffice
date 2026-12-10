# How the project works

This page gives a short view of the design and the code. The full page is [Architecture](https://telloffice.com/docs/contribute/architecture/).

## The main idea

The agent edits the live document on the server. It does not write text for you to paste, and it does not replace the file. Each tab is one shared document. The browser of each person and the agent on the server change the same document through small operations.

For this reason, you see the work of the agent while it occurs, and one run of the agent is one step that you can undo.

## The parts

```mermaid
flowchart LR
  subgraph B["Browser application"]
    H["Home and Models screens"]
    E["Doc editor and sheet grid"]
  end
  subgraph S["Server: one Node.js process, one port"]
    A["HTTP routes /api"]
    Y["Live sync /sync"]
    G["Agent runs"]
    T["Format tools: doc and sheet"]
    DB[("Data folder: database, key file, pictures")]
  end
  M["Model provider that you connect"]
  H -- HTTP --> A
  E <-- WebSocket --> Y
  A --> G
  G --> T
  T --> Y
  Y --> DB
  A --> DB
  G -- HTTPS --> M
```

| Job | Library |
| --- | --- |
| HTTP routes | Hono |
| Shared documents | Yjs |
| Live sync through a WebSocket | Hocuspocus |
| Database | SQLite, through the `node:sqlite` module of Node.js |
| Calls to language models | AI SDK |
| Input checks | zod |
| Browser application | React, Vite, and Tiptap for the doc editor |

## What occurs in a run

1. You send an instruction for one tab.
2. The server starts a run and calls the model with the tools of that format.
3. The model calls a tool, for example `set_cells` or `insert_blocks`.
4. The tool changes the live document in one transaction. Each open browser shows the change.
5. Steps 3 and 4 repeat until the model gives a summary.
6. You click **Keep** or **Undo**. **Undo** removes only the changes of that run.

## The repository

| Part | Folder | What it does |
| --- | --- | --- |
| Server | `apps/server` | The HTTP routes, the live documents, the agent runs and the store |
| Browser application | `apps/web` | The Home screen, the doc editor and the sheet grid |
| Kernel | `packages/kernel` | What all formats share: the format contract and the types |
| Agent | `packages/agent` | The loop that calls a model and runs the tools |
| Doc format | `packages/format-doc` | The tools and the file conversion for docs |
| Sheet format | `packages/format-sheet` | The tools, the formulas and the file conversion for sheets |
| Documentation | `docs` | The Markdown source of the documentation |
| Website | `site` | telloffice.com, built from the `docs` folder |

## The rules of the project

1. **Agent first.** A feature is complete only when the agent can do it through a tool and a person can do it by hand. Both use the same stored data.
2. **One store.** The agent and the people edit the same document.
3. **Tests run with no model.** Each tool has a test that does not call a model.
4. **Permissive licences only.** A dependency must have an MIT, Apache, BSD or ISC licence.
5. **Light only.** TellOffice has no dark mode.
6. **Original work only.** Templates and layouts are not copies of a different product.

## Read more

- [Architecture](https://telloffice.com/docs/contribute/architecture/)
- [Add an agent tool](https://telloffice.com/docs/contribute/add-an-agent-tool/)
- [Add a format](https://telloffice.com/docs/contribute/add-a-format/)
- [HTTP API](https://telloffice.com/docs/reference/api/)
- [Limits](https://telloffice.com/docs/reference/limits/)
- [The decision record](https://github.com/mvplab-ai/telloffice/blob/main/docs/decisions/0001-agent-edits-the-live-document-on-the-server.md)
