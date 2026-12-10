# 1. The agent edits the live document on the server

Date: 9 December 2026. Status: accepted, proven by a test.

## Question

Can an agent change a document from the server while a person is typing in it, with nothing lost, and can the whole run be removed afterwards as one step without touching what the person typed?

## Result

Yes. The trial ran for 120 seconds: a person typed 7,205 characters while the agent inserted 100 blocks. No keystroke was lost, the agent's run was one undo step, undo removed exactly the run, and redo restored it. The same check now runs in `apps/server/test/server.test.ts` on every test run.

## What we do

- Each tab is one Yjs document, kept in step by Hocuspocus, which runs inside the same Node process and port as the rest of the server (`apps/server/src/sync.ts`).
- The agent opens a direct connection to that document on the server and edits it with tools. No browser needs to be open.
- Every edit of a run is made in a transaction tagged with one object that belongs to that run. A Yjs `UndoManager` that tracks only that object makes the run a single undo step.
- Before each run the server saves a snapshot. If the server restarts, the in-memory undo step is gone, and the snapshot is the way back ("Restore the version before").

## One thing to know

Hocuspocus has its own `transact()` on a direct connection. It tags each call with a new object, so an `UndoManager` cannot group those calls. We call `document.transact(fn, ourOrigin)` instead.
