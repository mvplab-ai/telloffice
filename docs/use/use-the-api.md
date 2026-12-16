---
title: Use TellOffice from a program
description: Start with the HTTP API of TellOffice, with five complete examples in curl, TypeScript and Python that make, read, calculate, fill and instruct.
section: Use TellOffice
order: 9
---

A program can do the same work in TellOffice as a person. It makes a file, reads and writes the content, and gives an instruction to the agent. This page shows how to start. For each route, see the [HTTP API](../reference/api.md) reference. To connect an agent that uses MCP, for example a coding agent, see [Connect an agent (MCP)](connect-an-agent.md).

> **Note:** The routes for content, templates, convert, access keys and events are new in version 0.2.0. A server with version 0.1.0 does not have them. To see the version of a server, send `GET /api/health`.

> **Caution:** The API has no version promise yet. A route can change in a later release. Read the list of changes before you update the server.

## Before you start

1. Start TellOffice. See [Install](../get-started/install.md).
2. Find the address of the server. On your own computer it is `http://127.0.0.1:4300`.
3. If the server has a password, make an access key. See [Give a program an access key](#give-a-program-an-access-key).

The examples read the address from the variable `TELLOFFICE_URL`. Without that variable, they use `http://127.0.0.1:4300`.

| Language | What you need | How to run an example |
| --- | --- | --- |
| curl | `curl` and `jq`. The examples use `jq` to read an id from an answer. | `sh example.sh` |
| TypeScript | Node.js 22.18 or later. No package is necessary. | Save the example as `example.mts`. Then run `node example.mts`. |
| Python | Python 3.9 or later. No package is necessary. | `python3 example.py` |

## What a program can do

| Task | Route |
| --- | --- |
| Make, rename and delete files and tabs | `/api/files`, `/api/tabs` |
| Read and write the cells of a sheet | `/api/tabs/:id/cells`, `/api/tabs/:id/rows` |
| Read and write the parts of a doc | `/api/tabs/:id/parts` |
| Read a deck of slides, and build one with the edit tools | `/api/tabs/:id/slides`, `/api/tabs/:id/changes` |
| Make many changes as one step | `/api/tabs/:id/changes` |
| Use a sheet as a calculator | `/api/tabs/:id/calculate` |
| Fill a template with data | `/api/fill` |
| Change a file to a different type | `/api/convert` |
| Download a tab as Word, Excel, PowerPoint, Markdown, text or CSV | `/api/tabs/:id/export/:ext` |
| Give an instruction to the agent and follow the run | `/api/tabs/:id/runs`, `/api/runs/:id/events` |

## How a write works

A write through the API uses the same tools as the agent. Thus these rules apply:

- A browser that has the tab open shows the change immediately.
- Each write is one run in the **Activity** list, with the model name `API`.
- Each write is one undo step. To undo it, send `POST /api/runs/<run id>/undo`, or select **Undo** in the browser.
- The server saves the change before it answers.

A tab keeps the latest 20 writes ready for undo. The server keeps an older write automatically.

## Example 1: make a report and download it as Word

This example makes a doc, writes Markdown into it, and downloads a Word file.

**curl**

```sh
URL=${TELLOFFICE_URL:-http://127.0.0.1:4300}

# 1. Make a doc.
TAB=$(curl -s -X POST "$URL/api/files" -H "content-type: application/json" \
  -d '{"name":"Weekly report","format":"doc"}' | jq -r '.tabs[0].id')

# 2. Write its content as Markdown.
curl -s -X POST "$URL/api/tabs/$TAB/parts" -H "content-type: application/json" \
  -d '{"markdown":"# Weekly report\n\nSales went up **12%**.\n\n| Region | Sales |\n| --- | --- |\n| North | 4200 |\n| South | 3100 |"}' \
  | jq -r '.message'

# 3. Download it as a Word file.
curl -s -o weekly-report.docx "$URL/api/tabs/$TAB/export/docx"
```

**TypeScript**

```ts
import { writeFile } from 'node:fs/promises';

const URL = process.env.TELLOFFICE_URL ?? 'http://127.0.0.1:4300';
const send = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${URL}/api${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json()).error);
  return res;
};

// 1. Make a doc.
const file = await (await send('POST', '/files', { name: 'Weekly report', format: 'doc' })).json();
const tab = file.tabs[0].id;

// 2. Write its content as Markdown.
const markdown = '# Weekly report\n\nSales went up **12%**.\n\n| Region | Sales |\n| --- | --- |\n| North | 4200 |\n| South | 3100 |';
console.log((await (await send('POST', `/tabs/${tab}/parts`, { markdown })).json()).message);

// 3. Download it as a Word file.
const word = await send('GET', `/tabs/${tab}/export/docx`);
await writeFile('weekly-report.docx', Buffer.from(await word.arrayBuffer()));
```

**Python**

```python
import json, os, urllib.request

URL = os.environ.get("TELLOFFICE_URL", "http://127.0.0.1:4300")

def send(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(URL + "/api" + path, data=data, method=method, headers={"content-type": "application/json"})
    return urllib.request.urlopen(req).read()

# 1. Make a doc.
file = json.loads(send("POST", "/files", {"name": "Weekly report", "format": "doc"}))
tab = file["tabs"][0]["id"]

# 2. Write its content as Markdown.
markdown = "# Weekly report\n\nSales went up **12%**.\n\n| Region | Sales |\n| --- | --- |\n| North | 4200 |\n| South | 3100 |"
print(json.loads(send("POST", f"/tabs/{tab}/parts", {"markdown": markdown}))["message"])

# 3. Download it as a Word file.
with open("weekly-report.docx", "wb") as out:
    out.write(send("GET", f"/tabs/{tab}/export/docx"))
```

## Example 2: add rows to a sheet

This example adds rows below a table and then reads a total. The sheet has the headers in row 1 and a formula in cell F1.

The header `idempotency-key` makes the request safe to send again. If the connection fails and the program sends the same request again, the server adds the rows only one time.

**curl**

```sh
URL=${TELLOFFICE_URL:-http://127.0.0.1:4300}
TAB=${TAB:?Set TAB to the id of a sheet tab}

# Add two rows below the table that starts at A1. The key makes a repeat of this request safe.
curl -s -X POST "$URL/api/tabs/$TAB/rows" -H "content-type: application/json" \
  -H "idempotency-key: orders-2026-12-13" \
  -d '{"rows":[["2026-12-13","Tea",3,4.5],["2026-12-13","Cake",1,3]]}' | jq -r '.start'

# Read the total that a formula in the sheet works out.
curl -s "$URL/api/tabs/$TAB/cells?range=F1" | jq '.rows[0][0]'
```

**TypeScript**

```ts
const URL = process.env.TELLOFFICE_URL ?? 'http://127.0.0.1:4300';
const tab = process.env.TAB; // the id of a sheet tab

// Add two rows below the table that starts at A1. The key makes a repeat of this request safe.
const added = await fetch(`${URL}/api/tabs/${tab}/rows`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'idempotency-key': 'orders-2026-12-13' },
  body: JSON.stringify({ rows: [['2026-12-13', 'Tea', 3, 4.5], ['2026-12-13', 'Cake', 1, 3]] }),
});
console.log((await added.json()).start);

// Read the total that a formula in the sheet works out.
const total = await (await fetch(`${URL}/api/tabs/${tab}/cells?range=F1`)).json();
console.log(total.rows[0][0]);
```

**Python**

```python
import json, os, urllib.request

URL = os.environ.get("TELLOFFICE_URL", "http://127.0.0.1:4300")
tab = os.environ["TAB"]  # the id of a sheet tab

# Add two rows below the table that starts at A1. The key makes a repeat of this request safe.
body = {"rows": [["2026-12-13", "Tea", 3, 4.5], ["2026-12-13", "Cake", 1, 3]]}
req = urllib.request.Request(f"{URL}/api/tabs/{tab}/rows", data=json.dumps(body).encode(), method="POST",
                             headers={"content-type": "application/json", "idempotency-key": "orders-2026-12-13"})
print(json.load(urllib.request.urlopen(req))["start"])

# Read the total that a formula in the sheet works out.
total = json.load(urllib.request.urlopen(f"{URL}/api/tabs/{tab}/cells?range=F1"))
print(total["rows"][0][0])
```

A date such as `2026-12-13` becomes a date in the sheet, as if a person typed it. To read cells as they show on the screen, add `&as=text` to the address.

## Example 3: use a sheet as a calculator

A sheet can hold a price model that a person maintains. A program sends the inputs and reads the result. The server works on a copy, and the saved sheet does not change.

In this example the sheet has the hours in B1, the discount in B2, and the formula for the price in B5.

**curl**

```sh
URL=${TELLOFFICE_URL:-http://127.0.0.1:4300}
TAB=${TAB:?Set TAB to the id of a sheet tab}

# Put 40 in B1 and 15% in B2 of a copy, and read B5. The saved sheet does not change.
curl -s -X POST "$URL/api/tabs/$TAB/calculate" -H "content-type: application/json" \
  -d '{"set":{"B1":40,"B2":"15%"},"get":["B5"]}' | jq '.results.B5'
```

**TypeScript**

```ts
const URL = process.env.TELLOFFICE_URL ?? 'http://127.0.0.1:4300';
const tab = process.env.TAB; // the id of a sheet tab

// Put 40 in B1 and 15% in B2 of a copy, and read B5. The saved sheet does not change.
const res = await fetch(`${URL}/api/tabs/${tab}/calculate`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ set: { B1: 40, B2: '15%' }, get: ['B5'] }),
});
console.log((await res.json()).results.B5);
```

**Python**

```python
import json, os, urllib.request

URL = os.environ.get("TELLOFFICE_URL", "http://127.0.0.1:4300")
tab = os.environ["TAB"]  # the id of a sheet tab

# Put 40 in B1 and 15% in B2 of a copy, and read B5. The saved sheet does not change.
body = {"set": {"B1": 40, "B2": "15%"}, "get": ["B5"]}
req = urllib.request.Request(f"{URL}/api/tabs/{tab}/calculate", data=json.dumps(body).encode(), method="POST",
                             headers={"content-type": "application/json"})
print(json.load(urllib.request.urlopen(req))["results"]["B5"])
```

## Example 4: fill a template for each customer

A template is a usual file that contains fields in two pairs of braces, for example `{{customer.name}}`. The server replaces each field with the value from your data.

In this example the template is a doc with this content:

```text
# Invoice {{number}}

To: **{{customer.name}}**

Total: {{total}} USD
```

**curl**

```sh
URL=${TELLOFFICE_URL:-http://127.0.0.1:4300}
FILE=${FILE:?Set FILE to the id of the template file}

# One new file for each customer. The name of each file comes from its data.
curl -s -X POST "$URL/api/fill" -H "content-type: application/json" -d '{
  "template": "'"$FILE"'",
  "name": "Invoice {{number}}",
  "data": [
    {"number": "A-101", "customer": {"name": "Acme"}, "total": 1200},
    {"number": "A-102", "customer": {"name": "Birch"}, "total": 80}
  ]
}' | jq -r '.files[].name'

# One filled file as a Word download. The server saves nothing.
curl -s -o invoice-A-103.docx -X POST "$URL/api/fill" -H "content-type: application/json" \
  -d '{"template":"'"$FILE"'","download":"docx","data":{"number":"A-103","customer":{"name":"Cedar"},"total":450}}'
```

**TypeScript**

```ts
import { writeFile } from 'node:fs/promises';

const URL = process.env.TELLOFFICE_URL ?? 'http://127.0.0.1:4300';
const template = process.env.FILE; // the id of the template file
const fill = (body: unknown) => fetch(`${URL}/api/fill`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// One new file for each customer. The name of each file comes from its data.
const made = await (await fill({
  template,
  name: 'Invoice {{number}}',
  data: [
    { number: 'A-101', customer: { name: 'Acme' }, total: 1200 },
    { number: 'A-102', customer: { name: 'Birch' }, total: 80 },
  ],
})).json();
for (const file of made.files) console.log(file.name);

// One filled file as a Word download. The server saves nothing.
const word = await fill({ template, download: 'docx', data: { number: 'A-103', customer: { name: 'Cedar' }, total: 450 } });
await writeFile('invoice-A-103.docx', Buffer.from(await word.arrayBuffer()));
```

**Python**

```python
import json, os, urllib.request

URL = os.environ.get("TELLOFFICE_URL", "http://127.0.0.1:4300")
template = os.environ["FILE"]  # the id of the template file

def fill(body):
    req = urllib.request.Request(URL + "/api/fill", data=json.dumps(body).encode(), method="POST",
                                 headers={"content-type": "application/json"})
    return urllib.request.urlopen(req).read()

# One new file for each customer. The name of each file comes from its data.
made = json.loads(fill({
    "template": template,
    "name": "Invoice {{number}}",
    "data": [
        {"number": "A-101", "customer": {"name": "Acme"}, "total": 1200},
        {"number": "A-102", "customer": {"name": "Birch"}, "total": 80},
    ],
}))
for file in made["files"]:
    print(file["name"])

# One filled file as a Word download. The server saves nothing.
with open("invoice-A-103.docx", "wb") as out:
    out.write(fill({"template": template, "download": "docx",
                    "data": {"number": "A-103", "customer": {"name": "Cedar"}, "total": 450}}))
```

The answer has a list `missing`. It names each field that your data did not have. Such a field stays in the file as it is.

## Example 5: give an instruction and follow the run

This example starts a run of the agent and reads each step. A model must be connected. See [Connect a model](../get-started/connect-a-model.md).

**curl**

```sh
URL=${TELLOFFICE_URL:-http://127.0.0.1:4300}
TAB=${TAB:?Set TAB to the id of a tab}

# Start a run.
RUN=$(curl -s -X POST "$URL/api/tabs/$TAB/runs" -H "content-type: application/json" \
  -d '{"instruction":"Add a short summary at the top."}' | jq -r '.id')

# Follow it. curl stops when the server closes the stream, after the event "end".
curl -sN "$URL/api/runs/$RUN/events"

# Keep the changes.
curl -s -X POST "$URL/api/runs/$RUN/keep" | jq -r '.summary'
```

**TypeScript**

```ts
const URL = process.env.TELLOFFICE_URL ?? 'http://127.0.0.1:4300';
const tab = process.env.TAB; // the id of a tab

// Start a run.
const started = await fetch(`${URL}/api/tabs/${tab}/runs`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ instruction: 'Add a short summary at the top.' }),
});
const run = await started.json();

// Follow it. The stream ends after the event "end".
const events = await fetch(`${URL}/api/runs/${run.id}/events`);
let text = '';
for await (const chunk of events.body!.pipeThrough(new TextDecoderStream())) {
  text += chunk;
  const blocks = text.split('\n\n');
  text = blocks.pop()!;
  for (const block of blocks) {
    const data = /^data: (.*)$/m.exec(block)?.[1];
    if (block.startsWith('event: run') && data) console.log(JSON.parse(data).activity ?? JSON.parse(data).status);
  }
}

// Keep the changes.
const kept = await (await fetch(`${URL}/api/runs/${run.id}/keep`, { method: 'POST' })).json();
console.log(kept.summary);
```

**Python**

```python
import json, os, urllib.request

URL = os.environ.get("TELLOFFICE_URL", "http://127.0.0.1:4300")
tab = os.environ["TAB"]  # the id of a tab

def post(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(URL + "/api" + path, data=data, method="POST", headers={"content-type": "application/json"})
    return json.load(urllib.request.urlopen(req))

# Start a run.
run = post(f"/tabs/{tab}/runs", {"instruction": "Add a short summary at the top."})

# Follow it. The stream ends after the event "end".
event = None
for line in urllib.request.urlopen(f"{URL}/api/runs/{run['id']}/events"):
    line = line.decode().rstrip("\n")
    if line.startswith("event: "):
        event = line[7:]
    elif line.startswith("data: ") and event == "run":
        state = json.loads(line[6:])
        print(state["activity"] or state["status"])

# Keep the changes.
print(post(f"/runs/{run['id']}/keep")["summary"])
```

The stream sends an event `run` each time the run changes, and then an event `end`. The server closes the stream after `end`.

## Give a program an access key

An access key is a secret text that lets a program use the API. It is not a model key. Each access key has limits:

- A name, so that you know which program uses it.
- The access `read` or `write`. A key with `read` cannot change a file.
- A list of files, or all files.
- An end date, if you give one.

1. Open TellOffice in a browser.
2. Select **Agents**.
3. Under **Make a key for a program**, give the key a name.
4. Select what the key can do, which files it opens, and when it stops.
5. Select **Make key**.
6. Copy the key. TellOffice shows it only one time.

You can also make a key with a request. Send it with the password of the server:

```sh
curl -u "any:the password" -X POST -H "content-type: application/json" \
  -d '{"name":"Report script","access":"write","days":90}' \
  https://office.example.com/api/keys
```

The answer contains the key one time, in the field `key`. The server keeps only a digest of the key, and cannot show the key again. Put the key in the `Authorization` header of each request:

```sh
curl -H "authorization: Bearer tello_..." https://office.example.com/api/files
```

To see the keys and the last use of each one, send `GET /api/keys`. To cancel a key, send `DELETE /api/keys/<key id>`.

> **Caution:** An access key with the access `write` can start runs of the agent. Those runs use your model credit.

On a server without a password, each program that can connect can use each route. An access key then limits only the program that sends it. To make the limits a protection, set `TELLOFFICE_PASSWORD`. See [Security](../self-host/security.md).

## Call the API from a web page

A browser stops a page of a different website from reading the API, and TellOffice refuses such a request. To let your own website call the API, list its address in the setting `TELLOFFICE_ALLOWED_ORIGINS`. See [Settings](../reference/settings.md#telloffice_allowed_origins).

## Lists in pages

A route that gives a list gives the full list by default. To get pages, add `limit` to the address. If more items follow, the answer has the header `x-next-cursor`. Send its value as `cursor` to get the next page.

```sh
curl -i "http://127.0.0.1:4300/api/files?limit=50"
curl "http://127.0.0.1:4300/api/files?limit=50&cursor=<value of x-next-cursor>"
```

## If a request fails

An error answer has a status of 400 or higher and a sentence in the field `error`. The sentence tells you what is wrong. For the list of statuses, see [Errors](../reference/api.md#errors).
