---
title: Connect a model
description: Connect a model to TellOffice with a key, with a local model, or with a sign-in, so that the agent can work.
section: Get started
order: 2
---

The agent needs a model before it can write. TellOffice does not include a model. You connect one on the **Models** screen. This page shows the fastest ways to do that.

A model must be able to call tools. The agent changes a file only through tools, so a model without tool calls cannot do the work.

## Open the Models screen

1. Open TellOffice in your browser.
2. Click **Models** in the navigation.

The screen has 3 parts:

- The list of connected models
- **Sign in, with no key to paste**
- **Add a model with a key**

<!-- screenshot: the Models screen with the list of connected models on the left and the two panels on the right -->

## Fastest way: a key

Use this way if you have an API key from a provider.

1. Below **Provider**, click your provider, for example **Anthropic** or **OpenAI**.
2. Paste your key into the **API key** field.
3. Click **Find**. TellOffice asks the provider which models your key can use.
4. Select a model in the **Model name** field.
5. Click **Add and test**.

TellOffice adds the model to the list and sends it one short test request. If the test is good, the row shows **Answered in** and the time in seconds. If the test fails, the row shows the message from the provider.

All providers and all fields are in [Connect a model with a key](../models/keys.md).

## No key and no cost: a local model

Ollama lets a model operate on your own computer. Your text does not leave the computer.

1. Install Ollama and get a model that can call tools.
2. On the **Models** screen, click **Ollama** below **Provider**.
3. Click **Find**, and select your model.
4. Click **Add and test**.

The full procedure is in [Local models with Ollama](../models/local-models.md).

## No key: a sign-in

3 buttons connect an account that you already have. You do not paste a key.

| Button | What it uses | Full procedure |
| --- | --- | --- |
| **Continue with ChatGPT** | Your ChatGPT plan (Go, Plus, Pro or Business) | [Sign in with ChatGPT](../models/sign-in-with-chatgpt.md) |
| **Sign in with OpenRouter** | The credits of your OpenRouter account | [Sign in with OpenRouter](../models/sign-in-with-openrouter.md) |
| **Use GitHub Copilot** | The Copilot plan of the GitHub account on the server computer | [GitHub Copilot](../models/github-copilot.md) |

> **Note:** These 3 sign-ins are new. The project tested them against stand-ins of the providers, not yet with real accounts. If a sign-in fails, use a key.

> **Warning:** Connect an account only on a TellOffice server that you alone use. A connected account belongs to the server, not to one person. Each person who can open the server uses the account and spends its credit.

You cannot connect a Claude Pro or Claude Max plan. Anthropic does not permit other applications to use these plans. To use Claude, use an API key from Anthropic.

## Make sure that the model is ready

When a model is in the list, the Home screen no longer shows the notice **The agent needs a model before it can write.** The sidebar shows the name of the model with a green dot.

If you connect more than 1 model, the agent uses the model with the **Default** mark. To change it, click **Make default** on a different row.

Now make [your first doc](your-first-doc.md).
