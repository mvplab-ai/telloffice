# How the project works

## The idea

The agent edits the live file on the server through small tools. It does not write text for you to paste. Each run of the agent is one step that you can undo.

## The rules of the project

1. **Agent first.** A feature is complete only when the agent can do it through a tool and a person can do it by hand. Both use the same stored data.
2. **One store.** Each tab is one shared document on the server. The agent and the people edit the same document.
3. **Tests run with no model.** Each tool has a test that does not call a model.
4. **Permissive licences only.** A dependency must have an MIT, Apache, BSD or ISC licence.
5. **Light only.** TellOffice has no dark mode.
6. **Original work only.** Templates and layouts are not copies of a different product.

## The parts

| Part | Folder | What it does |
| --- | --- | --- |
| Server | `apps/server` | One Node.js process: the HTTP routes, the live documents and the agent runs |
| Browser application | `apps/web` | The Home screen, the doc editor and the sheet editor |
| Kernel | `packages/kernel` | What all formats share: files, tabs, runs and comments |
| Agent | `packages/agent` | The loop that calls a model and runs the tools |
| Doc format | `packages/format-doc` | The tools and the file conversion for docs |
| Sheet format | `packages/format-sheet` | The tools, the formulas and the file conversion for sheets |
| Website | `site` | telloffice.com, built from the `docs` folder |

## Read more

- [Architecture](https://telloffice.com/docs/contribute/architecture/)
- [Development setup](https://telloffice.com/docs/contribute/development-setup/)
- [Add an agent tool](https://telloffice.com/docs/contribute/add-an-agent-tool/)
- [Add a format](https://telloffice.com/docs/contribute/add-a-format/)
- [Tests](https://telloffice.com/docs/contribute/tests/)
- [Writing style](https://telloffice.com/docs/contribute/writing-style/)
- [CONTRIBUTING.md](https://github.com/deepmehta11/telloffice/blob/main/CONTRIBUTING.md)
