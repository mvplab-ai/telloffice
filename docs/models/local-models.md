---
title: Local models with Ollama
description: Use a model on your own computer with Ollama, so that the agent works with no key and your text stays on the computer.
section: Models
order: 5
---

Ollama is a program that operates AI models on your own computer. With a local model, TellOffice needs no key and no account. Your instructions and your files do not leave the computer.

A local model is smaller than the large models of the cloud providers. It can be slower, and it can make more mistakes in long or hard tasks. For short edits and simple sheets, a good local model can be sufficient.

## What you need

- Ollama on the computer where TellOffice is in operation
- A model that can call tools
- Sufficient memory for the model. The Ollama page of each model gives its size.

TellOffice does not install Ollama or models. You do these steps.

## Step 1: Install Ollama

1. Go to <https://ollama.com>.
2. Download Ollama for your computer, and install it.
3. Start Ollama.

## Step 2: Get a model

1. Open a terminal.
2. Pull a model that can call tools. Replace `MODEL` with the name of the model.

   ```sh
   ollama pull MODEL
   ```

3. Make sure that the model is in the list.

   ```sh
   ollama list
   ```

The TellOffice project does its agent checks with the model `qwen3.5:9b` in Ollama. To get that model:

```sh
ollama pull qwen3.5:9b
```

## Step 3: Add the model in TellOffice

1. Open the **Models** screen.
2. In the panel **Add a model with a key**, click **Ollama** below **Provider**. The hint shows **No key needed. Ollama must be running**.
3. Make sure that **Server address** shows `http://localhost:11434/v1`.
4. Keep **API key (if the server needs one)** empty.
5. Click **Find**. TellOffice lists the models that Ollama has.
6. Select your model in **Model name**.
7. Keep **Thinking before writing** on **Less, starts writing sooner**, or select a different option.
8. Click **Add and test**.

If the model answers, the row shows **Answered in** and the time. The first answer can take longer, because Ollama must load the model.

<!-- screenshot: the Add a model with a key panel with Ollama selected, the server address filled in and a model found -->

## Models that can call tools

The agent changes a file only through tools. Thus the model must support tool calls. On the Ollama website, the page of a model shows if the model supports tools.

The **Test** button does not test tool calls. To make sure that a model can do the work:

1. Start a blank doc.
2. Type the instruction `Write three short paragraphs about tea`, and press Enter.
3. Look at the result.

If the run completes and the doc has the text, the model can call tools. If the run fails, or if it completes with no change in the doc, use a different model.

## The thinking setting

Some local models think before they write, and this makes a run slow to start. The Ollama preset starts with **Less, starts writing sooner**. To change it, use the **Thinking:** control on the row of the model.

| Option | Use it when |
| --- | --- |
| **Thinking: default** | The server rejects the setting, or you want the full thought of the model. |
| **Thinking: less** | You want a faster start. This is the start value for Ollama. |
| **Thinking: off** | You want the fastest start, and the task is simple. |

## Ollama cloud models

Ollama can also give access to cloud models through the same address. The name of such a model ends in `:cloud`. The project did its agent checks with the cloud model `kimi-k3.1-pro:cloud` through Ollama.

With a cloud model, your instructions and your file content go to the Ollama service. They do not stay on your computer. Refer to the Ollama documentation for how to get access to cloud models.

In TellOffice, you add a cloud model the same way as a local model: use the **Ollama** preset, and select the model name.

## Ollama on a different computer

If Ollama is on a different computer, change **Server address** to the address of that computer, for example `http://192.168.1.50:11434/v1`. Keep `/v1` at the end. Ollama must accept connections from other computers. Refer to the Ollama documentation.

If TellOffice is in a Docker container, `localhost` is the container, not your computer. Use an address that the container can reach. Refer to [Run on a server](../self-host/run-on-a-server.md).

## Other local servers

Other programs can also serve local models with the OpenAI chat API. Use the provider **Other OpenAI-compatible**, and type the address of the server. Refer to [Connect a model with a key](keys.md).

## If it does not work

| Symptom | Cause | Fix |
| --- | --- | --- |
| **Find** shows an error, and no models appear | Ollama is not in operation, or the address is wrong | Start Ollama. Make sure that **Server address** is `http://localhost:11434/v1`. |
| **Find** shows no models | Ollama has no models | Do `ollama pull` for a model. |
| The test is good, but each run fails | The model cannot call tools | Use a model that supports tools. |
| A run completes, but the file does not change | The model answered with text and did not call a tool | Use a different model, or write a more direct instruction. |
| A run is very slow | The model is too large for the computer, or it thinks for a long time | Use a smaller model, or set **Thinking: less** or **Thinking: off**. |

More cases are in [Troubleshooting](../troubleshooting.md).
