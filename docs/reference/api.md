---
title: HTTP API
description: Every HTTP route of the TellOffice server, with its input, its answer and its errors.
section: Reference
order: 7
---

The browser app uses an HTTP API on the same port as the app. This page lists each route. You can use the routes from your own scripts.

> **Caution:** The API has no version promise. The routes can change in each release, and the project does not keep old routes. Read the list of changes before you update.

> **Warning:** The API has no authentication. Each program that can connect to the port can use each route. See [Security](../self-host/security.md).

## General rules

- All routes start with `/api`, with 2 exceptions. The 2 sign-in return addresses start with `/auth`.
- A route that takes input takes JSON, unless this page tells you a different thing. Send the header `content-type: application/json`.
- An answer is JSON, unless this page tells you a different thing.
- A time is a number of milliseconds from 1 January 1970 UTC.
- An id is a short text. The first letters show the type, for example `f_` for a file.

### Errors

An error answer has a status of 400 or higher and this body:

```text
{ "error": "A sentence that tells you what is wrong." }
```

| Status | Meaning |
| --- | --- |
| 400 | The input is not correct. |
| 401 | The server has a password, and the request did not give it. |
| 403 | The request comes from a different website. |
| 404 | The thing does not exist. |
| 409 | The action is not possible now. |
| 500 | The server had an error. |
| 502 | The model provider gave an error. |

### Requests from other websites

If a request has an `Origin` header, the host in that header must be the same as the `Host` header. If it is not, the answer is 403 with the error "Requests from other sites are not allowed." A request without an `Origin` header is not checked.

### The password of the server

If the server has the setting `TELLOFFICE_PASSWORD`, each request except `GET /api/health` must give the password in an `Authorization` header of the type Basic. The user name can be any text. Without the password, the answer is 401 with the header `WWW-Authenticate`.

```sh
curl -u "any:the password" http://127.0.0.1:4300/api/files
```

### Example

```sh
curl http://127.0.0.1:4300/api/health
```

```text
{"ok":true,"name":"TellOffice","version":"0.0.1","build":"3f9a1c0b7d2e"}
```

## Server

### `GET /api/health`

Tells you that the server runs.

| Field | Meaning |
| --- | --- |
| `ok` | Always `true`. |
| `name` | Always `TellOffice`. |
| `version` | The version of the server. |
| `build` | A short code for the built browser app. It changes when the browser app changes. Its value is `dev` when the server has no built browser app. |

### `GET /api/meta`

Gives the facts that the browser app needs when it starts.

| Field | Meaning |
| --- | --- |
| `version`, `build` | As in `/api/health`. |
| `formats` | The list of formats. Each item has `id`, `label`, `plural` and `ready`. Only formats with `ready: true` work. |
| `presets` | The ready-made provider choices of the **Models** screen. |
| `demo` | `true` when the demo model is on. |
| `files` | The file types that the server can open and make. |

## Data shapes

### File

| Field | Meaning |
| --- | --- |
| `id` | The id of the file. |
| `name` | The name of the file. |
| `createdAt`, `updatedAt` | Times. |
| `tabs` | The list of tabs, in order. |
| `preview` | The first text of the first tab. It is optional. |
| `thumb` | Data for the small picture on the Home screen. It is optional. |
| `lastRun` | The `status` and the `finishedAt` time of the latest run. It is optional. |

### Tab

| Field | Meaning |
| --- | --- |
| `id` | The id of the tab. |
| `fileId` | The id of the file that holds the tab. |
| `format` | `doc` or `sheet`. |
| `title` | The name of the tab. |
| `position` | The place of the tab in the file. |

### Run

A run is one piece of work that the agent does for one instruction.

| Field | Meaning |
| --- | --- |
| `id` | The id of the run. |
| `tabId` | The tab that the run works on. |
| `instruction` | The instruction. |
| `scopeLabel` | A label for the selected part, or `null`. |
| `model` | The name of the model. |
| `status` | `running`, `done`, `failed` or `stopped`. |
| `decision` | `pending`, `kept` or `undone`. |
| `activity` | A short text about the current work, or `null`. |
| `summary` | The answer of the agent when the run is complete, or `null`. |
| `error` | The error text of a failed run, or `null`. |
| `changed` | The ids of the parts that the run changed. |
| `canUndo` | `true` when the run can be undone on its own. |
| `createdAt`, `finishedAt` | Times. `finishedAt` is `null` while the run works. |

### Provider

A provider is one connected model.

| Field | Meaning |
| --- | --- |
| `id` | The id of the provider. |
| `kind` | `anthropic`, `openai`, `openai-compatible`, `chatgpt`, `copilot` or `mock`. |
| `label` | The name that the **Models** screen shows. |
| `baseUrl` | The address of the provider, or `null`. |
| `model` | The name of the model. |
| `effort` | `default`, `low` or `none`. |
| `hasKey` | `true` when a key or a sign-in is saved. The key itself is never in an answer. |
| `isDefault` | `true` for the model that the agent uses by default. |

## Files

### `GET /api/files`

Gives the list of all files.

### `POST /api/files`

Makes a file with one tab. The answer has the status 201 and the file.

| Input | Type | Meaning |
| --- | --- | --- |
| `name` | Text, 200 characters at most, optional | The name of the file. |
| `format` | `doc` or `sheet`, optional | The format of the first tab. The default is `doc`. |
| `template` | Text, 80 characters at most, optional | The id of a template. A template decides the format. |
| `prompt` | Text, 20,000 characters at most, optional | A first instruction. The server uses it to give the file a name when `name` is not there. It does not start a run. |

| Error | Status |
| --- | --- |
| "That template does not exist." | 404 |
| "That format is not built yet." | 400 |

### `GET /api/files/:id`

Gives one file. The error is 404 with "That file does not exist."

### `PATCH /api/files/:id`

Changes the name of a file. The input is `name`, 1 to 200 characters. The answer is the file.

### `DELETE /api/files/:id`

Deletes a file, with its tabs and its runs. The answer is `{ "ok": true }`. If the file does not exist, the answer has the status 404 and the error `That file does not exist.`

> **Caution:** A deleted file cannot be restored. TellOffice has no trash.

### `GET /api/templates`

Gives the list of templates. Each item has `id`, `format`, `name`, `description`, `category` and `thumb`.

## Tabs

### `POST /api/files/:id/tabs`

Adds a tab to a file. The answer has the status 201 and the body `{ "file": ..., "tab": ... }`.

| Input | Type | Meaning |
| --- | --- | --- |
| `format` | `doc` or `sheet`, optional | The format of the tab. The default is `doc`. |
| `template` | Text, optional | The id of a template. |
| `title` | Text, 1 to 80 characters, optional | The name of the tab. |

| Error | Status |
| --- | --- |
| "That file does not exist." | 404 |
| "That template does not exist." | 404 |
| "That format is not built yet." | 400 |
| "A file can hold at most 20 tabs." | 400 |

### `PATCH /api/tabs/:id`

Changes the name of a tab. The input is `title`, 1 to 80 characters. The answer is the file.

### `DELETE /api/tabs/:id`

Deletes a tab. The answer is the file.

| Error | Status |
| --- | --- |
| "That tab does not exist." | 404 |
| "A file needs at least one tab. Delete the file instead." | 400 |

## Open and download

### `POST /api/import`

Opens a file from your computer as a new TellOffice file. This route does not take JSON.

- Put the bytes of the file in the body.
- Put the file name in the header `x-file-name`. Encode the name as in a URL.

The answer has the status 201 and the new file.

```sh
curl -X POST --data-binary @report.docx -H "x-file-name: report.docx" http://127.0.0.1:4300/api/import
```

| Error | Status |
| --- | --- |
| "TellOffice cannot open .ext files yet." | 400 |
| "That file is empty." | 400 |
| "That file is larger than 30 MB." | 400 |
| "That file could not be opened: ..." | 400 |

For the file types, see [File formats](file-formats.md).

### `GET /api/tabs/:id/export/:ext`

Downloads a tab as a file. The answer is the bytes of the file, with a `content-disposition` header that gives the file name.

| Format of the tab | Value of `:ext` |
| --- | --- |
| `doc` | `docx` |
| `sheet` | `xlsx` |

```sh
curl -OJ http://127.0.0.1:4300/api/tabs/<tab id>/export/docx
```

The error is 404 with "That download is not available."

The browser app makes the other downloads itself (Markdown, HTML, text and CSV). They have no route.

## Pictures

### `POST /api/assets`

Stores one picture. This route does not take JSON.

- Put the bytes of the picture in the body.
- Put the picture type in the header `content-type`: `image/png`, `image/jpeg`, `image/gif`, `image/webp` or `image/svg+xml`.

The answer has the status 201 and the body `{ "url": "/api/assets/<name>" }`.

| Error | Status |
| --- | --- |
| "Only PNG, JPEG, GIF, WebP and SVG pictures can be added." | 400 |
| "That picture is empty." | 400 |
| "That picture is larger than 10 MB." | 400 |

### `GET /api/assets/:name`

Gives one picture. The answer is the bytes of the picture. The error is 404 with "That picture does not exist."

## Agent runs

### `GET /api/tabs/:id/runs`

Gives the latest 100 runs of a tab.

### `POST /api/tabs/:id/runs`

Starts a run. The answer has the status 202 and the run with the status `running`. The run then works on the server.

| Input | Type | Meaning |
| --- | --- | --- |
| `instruction` | Text, 1 to 20,000 characters | What the agent must do. |
| `providerId` | Text, optional | The model to use. Without it, the agent uses the default model. |
| `scope` | Object, optional | The selected part. It has `label` (200 characters at most), `blockIds` (500 ids at most) and `text` (4,000 characters at most). |
| `where` | Text, 300 characters at most, optional | A description of the place of the cursor. |
| `thread` | Text, 40 characters at most, optional | The id of a comment thread. The agent then answers in that thread. |

| Error | Status |
| --- | --- |
| "That tab does not exist." | 404 |
| "No model is connected yet. Add one on the Models screen first." The body also has `"code": "no-model"`. | 409 |

```sh
curl -X POST -H "content-type: application/json" \
  -d '{"instruction":"Add a short summary at the top."}' \
  http://127.0.0.1:4300/api/tabs/<tab id>/runs
```

To see the result, ask for the list of runs again until the `status` of the run is not `running`.

### `POST /api/runs/:id/stop`

Stops a run that works. The answer is `{ "ok": true }`.

### `POST /api/runs/:id/keep`

Keeps the changes of a run. The answer is the run, with the decision `kept`.

### `POST /api/runs/:id/undo`

Removes the changes of a run and keeps later changes. The answer is the run, with the decision `undone`.

Undo is possible only while `canUndo` is `true`. After the server starts again, `canUndo` is `false` for each earlier run.

### `POST /api/runs/:id/restore`

Puts the tab back to the copy from before the run. This also removes each change from after the run started. The server first saves a copy of the current tab.

The 3 routes `keep`, `undo` and `restore` have the same errors:

| Error | Status |
| --- | --- |
| "That run does not exist." | 404 |
| A sentence that gives the cause, for example "There is no saved version from before this run." | 409 |

## Models

### `GET /api/providers`

Gives the list of connected models.

### `POST /api/providers`

Connects a model with a key or with no key. The answer has the status 201 and the provider.

| Input | Type | Meaning |
| --- | --- | --- |
| `kind` | `anthropic`, `openai`, `openai-compatible` or `mock` | The provider type. |
| `label` | Text, 1 to 80 characters | The name to show. |
| `model` | Text, 1 to 200 characters | The name of the model. |
| `baseUrl` | Text, 500 characters at most, optional | The address of the provider. Necessary for `openai-compatible`. |
| `apiKey` | Text, 500 characters at most, optional | The key. |
| `effort` | `default`, `low` or `none`, optional | How much the model thinks before it writes. |

The kind `mock` is the demo model. Without the setting `TELLOFFICE_DEMO_MODEL=1`, the answer is 400 with "The demo model is not enabled on this server."

You cannot make a provider of the kind `chatgpt` or `copilot` with this route. Use the sign-in routes below.

### `PATCH /api/providers/:id`

Changes a connected model. Each input is optional: `label`, `model`, `baseUrl`, `apiKey`, `effort`, and `isDefault` with the value `true`. The answer is the provider.

The error is 404 with "That provider does not exist."

### `DELETE /api/providers/:id`

Removes a connected model. The answer is `{ "ok": true, "revoked": true }`.

For a ChatGPT sign-in, the server also tells OpenAI to end the sign-in. `revoked` is `false` when OpenAI did not confirm that. It is also `false` when the server cannot read the saved sign-in, for example after `secret.key` was lost. The model is removed in each case.

### `POST /api/providers/:id/test`

Sends one short message to the model. The answer always has the status 200, unless the provider does not exist.

| Result | Body |
| --- | --- |
| The model answered | `{ "ok": true, "reply": "...", "ms": 840 }` |
| The model did not answer | `{ "ok": false, "error": "..." }` |

### `POST /api/providers/models`

Gives the model names that a provider has. The answer is `{ "models": ["...", "..."] }`.

Give `providerId` for a connected model. Or give `kind`, with `baseUrl` and `apiKey` if the provider needs them.

| Error | Status |
| --- | --- |
| "Choose a provider first." | 400 |
| "Sign in with ChatGPT first." | 400 |
| An error text from the provider | 502 |

## Sign-in routes

The **Models** screen uses these routes. They are part of a procedure in the browser, so they are not useful from a script. For what the person sees, see [Sign in with OpenRouter](../models/sign-in-with-openrouter.md), [Sign in with ChatGPT](../models/sign-in-with-chatgpt.md) and [GitHub Copilot](../models/github-copilot.md).

An error of a sign-in route has the status 400 and a sentence in `error`. One sign-in must be complete in 10 minutes. It can be used only one time.

| Route | Input | Answer |
| --- | --- | --- |
| `POST /api/connect/openrouter/start` | `origin`: the address of TellOffice in the browser | `url`: the sign-in page. `paste`: `true` when the person must paste a code. `state`: a code for the next step. |
| `POST /api/connect/openrouter/finish` | `code` and `state` | The new provider. |
| `GET /auth/openrouter` | The query that OpenRouter adds | A redirect to `/models`. |
| `POST /api/connect/chatgpt/start` | `origin`, and optionally `providerId` to sign in again | `url`: the sign-in page. `redirect`: the return address. `paste`: `true` when the person must paste the return address. |
| `POST /api/connect/chatgpt/finish` | `url`: the pasted return address | The provider. |
| `GET /auth/callback` | The query that ChatGPT adds | A redirect to `/models`. |
| `GET /api/connect/copilot` | None | The state of GitHub Copilot on the server, and `install`: the command that installs the add-on. |
| `POST /api/connect/copilot` | None | The provider. The error is 400 with the cause. |

The 2 `/auth` routes send the browser to `/models?connected=<provider id>`. After an error, they send it to `/models?connect_error=<sentence>`.

## The live connection

The content of a tab does not go through the HTTP API. The browser app and the server keep each tab in step through a WebSocket on the path `/sync`, on the same port. The connection uses the Hocuspocus protocol for Yjs documents. The name of the document is the id of the tab.

The server also sends each change of a run through this connection, so that the browser app can show the progress.

This page does not describe that protocol. For how it works, see [Architecture](../contribute/architecture.md).

## Other paths

The server gives the files of the browser app for each other `GET` path. A path that is not a file of the app gets the page `index.html`, so that addresses such as `/models` work.
