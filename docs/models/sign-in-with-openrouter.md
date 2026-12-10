---
title: Sign in with OpenRouter
description: Connect your OpenRouter account to TellOffice with the Sign in with OpenRouter button, select a model, and remove the connection.
section: Models
order: 3
---

OpenRouter is a service that gives access to models from many providers through 1 account. The button **Sign in with OpenRouter** connects that account to TellOffice. You do not copy a key by hand. OpenRouter makes a key for TellOffice, and TellOffice saves it.

The work of the agent uses the credits of your OpenRouter account.

> **Note:** This sign-in is new. The project tested it against a stand-in of the OpenRouter service, not yet with a real OpenRouter account. If the sign-in fails for you, paste an OpenRouter key as described in [Connect a model with a key](keys.md).

> **Warning:** Connect your OpenRouter account only on a TellOffice server that you alone use. A connected account belongs to the server, not to one person. Each person who can open the server spends your credits.

## What you need

- An OpenRouter account with credits
- TellOffice open in your browser

## Sign in when OpenRouter can send you back

OpenRouter can send the browser back to TellOffice in 2 conditions:

- The address of TellOffice starts with `https://`.
- TellOffice is on this computer, at `http://127.0.0.1` or `http://localhost`.

Do these steps:

1. Open the **Models** screen.
2. In the panel **Sign in, with no key to paste**, click **Sign in with OpenRouter**. The browser goes to OpenRouter.
3. Sign in to OpenRouter, if it asks you.
4. Approve the request to give TellOffice a key.

The browser comes back to the **Models** screen. The list of connected models has a new row with the label **OpenRouter**. TellOffice tests the model immediately.

<!-- screenshot: the Models screen after an OpenRouter sign-in, with the OpenRouter row and the Change model field open -->

## Sign in when you paste a code

If TellOffice has a different type of address, for example `http://192.168.1.20:4300`, OpenRouter cannot send the browser back. OpenRouter then shows a code, and you paste it.

1. Open the **Models** screen.
2. Click **Sign in with OpenRouter**. OpenRouter opens in a new browser tab.
3. Sign in, and approve the request.
4. Copy the code that OpenRouter shows.
5. Go back to the browser tab with TellOffice.
6. Paste the code into the field with the label **After you approve, OpenRouter shows a code. Paste it here**.
7. Click **Connect**.

Complete the sign-in in 10 minutes. After that time, start it again.

## What you approve

You let OpenRouter make an API key for TellOffice on your account. With this key, TellOffice can send requests to the models of OpenRouter, and OpenRouter takes the cost from your credits.

TellOffice saves the key in encrypted form in the data folder, as it does for a key that you paste.

## Select the model

After the sign-in, TellOffice sets the model to `openrouter/auto`, if OpenRouter lists it. With this model, OpenRouter selects a model for each request.

To select your own model:

1. Click **Change model** on the row.
2. Clear the field, and type a part of a model name.
3. Select a model that can call tools.
4. Click **Use**.

The cost of a run depends on the model. Refer to the OpenRouter website for the prices.

## Set the thinking

The **OpenRouter** row has the **Thinking:** control. Refer to [the thinking setting](../use/instruct-the-agent.md#the-thinking-setting).

## Remove the connection

Click the remove button on the row. It has a bin icon.

TellOffice removes its copy of the key. It does not cancel the key at OpenRouter. To cancel the key, remove it in your OpenRouter account.

> **Caution:** TellOffice removes the row immediately. No message asks you first.

## Limits

- The connection serves all people who use the TellOffice server.
- If your account has no credits, a run can fail. The run then shows the message from OpenRouter.
- Not all models at OpenRouter can call tools. A model without tool calls cannot do the work of the agent.

## Messages and what to do

| Message | What to do |
| --- | --- |
| `This sign-in was not started here, or it took longer than ten minutes. Start it again from the Models screen.` | Click **Sign in with OpenRouter** again. |
| `OpenRouter did not send a code back. Start the sign-in again.` | Click **Sign in with OpenRouter** again, and approve the request. |
| `OpenRouter did not give a key` and a cause | Read the cause. Then start the sign-in again. |

More cases are in [Troubleshooting](../troubleshooting.md).
