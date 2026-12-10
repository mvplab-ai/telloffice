---
title: Add a format
description: The parts that a new format needs in the kernel, a format package, the server and the browser app, and the order to build them in.
section: Contribute
order: 4
---

A format is a type of tab, such as Doc or Sheet. This page tells you which parts a format has and where each part goes. Read [Architecture](architecture.md) first.

> **Note:** The first release of TellOffice has only Docs and Sheets. The other formats on the [roadmap](https://github.com/deepmehta11/telloffice/blob/main/ROADMAP.md) wait until those 2 are solid. Before you start a format, open an issue and agree on the plan with the maintainers.

## What a format is

A format has 4 parts:

| Part | Where | What it does |
| --- | --- | --- |
| The data model | A format package | The shape of the tab in a Yjs document, and the functions that read and write it. |
| The agent tools | The same format package | The small actions that the agent can do. |
| The kit | The same format package | One object that gives the server all it needs. |
| The editor | The browser app | What the person sees and uses. |

The server has no code for one format. It gets each format as a kit. Thus a new format needs only one new line in the server.

## The order of the work

Build a format in this order. Each step can be tested before the next step starts.

1. The data model, with tests.
2. The outline: the tab as text for the model.
3. The first agent tools, with tests.
4. The kit, and the line in the server.
5. A simple editor in the browser app that only shows the tab.
6. Editing by hand in the editor.
7. Templates.
8. File types for open and download.

After step 5, you can give an instruction and see the agent work in the browser. This is the correct time to try real models, before you write more tools.

## Step 1: Name the format

The file `packages/kernel/src/index.ts` holds the type `Format` and the list `FORMATS`.

1. If the id of your format is not in the type `Format`, add it.
2. Find the line of your format in `FORMATS`, or add one.
3. Keep `ready: false` until the kit is in the server (step 7). The API refuses a format that has `ready: false`.

The ids `slides`, `design`, `data` and `board` are already in the list, with `ready: false`.

## Step 2: Make the format package

Make a new folder in `packages`, for example `packages/format-slides`. Use `packages/format-sheet` as the model for the 2 files `package.json` and `tsconfig.json`.

| File | What it holds |
| --- | --- |
| `package.json` | The name `@telloffice/format-<id>`, the licence, the exports and the dependencies. The exports point to the `.ts` files in `src`. |
| `tsconfig.json` | One line that extends `tsconfig.base.json`. |
| `src/model.ts` | The data model. |
| `src/tools.ts` | The agent tools and the system prompt. |
| `src/templates.ts` | The templates. |
| `src/index.ts` | The kit, and the exports of the package. |
| `test/` | The tests. |

Then run `pnpm install`, so that the workspace knows the new package.

A format package must not import server code or React. The server and the browser app both import the package.

## Step 3: Design the data model

Decide how the tab is stored in a Yjs document. This decision is the most important one, because it is difficult to change later.

- **Give each part an id that does not change.** The agent tools, the selection, the comments and the marks of a run all use these ids. The Doc format gives each block an id. The Sheet format uses the id of the sheet and the address of the cell.
- **Store small pieces.** Two people who change different parts must not get a conflict. Store one cell or one block as one entry, not the full tab as one value.
- **Store only data.** Do not store what you can calculate. The Sheet format stores a formula, not its result.
- **Use one or more top-level names.** The kit lists them in `roots`. Do not use the name `comments`. That name belongs to the comments of all formats.

Write the functions that read and write the model in `src/model.ts`. The agent tools and the editor both call these functions. Then the agent and the person always store the same thing.

## Step 4: Write the outline

The outline is the tab as text. The model reads it at the start of each run. It must be short, and it must contain the ids that the tools take.

Look at `outline` in `packages/format-doc/src/model.ts` and in `packages/format-sheet/src/outline.ts`. A good outline has these properties:

- It shows the structure of the tab, with the id of each part.
- It shows enough text or values to find the correct part.
- It stays small for a large tab. It shortens long content, and the agent uses a read tool to get the rest.

## Step 5: Write the tools

Start with a small set:

1. One tool that reads a part of the tab in full.
2. One tool that adds content.
3. One tool that changes content.
4. One tool that removes content.

For the rules and an example, see [Add an agent tool](add-an-agent-tool.md).

Write the system prompt in the same file. It tells the model how the format works, how the ids look, and which tool to use for which job.

## Step 6: Make the kit

The kit is an object of the type `FormatKit`, from `packages/kernel/src/kit.ts`. This example shows the smallest kit:

```ts
import type { FormatKit } from '@telloffice/kernel/kit';
import { outline, preview, thumb } from './model.ts';
import { SLIDES_SYSTEM_PROMPT, SLIDES_TOOLS } from './tools.ts';
import { SLIDES_TEMPLATES } from './templates.ts';

export const slidesKit: FormatKit = {
  format: 'slides',
  roots: [{ name: 'deck', kind: 'map' }],
  tools: SLIDES_TOOLS,
  system: SLIDES_SYSTEM_PROMPT,
  outline,
  preview,
  thumb,
  templates: SLIDES_TEMPLATES,
};
```

| Field | Necessary | Notes |
| --- | --- | --- |
| `format` | Yes | The id from step 1. |
| `roots` | Yes | Each top-level name, with its kind: `xml`, `map` or `array`. The undo of a run and the restore of a version use only these names. |
| `tools` | Yes | The list of agent tools. |
| `system` | Yes | The system prompt. |
| `outline` | Yes | The function from step 4. |
| `preview` | Yes | A short plain text for the file card. The server keeps 600 characters at most. |
| `thumb` | Yes | Small JSON data for the picture of the tab on the Home screen. Your `Thumb` component in the browser app draws it. |
| `templates` | Yes | The list of templates. It can be empty at the start. |
| `init` | No | Puts the first content in an empty tab. |
| `prepare` | No | Runs before each agent run. Use it to repair what the tools need, such as missing ids. |
| `scopeNote` | No | Gives the prompt lines that keep the agent in the selection of the person. |
| `exports` | No | The file types for download. |
| `imports` | No | The file types that the format can open. |

## Step 7: Add the kit to the server

1. Add the format package to the dependencies of `apps/server/package.json`. Use the version `workspace:*`, as the other format packages do.
2. Add the kit to the record `KITS` in `apps/server/src/formats.ts`:

   ```ts
   export const KITS: Partial<Record<Format, FormatKit>> = { doc: docKit, sheet: sheetKit, slides: slidesKit };
   ```

3. Set `ready: true` for the format in `packages/kernel/src/index.ts`.

That is all for the server. The routes, the live sync, the runs and the snapshots work for the new format.

Now you can test a run with no browser. The tests in `apps/server/test/server.test.ts` show how: they start a server on a free port and use a scripted model.

## Step 8: Write the editor

The browser app lists its formats in the record `UI` in `apps/web/src/views.tsx`. Add one entry of the type `FormatUI` for your format.

| Field | What it is |
| --- | --- |
| `View` | The editor component. It gets the props of the type `ViewProps`. |
| `Thumb` | The component that draws the small picture from the `thumb` data of the kit. |
| `noun` | The word for one tab of this format in a sentence, for example `sheet`. |
| `ask`, `askSelected` | The placeholder texts of the instruction box. |
| `blurb` | One line that tells what the format is for. |
| `tint` | The 2 colours of the icon of the format. |
| `emptyAsks` | `true` when the suggestions for an empty tab need a subject from the person. |
| `suggest` | The suggested instructions for an empty tab, a tab with content, and a selection. |
| `examples` | The example instructions on the Home screen. |

The `View` component gets these important props:

| Prop | What the editor does with it |
| --- | --- |
| `doc` | It reads the Yjs document and draws it. It draws again when the document changes. The hook `useYjs` in `apps/web/src/live.ts` does that. |
| `tinted` | It marks the parts with these ids. They are the parts that a run changed and that wait for **Keep** or **Undo**. |
| `dock` | It puts this element at the end of its main area. It is the instruction box. |
| `menus` | It puts its menu bar in this element, with a React portal. |
| `onScope` | It calls this function when the selection changes, with the ids of the selected parts. |
| `onEmpty` | It calls this function to tell if the tab is empty. |
| `onWhere` | It calls this function with a short text about the place of the cursor. |
| `notes`, `onNote`, `onComment` | They connect the comments to the parts of the tab. |

Add the format package to the dependencies of `apps/web/package.json` too.

### Rules for the editor

- **Write through the model functions.** A button calls the same function of the format package as the agent tool. Do not write to the Yjs document in a different way.
- **Light only.** TellOffice has no dark mode.
- **Original work only.** Do not copy the look of a different product.
- **Use the keyboard.** A person must be able to get to each control with the keyboard, and each control needs a name for a screen reader.

## Step 9: Add templates

A template is a list of tool calls:

```ts
{ id: 'slides-status-update', format: 'slides', name: 'Status update', description: 'Progress, risks and next steps', category: 'Work',
  steps: [{ tool: 'add_slide', input: { title: 'Status update' } }] }
```

The server builds a template through the same tools that the agent uses. Thus a template cannot contain a thing that the agent cannot make.

Write one test that builds each template. The function `fromTemplate` throws an error if a step is not correct.

## Step 10: Add file types

To let a person download a tab as a file, add an entry to `exports`. To let a person open a file as a new tab, add an entry to `imports`.

- Put the file code in its own source file, and load it with `await import(...)` in the kit. The browser app also imports the format package, and it must not carry the file code.
- Refuse a file that is too large or damaged with a plain sentence. Set limits before you unpack a file.
- Write a test that makes a file and reads it again.

The server gives each entry of `exports` at `GET /api/tabs/:id/export/:ext`, and it takes each entry of `imports` at `POST /api/import`. You do not add a route.

## Tests that a format needs

| Test | What it shows |
| --- | --- |
| The model functions | Each function stores what the editor and the tools need. |
| Each tool, with good and bad input | The tools work with no model. |
| Each template | All templates build. |
| File types | A file that TellOffice makes opens again with the same content. |
| One run in `apps/server/test/server.test.ts` | The format works through the server, with keep and undo. |

See [Tests](tests.md).

## When the format is ready

1. Add the reference page of the tools to `scripts/gen-reference.ts`.
2. Write the user documentation for the format.
3. Update the [roadmap](https://github.com/deepmehta11/telloffice/blob/main/ROADMAP.md).
