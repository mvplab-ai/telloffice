---
title: Connect a model with a key
description: Add a model from Anthropic, OpenAI, Kimi, DeepSeek, OpenRouter, Ollama or any OpenAI-compatible server, then test, change, set as default and remove it.
section: Models
order: 1
---

An API key lets TellOffice use a model at a provider. You get the key from the provider, and you paste it on the **Models** screen. This page describes each provider and each control.

TellOffice works with models that can call tools. The intro on the **Models** screen says: **Use any model that can call tools.**

## Before you start

- Get an API key from the provider. The provider can bill each request to your account.
- Know that TellOffice sends content to the provider. In each run, the agent sends your instruction and the content of the open tab to the model.

## Add a model

1. Open the **Models** screen.
2. Go to the panel **Add a model with a key**.
3. Below **Provider**, click the provider.
4. If the panel shows **Server address**, make sure that the address is correct.
5. Paste the key into **API key**.
6. Click **Find**. TellOffice asks the provider for the models that the key can use. A line below the field shows how many models it found.
7. Click in **Model name**, and select a model. You can also type the model name.
8. If the panel shows **Thinking before writing**, select an option. Refer to [the thinking setting](../use/instruct-the-agent.md#the-thinking-setting).
9. Click **Add and test**.

The model appears in the list of connected models. TellOffice sends 1 short request to it. If the model answers, the row shows **Answered in** and the time in seconds.

<!-- screenshot: the Add a model with a key panel with a provider selected, a key pasted and a list of found models -->

If **Find** shows `The provider answered, but listed no models. Type the model name instead.`, type the name of the model.

## The providers

| Provider button | Where you get the key | Server address | Key necessary |
| --- | --- | --- | --- |
| **Anthropic** | console.anthropic.com | Set by TellOffice | Yes |
| **OpenAI** | platform.openai.com | Set by TellOffice | Yes |
| **Kimi** | platform.moonshot.ai | `https://api.moonshot.ai/v1` | Yes |
| **DeepSeek** | platform.deepseek.com | `https://api.deepseek.com/v1` | Yes |
| **OpenRouter** | Your OpenRouter account | `https://openrouter.ai/api/v1` | Yes |
| **Ollama** | No key | `http://localhost:11434/v1` | No |
| **Other OpenAI-compatible** | The operator of the server | You type it | Only if the server needs one |

### Anthropic

Anthropic gives the Claude models. Get a key at console.anthropic.com. A Claude Pro or Claude Max plan is not an API key, and you cannot connect such a plan. Anthropic does not permit other applications to use these plans.

### OpenAI

Get a key at platform.openai.com. A ChatGPT plan is not an API key. To use a ChatGPT plan, refer to [Sign in with ChatGPT](sign-in-with-chatgpt.md).

### Kimi

Kimi is the model family of Moonshot. Get a key at platform.moonshot.ai. Kimi sells API access only, so it has no sign-in button.

### DeepSeek

Get a key at platform.deepseek.com. DeepSeek sells API access only, so it has no sign-in button.

### OpenRouter

OpenRouter gives 1 key for many models from many providers. You can paste a key here, or you can use the button **Sign in with OpenRouter**. Refer to [Sign in with OpenRouter](sign-in-with-openrouter.md).

### Ollama

Ollama operates models on your own computer. It needs no key. Refer to [Local models with Ollama](local-models.md).

### Other OpenAI-compatible

Use this for any server that speaks the OpenAI chat API.

1. Click **Other OpenAI-compatible**.
2. Type the full address in **Server address**, for example `https://example.com/v1`. The address must start with `http://` or `https://`.
3. Paste a key into **API key (if the server needs one)**, or keep the field empty.
4. Click **Find**, or type the model name.
5. Click **Add and test**.

In the list, the model shows the host name of the server as its label.

## The list of connected models

Each connected model has 1 row. The row shows the model name and, below it, the provider.

| Control | What it does |
| --- | --- |
| **Change model** | Lets you select a different model for the same key. |
| **Thinking:** | Sets how much the model thinks before it writes. Only some providers have it. |
| **Default** | Shows that the agent uses this model. |
| **Make default** | Makes this model the default. |
| **Test** | Sends 1 short request to the model. |
| The remove button (bin icon) | Removes the model from TellOffice. |

### Change the model

1. Click **Change model** on the row.
2. Clear the field, and type a part of a model name. TellOffice shows the models that the key can use.
3. Select a model.
4. Click **Use**. To stop without a change, click **Cancel**.

TellOffice tests the new model immediately.

### Set the default model

The agent uses the model with the **Default** mark for all runs. The instruction box of each file shows the name of that model.

To change the default, click **Make default** on a different row.

### Test a model

Click **Test**. TellOffice asks the model to reply with 1 word.

- A good test shows **Answered in** and the time.
- A failed test shows the message from the provider. Refer to [Troubleshooting](../troubleshooting.md).

The test proves that the key, the address and the model name work together. It does not prove that the model can call tools. To make sure of that, give 1 instruction in a file.

### Remove a model

Click the remove button on the row. It has a bin icon.

> **Caution:** TellOffice removes the model immediately. No message asks you first. To use the model again, add it again with its key.

When you remove a model, TellOffice also removes its copy of the key. The key stays valid at the provider. To cancel the key itself, do that in your account at the provider.

## Where TellOffice keeps keys

- TellOffice keeps each key on the server, in the data folder.
- TellOffice encrypts each key before it saves it.
- The file `secret.key` in the data folder unlocks the keys. Only the user account that operates the server can read this file.
- TellOffice sends a key only to its own provider.
- After you add a key, TellOffice does not show it again. The browser cannot read it back.

> **Warning:** Keep the data folder private. A person who has both the data folder and its `secret.key` file can read your keys.

> **Warning:** Do not put TellOffice on a shared or public address without a password in front of it. TellOffice has no login. Each person who can open the server can use the connected models, and you pay for that use. Refer to [Security](../self-host/security.md).

## More than 1 model

You can connect many models. This lets you compare them.

1. Add each model.
2. Click **Make default** on the model that you want to use.
3. Give an instruction in a file.

The agent uses the default model for each new run. A run that is in progress continues with the model that it started with.
