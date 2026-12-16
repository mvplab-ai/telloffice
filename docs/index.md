---
title: TellOffice documentation
description: Learn what TellOffice is, what it does today, and where to find each topic in this documentation.
section: Start here
order: 0
---

TellOffice is an office suite that you tell what to do. You write an instruction. An AI agent does the work in a live doc or sheet. You see each change, and you keep it or undo it with one click.

TellOffice is open source under the Apache-2.0 licence. It runs on your computer or on your server. It has no accounts, and it works with the model that you select.

<!-- screenshot: a doc open in TellOffice with the menu bar, the toolbar, the page, the instruction box and the Activity list -->

## What TellOffice does today

The first release has 2 formats: Docs and Sheets.

- **Docs** have the layout of a word processor: a menu bar, a toolbar and a page. A doc can hold text in 66 fonts, tables, pictures, links and comments. You can open and download Word files.
- **Sheets** work like a spreadsheet. A sheet has formulas with 114 functions, number formats, charts, filters and conditional formatting. You can open and download Excel and CSV files.
- **Slides** are decks that you present. A deck has 16 layouts, 8 themes, text that fits its box, pictures, tables, speaker notes and a Present mode. You can download a PowerPoint file. This format came after version 0.2.0. It is in the image `ghcr.io/mvplab-ai/telloffice:edge` and in the source.
- **The agent** can do each of these things through its own tools. You can limit the agent to a selection, stop it, and undo a full run as one step.
- **Comments** attach to a part of a file. You can address a comment to the agent, or leave it as a note for your team.
- **Templates** give you a start: 8 for docs, 6 for sheets and 8 for decks.

You can also work by hand in the same file. The agent and your hands change the same content.

## What is not available

These items are not built. Do not expect them in this release.

- Whiteboard, Design, Data and Motion formats
- A login, accounts, or a share link for one file
- A dark mode
- Charts inside Excel files
- A hosted service

The [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md) shows what comes next.

> **Warning:** Do not put TellOffice on the public internet without a password. TellOffice has no accounts. Set `TELLOFFICE_PASSWORD`, or put a proxy with a password in front. Each person who can open the address can read and change all files and spend your model credit. Refer to [Security](self-host/security.md).

## The parts of this documentation

| Section | What you find there |
| --- | --- |
| Get started | Install TellOffice, connect a model, and make your first doc and your first sheet. |
| Use TellOffice | Each part of the product in full: instructions, Docs, Sheets, comments, files, templates and tabs. |
| Models | How to connect each provider with a key, with a sign-in, or on your own computer. |
| Self-host | How to operate TellOffice on a server, keep it safe, and back it up. |
| Reference | Settings, agent tools, formula functions, file formats and limits. |
| Help | Troubleshooting, frequent questions and a glossary. |

If you are new, read these pages in order:

1. [Install TellOffice](get-started/install.md)
2. [Connect a model](get-started/connect-a-model.md)
3. [Your first doc](get-started/your-first-doc.md)
4. [Your first sheet](get-started/your-first-sheet.md)

## Where to get the product

- Website: <https://telloffice.com>
- Source code: <https://github.com/mvplab-ai/telloffice>
- Roadmap: <https://telloffice.com/roadmap/>. Each row of the roadmap links to its issue.
- Issues: <https://github.com/mvplab-ai/telloffice/issues>. Report a problem here, or ask for a feature.
- Discussions: <https://github.com/mvplab-ai/telloffice/discussions>. Ask a question here, or show what you made.
- Wiki: <https://github.com/mvplab-ai/telloffice/wiki>. The wiki is a short map of the project for contributors.
