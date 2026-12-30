# Comments

A person leaves a note on a doc. The note is still there after a reload.

Recipe: comments
Covers: apps/web/src/Comments.tsx, apps/web/src/FilePage.tsx, packages/kernel/src/comments.ts

## Sub-features

- `comments-note` leaves a note for people.
- `comments-persist` keeps the note after reload.

## How to get to it (user POV)

- Open a file, choose **Comment**, write the note, and choose **Leave a note**.

## Driving it with Playwright

Preconditions: a blank doc is open.

- **Write.** Choose Comment. Type `Check the opening line.` Choose Leave a note.
- **See.** The comments panel shows that exact text.
- **Save.** Wait until the status changes to Saving and then back to Saved.
- **Reload.** Reload, open Comments, and find the same text.

## Gotchas

- Enter asks the agent. Use Leave a note for a note that must not start a run.
- Asking the agent from a comment is in `comments-agent`. Reply, resolve and reopen are in `comments-thread`.
