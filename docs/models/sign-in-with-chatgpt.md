---
title: Sign in with ChatGPT
description: Connect your ChatGPT plan to TellOffice with the Continue with ChatGPT button, manage its usage, and remove the sign-in.
section: Models
order: 2
---

The button **Continue with ChatGPT** lets the agent work on your ChatGPT plan. You do not paste an API key, and you do not get a separate bill. The work of the agent counts toward the usage of your plan.

TellOffice uses the sign-in that OpenAI offers to open-source applications for this purpose.

> **Note:** This sign-in is new. The project tested it against a stand-in of the OpenAI service, not yet with a real ChatGPT account. If the sign-in fails for you, use [a key](keys.md) and report the problem on GitHub.

> **Warning:** Connect your ChatGPT plan only on a TellOffice server that you alone use. A connected account belongs to the server, not to one person. Each person who can open the server uses your plan.

## What you need

- A ChatGPT plan: Go, Plus, Pro or Business
- TellOffice open in your browser

## Sign in when TellOffice is on this computer

Use this procedure when the address of TellOffice starts with `http://127.0.0.1` or `http://localhost`.

1. Open the **Models** screen.
2. In the panel **Sign in, with no key to paste**, click **Continue with ChatGPT**. The browser goes to the sign-in page of OpenAI.
3. Sign in to your ChatGPT account, if OpenAI asks you.
4. Read what OpenAI shows, and approve the use of your plan by TellOffice.

The browser comes back to the **Models** screen. The list of connected models has a new row with the label **ChatGPT plan** and your email address. TellOffice tests the model immediately.

The first time, a notice shows **You're using your ChatGPT plan.** Click **Got it** to close it.

<!-- screenshot: the Models screen after a ChatGPT sign-in, with the ChatGPT plan row and the notice about plan usage -->

## Sign in when TellOffice is on a different computer

OpenAI sends the browser back to an address on the computer where the browser is. If TellOffice is on a server, that page cannot open. You then copy the address by hand.

1. Open the **Models** screen.
2. Click **Continue with ChatGPT**. The sign-in page of OpenAI opens in a new browser tab.
3. Sign in, and approve the use of your plan by TellOffice.
4. The browser now shows a page that cannot open. Its address starts with `http://127.0.0.1`. This is correct.
5. Copy the full address from the address bar.
6. Go back to the browser tab with TellOffice.
7. Paste the address into the field that appeared below the sign-in buttons.
8. Click **Connect**.

If you see `That is not a whole address. Copy everything in the address bar, starting with http://127.0.0.1`, copy the address again, from its first character to its last.

Complete the sign-in in 10 minutes. After that time, start it again.

## What you approve

On the OpenAI page, you let TellOffice do these things:

- Know who you are: your account identity and your email address
- Stay signed in, so that you do not sign in again for each run
- Use your ChatGPT plan to operate the agent

If you do not approve the use of your plan, TellOffice connects nothing. The **Models** screen then shows `You did not allow TellOffice to use your ChatGPT plan, so nothing was connected.`

## Select the model

After the sign-in, TellOffice selects the first model that your plan offers.

1. Click **Change model** on the row.
2. Select a model from the list of your plan.
3. Click **Use**.

## Manage the usage

The work of the agent counts toward your plan. You can review and limit it in the ChatGPT settings.

- On the **Models** screen, click **Manage usage** on the row.
- In a file, the instruction box shows **Using ChatGPT plan** and a **Manage usage** link.

Both links open <https://chatgpt.com/settings/usage>.

## Sign in again

A sign-in can end. A test or a run then fails with a message such as `Your ChatGPT sign-in has ended. Sign in with ChatGPT again on the Models screen.`

1. Open the **Models** screen.
2. Click **Test** on the row. If the test fails, the button **Sign in with ChatGPT again** appears.
3. Click **Sign in with ChatGPT again**.
4. Sign in with the same ChatGPT account.

If you sign in with a different account, TellOffice changes nothing and shows a message. To add a second account, use **Continue with ChatGPT**.

## Remove the sign-in

Click the remove button on the row. It has a bin icon.

TellOffice removes the sign-in from the server and tells OpenAI to end it. If OpenAI does not confirm, TellOffice shows this message: `Removed from TellOffice. ChatGPT did not confirm the sign-out, so also disconnect TellOffice in ChatGPT under Settings, Security and login.` Follow that instruction.

> **Caution:** TellOffice removes the row immediately. No message asks you first.

## Limits

- The list of models comes from OpenAI. TellOffice shows the models that OpenAI gives for your plan.
- When you reach the usage limit of your plan, runs fail until the limit resets or you change it.
- OpenAI does not let some accounts, workspaces and plans work in other applications.
- 1 sign-in serves all people who use the TellOffice server.
- Claude Pro and Claude Max plans have no such sign-in. Anthropic does not permit other applications to use these plans.

## Messages and what to do

| Message | What to do |
| --- | --- |
| `The usage limit of your ChatGPT plan, or the limit you set for this app, is reached.` | Review the limit at <https://chatgpt.com/settings/usage>, or use a different model. |
| `This ChatGPT account, workspace or plan cannot be used in other apps.` | Use an API key, or sign in with a different ChatGPT account. |
| `This sign-in does not include permission to use your ChatGPT plan.` | Sign in again, and approve the use of your plan. |
| `ChatGPT no longer accepts this sign-in.` | Click **Sign in with ChatGPT again**. |
| `This model or request is not available on a ChatGPT plan.` | Click **Change model**, and select a different model. |
| `This sign-in was not started here, or it took longer than ten minutes.` | Start the sign-in again from the **Models** screen. |
| `ChatGPT could not check your plan usage just now. Try again in a minute.` | Try again after 1 minute. |

More cases are in [Troubleshooting](../troubleshooting.md).
