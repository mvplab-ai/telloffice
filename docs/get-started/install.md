---
title: Install TellOffice
description: Install TellOffice on your computer, start it, open it in a browser, stop it and update it.
section: Get started
order: 1
---

This page shows how to install TellOffice on your computer and start it. The procedure takes a few commands in a terminal. When you complete it, TellOffice is open in your browser.

## What you need

- A computer with macOS, Linux or Windows
- Git
- Node.js 22.13 or newer
- pnpm
- A current web browser

To see your Node.js version, do this command:

```sh
node --version
```

If the version is older than 22.13, install a newer version from <https://nodejs.org>. If you do not have pnpm, refer to <https://pnpm.io/installation>.

## Install and start

1. Open a terminal.
2. Get the source code.

   ```sh
   git clone https://github.com/deepmehta11/telloffice.git
   ```

3. Go into the folder.

   ```sh
   cd telloffice
   ```

4. Install the dependencies.

   ```sh
   pnpm install
   ```

5. Start TellOffice.

   ```sh
   pnpm start
   ```

   The command builds TellOffice and then starts the server. The terminal shows these lines:

   ```text
   TellOffice is running at http://127.0.0.1:4300
   Your files are kept in ./telloffice-data
   ```

6. Open <http://127.0.0.1:4300> in your browser. The Home screen shows the question **What should the agent make?**

<!-- screenshot: the Home screen immediately after the first start, with the notice that the agent needs a model -->

The agent cannot work until you connect a model. Continue with [Connect a model](connect-a-model.md).

## Where TellOffice keeps your data

TellOffice keeps all data in one folder. The default folder is `telloffice-data`, in the folder where you start TellOffice.

The data folder holds these items:

- Your files, with their tabs, comments and run history
- The pictures that you put in docs
- The models that you connect, with their keys in encrypted form
- The file `secret.key`, which unlocks the keys

To make a backup, copy the full data folder. Refer to [Back up and restore](../self-host/back-up-and-restore.md).

> **Caution:** Do not remove `secret.key` from the data folder. Without this file, TellOffice cannot read the model keys, and you must connect each model again.

To use a different folder, set `TELLOFFICE_DATA` before you start TellOffice:

```sh
TELLOFFICE_DATA=/path/to/my-data pnpm start
```

## Change the port

TellOffice listens on port `4300`. To use a different port, set `PORT`:

```sh
PORT=4400 pnpm start
```

Then open `http://127.0.0.1:4400`. All settings are in [Settings](../reference/settings.md).

## Stop TellOffice

1. Go to the terminal where TellOffice is in operation.
2. Press Ctrl+C.

The server stops. Your files stay in the data folder. An open file shows **Offline. Your edits are kept and sent when the server is back** until you start the server again.

## Update TellOffice

1. Stop TellOffice.
2. Get the new source code.

   ```sh
   git pull
   ```

3. Install the dependencies again.

   ```sh
   pnpm install
   ```

4. Start TellOffice.

   ```sh
   pnpm start
   ```

If a browser tab stays open through an update, it shows the message **TellOffice was updated on this server. Your work is saved.** Click **Reload to update**.

> **Note:** Make a backup of the data folder before you update.

## Try TellOffice without a model

TellOffice has a demo model with no AI in it. The demo model follows a fixed script, and it does not understand instructions. It lets you see how a run, **Keep** and **Undo** work.

1. Start TellOffice with the demo setting.

   ```sh
   TELLOFFICE_DEMO_MODEL=1 pnpm start
   ```

2. Open the **Models** screen.
3. Below **Provider**, click **Demo**.
4. Click **Add and test**.

## Start with Docker

Docker is a second way to start TellOffice. Use it when you put TellOffice on a server.

1. Build the image in the TellOffice folder.

   ```sh
   docker build -f docker/Dockerfile -t telloffice .
   ```

2. Start a container.

   ```sh
   docker run -p 4300:4300 -v telloffice-data:/data telloffice
   ```

3. Open <http://127.0.0.1:4300>.

The container keeps its data in the volume `telloffice-data`. For the full procedure, refer to [Run on a server](../self-host/run-on-a-server.md).

> **Warning:** Do not open the port to the internet without a password in front of it. TellOffice has no login. Refer to [Put a password in front](../self-host/put-a-password-in-front.md).

## If the start fails

If the terminal shows `Port 4300 is already in use. Set PORT to another number and try again.`, a different program uses the port. Set `PORT` to a different number. For other problems, refer to [Troubleshooting](../troubleshooting.md).
