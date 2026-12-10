# Contribute

This page is a short list for contributors. Read [CONTRIBUTING.md](https://github.com/mvplab-ai/telloffice/blob/main/CONTRIBUTING.md) before you send a change.

## Find work

1. Open the [project board](https://github.com/orgs/mvplab-ai/projects/2) or the [good first issues](https://github.com/mvplab-ai/telloffice/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).
2. Select an issue. Each roadmap issue has a section **Done when**.
3. Write a comment on the issue before you start. Then two persons do not do the same work.

For a large change, open an issue first and tell us the design.

## Set up the project

```sh
git clone https://github.com/mvplab-ai/telloffice.git
cd telloffice
pnpm install
pnpm dev
```

`pnpm dev` starts the server on port 4300 and the browser application on port 4301.

## Before you open a pull request

Run these commands. Each command must pass.

| Command | What it checks |
| --- | --- |
| `pnpm typecheck` | The types of all packages |
| `pnpm test` | The tools and the full agent loop, with no model |
| `pnpm --filter @telloffice/site build` | Each link and section in the documentation |

## Rules for a change

- A feature is complete only when the agent can do it through a tool and a person can do it by hand.
- Each tool has a test that runs with no model.
- A new dependency must have an MIT, Apache, BSD or ISC licence.
- The documentation follows the [writing style](https://telloffice.com/docs/contribute/writing-style/).
- The pages of this wiki are in the folder `.github/wiki` of the repository. Change them there.

## Read more

- [Development setup](https://telloffice.com/docs/contribute/development-setup/)
- [Tests](https://telloffice.com/docs/contribute/tests/)
- [Add an agent tool](https://telloffice.com/docs/contribute/add-an-agent-tool/)
- [Add a format](https://telloffice.com/docs/contribute/add-a-format/)
- [[How the project works]]
- [Code of conduct](https://github.com/mvplab-ai/telloffice/blob/main/CODE_OF_CONDUCT.md)
