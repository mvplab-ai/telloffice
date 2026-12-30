# Comment threads

A person replies to a note, resolves the thread, reopens it, and the reply is still there after a reload.

Recipe: comments-thread
Covers: apps/web/src/Comments.tsx, packages/kernel/src/comments.ts

## Sub-features

- `comments-reply` adds `I will fix it.`
- `comments-resolve` moves the thread to Resolved.
- `comments-reopen` returns it to Open.

## How to get to it (user POV)

- Open a thread, reply with **Leave a note**, then **Resolve** and **Reopen**.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Note.** Leave `Check the opening line.`
- **Reply.** Reply `I will fix it.` with Leave a note.
- **Resolve.** Resolve the thread and open the Resolved list. The note is there.
- **Reopen.** Reopen it. The Open list shows the note.
- **Reload.** The reply `I will fix it.` is still on the thread.

## Gotchas

- Enter asks the agent. Use Leave a note for the reply.
