# Frequently asked questions

This page has the most frequent questions. The full list is in the [documentation](https://telloffice.com/docs/faq/).

## The product

**Is TellOffice free?**
Yes. The licence is Apache-2.0, and all features are available with no payment. You pay only for the model, if your provider sends a bill.

**Which formats are available?**
Docs and Sheets. Slides, Whiteboard, Design, Data and Motion are on the [roadmap](https://telloffice.com/roadmap/). They are not built.

**Is there a hosted version?**
Not yet. It is on the roadmap. Follow [issue 71](https://github.com/mvplab-ai/telloffice/issues/71).

**Is there a desktop or mobile application?**
No. TellOffice is a web application. You start the server and use it in a browser.

## Your data

**Where are my files?**
In the data folder on the computer that runs TellOffice. The usual name is `telloffice-data`. Read [Back up and restore](https://telloffice.com/docs/self-host/back-up-and-restore/).

**Does my data leave my computer?**
Only what the agent sends to the model that you selected. With a local model, the content stays on your computer. TellOffice sends nothing to the TellOffice project.

## Security

**Does TellOffice have a login?**
No. Do not put it on a public address without a password in front of it. Read [Security](https://telloffice.com/docs/self-host/security/).

**Can 2 people work in the same file?**
Yes. Each person sees the edits of the other person. TellOffice does not show who made an edit, because it has no accounts.

## Models

**Which model must I use?**
A model that can call tools. Larger models give better results in long tasks. Read [[Connect a model]].

**Can I use my Claude Pro or Claude Max plan?**
No. Anthropic does not permit other applications to use these plans. Add an Anthropic API key.

## The agent

**Can I undo what the agent did?**
Yes. Each run is one step. Click **Undo** on the run in the **Activity** list.

**Can the agent search the web or make pictures?**
No. The agent has only the tools that read and change the open tab.
