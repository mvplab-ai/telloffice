---
title: Tests
description: How to run the TellOffice tests, how the tests work with no model and no network, how to write a test, and how to check a real model.
section: Contribute
order: 5
---

TellOffice has 2 types of check. The tests run with no model and no network, and you run them for each change. The model checks use a real model, and you run them when you change what a model sees.

## Run the tests

Run all the tests one time:

```sh
pnpm test
```

The command runs vitest for the full repository. It needs no settings, no model key and no network.

Run one test file:

```sh
pnpm test packages/format-sheet/test/formula.test.ts
```

Run the tests that have some words in their name:

```sh
pnpm test -t "undoes the run"
```

Run the tests again each time you save a file:

```sh
pnpm exec vitest
```

Check the types of each package:

```sh
pnpm typecheck
```

Run `pnpm test` and `pnpm typecheck` before you send a change. Also run `scripts/factory_check.sh`. That script runs the type check, the tests, the builds, the helper self-check, every verification recipe, the concurrent-edit check, the upgrade check from v0.2.0, the seeded monkey, the property checks and the touched-recipe check. CI runs the recipes in four shards. A pull request body edit reruns only the touched-recipe check and reuses the previous green GitHub Actions CI suite for that head SHA. A base-branch change runs the full suite.

## Where the tests are

Each package has a folder `test` next to its folder `src`.

| Folder | What the tests check |
| --- | --- |
| `packages/kernel/test` | The fonts and colours that all formats share. |
| `packages/format-doc/test` | The Doc data model, the Doc tools, the formatting, the templates, and Word files. |
| `packages/format-sheet/test` | The Sheet tools, the formula engine, charts, merged cells, filters and rules, the templates, and Excel and CSV files. |
| `packages/agent/test` | The GitHub Copilot connection, with a stand-in for the Copilot program. |
| `apps/server/test` | The server as a whole: the routes, live sync, agent runs, keep, undo, restore, pictures, files and the sign-ins. The file `api.test.ts` has the API for programs: content, templates, convert, access keys, events, repeats and pages. The file `mcp.test.ts` connects the official MCP client to the MCP server, also for a deck of slides. The file `oauth.test.ts` has the sign-in for assistants, also with the official MCP client. The file `hosts.test.ts` has the check on the name of the server. |

The browser app is checked by the verify-telloffice recipes. Run `scripts/factory_check.sh` to start an isolated server, drive each recipe in the browser, and keep the recordings. The same script runs the concurrent-edit check, the upgrade check from v0.2.0, the seeded monkey and the property checks. Look at a change of the browser app in a browser as well.

On a pull request, list each touched recipe in the body as `- recipe-id: pass`. CI fails when a changed `Covers:` path has no passing line.

## The rule: no model, no network

A test must give the same result each time. A language model does not, and a network is not always there. Thus no test uses a real model or a real provider.

The tests use 3 methods to obey this rule.

### Method 1: Call the tool directly

A tool is a function of a Yjs document and an input. A test makes an empty document, calls the tool, and looks at the document.

```ts
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, listBlocks } from '../src/index.ts';

const RUN = { run: 'test' };

describe('doc tools', () => {
  it('inserts a heading', () => {
    const doc = new Y.Doc();
    const r = applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'heading', level: 1, text: 'Plan' }] }, RUN);
    expect(r.ok).toBe(true);
    expect(listBlocks(doc).map(b => b.type)).toEqual(['heading']);
  });
});
```

Most tests are of this type. They are fast, and they show exactly which tool has a fault.

For a Sheet tool, call `applyTool` from `@telloffice/kernel/kit` with `sheetKit.tools`. The file `packages/format-sheet/test/tools.test.ts` shows the helpers.

### Method 2: A scripted model

The server tests need a full agent run, but not a real model. They use a scripted model: an object that gives a fixed list of answers. The AI SDK has a class for this, `MockLanguageModelV4`, in `ai/test`.

The file `apps/server/test/server.test.ts` has 3 helpers:

| Helper | What it makes |
| --- | --- |
| `call(id, toolName, input)` | One model answer that calls one tool. |
| `say(text)` | One model answer with text and no tool call. |
| `scripted([...])` | A model that gives these answers in order. |

A test then starts a real server on a free port, with a temporary data folder:

```ts
const server = await startServer({ dataDir: dir, port: 0, modelFor: () => script });
```

The option `modelFor` replaces the code that makes a model from a connected provider. All other parts are real: the routes, the database, live sync and the runs. The test connects to a tab with a real client, as the browser does, and it sees the changes of the run arrive.

### Method 3: A stand-in for a provider

The sign-in tests in `apps/server/test/connect.test.ts` do not call OpenRouter or OpenAI. They give the server a stand-in that answers as the provider does. The GitHub Copilot tests use a stand-in for the Copilot program in the same way.

## Write a test

1. Put the test in the `test` folder of the package that you changed.
2. Give the test a name that tells what a person or the model gets, for example "tells the model what the block says when the text to find is missing".
3. Test the usual case.
4. Test each bad input. Make sure that the tool returns a clear sentence.
5. If you corrected a fault, write a test that fails without your correction.

### Good tests in this project

- **Test the result, not the steps.** Look at the document after the tool ran. Do not test which internal function ran.
- **Test the message for the model.** The message of a failed tool call is how the model corrects itself.
- **Test a full circle for files.** Make a file, open it again, and compare the content.
- **Use a temporary folder.** A test that starts a server uses `mkdtempSync`, and it deletes the folder at the end.
- **Use port 0.** The server then selects a free port. Do not use a fixed port in a test.

### What a test must not do

- It must not use a real model, a real key or the network.
- It must not use the folder `telloffice-data` or port 4300.
- It must not depend on a different test.
- It must not wait a long time. Use the function `wait` of the run service to know when a run is complete.

## Check a real model

A scripted model shows that the server works. It does not show that a real model understands the tools. The model checks do that.

A model check starts its own server on a free port, with a temporary data folder. It gives real instructions to a real model, and it looks at the document after each instruction. It shows `PASS` or `FAIL` for each step.

| Command | What it checks |
| --- | --- |
| `pnpm check:model` | Instructions in a doc: write, edit, format, a selection, delete and undo. |
| `pnpm check:model:sheet` | Instructions in a sheet. |

> **Caution:** A model check sends requests to the model that you give. If the provider costs money, the check costs money.

### With a model on your computer

With no other settings, the checks use an OpenAI-compatible server at `http://localhost:11434/v1`. That is the address of Ollama. Give only the model name:

```sh
MODEL_NAME=<model name> pnpm check:model
```

### With a model at a provider

Give the provider type, the model name and the key:

```sh
MODEL_KIND=anthropic MODEL_NAME=<model name> MODEL_KEY=<your key> pnpm check:model
```

For an OpenAI-compatible provider, also give the address:

```sh
MODEL_BASE_URL=https://api.deepseek.com/v1 MODEL_NAME=<model name> MODEL_KEY=<your key> pnpm check:model
```

> **Caution:** A key in a command stays in the history of your shell. Put the key in an environment variable of your shell first, or remove the line from the history.

For all the settings of the checks, see [Settings](../reference/settings.md).

### Read the result

Each step shows one line:

```text
PASS  <the name of the step>  (4.2 s, 3 blocks changed)
```

The last line tells if all the checks passed. The command ends with the status 0 when all passed, and with the status 1 when a check failed.

A check can fail because of the model, not because of your change. A small model does not always use the tools correctly. To know which it is, run the check again, and run it without your change.

### When to run a model check

Run a model check when you change one of these things:

- The name, the description or the schema of a tool.
- The system prompt of a format.
- The outline.
- The agent loop or a model connection.

Tell in your pull request which model you used and what the result was.

## Tests and the reference pages

Three reference pages come from the code. After you change a tool or a formula function, make them again:

```sh
node_modules/.bin/tsx scripts/gen-reference.ts
```

The script stops with an error if a formula function has no syntax row. See [Development setup](development-setup.md).
