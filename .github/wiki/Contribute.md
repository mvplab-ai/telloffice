# Contribute

Read [CONTRIBUTING.md](https://github.com/mvplab-ai/telloffice/blob/main/CONTRIBUTING.md) first. This page is a short list.

## Find work

1. Open the [project board](https://github.com/orgs/mvplab-ai/projects/2) or the [good first issues](https://github.com/mvplab-ai/telloffice/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).
2. Select an issue. Each issue has a section **Done when**.
3. Write a comment on the issue before you start.

## Make a change

```sh
git clone https://github.com/mvplab-ai/telloffice.git
cd telloffice
pnpm install
pnpm dev
```

Before you open a pull request, run these commands. Each command must pass.

```sh
pnpm typecheck
pnpm test
pnpm --filter @telloffice/site build
```

## Rules for a change

- A feature is complete only when the agent can do it through a tool and a person can do it by hand.
- Each tool has a test that runs with no model.
- A new dependency must have an MIT, Apache, BSD or ISC licence.
- The documentation follows the [writing style](https://telloffice.com/docs/contribute/writing-style/).

## Report a security problem

Use the **Security** tab of the repository. Do not open a public issue.
