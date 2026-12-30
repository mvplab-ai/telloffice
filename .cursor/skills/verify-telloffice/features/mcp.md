# MCP

An agent creates a sheet through MCP, writes a formula, and the total is 4600. The sheet then opens in the browser and the grid shows 4600.

Recipe: mcp
Covers: apps/server/src/mcp.ts, apps/server/src/content.ts, apps/web/src/Agents.tsx, apps/web/src/sheet/SheetView.tsx, apps/web/src/sheet/Cells.tsx

## Sub-features

- `mcp-create` creates a sheet with `create_file`.
- `mcp-write` writes cells and a SUM formula.
- `mcp-read` reads the calculated total 4600.
- `mcp-browser` shows 4600 on the sheet grid.

## How to get to it (user POV)

- Connect an MCP client to `/mcp`. The Agents screen shows that address.

## Driving it with Playwright

Preconditions: doctor reports a healthy demo server. MCP needs no model for these tools.

- **Open Agents.** The MCP address ends with `/mcp`.
- **Create and write.** Call create_file, write_cells with Design 1200, Build 3400 and `=SUM(B2:B3)`.
- **Read.** read_cells returns Total 4600.
- **Browser.** Open the file. The sheet grid shows `4600`.

## Gotchas

- MCP POST needs `Accept: application/json, text/event-stream`.
- Assistant OAuth sign-in is untested without an outside client. See inventory.md.
