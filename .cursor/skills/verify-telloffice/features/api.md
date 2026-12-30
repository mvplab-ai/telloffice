# HTTP API

A program creates a doc, writes Markdown, and a person sees that text in the browser.

Recipe: api
Covers: apps/server/src/app.ts, apps/server/src/content.ts, docs/reference/api.md, apps/web/src/DocEditor.tsx

## Sub-features

- `api-create` creates a doc with `POST /api/files`.
- `api-write` writes Markdown with `POST /api/tabs/:id/parts`.
- `api-browser` shows the written text in the editor.

## How to get to it (user POV)

- A program calls the HTTP API. A person opens the file URL.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server.

- **Create.** `POST /api/files` with name `API report` returns 201.
- **Write.** Post markdown `# Weekly report` and `Sales went up.`
- **Read.** `GET /api/tabs/:id/parts` contains both strings.
- **Browser.** Open the file. The editor shows Weekly report and Sales went up.

## Gotchas

- Convert and fill are in `convert-fill`. Import and export are in `import-export`.
