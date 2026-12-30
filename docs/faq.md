---
title: Frequently asked questions
description: Short answers about the price, your data, privacy, models, features that are not available, the roadmap and the hosted version of TellOffice.
section: Help
order: 2
---

This page gives short answers to frequent questions. Each answer links to the page with the full detail.

## About TellOffice

### What is TellOffice?

TellOffice is an office suite that you instruct. You tell an AI agent what to make or change, and the agent does the work in a doc or a sheet. You can also edit each file by hand. Refer to [the start page](index.md).

### Is TellOffice free?

Yes. TellOffice is open-source software with the Apache-2.0 licence. You can use it, change it and operate it on your own computer or server at no cost. All features are available with no payment.

You pay only for the model, if your provider bills you. A local model with Ollama has no bill.

### Which formats are available?

Docs and Sheets are available now. Slides came after version 0.2.0: it is in the image `ghcr.io/mvplab-ai/telloffice:edge` and in the source. Whiteboard, Design, Data and other formats are not built. On the Home screen they show the label **Planned**. The [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md) shows the order.

### Is there a hosted version?

Not yet. The roadmap has a hosted service at telloffice.com as a plan. It is not available now. The self-hosted version stays free and complete.

### Is there a desktop or mobile application?

No. TellOffice is a web application. You start the server and use it in a browser.

## Your data

### Where are my files?

Your files are in the data folder on the computer that operates TellOffice. The usual name of the folder is `telloffice-data`. TellOffice does not put your files on a different service. Refer to [Install TellOffice](get-started/install.md).

### Does my data leave my computer?

Only what the agent sends to the model that you selected. In a run, the agent sends your instruction and the content of the tab that it works on to that model. If the agent reads a different tab of the same file, it sends that content also.

TellOffice sends nothing to the TellOffice project. It collects no usage data, and it has no accounts.

If you use a local model with Ollama, the content stays on your computer. Refer to [Local models with Ollama](models/local-models.md).

### Does TellOffice send data when I edit by hand?

No. Edits by hand go only to your TellOffice server. The model gets content only when you start a run of the agent.

### Where are my keys?

Your keys are on your TellOffice server, in the data folder, in encrypted form. TellOffice sends a key only to its own provider. Refer to [Connect a model with a key](models/keys.md).

### How do I make a backup?

Copy the data folder while TellOffice is stopped. Refer to [Back up and restore](self-host/back-up-and-restore.md).

## Security

### Why does TellOffice have no accounts?

This release is for 1 person on 1 computer, or for a small group that shares one password. TellOffice thus has no accounts and no login screen of its own. On a server, set `TELLOFFICE_PASSWORD`: the browser then asks for the password before TellOffice opens. Refer to [Settings](reference/settings.md#telloffice_password).

> **Warning:** Do not put TellOffice on a public address without a password. Each person who can open the address can read and change all files and can use your connected models. Refer to [Security](self-host/security.md) and [Put a password in front](self-host/put-a-password-in-front.md).

Accounts, a passcode and share links are on the [roadmap](https://github.com/mvplab-ai/telloffice/blob/main/ROADMAP.md).

### Can 2 people work in the same file?

Yes. If 2 people open the same file on the same server, each person sees the edits of the other person. TellOffice does not show where the other person works or who made an edit, because it has no accounts.

### Can I share a file with a link?

Not in this release. All people who can open the server can open all files. Share links are on the roadmap. To give a file to a person who does not use your server, download it from the **File** menu.

## Models

### Which model must I use?

Use a model that can call tools. Larger models give better results in long tasks. Refer to [Connect a model](get-started/connect-a-model.md).

### Can I use my ChatGPT plan?

Yes, with the button **Continue with ChatGPT**. Refer to [Sign in with ChatGPT](models/sign-in-with-chatgpt.md).

### Can I use my Claude Pro or Claude Max plan?

No. Anthropic does not permit other applications to use these plans. To use Claude models, add an Anthropic API key, or use OpenRouter or GitHub Copilot.

### Can I use TellOffice with no internet connection?

Yes, with a local model. Install Ollama, pull a model, and connect it. The editors also work with no model, but the agent does not.

### Can I try TellOffice with no model?

Yes. You can edit docs and sheets by hand with no model. To see how a run looks, start TellOffice with the demo model: `TELLOFFICE_DEMO_MODEL=1 pnpm start`. The demo model follows a fixed script. It does not understand instructions.

### How much does a run cost?

TellOffice does not show the cost. The cost depends on the provider, the model and the size of the file. Look at the usage page of your provider.

## The agent

### Can I undo what the agent did?

Yes. Each run of the agent is 1 step. Click **Undo** on the run in the **Activity** list. This removes only the changes of that run. Refer to [Instruct the agent](use/instruct-the-agent.md).

### Can the agent work on more than 1 file?

No. A run works in 1 tab. The agent can read the other tabs of the same file, but it cannot read other files. Refer to [Tabs](use/tabs.md).

### Can the agent search the web or make pictures?

No. The agent has only the tools that read and change the open tab.

### Why do I click Keep?

**Keep** tells TellOffice that you accept the run. The marks on the changed parts go away. After **Keep**, you cannot undo that run from the **Activity** list.

## Features

### Is there a dark mode?

No. TellOffice has a light look only.

### Can I open and save Word and Excel files?

Yes. TellOffice opens `.docx` and `.xlsx` files and downloads your work in these formats. Some content is not kept, for example charts in Excel files and headers in Word files. Refer to [Files in and out](use/files-in-and-out.md).

### Can I make a PDF?

Yes, for a doc. Click **File** > **Print or save as PDF**, and select the PDF option of your browser. TellOffice does not open PDF files.

### Is there a version history?

Not as a list of versions. Each run of the agent has **Undo**, and the **Edit** menu has **Undo** for your own edits. A full version history is on the roadmap.

### Is there find and replace?

Yes, in a doc. Press Ctrl+F (⌘F on a Mac), or click **Find and replace**. You can replace one match or every match. The search is literal: `.` and `*` are ordinary characters. You can also ask the agent to replace text.

## The project

### How do I report a bug or ask for a feature?

Open an issue at <https://github.com/mvplab-ai/telloffice/issues>. Look first at the [known problems](troubleshooting.md#known-problems-in-this-release). To report a security problem, use the **Security** tab of the repository.

### Where do I ask a question?

Ask in the discussions at <https://github.com/mvplab-ai/telloffice/discussions>. Use an issue only for a problem in TellOffice or for a feature request.

### How do I contribute?

Read the `CONTRIBUTING.md` file in the repository at <https://github.com/mvplab-ai/telloffice>. The [good first issues](https://github.com/mvplab-ai/telloffice/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) are small tasks that are a good start. The [wiki](https://github.com/mvplab-ai/telloffice/wiki) gives a short map of the project.
