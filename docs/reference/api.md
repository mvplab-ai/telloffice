---
title: HTTP API
description: Every HTTP route of the TellOffice server, with its input, its answer and its errors.
section: Reference
order: 8
---

The browser app uses an HTTP API on the same port as the app. This page lists each route. You can use the routes from your own programs. To start, with complete examples, see [Use TellOffice from a program](../use/use-the-api.md).

> **Note:** These parts are new in version 0.2.0: [the content of a tab](#the-content-of-a-tab), `POST /api/convert`, `POST /api/fill`, access keys, `GET /api/runs/:id/events`, idempotency keys, pages, `TELLOFFICE_ALLOWED_ORIGINS`, and the Markdown, text and CSV downloads. A server with version 0.1.0 does not have them. To see the version of a server, send `GET /api/health`.

> **Caution:** The API has no version promise. The routes can change in each release, and the project does not keep old routes. Read the list of changes before you update.

> **Warning:** Without the setting `TELLOFFICE_PASSWORD`, each program that can connect to the port can use each route. See [Security](../self-host/security.md).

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
| 401 | The server has a password, and the request did not give it. Or the access key is not valid. |
| 403 | The request comes from a different website. Or the access key does not permit the request. |
| 404 | The thing does not exist. |
| 409 | The action is not possible now. |
| 422 | The idempotency key was used for a different request. |
| 500 | The server had an error. |
| 502 | The model provider gave an error. |

### Requests from other websites

If a request has an `Origin` header, the host in that header must be the same as the `Host` header. If it is not, the answer is 403 with the error "Requests from other sites are not allowed." A request without an `Origin` header is not checked.

The setting `TELLOFFICE_ALLOWED_ORIGINS` lists the websites that are an exception. A request from a page of a listed website gets an answer with the header `Access-Control-Allow-Origin`, and the browser lets the page read it. See [Settings](settings.md#telloffice_allowed_origins).

### The password of the server

If the server has the setting `TELLOFFICE_PASSWORD`, each request except `GET /api/health` must give the password in an `Authorization` header of the type Basic. The user name can be any text. Without the password, the answer is 401 with the header `WWW-Authenticate`.

```sh
curl -u "any:the password" http://127.0.0.1:4300/api/files
```

### Access keys

A program can give an access key in place of the password. Put the key in an `Authorization` header of the type Bearer:

```sh
curl -H "authorization: Bearer tello_..." http://127.0.0.1:4300/api/files
```

An access key has limits. See [The routes for access keys](#the-routes-for-access-keys) for the routes that make and cancel a key.

| Limit of the key | What the server refuses |
| --- | --- |
| Each key | The routes for access keys, for sign-ins, and each change to a model. Only `GET /api/providers` is permitted. |
| The access `read` | Each route that changes something. `POST /api/tabs/:id/calculate` and `POST /api/convert` change nothing, and they are permitted. |
| A list of files | Each file, tab and run that is not in a file of the list. The key cannot make a file. `GET /api/files` gives only the files of the list. |

A refused request gets the status 403 and a sentence that gives the cause. A key that is not valid, or that is past its end date, gets the status 401.

An access key works only for paths under `/api/`. It does not open the browser app or the live connection.

### Send a request again safely

A program can lose the answer to a request, for example when the network fails. To make a repeat safe, add the header `idempotency-key` with a text of your choice, 200 characters at most. Use a new text for each new request.

- The server does the first request and keeps its answer for 24 hours.
- The same request with the same key gets the first answer again, with the header `idempotent-replay: true`. The server does not do the work again.
- A different request with the same key gets the status 422.

The header applies to each route that is not a `GET`. The server keeps only an answer that is JSON. It does not keep the answer of `POST /api/keys`, because that answer contains a secret.

### Lists in pages

These routes give a list: `GET /api/files`, `GET /api/templates`, `GET /api/tabs/:id/runs` and `GET /api/keys`. Without more input, each one gives its full list. `GET /api/tabs/:id/runs` gives the latest 100 runs.

To get pages, add these to the address:

| Input | Meaning |
| --- | --- |
| `limit` | The number of items in a page, 1 to 500. The default is 100 when you give only `cursor`. |
| `cursor` | The value of the header `x-next-cursor` of the page before. |

The body of the answer is the list of the page. If more items follow, the answer has the header `x-next-cursor`. If an item was deleted and the cursor is not in the list now, the answer is 400.

### Example

```sh
curl http://127.0.0.1:4300/api/health
```

```text
{"ok":true,"name":"TellOffice","version":"0.2.0","build":"3f9a1c0b7d2e"}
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
| `password` | `true` when the server has the setting `TELLOFFICE_PASSWORD`. |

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
| `model` | The name of the model. A change that a program made through the API has the name `API`. A change that an agent made through MCP has the name `MCP`. |
| `status` | `running`, `done`, `failed` or `stopped`. |
| `decision` | `pending`, `kept` or `undone`. |
| `activity` | A short text about the current work, or `null`. |
| `summary` | The answer of the agent when the run is complete, or `null`. |
| `error` | The error text of a failed run, or `null`. |
| `changed` | The ids of the parts that the run changed. |
| `canUndo` | `true` when the run can be undone on its own. |
| `createdAt`, `finishedAt` | Times. `finishedAt` is `null` while the run works. |

### Access key

| Field | Meaning |
| --- | --- |
| `id` | The id of the key. |
| `name` | The name that you gave. |
| `access` | `read` or `write`. |
| `files` | The ids of the files that the key can open, or `null` for all files. |
| `hint` | The last 4 characters of the key, so that you can tell keys apart. |
| `createdAt` | The time when the key was made. |
| `expiresAt` | The end date, or `null` when the key has no end date. |
| `lastUsedAt` | The time of the last request with the key, or `null`. The server updates it one time each minute at most. |
| `client` | `null` for a key that you made. For a sign-in of an assistant: the web address that identifies the assistant. Such a key has no `hint`. |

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

Gives the list of all files, newest change first. See [Lists in pages](#lists-in-pages).

### `POST /api/files`

Makes a file with one tab. The answer has the status 201 and the file.

| Input | Type | Meaning |
| --- | --- | --- |
| `name` | Text, 200 characters at most, optional | The name of the file. |
| `format` | `doc`, `sheet` or `slides`, optional | The format of the first tab. The default is `doc`. |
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

### `POST /api/tabs/:id/deck-from-doc`

Builds slides from a doc tab of the same file. The answer has the status 201 and the body `{ "file": ..., "tab": ..., "message": ... }`. The doc is not changed.

| Input | Type | Meaning |
| --- | --- | --- |
| `from_tab` | Text, optional | The id of the doc tab. Leave out to use this tab when it is a doc, or the only doc tab of the file. |
| `into_tab` | Text, optional | The id of a slides tab of this file. Leave out to make a new slides tab. |

The first Title or Heading 1, or else the tab name, is the title slide. Each later Heading 1 starts a slide, or each Heading 2 when there is no Heading 1. Paragraphs and list items become bullets. Nested items stay nested. A picture or a table becomes its own slide. A long section continues on the next slide.

| Error | Status |
| --- | --- |
| "That tab does not exist." | 404 |
| "This doc is empty. There is nothing to put on slides." | 400 |
| "A deck can only be made from a doc tab of this file." | 400 |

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
| `doc` | `docx`, `md` (Markdown) or `txt` (text) |
| `sheet` | `xlsx` or `csv` |
| `slides` | `pptx` |

```sh
curl -OJ http://127.0.0.1:4300/api/tabs/<tab id>/export/docx
```

The error is 404 with "That download is not available."

A CSV file holds one sheet. It holds the first sheet, or the sheet that you name: add `?sheet=` with the name or the id of the sheet. A sheet that does not exist gets the status 404.

In a Markdown file, a picture that TellOffice stores has an address that starts with `/api/assets/`. Add the address of your server in front of it.

The browser app makes the web page (HTML) download itself. That download has no route.

### `POST /api/convert`

Changes a file to a different type. The server saves nothing: no file, no tab and no picture. This route does not take JSON.

- Put the bytes of the file in the body.
- Put the file name in the header `x-file-name`. The end of the name tells the server the type.
- Put the type that you want in the address, as `?to=`.

The answer is the bytes of the new file, with a `content-disposition` header.

| File that you send | Value of `to` |
| --- | --- |
| `docx`, `md` or `txt` | `docx`, `md` or `txt` |
| `xlsx` or `csv` | `xlsx` or `csv` |

```sh
curl -X POST --data-binary @prices.csv -H "x-file-name: prices.csv" \
  -o prices.xlsx "http://127.0.0.1:4300/api/convert?to=xlsx"
```

For a CSV file from a workbook with more than one sheet, add `&sheet=` with the name of the sheet.

| Error | Status |
| --- | --- |
| "TellOffice cannot open .ext files yet. Give the name of the file in the header x-file-name." | 400 |
| "A .csv file can become: xlsx, csv. Give one of them as ?to=." | 400 |
| "That file is empty." | 400 |
| "That file is larger than 30 MB." | 400 |
| "That file could not be opened: ..." | 400 |

For what each file type keeps, see [File formats](file-formats.md).

### `POST /api/fill`

Fills a template with data. A template is a file that contains fields. A field is a name in two pairs of braces, for example `{{customer.name}}`.

| Input | Type | Meaning |
| --- | --- | --- |
| `template` | Text | The id of a file on this server, or the id of a template from `GET /api/templates`. |
| `data` | An object, or a list of 1 to 500 objects | The values. A list makes one file for each object. |
| `name` | Text, 200 characters at most, optional | The name of each new file. It can contain fields. The default is the name of the template, with a number when `data` is a list. |
| `download` | A file type such as `docx`, optional | Gives the filled file as a download, and saves nothing. `data` must then be one object. |

Without `download`, the answer has the status 201 and this body:

| Field | Meaning |
| --- | --- |
| `files` | The new files, in the order of `data`. Each one has all the tabs of the template. |
| `missing` | The names of the fields that the data did not have. Such a field stays in the file as it is. |

With `download`, the answer is the bytes of the file. The header `x-missing-fields` has the names of the fields that the data did not have, with commas between them. For a file with more than one tab, the download is the first tab that can become that type.

These rules apply to a field:

- A name can have parts with points between them. `customer.name` reads the field `name` of the object `customer`. `lines.0.price` reads the first item of the list `lines`.
- In a doc, the value gets the text format of the field that it replaces.
- In a sheet, a cell that contains one field and no other text gets the value with its type. Thus a number stays a number.
- Text from the data is never a formula. A value that starts with `=` shows as text.
- Inside a formula, a field accepts only a number, `true` or `false`.

```sh
curl -X POST -H "content-type: application/json" \
  -d '{"template":"<file id>","name":"Invoice {{number}}","data":[{"number":"A-101","total":1200}]}' \
  http://127.0.0.1:4300/api/fill
```

| Error | Status |
| --- | --- |
| "That template does not exist. Give the id of a file, or the id of a template from GET /api/templates." | 404 |
| "A download holds one file. Give one object as \"data\", or leave out \"download\" to make a file for each item." | 400 |
| "That template cannot be downloaded as .ext." | 400 |

## The content of a tab

These routes read and write the content of a tab. A write uses the same tools as the agent, on the live document:

- A browser that has the tab open shows the change immediately.
- The server saves the change before it answers.
- Each write is one run with the model name `API`, and one undo step. To undo it, send `POST /api/runs/:id/undo` with the id of the run.
- A tab keeps the latest 20 writes ready for undo. The server keeps an older write automatically.
- A write does not make a saved copy of the tab. Thus `POST /api/runs/:id/restore` is not possible for it.

The answer to a write has this body:

| Field | Meaning |
| --- | --- |
| `run` | The run that records the write. |
| `changed` | The ids of the parts that changed. For a sheet, an id is the id of the sheet and a range, for example `s_k2m9qa!A1:B4`. |
| `message` | A sentence from the tool that tells what it did. |

If a write is not possible, the answer is 400 and the error is the sentence from the tool. The document does not change.

Each write accepts the optional input `title`, 200 characters at most. It is the text that the **Activity** list shows for the write.

### `GET /api/tabs/:id/sheets`

Gives the sheets of a sheet tab, in order. Each item has `id`, `name`, `rows` and `cols`. `rows` and `cols` tell how far the filled cells go.

### `GET /api/tabs/:id/cells`

Reads cells of a sheet tab.

| Input in the address | Meaning |
| --- | --- |
| `range` | For example `A1:D20`, `A:C` or `2:5`. A range can name its sheet, as in `Budget!A1:C5`. The default is all the filled cells. |
| `sheet` | The name or the id of a sheet. The default is the first sheet. |
| `as` | `values` (the default), `formulas` or `text`. |

| Value of `as` | What each cell is |
| --- | --- |
| `values` | The value that the cell works out to: a number, a text, `true`, `false` or `null`. A date is a number of days from 30 December 1899. A formula error is its code, for example `"#DIV/0!"`. |
| `formulas` | The formula of the cell, for example `"=SUM(B2:B9)"`. For a cell without a formula, the stored value. |
| `text` | The text that the cell shows, with its number format, for example `"$1,200.00"`. |

The answer has `sheet` (with `id` and `name`), `range` (the range that the answer holds) and `rows`. An open range stops at the last filled row and column.

```sh
curl "http://127.0.0.1:4300/api/tabs/<tab id>/cells?range=A1:B4"
```

```text
{"sheet":{"id":"s_k2m9qa","name":"Sheet 1"},"range":"A1:B4","rows":[["Item","Price"],["Tea",4.5],["Cake",3],["Total",7.5]]}
```

| Error | Status |
| --- | --- |
| "That tab is a doc, and this route is for a sheet." | 400 |
| "\"x\" is not a range. Write it like A1, B2:D10, A:C for whole columns, or 2:5 for whole rows." | 400 |
| "That range has N cells. One request reads 200000 at most." | 400 |
| "There is no sheet called \"x\". The sheets are: ..." | 404 |

### `PUT /api/tabs/:id/cells`

Writes a block of cells.

| Input | Type | Meaning |
| --- | --- | --- |
| `start` | Text | The top-left cell of the block, for example `B2` or `Budget!B2`. |
| `rows` | A list of rows. Each row is a list of values. | The server writes each value as if a person typed it. A text that starts with `=` is a formula. `"25%"` is a percentage, and `"2026-03-01"` is a date. `null` leaves a cell as it is. `""` empties a cell. |
| `sheet` | Text, optional | The name or the id of a sheet. The default is the first sheet. |

The server keeps the format of each cell. One request writes 20,000 cells at most.

```sh
curl -X PUT -H "content-type: application/json" \
  -d '{"start":"A1","rows":[["Item","Price"],["Tea",4.5],["Total","=SUM(B2:B2)"]]}' \
  http://127.0.0.1:4300/api/tabs/<tab id>/cells
```

### `POST /api/tabs/:id/rows`

Adds rows below a table.

| Input | Type | Meaning |
| --- | --- | --- |
| `rows` | A list of rows, as for `PUT /api/tabs/:id/cells` | The new rows. |
| `table` | Text, optional | One cell of the table, for example `A1` or `Orders!A1`. The default is `A1`. |
| `sheet` | Text, optional | The name or the id of a sheet. |

A table is the block of filled cells around the cell that you give. The new rows start in the first column of the table, in the row below its last row. If the cell and the cells around it are empty, the rows start at that cell.

The answer has one more field, `start`: the cell where the first new row starts.

### `DELETE /api/tabs/:id/cells`

Empties cells. Give `range` in the address. `sheet` is optional.

The optional input `what` in the address is `contents` (the default), `formats` or `all`.

### `POST /api/tabs/:id/calculate`

Works out the cells of a sheet for inputs that you give. The server works on a copy. The saved sheet does not change, and the route makes no run.

| Input | Type | Meaning |
| --- | --- | --- |
| `set` | An object, optional | The inputs. Each name is one cell, for example `B2` or `Prices!B2`. Each value is written as if a person typed it. |
| `get` | A list of 1 to 500 cells or ranges | The results that you want. |
| `sheet` | Text, optional | The sheet for a cell that does not name one. |

The answer has `results`, an object with one field for each item of `get`. The value for one cell is one value. The value for a range is a list of rows.

```sh
curl -X POST -H "content-type: application/json" \
  -d '{"set":{"B1":40,"B2":"15%"},"get":["B5","D2:D4"]}' \
  http://127.0.0.1:4300/api/tabs/<tab id>/calculate
```

```text
{"results":{"B5":4080,"D2:D4":[[10],[20],[30]]}}
```

### `GET /api/tabs/:id/slides`

Reads a slides tab.

| Field | Meaning |
| --- | --- |
| `theme` | The id of the theme of the deck. |
| `width`, `height` | The size of the page: 960 and 540. |
| `slides` | The slides, in order. |

Each slide has these fields:

| Field | Meaning |
| --- | --- |
| `number` | The position in the deck. The first slide has the number 1. |
| `id` | The id of the slide. |
| `layout` | The id of the layout. |
| `background` | A colour of the theme, a colour as `#RRGGBB`, or `null` for the background of the theme. |
| `notes` | The speaker notes. |
| `transition` | How the slide enters in present mode: `none`, `fade` or `slide`. A missing stored value is `fade`. |
| `steps` | The ids of the parts that appear one at a time in present mode, in order. An empty list shows every part at once. |
| `parts` | The parts of the slide, from the back to the front. Each part has `id`, `kind` (`text`, `shape`, `image` or `table`), `x`, `y`, `w`, `h`, and `role` when the part has a job in the layout. A text has `text`. A picture has `url` and `alt`. A table has `rows`. |

To change a deck, send the edit tools of slides to `POST /api/tabs/:id/changes`. `GET /api/tools?format=slides` gives the tools. See [Slides agent tools](slides-agent-tools.md).

```sh
curl -X POST -H "content-type: application/json" -d '{"title":"A first deck","changes":[
  {"tool":"set_theme","input":{"theme":"studio"}},
  {"tool":"add_slide","input":{"layout":"title","title":"Project kickoff","subtitle":"March 2027"}},
  {"tool":"add_slide","input":{"layout":"content","title":"Goals","body":"- Ship the first version\n- Learn from 10 customers"}}
]}' http://127.0.0.1:4300/api/tabs/<tab id>/changes
```

### `GET /api/tabs/:id/parts`

Gives the parts of a doc tab, in order. The answer has `parts`, a list. Each part has these fields:

| Field | Meaning |
| --- | --- |
| `id` | The id of the part. It stays the same when the part changes. |
| `type` | `paragraph`, `heading`, `bullet_list`, `numbered_list`, `checklist`, `quote`, `code`, `divider`, `page_break`, `table` or `image`. |
| `text` | The text of the part, with light Markdown for bold, italic and links. |
| `level` | For a heading: 1, 2 or 3. |
| `items` | For a list: the items. An item that starts with 2 spaces is one level below the item before it. A checklist item starts with `[ ]` or `[x]`. |
| `rows`, `header` | For a table: the rows of cell text, and `true` when row 1 is a header row. |
| `url`, `alt`, `caption`, `width`, `align` | For a picture. |

### `GET /api/tabs/:id/parts/:part`

Gives one part. The error is 404 with "That part does not exist."

### `POST /api/tabs/:id/parts`

Adds parts to a doc.

| Input | Type | Meaning |
| --- | --- | --- |
| `parts` | A list of 1 to 2,000 parts | The parts to add. Each part has `type` and the fields of that type. See [Doc agent tools](doc-agent-tools.md) for each field. |
| `markdown` | Text | Markdown text. The server reads it into parts. Give `parts` or `markdown`. |
| `after` | Text, optional | The id of the part that the new parts follow, or `start`, or `end`. The default is `end`. |

In the answer, `changed` has the ids of the new parts, in order.

```sh
curl -X POST -H "content-type: application/json" \
  -d '{"markdown":"## Costs\n\n| Item | Cost |\n| --- | --- |\n| Design | 1200 |"}' \
  http://127.0.0.1:4300/api/tabs/<tab id>/parts
```

### `PUT /api/tabs/:id/parts/:part`

Replaces one part. The part keeps its id, its place, and its font, size, colour and alignment.

The input is `part` (one part) or `markdown`. If the Markdown text makes more than one part, the first one replaces the part and the others follow it.

### `DELETE /api/tabs/:id/parts/:part`

Removes one part. The error is 404 with "That part does not exist."

### `GET /api/tools`

Gives the tools of a format. These are the tools that the agent uses. Give `format` in the address: `doc` (the default), `sheet` or `slides`.

Each item has `name`, `description` and `input`. `input` is a JSON Schema that describes the input of the tool. See also [Doc agent tools](doc-agent-tools.md), [Sheet agent tools](sheet-agent-tools.md) and [Slides agent tools](slides-agent-tools.md).

### `POST /api/tabs/:id/changes`

Makes many changes to one tab as one step. The server does all the changes, or none of them. All the changes are one run and one undo step.

| Input | Type | Meaning |
| --- | --- | --- |
| `changes` | A list of 1 to 200 changes | Each change has `tool`, the name of a tool, and `input`, the input of that tool. |
| `title` | Text, optional | The text that the **Activity** list shows. |

The server first tries the changes on a copy. If a change fails, the answer is 400. The body has the error and `at`, the position of that change in the list, from 0. The document does not change, and an open browser shows nothing.

The answer to a good request has `run`, `changed` and `results`. `results` has one item for each change, with `message` and `changed`.

```sh
curl -X POST -H "content-type: application/json" -d '{"title":"Budget from a script","changes":[
  {"tool":"set_cells","input":{"start":"A1","rows":[["Item","Cost"],["Design",1200],["Build",3400]]}},
  {"tool":"format_cells","input":{"range":"A1:B1","bold":true}},
  {"tool":"set_cells","input":{"start":"A4","rows":[["Total","=SUM(B2:B3)"]]}}
]}' http://127.0.0.1:4300/api/tabs/<tab id>/changes
```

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

Gives the latest 100 runs of a tab, newest first. With `limit` or `cursor`, it gives all the runs in pages. See [Lists in pages](#lists-in-pages).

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

To see the result, follow the run with `GET /api/runs/:id/events`, or ask for the run with `GET /api/runs/:id` until its `status` is not `running`.

### `GET /api/runs/:id`

Gives one run. The error is 404 with "That run does not exist."

### `GET /api/runs/:id/events`

Gives a run as a stream of events, while the run works. The answer has the type `text/event-stream`.

| Event | Data |
| --- | --- |
| `run` | The run, as JSON. The server sends it at the start and each time the run changes. `activity` tells what the agent does. `changed` has the ids of the parts that changed until now. |
| `end` | `{ "id": "...", "status": "..." }`. The run does not work now. The server then closes the stream. |

While a run is quiet, the server sends a comment line every 10 seconds to keep the connection open. For a run that ended before the request, the stream has one `run` event and the `end` event.

```sh
curl -N http://127.0.0.1:4300/api/runs/<run id>/events
```

```text
event: run
data: {"id":"r_v5v781i01s","status":"running","activity":"Writing", ...}

event: end
data: {"id":"r_v5v781i01s","status":"done"}
```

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

## The routes for access keys

An access key lets a program use the API. See [Access keys](#access-keys) in the general rules for the limits of a key. A request with an access key cannot use these 3 routes.

### `GET /api/keys`

Gives the list of access keys, newest first. The list does not contain the keys themselves.

### `POST /api/keys`

Makes an access key. The answer has the status 201 and the access key, with one more field: `key`, the secret text. The server shows the secret text only in this answer. It keeps a digest of it.

| Input | Type | Meaning |
| --- | --- | --- |
| `name` | Text, 1 to 80 characters | A name for the key. |
| `access` | `read` or `write`, optional | The default is `read`. |
| `files` | A list of 1 to 500 file ids, optional | The files that the key can open. Without it, the key can open all files. |
| `days` | A number, optional | The key ends after this number of days. |
| `expiresAt` | A time, optional | The end date as a time. Give `days` or `expiresAt`, or neither for a key with no end date. |

```sh
curl -X POST -H "content-type: application/json" \
  -d '{"name":"Report script","access":"write","days":90}' \
  http://127.0.0.1:4300/api/keys
```

| Error | Status |
| --- | --- |
| "There is no file with the id f_..." | 404 |
| "The end date of a key must be in the future." | 400 |

### `DELETE /api/keys/:id`

Cancels an access key. A request with that key then gets the status 401. The answer is `{ "ok": true }`. The error is 404 with "That key does not exist."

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

The browser app does not use the HTTP API for the content of a tab. The browser app and the server keep each tab in step through a WebSocket on the path `/sync`, on the same port. A program uses the routes in [The content of a tab](#the-content-of-a-tab). The connection uses the Hocuspocus protocol for Yjs documents. The name of the document is the id of the tab.

The server also sends each change of a run through this connection, so that the browser app can show the progress.

This page does not describe that protocol. For how it works, see [Architecture](../contribute/architecture.md).

## The MCP server

The path `/mcp` is an MCP server, for an agent that connects with the Model Context Protocol. It accepts `POST` requests with the Streamable HTTP transport. It gives one JSON answer for each request and keeps no session. A `GET` request gets the status 405.

Each MCP tool is a request to a route on this page, with the `Authorization` header of the agent. Thus the password, the access keys and the limits of a key apply to the tools in the same way. The rule for requests from other websites applies also.

For the setup and the list of tools, see [Connect an agent (MCP)](../use/connect-an-agent.md).

## Sign-in for assistants

A server with a password has these paths for an assistant that signs in with OAuth 2.1, as the MCP authorization specification describes. A server with no password answers each of them with the status 404. For the steps that a person does, see [Connect an agent (MCP)](../use/connect-an-agent.md#sign-in-for-an-assistant).

| Path | What it does |
| --- | --- |
| `GET /.well-known/oauth-protected-resource/mcp` | Tells an assistant that the MCP server is `/mcp`, and that this server does its own sign-in. The same document is at `/.well-known/oauth-protected-resource`. |
| `GET /.well-known/oauth-authorization-server` | Tells an assistant the paths and the methods below. |
| `GET /oauth/authorize` | Shows the page where a person gives the password and selects the access. |
| `POST /oauth/authorize` | Takes the answer of the person, and sends the browser back to the assistant with a code. |
| `POST /oauth/token` | Gives tokens for a code, and new tokens for a refresh token. |
| `POST /oauth/revoke` | Ends the sign-in that a token belongs to. |

These rules apply:

- A request to `/mcp` with no key, or with a token that is not valid, gets the status 401. The header `WWW-Authenticate` gives the address of the first document.
- An assistant identifies itself with a Client ID Metadata Document: its `client_id` is an HTTPS address, and TellOffice reads the document at that address. TellOffice does not have Dynamic Client Registration.
- A program on the computer of the person can go back to `http://localhost` or `http://127.0.0.1` on each port, when its document lists that address.
- PKCE with the method `S256` is necessary. The only response type is `code`.
- The scopes are `files:read` and `files:write`. An assistant that asks only for `files:read` gets only that.
- An access token is good for 1 hour. Each use of a refresh token gives a new refresh token, and the old one stops.
- A request that is not correct gets a page with the cause. Before the person answers, the server does not send the browser to a different website.
- The answer to the assistant has the parameter `iss` with the address of the server.
- A sign-in that gets no new token for 90 days ends.
- The addresses in the 2 documents use the `Host` header of the request and, behind a proxy, the header `X-Forwarded-Proto`.

An access token works as an [access key](#access-keys): in the `Authorization` header, for `/mcp` and for the routes under `/api/`.

## Other paths

The server gives the files of the browser app for each other `GET` path. A path that is not a file of the app gets the page `index.html`, so that addresses such as `/models` work.
