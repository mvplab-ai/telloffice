# Comments that ask the agent

A person asks the agent from a comment. The demo model writes Demo draft and posts its summary in the thread. Both remain after a reload.

Recipe: comments-agent
Covers: apps/web/src/Comments.tsx, apps/server/src/runs.ts, apps/server/src/demo-model.ts

## Sub-features

- `comments-ask` starts a run from Ask the agent.
- `comments-answer` shows the demo summary in the thread.

## How to get to it (user POV)

- Choose **Comment**, write the instruction, and choose **Ask the agent**.

## Driving it with Playwright

Preconditions: the demo model is connected.

- **Ask.** Comment `Write a short demo draft` and choose Ask the agent.
- **See.** The doc shows the heading Demo draft. The thread shows `Added a demo draft with a heading, a paragraph and a short list.`
- **Reload.** Both remain.

## Gotchas

- Leave a note does not start a run. This recipe must use Ask the agent.
- The demo model writes a fixed draft. Assert that draft and that summary.
