---
title: Connect an agent (MCP)
description: Let a coding agent or an assistant open and change TellOffice files through the Model Context Protocol, with the setup for Claude Code and Cursor and a list of the 25 tools.
section: Use TellOffice
order: 9
---

TellOffice has an agent inside it. A different agent can also use TellOffice. A coding agent or an assistant connects to your server, makes a sheet or a doc, and changes it. You see each change in the browser, and you can undo it.

The connection uses the Model Context Protocol (MCP). MCP is a standard that lets an agent use the tools of a program. Your TellOffice server is an MCP server at the path `/mcp`.

> **Note:** The MCP server came after version 0.2.0. It is in the image `ghcr.io/mvplab-ai/telloffice:edge` and in the source. The next release has it.

## Before you start

1. Start TellOffice. See [Install](../get-started/install.md).
2. Find the MCP address of the server. It is the address of the server with `/mcp` at the end. On your own computer it is `http://127.0.0.1:4300/mcp`.
3. If the server has a password, make an access key for the agent. See [Give the agent an access key](#give-the-agent-an-access-key).

The agent does not need a model in TellOffice. It uses its own model. Only the tool `ask_agent` needs a model that is connected on the **Models** screen.

## Connect Claude Code

Do this command in a terminal:

```sh
claude mcp add --transport http telloffice http://127.0.0.1:4300/mcp
```

With an access key, add the key as a header:

```sh
claude mcp add --transport http telloffice https://office.example.com/mcp \
  --header "Authorization: Bearer tello_..."
```

## Connect with a configuration file

Many clients read a file that lists MCP servers. Add TellOffice to that file.

| Client | File |
| --- | --- |
| Claude Code | `.mcp.json` in the folder of your project |
| Cursor | `.cursor/mcp.json` in the folder of your project |

```json
{
  "mcpServers": {
    "telloffice": {
      "type": "http",
      "url": "http://127.0.0.1:4300/mcp"
    }
  }
}
```

With an access key, add a header. Keep the key out of a file that you share. Put the key in an environment variable, and refer to the variable in the file:

```json
{
  "mcpServers": {
    "telloffice": {
      "type": "http",
      "url": "https://office.example.com/mcp",
      "headers": { "Authorization": "Bearer ${TELLOFFICE_KEY}" }
    }
  }
}
```

Claude Code reads the variable as `${TELLOFFICE_KEY}`. In Cursor, write `${env:TELLOFFICE_KEY}`.

The format of these files can change. If a client does not find the server, read the MCP documentation of that client.

## Connect a different client

For VS Code and each other client, use the MCP setup of that client. Give the client these values:

| Value | What to give |
| --- | --- |
| Transport | Streamable HTTP. Some clients call it `http`. |
| Address | The address of your server with `/mcp` at the end. |
| Header | `Authorization: Bearer <access key>`, if the server has a password. |

## Try it

Give your agent an instruction such as these:

- "Make a TellOffice sheet with a budget for a 3-day conference for 80 people. Use formulas for the totals, and add a chart."
- "Read the sheet Orders in TellOffice and write a one-page summary as a doc in the same file."
- "In my TellOffice budget, what is the total if the venue costs 20% more? Do not change the sheet."

The agent gives you the address of the file. Open the address in a browser to see the result. If the file is open while the agent works, you see each change when it occurs.

## How a change works

A change from a connected agent uses the same tools as the agent inside TellOffice. Thus these rules apply:

- Each change is one entry in the **Activity** list of the tab. The entry tells you that an agent did it through MCP.
- Each change is one undo step. Select **Undo** in the browser, or let the agent use the tool `undo_change`.
- The server saves the change before it answers the agent.
- A tab keeps the latest 20 changes ready for undo.

## The tools

A connected agent gets 25 tools.

### Files

| Tool | What it does |
| --- | --- |
| `list_files` | Lists the files, each with its tabs. |
| `get_file` | Gives one file, its tabs and its address for the browser. |
| `create_file` | Makes a file with one tab: a doc, a sheet, or a copy of a template. |
| `rename_file` | Gives a file a new name. |
| `add_tab` | Adds a doc tab or a sheet tab to a file. |
| `list_templates` | Lists the ready-made templates. |
| `import_file` | Makes a file from CSV, Markdown or text, or from an Excel or Word file in base64. |
| `export_tab` | Gives a tab as Markdown, text or CSV. For Word and Excel it gives the address of the download. |
| `fill_template` | Fills each `{{field}}` of a template with data. A list of items makes one file for each item. |

### Sheets

| Tool | What it does |
| --- | --- |
| `list_sheets` | Lists the sheets of a workbook. |
| `read_cells` | Reads a range as values, as formulas or as shown text. |
| `write_cells` | Writes a block of values and formulas. |
| `append_rows` | Adds rows below a table. |
| `clear_cells` | Empties a range. |
| `calculate` | Works out results for inputs on a copy. The saved sheet does not change. |

### Docs

| Tool | What it does |
| --- | --- |
| `read_doc` | Reads a doc as its parts, each with an id, or as Markdown. |
| `add_to_doc` | Adds content from Markdown or from parts, at the end or after a part. |
| `replace_part` | Replaces one part. |
| `remove_part` | Removes one part. |

### All other edits

| Tool | What it does |
| --- | --- |
| `list_edit_tools` | Gives the edit tools of a format, each with the schema of its input. |
| `apply_changes` | Makes 1 to 200 changes with those edit tools as one step: all of them or none. |

The edit tools are the tools of the agent inside TellOffice: charts, number formats, colours, sort, filters, frozen rows, merged cells, tables and more. See [Sheet agent tools](../reference/sheet-agent-tools.md) and [Doc agent tools](../reference/doc-agent-tools.md).

### Changes and the agent inside TellOffice

| Tool | What it does |
| --- | --- |
| `list_changes` | Gives the **Activity** list of a tab. |
| `undo_change` | Takes back one change. |
| `ask_agent` | Gives an instruction to the agent inside TellOffice, and waits for the result. A model must be connected. |
| `get_run` | Gives the state of one change or one run. |

No tool deletes a file. To delete a file, use the browser or the [HTTP API](../reference/api.md).

One answer of `read_cells` holds 5,000 cells at most. For a larger sheet, the answer has the first rows and the range to ask for next.

## Give the agent an access key

On a server with a password, an agent needs an access key. An access key can limit the agent:

- The access `read` lets the agent read and calculate, but not change.
- A list of files lets the agent open only those files.
- An end date stops the key on that date.

To make an access key, send this request with the password of the server:

```sh
curl -u "any:the password" -X POST -H "content-type: application/json" \
  -d '{"name":"Coding agent","access":"write","days":30}' \
  https://office.example.com/api/keys
```

The answer contains the key one time, in the field `key`. For each field of the request, see [the routes for access keys](../reference/api.md#the-routes-for-access-keys).

A tool that the key does not permit gives the agent an error with the cause, for example "This access key can only read."

> **Caution:** An agent reads the content of your files, and that content goes to the model provider of the agent. Text in a file can also contain instructions that try to direct the agent. Give an agent only the files that it needs.

On a server without a password, each program on the computer can connect without a key. See [Security](../self-host/security.md).

## What does not work yet

- **An assistant that runs in the cloud.** The connectors of claude.ai and ChatGPT connect from the internet and sign in with OAuth. TellOffice does not have OAuth. Use a client that runs on your computer and can send a header.
- **A client that has only the stdio transport.** TellOffice has no stdio program yet. Such a client needs a bridge program between stdio and HTTP.
- **Notifications.** The server does not tell a connected agent when a person changes a file.

The server speaks the MCP revision 2026-07-28 and the earlier revisions that start with a handshake. The project tests the MCP server with the official MCP client library. The project did not test it with each client application.
