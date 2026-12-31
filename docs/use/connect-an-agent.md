---
title: Connect an agent (MCP)
description: Let a coding agent or an assistant open and change TellOffice files through the Model Context Protocol, with the setup for Claude Code, Cursor, Claude and ChatGPT, sign-in, and a list of the 26 tools.
section: Use TellOffice
order: 10
---

TellOffice has an agent inside it. A different agent can also use TellOffice. A coding agent or an assistant connects to your server, makes a sheet or a doc, and changes it. You see each change in the browser, and you can undo it.

The connection uses the Model Context Protocol (MCP). MCP is a standard that lets an agent use the tools of a program. Your TellOffice server is an MCP server at the path `/mcp`.

> **Note:** The MCP server and the sign-in for assistants came after version 0.2.0. They are in the image `ghcr.io/mvplab-ai/telloffice:edge` and in the source. The next release has them.

## Before you start

1. Start TellOffice. See [Install](../get-started/install.md).
2. Find the MCP address of the server. It is the address of the server with `/mcp` at the end. On your own computer it is `http://127.0.0.1:4300/mcp`. The **Agents** screen of TellOffice shows the address and the command for Claude Code, each with a **Copy** button.
3. If the server has a password, the agent must sign in, or it must have an access key. See [Sign-in for an assistant](#sign-in-for-an-assistant) and [Give the agent an access key](#give-the-agent-an-access-key).

The agent does not need a model in TellOffice. It uses its own model. Only the tool `ask_agent` needs a model that is connected on the **Models** screen.

## Connect Claude Code

Do this command in a terminal:

```sh
claude mcp add --transport http telloffice http://127.0.0.1:4300/mcp
```

If the server has a password, do the same command with the address of your server. Then do the command `/mcp` in Claude Code, select `telloffice`, and sign in. Your browser opens the sign-in page of your TellOffice server.

```sh
claude mcp add --transport http telloffice https://office.example.com/mcp
```

To use an access key and no sign-in, add the key as a header:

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

## Connect Claude or ChatGPT

The Claude apps (web, desktop and mobile) and ChatGPT connect from the internet. Thus your TellOffice server must have these 2 things:

- A public address with HTTPS, for example from a hosting service. See [Deploy to a hosting service](../self-host/deploy-to-a-host.md).
- The setting `TELLOFFICE_PASSWORD`.

### Claude

1. In Claude, add a custom connector. Give the MCP address of your server, for example `https://office.example.com/mcp`.
2. For the authentication, select OAuth with the OAuth client of Claude (CIMD).
3. Connect. Claude opens the sign-in page of your TellOffice server.
4. Give the password, select the access, and select **Connect**.

Do not select the automatic registration (DCR). TellOffice does not have it.

A second way has no sign-in. Select a request header in place of OAuth, and give the header `Authorization` with the value `Bearer` and an access key. Then the key decides what Claude can do, and it can limit Claude to some files.

For the screens of Claude, see [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted) in the Claude documentation.

### ChatGPT

1. In ChatGPT, add your server as an MCP server. Give the MCP address of your server.
2. For the authentication, select OAuth. If ChatGPT asks how to register, select the Client ID Metadata Document (CIMD).
3. Connect. ChatGPT opens the sign-in page of your TellOffice server.
4. Give the password, select the access, and select **Connect**.

ChatGPT cannot send an access key. It needs the sign-in. For the screens of ChatGPT, see [Authentication](https://developers.openai.com/plugins/build/auth) in the OpenAI documentation.

> **Note:** The project tested the sign-in with the official MCP client library, and with the documents that Claude Code and ChatGPT publish about themselves. The project did not do a full sign-in from the Claude apps or from ChatGPT. If a step fails, open an issue.

## Sign-in for an assistant

A server with a password lets an assistant sign in. The assistant does not get the password.

1. The assistant opens a page of your TellOffice server in your browser.
2. The page shows the name of the assistant, the website that the request comes from, and the website that your browser goes to after your answer.
3. You select what the assistant can do: **Read and change files**, or **Read files only**.
4. You give the password of the server. If that browser is signed in to TellOffice, the page does not ask.
5. You select **Connect**. The browser goes back to the assistant.

Read the 2 websites on the page before you connect. An assistant can give a name that is not true. It cannot give a website that is not true.

The assistant gets all the files of the server. To give an agent only some files, use an access key with a list of files.

The assistant stays connected until you end the connection. It gets a new token each hour without your help. A connection that the assistant does not use for 90 days ends.

### End a connection

1. Open TellOffice in a browser.
2. Select **Agents**. The list shows each assistant that signed in, where it signed in from, and when it last did something.
3. Select the trash icon of the assistant.
4. Select **End connection**.

The assistant stops immediately. To use your files again, it must sign in again.

You can do the same with 2 requests. A sign-in is an access key with the field `client`:

```sh
curl -u "any:the password" https://office.example.com/api/keys
```

```sh
curl -u "any:the password" -X DELETE https://office.example.com/api/keys/<key id>
```

## Connect a different client

For VS Code and each other client, use the MCP setup of that client. Give the client these values:

| Value | What to give |
| --- | --- |
| Transport | Streamable HTTP. Some clients call it `http`. |
| Address | The address of your server with `/mcp` at the end. |
| Header | `Authorization: Bearer <access key>`, if the server has a password and the client does not sign in. |

## Try it

Give your agent an instruction such as these:

- "Make a TellOffice sheet with a budget for a 3-day conference for 80 people. Use formulas for the totals, and add a chart."
- "Make a 6-slide deck in TellOffice from the README of this project, with speaker notes."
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

A connected agent gets 26 tools.

### Files

| Tool | What it does |
| --- | --- |
| `list_files` | Lists the files, each with its tabs. |
| `get_file` | Gives one file, its tabs and its address for the browser. |
| `create_file` | Makes a file with one tab: a doc, a sheet, a deck of slides, or a copy of a template. |
| `rename_file` | Gives a file a new name. |
| `add_tab` | Adds a doc tab, a sheet tab or a slides tab to a file. |
| `list_templates` | Lists the ready-made templates. |
| `import_file` | Makes a file from CSV, Markdown or text, or from an Excel or Word file in base64. |
| `export_tab` | Gives a tab as Markdown, text or CSV. For Word, Excel, PowerPoint, PDF and slide pictures it gives the address of the download. |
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

### Slides

| Tool | What it does |
| --- | --- |
| `read_deck` | Reads a deck: the theme, and each slide with its layout, its parts and its speaker notes. |

An agent builds and changes a deck with `apply_changes` and the edit tools of slides, for example one `add_slide` for each slide, all in one step. See [Slides agent tools](../reference/slides-agent-tools.md).

### All other edits

| Tool | What it does |
| --- | --- |
| `list_edit_tools` | Gives the edit tools of a format, each with the schema of its input. |
| `apply_changes` | Makes 1 to 200 changes with those edit tools as one step: all of them or none. |

The edit tools are the tools of the agent inside TellOffice: charts, number formats, colours, sort, filters, frozen rows, merged cells, tables, slides, layouts, themes and more. See [Sheet agent tools](../reference/sheet-agent-tools.md), [Doc agent tools](../reference/doc-agent-tools.md) and [Slides agent tools](../reference/slides-agent-tools.md).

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

On a server with a password, an agent that does not sign in needs an access key. An access key can limit the agent more than a sign-in:

- The access `read` lets the agent read and calculate, but not change.
- A list of files lets the agent open only those files.
- An end date stops the key on that date.

1. Open TellOffice in a browser.
2. Select **Agents**.
3. Under **Make a key for a program**, give the key a name.
4. Select what the key can do, which files it opens, and when it stops.
5. Select **Make key**.
6. Copy the key. TellOffice shows it only one time.

To remove a key later, select its trash icon in the list on the same screen.

You can also make a key with a request. Send it with the password of the server:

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

- **A client that needs automatic registration.** For sign-in, an assistant must identify itself with a Client ID Metadata Document. TellOffice does not have Dynamic Client Registration (DCR). A client that has only DCR must use an access key.
- **A sign-in for only some files.** A sign-in gives all the files. Only an access key can have a list of files.
- **A client that has only the stdio transport.** TellOffice has no stdio program yet. Such a client needs a bridge program between stdio and HTTP.
- **Notifications.** The server does not tell a connected agent when a person changes a file.

The server speaks the MCP revision 2026-07-28 and the earlier revisions that start with a handshake. The project tests the MCP server and the sign-in with the official MCP client library. The project did not test them with each client application.
