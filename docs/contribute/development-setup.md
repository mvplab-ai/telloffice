---
title: Development setup
description: How to get the TellOffice source, start it for development, and run the checks before you send a change.
section: Contribute
order: 2
---

This page tells you how to run TellOffice from the source, so that you can change the code. You need about 10 minutes.

## What you need

| Tool | Version | Why |
| --- | --- | --- |
| Node | 22.13 or newer | The server uses the SQLite module that is part of Node. |
| pnpm | 11.1.1 | The repository is a pnpm workspace. The file `package.json` names this version. |
| git | A current version | To get the source and to send a change. |

You do not need a database, Docker or a model key.

## Get the source

1. Make your own copy (a fork) of the repository on GitHub.
2. Get your copy. Replace `<your name>` with your GitHub name.

   ```sh
   git clone https://github.com/<your name>/telloffice.git
   ```

3. Go to the folder.

   ```sh
   cd telloffice
   ```

4. Install the dependencies.

   ```sh
   pnpm install
   ```

## Start TellOffice for development

1. Start the development programs.

   ```sh
   pnpm dev
   ```

2. Open `http://localhost:4301` in a browser.

The command starts 2 programs:

| Program | Port | What it does |
| --- | --- | --- |
| The server | 4300 | It starts again when you save a server file. |
| The development server of the browser app | 4301 | It loads your change in the browser when you save a browser file. |

Use port 4301 in the browser. The development server sends the paths `/api` and `/sync` to the server on port 4300.

To stop the 2 programs, press Ctrl+C.

If a change in a package does not show, stop the command and start it again.

> **Note:** If a different TellOffice already uses port 4300, set a different port: `PORT=4310 pnpm dev`. The browser app stays on port 4301.

### Use the demo model

To try the agent with no model key, start with the demo model:

```sh
TELLOFFICE_DEMO_MODEL=1 pnpm dev
```

Then go to **Models** and add the demo model. The demo model is a script. It lets you see a run, **Keep** and **Undo** without a network.

To work with a real model, connect one on the **Models** screen. See [Connect a model](../get-started/connect-a-model.md).

### Where the data goes

In development, the server starts in the folder `apps/server`. Thus the data folder is `apps/server/telloffice-data`.

To use a different folder, set `TELLOFFICE_DATA` to a full path. To start with no files, stop the server and delete the data folder.

> **Caution:** The data folder holds your model keys in encrypted form, and the key file. Do not put the data folder in a commit.

## The commands

Run each command in the top folder of the repository.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the server and the browser app for development. |
| `pnpm test` | Runs all the tests one time. |
| `pnpm typecheck` | Checks the types of each package. |
| `pnpm build` | Builds the browser app and the server into `apps/server/dist`. |
| `pnpm start` | Builds, then starts the built server on port 4300. |
| `pnpm check:model` | Does real doc instructions with a real model. |
| `pnpm check:model:sheet` | Does real sheet instructions with a real model. |
| `scripts/factory_check.sh` | Runs the type check, the tests, the builds, the helper self-check, every verification recipe, and the PR B safety checks. |

For the tests and the model checks, see [Tests](tests.md).

## Before you send a change

1. Run the tests.

   ```sh
   pnpm test
   ```

2. Check the types.

   ```sh
   pnpm typecheck
   ```

3. Make sure that the 2 commands show no error.
4. If you changed an agent tool or a formula function, make the generated reference pages again.

   ```sh
   node_modules/.bin/tsx scripts/gen-reference.ts
   ```

5. If you changed the browser app, look at your change in the browser.
6. Send a pull request. The file [CONTRIBUTING.md](https://github.com/mvplab-ai/telloffice/blob/main/CONTRIBUTING.md) gives the rules for a pull request.

## How the code is written

- **TypeScript with strict checks.** The file `tsconfig.base.json` holds the options. An index into an array can be `undefined`, and the code must handle that.
- **Imports have the `.ts` ending.** Write `import { x } from './model.ts'`, not `'./model'`.
- **No build step between packages.** A package gives its source files directly. A change in a package is available in the server and the browser app without a build.
- **Comments tell why.** Write a comment when the reason for the code is not clear from the code.
- **Messages are plain sentences.** A message for a person or for the model tells what is wrong and what to do.

The project has no lint command and no format command at this time. Write code that looks like the code near it.

## The generated reference pages

Three pages in `docs/reference` come from the code:

| Page | Source |
| --- | --- |
| `doc-agent-tools.md` | The tools in `packages/format-doc/src/tools.ts` |
| `sheet-agent-tools.md` | The tools in `packages/format-sheet/src/tools.ts` and `chart-tools.ts` |
| `formula-functions.md` | The function list of the formula engine, and the syntax table in the script |

Do not edit these 3 pages by hand. Change the code or the script, and then run the script:

```sh
node_modules/.bin/tsx scripts/gen-reference.ts
```

When you add a formula function, also add one row for it to the table in `scripts/gen-reference.ts`. The script stops with an error if a function has no row.

## Add a dependency

Before you add a dependency, make sure that it obeys the rules of the project:

- Its licence is MIT, Apache-2.0, BSD or ISC.
- It is not GPL or AGPL code.
- It does not need a paid key.

Add the dependency to the package that uses it:

```sh
pnpm --filter @telloffice/server add <name>
```

## If something does not work

| What you see | What to do |
| --- | --- |
| `pnpm install` tells you that the Node version is not correct | Install Node 22.13 or newer. |
| "Port 4300 is already in use." | Stop the other program, or set `PORT`. |
| The browser shows "TellOffice server is running. The browser app has not been built yet" | You opened port 4300 in development. Open port 4301. |
| A doc stays on **Opening** | Make sure that the server on port 4300 runs. Read its messages in the terminal. |

## What to read next

- [Architecture](architecture.md)
- [Add an agent tool](add-an-agent-tool.md)
- [Tests](tests.md)
- [Writing style](writing-style.md)
