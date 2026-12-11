---
title: Back up and restore
description: What the data folder contains, how to make a safe copy of it, how to put a copy back, and what you lose if the key file is lost.
section: Run it for a team
order: 4
---

TellOffice keeps all its data in one folder. To back up TellOffice, copy that folder. This page tells you what the folder contains, how to copy it safely, and how to put a copy back.

## Where the data folder is

| How you run TellOffice | Data folder |
| --- | --- |
| With `pnpm start` or with Node, and no setting | `telloffice-data`, in the folder that you start the server from |
| With the setting `TELLOFFICE_DATA` | The folder that the setting names |
| With Docker, as the Dockerfile sets it | `/data` in the container. The option `-v telloffice-data:/data` keeps it in the Docker volume `telloffice-data`. |

When the server starts, it shows the folder:

```text
  Your files are kept in ./telloffice-data
```

## What the data folder contains

| Item | What it is |
| --- | --- |
| `telloffice.db` | The database. It is one SQLite file. |
| `telloffice.db-wal` and `telloffice.db-shm` | Work files of the database. They are there while the server runs. They are part of the database. |
| `secret.key` | The key that decrypts the model keys. It is 32 bytes. Only the user that runs the server can read it. |
| `assets` | A folder with the pictures that people put in docs. Each picture is one file. |
| `host-id` | A random name for this installation. TellOffice makes it at the first sign-in with ChatGPT. If you did not sign in with ChatGPT, the file is not there. |

The database holds these things:

- The files and their tabs.
- The content of each tab, with its comments.
- A copy of each tab from before each agent run.
- The list of agent runs that the **Activity** panel shows.
- The connected models. The model keys and the sign-in tokens are encrypted.

TellOffice keeps nothing outside the data folder, with one exception. A GitHub Copilot sign-in belongs to the GitHub account of the computer, not to TellOffice.

> **Caution:** A backup contains the encrypted model keys and the key that decrypts them. A person who gets the backup can read your model keys and your files. Keep each backup in a safe place.

## Back up with the server stopped

This is the safe procedure. Use it unless you cannot stop the server.

1. Make sure that no agent run is in progress.
2. Stop the server.
3. Copy the full data folder. This example makes one compressed file with the date in its name.

   ```sh
   tar -czf telloffice-backup-2026-12-10.tar.gz telloffice-data
   ```

4. Start the server again.
5. Put the copy on a different computer or a different disk.

Copy the full folder. Do not copy only `telloffice.db`. The files need `secret.key` and `assets` too.

### With Docker

> **Note:** The project does not test the Docker image yet. This procedure uses the container name `telloffice` and the volume name `telloffice-data` from [Run TellOffice on a server](run-on-a-server.md).

1. Stop the container.

   ```sh
   docker stop telloffice
   ```

2. Copy the volume into one compressed file in the current folder.

   ```sh
   docker run --rm -v telloffice-data:/data -v "$PWD":/backup node:24-slim tar -czf /backup/telloffice-backup.tar.gz -C /data .
   ```

3. Start the container again.

   ```sh
   docker start telloffice
   ```

If you keep the data in a folder of the server instead of a volume, copy that folder as in the procedure above.

## Back up while the server runs

> **Caution:** Do not copy `telloffice.db` with `cp`, `rsync` or `tar` while the server runs. The server writes to the database while you copy, and the copy can be damaged.

To copy the database safely while the server runs, use the backup command of the `sqlite3` program. This command makes a correct copy of a database that is in use.

1. Make a folder for the backup.

   ```sh
   mkdir telloffice-backup
   ```

2. Copy the database with `sqlite3`.

   ```sh
   sqlite3 telloffice-data/telloffice.db ".backup 'telloffice-backup/telloffice.db'"
   ```

3. Copy the key file.

   ```sh
   cp -p telloffice-data/secret.key telloffice-backup/
   ```

4. Copy the pictures.

   ```sh
   cp -Rp telloffice-data/assets telloffice-backup/
   ```

5. If the file `host-id` is in the data folder, copy it too.

   ```sh
   cp -p telloffice-data/host-id telloffice-backup/
   ```

The files `secret.key` and `host-id` do not change after TellOffice makes them. A picture file does not change after TellOffice stores it. Thus it is safe to copy them while the server runs.

The server saves an open tab a short time after each change, at most 4 seconds later. A change that is newer than that can be absent from the backup.

## Make sure that a backup is good

A backup that you did not test is not a backup. Test a backup on a different port and with a copy of the data.

1. Unpack the backup into a new folder, for example `restore-test`.
2. Start a second server on that folder and on a free port.

   ```sh
   PORT=4399 TELLOFFICE_DATA=./restore-test node apps/server/dist/telloffice.mjs
   ```

3. Open `http://127.0.0.1:4399` in a browser.
4. Make sure that your files show on the Home screen.
5. Open one doc that has a picture. Make sure that the picture shows.
6. Stop the second server.
7. Delete the folder `restore-test`.

> **Caution:** The second server can use your connected models. Do not give it instructions for the agent unless you want to use model credit.

## Restore a backup

1. Stop the server.
2. Move the current data folder to a different name. Do not delete it yet.

   ```sh
   mv telloffice-data telloffice-data-old
   ```

3. Unpack the backup in the same place, so that the data folder has its usual name.

   ```sh
   tar -xzf telloffice-backup-2026-12-10.tar.gz
   ```

4. Make sure that the folder contains `telloffice.db`, `secret.key` and `assets`.
5. Make sure that the user that runs the server owns the folder and its files.
6. Start the server.
7. Open TellOffice in a browser. Make sure that your files show on the Home screen.
8. Go to **Models**. Test one model with the **Test** button.
9. When all is correct, delete the folder `telloffice-data-old`.

### Restore with Docker

This procedure puts the backup in a new volume, so that the old volume stays as it is.

1. Stop the container.

   ```sh
   docker stop telloffice
   ```

2. Remove the container. The old volume stays.

   ```sh
   docker rm telloffice
   ```

3. Unpack the backup into a new volume with the name `telloffice-data-restored`. Run the command in the folder of the backup file.

   ```sh
   docker run --rm -v telloffice-data-restored:/data -v "$PWD":/backup node:24-slim tar -xzf /backup/telloffice-backup.tar.gz -C /data
   ```

4. Start a container with the new volume.

   ```sh
   docker run -d --name telloffice --restart unless-stopped -p 4300:4300 -v telloffice-data-restored:/data ghcr.io/mvplab-ai/telloffice:latest
   ```

5. Open TellOffice in a browser. Make sure that your files show on the Home screen.

> **Caution:** Do not put an old `telloffice.db` in a folder that still has `telloffice.db-wal` and `telloffice.db-shm` files from a different database. The database can become damaged. Step 2 prevents this, because it moves the full folder away.

### What is different after a restore

- The files are as they were at the time of the backup. Later changes are gone.
- You cannot undo an agent run from before the restore with **Undo**. For such a run, the **Activity** panel shows the button **Restore the version before**.
- An agent run that was in progress at the time of the backup shows as failed.

## Move TellOffice to a different server

1. Back up the data folder on the old server, with the server stopped.
2. Install TellOffice on the new server. Use the same version as on the old server, or a newer version. See [Run TellOffice on a server](run-on-a-server.md).
3. Put the data folder on the new server, as in [Restore a backup](#restore-a-backup).
4. Start TellOffice on the new server.
5. Go to **Models** and test each model.

> **Caution:** Do not open a data folder with an older version of TellOffice than the version that wrote it. A newer version changes the layout of the database, and an older version cannot read the new layout.

Two types of connected model need work after a move:

- **GitHub Copilot.** The sign-in belongs to the old computer. Set up GitHub Copilot again on the new server. See [GitHub Copilot](../models/github-copilot.md).
- **A local model.** A model address such as `http://localhost:11434/v1` points to the server itself. Make sure that the model runs on the new server, or change the address. See [Local models](../models/local-models.md).

Test a ChatGPT sign-in after the move too. If the test fails, select **Sign in with ChatGPT again**.

## If you lose `secret.key`

The file `secret.key` decrypts the model keys and the sign-in tokens in the database. It does not encrypt your files.

If you have the database but not `secret.key`:

- Your files, tabs, comments and pictures are all there. You lose none of them.
- TellOffice makes a new `secret.key` when it starts.
- The connected models stay in the list on the **Models** screen, but TellOffice cannot read their keys. The agent gives an error when it uses one of them.

To correct this, connect each model again:

1. Go to **Models**.
2. Remove each model that has a key, and each model from an OpenRouter sign-in.
3. Add each model again with its key, or sign in with OpenRouter again.
4. Test each model.

> **Caution:** In this version, TellOffice cannot remove a ChatGPT sign-in when it cannot read the tokens of that sign-in. A new ChatGPT sign-in also fails while the old one is in the list. To prevent this problem, keep `secret.key` in each backup.

If `secret.key` is there but its size is not 32 bytes, the server does not start. It shows a message that the file is damaged. Put back the `secret.key` from a backup.

## How frequently to back up

Back up at an interval that agrees with the work that you can lose. For a team that uses TellOffice each day, back up each day. Always back up before an [update](update.md).
