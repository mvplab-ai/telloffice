# How to contribute to TellOffice

Thank you for your help. This page tells you how to report a problem, how to propose a feature, and how to send a change.

## Before you start

- Read the [roadmap](ROADMAP.md). The first release is Docs and Sheets. Work on other formats waits until those two are solid.
- For a large change, open an issue first. Tell us what you want to do. We can agree on the design before you write code.
- For a security problem, do not open an issue. Read [SECURITY.md](SECURITY.md).

## Ask a question

Ask in the [discussions](https://github.com/mvplab-ai/telloffice/discussions). Use an issue only for a problem or for a feature request.

## Find work

- The [project board](https://github.com/orgs/mvplab-ai/projects/2) shows all roadmap issues by status, area and size.

- Each row of the [roadmap](ROADMAP.md) links to an issue. The issue tells you when the work is complete.
- The label [`good first issue`](https://github.com/mvplab-ai/telloffice/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) marks small tasks that are a good start.
- The labels `size: S`, `size: M` and `size: L` tell you the size: a day or two, about a week, or several weeks.
- The milestone **Next** holds the work that follows the first release. The milestone **Later** holds the work that waits.
- Write a comment on an issue before you start. Then two persons do not do the same work.

## Report a problem

1. Search the [issues](https://github.com/mvplab-ai/telloffice/issues) for the same problem.
2. If there is no issue, open a **Bug report**.
3. Tell us what you did, what you expected, and what occurred.
4. Give the model name if the agent is part of the problem.

Do not put a model key, a token or a private document in an issue.

## Propose a feature

Open a **Feature request**. Tell us what you tried to do and what stopped you. A request that describes the task is better than a request that describes a button.

## Set up the project

You need Node 22.13 or later and pnpm.

```sh
git clone https://github.com/mvplab-ai/telloffice.git
cd telloffice
pnpm install
pnpm dev
```

`pnpm dev` starts the server on port 4300 and the browser app on port 4301. The browser app loads your changes again when you save a file.

To try the app with no model key, start it with the demo model:

```sh
TELLOFFICE_DEMO_MODEL=1 pnpm dev
```

The [development setup](docs/contribute/development-setup.md) page gives the full procedure.

## The rules of the project

1. **Agent first.** A feature is an agent tool with a test before it gets a button. Nothing is available only by hand.
2. **One store.** The agent and the person change the same data. A feature is complete when both can do it and both store the same thing.
3. **Tests run with no model.** A tool test calls the tool directly. It must not need a network or a key.
4. **Permissive licences only.** A new dependency must have an MIT, Apache-2.0, BSD or ISC licence. Do not add GPL or AGPL code, or a dependency that needs a paid key.
5. **Light only.** TellOffice has no dark mode.
6. **Original work only.** Do not copy the look, the templates or the text of another product.

## Send a change

1. Make a branch from `main`.
2. Make the change. Keep it small. One pull request does one thing.
3. Add or change a test.
4. Run the checks:

   ```sh
   pnpm typecheck
   pnpm test
   scripts/factory_check.sh
   ```

5. If you changed how the agent works, run the real-model check with a model that you have:

   ```sh
   MODEL_NAME=<model name> pnpm check:model
   MODEL_NAME=<model name> pnpm check:model:sheet
   ```

6. Open a pull request. Tell us what changed, why, and how you tested it. Add a screenshot for a change that people can see.

A maintainer reads each pull request. We can ask for changes before we merge it.

## Write documentation

The documentation is in the `docs` folder. It follows the rules of ASD-STE100 Simplified Technical English: short sentences, one instruction in each sentence, and the same word for the same thing. Read the [writing style](docs/contribute/writing-style.md) page before you write.

The website builds its pages from the `docs` folder. Run `pnpm --filter @telloffice/site build` to make sure that each link is correct.

The pages of the wiki are in the folder `.github/wiki`. Change them there, and run `scripts/publish-wiki.sh` to publish them.

## Licence of your contribution

TellOffice has the [Apache-2.0](LICENSE) licence. When you send a change, you agree that your change has the same licence.
