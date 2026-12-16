<p align="center"><img src="brand/telloffice-mark.svg" width="72" alt=""></p>

# TellOffice

**The office suite that you tell what to do.** You write an instruction. An AI agent does the work in a live document or spreadsheet. You watch each change, and you keep it or undo it with one click.

TellOffice is built for agents first. A person can do each thing by hand too, and other agents can use it as their office suite (this part is on the roadmap).

TellOffice is open source. It runs on your computer or on your server, it has no account, and it works with the model that you select: Claude, OpenAI, Kimi, DeepSeek, a local model with Ollama, or a ChatGPT, OpenRouter or GitHub Copilot plan.

[Website](https://telloffice.com) · [Documentation](https://telloffice.com/docs/) · [Roadmap](ROADMAP.md) · [Issues](https://github.com/mvplab-ai/telloffice/issues) · [Discussions](https://github.com/mvplab-ai/telloffice/discussions) · [Wiki](https://github.com/mvplab-ai/telloffice/wiki) · [Contribute](CONTRIBUTING.md)

<p align="center"><a href="https://github.com/mvplab-ai/telloffice/releases/download/v0.1.0/telloffice-0.1-launch.mp4"><img src="docs/screenshots/launch.gif" width="720" alt="TellOffice in 20 seconds: an instruction on the Home screen, the agent building a Q1 budget sheet with a chart while you watch, and the Keep and Undo buttons"></a><br><sub><a href="https://github.com/mvplab-ai/telloffice/releases/download/v0.1.0/telloffice-0.1-launch.mp4">Watch the full video in HD with sound (MP4, 20 MB)</a></sub></p>

![A doc in TellOffice after an agent run: the new section has a colour, and the Activity list shows the Keep and Undo buttons](docs/screenshots/doc.jpg)

![A sheet in TellOffice: a monthly budget with formulas, and a chart that the agent added](docs/screenshots/sheet.jpg)

## What it does today

The first release is **Docs and Sheets**.

- **Docs** have the layout of a word processor: a menu bar, a toolbar and a real page. They have text formatting with 66 fonts, tables, pictures, comments, templates, and Word files in and out.
- **Sheets** work like a spreadsheet: formulas with 114 functions, number formats, charts, conditional formatting, filters, frozen rows and columns, merged cells, comments, templates, and Excel and CSV files in and out.
- **Slides** are decks that you present: 16 layouts that put each part in its place, 8 themes, text that gets smaller to fit its box, pictures, tables, speaker notes, a Present mode with a speaker view, and a PowerPoint download. This part came after version 0.2.0, so it is in the `edge` image and in the source now. TellOffice cannot open PowerPoint files yet.
- **The agent** can do each of these things through its own tools. You can limit it to a selection, stop it, and undo a full run as one step. You can also work by hand in the same file.
- **Comments** attach to a part of a file. Address a comment to the agent, and the agent answers with an edit. Leave a comment as a note, and your team reads it.
- **Programs** can use an [HTTP API](docs/use/use-the-api.md): read and write cells and doc parts, fill a template with data, convert files, use a sheet as a calculator, and give instructions to the agent. This part is new in version 0.2.0.
- **Other agents** can use TellOffice as an [MCP server](docs/use/connect-an-agent.md). Claude Code, Cursor or your own agent makes and changes real sheets and docs, and you watch and undo the work in the browser. An assistant in the cloud can sign in to a server that has a public address. This part came after version 0.2.0, so it is in the `edge` image and in the source now.

Motion (video by instruction), Whiteboard, Design and Data are on the [roadmap](ROADMAP.md), which has more than 200 rows. They are not built.

## Run it

You need Node 22.13 or newer and pnpm.

```
git clone https://github.com/mvplab-ai/telloffice.git
cd telloffice
pnpm install
pnpm start
```

Open http://127.0.0.1:4300, go to **Models**, and connect a model. Then describe what you need on the Home screen.

### Connecting a model

| How | What it uses | What you do |
| --- | --- | --- |
| A key | Anthropic, OpenAI, Kimi, DeepSeek, OpenRouter, Ollama, or any OpenAI-compatible server | Paste the key and pick a model |
| Continue with ChatGPT | Your ChatGPT plan (Go, Plus, Pro or Business), with no API key and no separate bill | Sign in at OpenAI and approve TellOffice |
| Sign in with OpenRouter | Your OpenRouter credits, for GPT, Claude, Gemini, DeepSeek and many more | Approve TellOffice at OpenRouter; it receives a key of its own |
| Use GitHub Copilot | The Copilot plan of the GitHub account this machine is signed in to | Run `pnpm --filter @telloffice/agent add @microsoft/copilot-sdk` once (it brings GitHub's 245 MB runtime), sign in with GitHub's Copilot CLI (`copilot`, then `/login`), restart, then press the button |

The three sign-ins are new and have been tested against stand-ins for the providers, not yet with real accounts. Claude plans (Pro, Max) cannot be connected: Anthropic does not allow other apps to use them, so Claude needs an API key.

A connected account belongs to the server, not to a person. Everyone who can open this TellOffice server uses it, so connect a plan only on a machine that is yours alone.

Your files and settings live in one folder, `./telloffice-data`. Back that folder up and you have backed up everything. Model keys are encrypted in it; the key that unlocks them is `secret.key` in the same folder.

| Setting | Default | What it does |
| --- | --- | --- |
| `PORT` | `4300` | Port to listen on |
| `HOST` | `127.0.0.1` | Set to `0.0.0.0` to accept connections from other machines |
| `TELLOFFICE_DATA` | `./telloffice-data` | Where files and settings are kept |
| `TELLOFFICE_ALLOWED_HOSTS` | off | More names for a server with no password, for example the domain name behind a proxy that asks for the password. Other names are refused |
| `TELLOFFICE_ALLOWED_ORIGINS` | off | The websites whose pages can call the API from a browser, with commas between them. All others are refused |
| `TELLOFFICE_PASSWORD` | off | A password the browser asks for before TellOffice opens; any user name works. Use it on every server others can reach |
| `TELLOFFICE_DEMO_MODEL` | off | Set to `1` to add a scripted "Demo" model with no AI in it, for trying the app without a key |

## Put it on a server

```
docker run -p 4300:4300 -e TELLOFFICE_PASSWORD="choose a long password" \
  -v telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
```

Each release is published at `ghcr.io/mvplab-ai/telloffice` for Intel and ARM. Before an image is published, CI starts it, makes a file, restarts it and finds the file again. To build it yourself: `docker build -f docker/Dockerfile -t telloffice .`

Or let a hosting service run it, with a disk for the data and a generated password:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/mvplab-ai/telloffice)

For Fly.io, `fly.toml` is in the repo; the steps are in [Deploy to a hosting service](docs/self-host/deploy-to-a-host.md).

There are no accounts. Everyone who can open the address, or knows the password, can read and change every file and spend your model credit. Set `TELLOFFICE_PASSWORD` on any server others can reach, and use HTTPS.

## Work on it

```
pnpm dev        # server on 4300, browser app with live reload on 4301
pnpm test       # tool tests and the full agent loop against a real live document
pnpm typecheck
MODEL_NAME=qwen3.5:9b pnpm check:model   # real instructions through a real model (Ollama by default)
```
