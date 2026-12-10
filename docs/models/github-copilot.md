---
title: GitHub Copilot
description: Let the agent work on a GitHub Copilot plan. Install the add-on, sign in with the Copilot CLI, and click Use GitHub Copilot.
section: Models
order: 4
---

The button **Use GitHub Copilot** lets the agent work on a GitHub Copilot plan. This connection is different from the other sign-ins. You do not sign in through the browser. TellOffice uses the GitHub account that the server computer is signed in to.

GitHub Copilot support is an add-on. It is not in the standard install, because it includes a runtime from GitHub of approximately 245 MB.

> **Note:** This connection is new. The project tested it against a stand-in of the Copilot service, not yet with a real Copilot subscription. If it fails for you, use [a key](keys.md) and report the problem on GitHub.

> **Warning:** Connect a Copilot plan only on a TellOffice server that you alone use. A connected account belongs to the server, not to one person. Each person who can open the server uses the Copilot plan.

## What you need

- A GitHub account with an active Copilot subscription
- TellOffice installed from source, as in [Install TellOffice](../get-started/install.md)
- A terminal on the computer where TellOffice is installed

> **Note:** The Docker image does not include the Copilot add-on. Use the install from source.

## Step 1: Install the add-on

1. Stop TellOffice.
2. Open a terminal in the TellOffice folder.
3. Do this command:

   ```sh
   pnpm --filter @telloffice/agent add @microsoft/copilot-sdk
   ```

The download is approximately 245 MB.

## Step 2: Sign in to GitHub with the Copilot CLI

1. Install the Copilot CLI.

   ```sh
   npm install -g @github/copilot
   ```

2. Start it.

   ```sh
   copilot
   ```

3. Type `/login`, and press Enter.
4. Follow the instructions of the Copilot CLI to sign in to your GitHub account.

Do these steps on the server computer, as the same user that starts TellOffice.

## Step 3: Start TellOffice again

```sh
pnpm start
```

## Step 4: Connect

1. Open the **Models** screen.
2. In the panel **Sign in, with no key to paste**, click **Use GitHub Copilot**.

TellOffice makes sure of 3 things: the add-on is installed, the computer is signed in to GitHub, and the account can use Copilot. Then the list of connected models gets a row with the label **GitHub Copilot** and the GitHub user name. TellOffice tests the model immediately.

You approve nothing in the browser. The sign-in that you did in the Copilot CLI is the approval.

<!-- screenshot: the Models screen with a GitHub Copilot row that shows the model auto and a good test result -->

## Select the model

After you connect, the model is `auto`. With `auto`, Copilot selects the model.

To select your own model:

1. Click **Change model** on the row.
2. Select a model from the list. The list shows the models that your Copilot account can use.
3. Click **Use**.

If a model is not available for your account, a run fails with a message such as `The model "..." is not available on this Copilot account. Choose another model, or "auto".`

## How the agent works on Copilot

With Copilot, the runtime from GitHub operates the agent. TellOffice gives it only the document tools of TellOffice. The agent gets no shell, no file access and no web access through Copilot.

## Remove the connection

Click the remove button on the row. It has a bin icon.

TellOffice removes the row. The server computer stays signed in to GitHub. To end that sign-in, use the Copilot CLI.

## Limits

- TellOffice can have only 1 Copilot connection, for the account of the server computer.
- The connection serves all people who use the TellOffice server.
- The use counts toward the allowance of the Copilot plan.
- An organisation can have a policy that blocks the Copilot CLI. The connection then fails.

## Messages and what to do

| Message | What to do |
| --- | --- |
| `GitHub Copilot support is an add-on that is not installed on this server.` | Do [Step 1](#step-1-install-the-add-on), then start TellOffice again. |
| `You are not signed in to GitHub Copilot.` | Do [Step 2](#step-2-sign-in-to-github-with-the-copilot-cli), then click the button again. |
| `This GitHub account is signed in but is not allowed to use Copilot here.` | Make sure that the account has an active Copilot subscription at github.com/settings/copilot. For an organisation account, ask for a policy that enables Copilot CLI. |
| `The Copilot runtime for this computer was not found.` | Do `pnpm install` in the TellOffice folder, then start TellOffice again. |
| `The Copilot CLI on this computer is too old for this version of TellOffice.` | Do `npm install -g @github/copilot` to update it. |
| `Your Copilot allowance is used up for now.` | Wait for the allowance to reset, upgrade the plan, or use a different model. |
| `Copilot is limiting how fast this account can send requests.` | Wait 1 minute, then try again. |
| `This document is too large for the chosen model.` | Select a model with a larger context window, or work on a smaller part. |
| `Copilot did not finish in time.` | Try again, or ask for a smaller change. |
| `Could not reach GitHub Copilot.` | Make sure that the server computer has an internet connection. |

More cases are in [Troubleshooting](../troubleshooting.md).
