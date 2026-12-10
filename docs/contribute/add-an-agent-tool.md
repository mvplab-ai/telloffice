---
title: Add an agent tool
description: How to write a new agent tool for docs or sheets, test it with no model, and add it to the format.
section: Contribute
order: 3
---

An agent tool is one small action that the agent can do in a tab, for example "delete these blocks" or "sort this range". In TellOffice, a feature is an agent tool first. This page tells you how to add one.

For the tools that exist, see [Doc agent tools](../reference/doc-agent-tools.md) and [Sheet agent tools](../reference/sheet-agent-tools.md).

## Before you write a tool

Ask these questions first:

- **Can a tool that exists do it?** A new option on such a tool is frequently better than a new tool. Each tool makes the prompt longer, and a model selects less well from many tools.
- **Is it one small action?** A tool does one thing. The model puts tools together for a larger job.
- **Can a person do the same thing?** The agent and the person must change the same data. If the browser app needs a button for the feature, the button and the tool must write the same thing.

For a large tool, open an issue first, so that we can agree on the design.

## What a tool is

A tool is an object of the type `FormatTool`, from `packages/kernel/src/kit.ts`.

| Field | What it is |
| --- | --- |
| `name` | The name that the model uses. Use lower case and underscores, and start with a verb: `delete_blocks`. |
| `label` | 1 or 2 words that the person sees while the tool runs, for example `Removing`. |
| `description` | The text that tells the model what the tool does and when to use it. |
| `schema` | A zod schema for the input. |
| `run(doc, input)` | The function that does the work on the Yjs document. It returns a `ToolResult`. |

A `ToolResult` has 3 fields:

| Field | What it is |
| --- | --- |
| `ok` | `true` when the tool did its work. |
| `message` | A sentence for the model. It tells what the tool did, or what was wrong. |
| `changed` | The ids of the parts that the tool changed. The browser app marks these parts while the person decides to keep or undo the run. |

## The rules for a tool

1. **Use ids, not positions.** A tool gets a block by its id, or cells by their address. A position such as "the third paragraph" changes while other people edit.
2. **Do not throw an error for a bad input.** Return `fail('...')` with a sentence that tells the model how to correct the call. A good message names the valid values.
3. **Tell exactly what changed.** The model reads `message` to know the new state. Put the new ids in it when the tool makes new parts.
4. **Change the document directly.** Do not start a transaction in `run`. The function `applyTool` puts each call in one transaction, so that the run can be undone.
5. **Do not use the network, the clock or the disk.** A tool gets only the document and its input. Then a test can call it directly.
6. **Set a limit.** If the input can be very large, refuse it with a sentence that gives the limit.
7. **Describe each input.** Use `.describe('...')` on each field of the schema. The model reads these descriptions.

## Example: a tool that counts words

This example adds a Doc tool with the name `count_words`. The tool is not in TellOffice. It only shows the steps.

### Step 1: Write the tool

Add the tool to `packages/format-doc/src/tools.ts`. The file already imports `z`, `fail` and the type `DocTool`. Add `listBlocks` to the import from `./model.ts`.

```ts
export const countWords: DocTool<{ id?: string }> = {
  name: 'count_words', label: 'Counting words', readOnly: true,
  description: 'Count the words in the document, or in one block when an id is given.',
  schema: z.object({ id: z.string().optional().describe('The id of one block. Leave out for the whole document') }),
  run(doc, { id }) {
    const blocks = listBlocks(doc).filter(b => !id || b.id === id);
    if (id && !blocks.length) return fail(`There is no block with the id ${id}.`);
    const words = blocks.reduce((n, b) => n + b.text.split(/\s+/).filter(Boolean).length, 0);
    return { ok: true, message: `${words} words`, changed: [] };
  },
};
```

This tool only reads, so `changed` is empty. A tool that changes a block returns the id of that block in `changed`.

### Step 2: Add the tool to the list

In the same file, add the tool to the list `DOC_TOOLS`:

```ts
export const DOC_TOOLS: DocTool[] = [readDocument, insertBlocks, replaceBlock, editText, editTable, editImage, format, deleteBlocks, moveBlock, countWords];
```

The Doc format gives this list to the server. You do not change the server.

For a Sheet tool, the list is `SHEET_TOOLS` in `packages/format-sheet/src/tools.ts`.

### Step 3: Write the test

Add a test to `packages/format-doc/test/tools.test.ts`. The test calls the tool directly, with no model.

```ts
it('counts the words of one block and of the document', () => {
  const doc = new Y.Doc();
  const made = applyTool(doc, 'insert_blocks', { after: 'end', blocks: [
    { type: 'paragraph', text: 'One two three.' },
    { type: 'heading', level: 2, text: 'Four five' },
  ] }, RUN);
  expect(applyTool(doc, 'count_words', { id: made.changed[0] }, RUN).message).toBe('3 words');
  expect(applyTool(doc, 'count_words', {}, RUN).message).toBe('5 words');
});

it('tells the model when the block does not exist', () => {
  const r = applyTool(new Y.Doc(), 'count_words', { id: 'nope' }, RUN);
  expect(r.ok).toBe(false);
  expect(r.message).toBe('There is no block with the id nope.');
});
```

Test the bad inputs too. The message for a bad input is part of the tool, because the model uses it to correct its call.

### Step 4: Run the checks

1. Run the tests.

   ```sh
   pnpm test
   ```

2. Check the types.

   ```sh
   pnpm typecheck
   ```

3. Make the reference pages again.

   ```sh
   node_modules/.bin/tsx scripts/gen-reference.ts
   ```

4. Make sure that the new tool is in `docs/reference/doc-agent-tools.md`.

### Step 5: Tell the model when to use the tool

The description of the tool is the first place for this. If the model also needs a rule that involves more than one tool, add a line to the system prompt of the format:

| Format | System prompt |
| --- | --- |
| Doc | `DOC_SYSTEM_PROMPT` in `packages/format-doc/src/tools.ts` |
| Sheet | `SHEET_SYSTEM_PROMPT` in `packages/format-sheet/src/tools.ts` |

Keep the system prompt short. Each line goes to the model with each instruction.

### Step 6: Try the tool with a real model

A test with no model shows that the tool works. It does not show that a model uses the tool correctly.

1. Start TellOffice for development. See [Development setup](development-setup.md).
2. Connect a model.
3. Give an instruction that needs the new tool.
4. Open the **Activity** panel. Make sure that the label of the tool shows and that the result is correct.

If you can, also run the model checks. See [Tests](tests.md).

## Write a good description

The model reads only the name, the description and the schema. Write them for a reader who cannot see the code.

- Tell what the tool does in the first sentence.
- Tell when to use a different tool, if 2 tools are easy to mix up.
- Give the format of each input, with a short example for an input that is not simple.
- Tell the limits.
- Do not tell how the tool works inside.

## A tool that changes the document

Most tools change the document. Look at `deleteBlocks` in `packages/format-doc/src/tools.ts` for a short example:

- It finds each block by its id with `findBlock`.
- It changes the Yjs document directly.
- If no id exists, it returns `fail(...)` and lists the ids that exist.
- It returns the ids that it deleted in `changed`, and it names the ids that it did not find in `message`.

When a tool makes new blocks, give each block an id and return the ids. The helper `buildBlock` in `packages/format-doc/src/model.ts` makes a block with an id.

## If the browser app needs to show something new

If your tool stores a new type of data, the browser app must draw it. Then a person must also be able to make the same data by hand.

1. Put the code that reads and writes the data in the format package, not in the tool. The tool and the browser app both call that code.
2. Add the drawing code and the control to the editor of the format in `apps/web/src`.
3. If the data goes into Word or Excel files, change the file code of the format too. See [File formats](../reference/file-formats.md).

## Templates use the tools

A template is a list of tool calls. If you change the input of a tool, the templates that use the tool can fail. The tests build each template, so `pnpm test` finds this problem.

## A list before you send the change

- The tool has a test for the usual case and for each bad input.
- The tool returns a sentence for each bad input. It does not throw an error.
- `changed` has the ids of all the parts that the tool changed.
- Each input has a description.
- `pnpm test` and `pnpm typecheck` show no error.
- The generated reference pages are up to date.
