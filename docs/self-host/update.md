---
title: Update
description: How to update TellOffice to a newer version with git and pnpm or with Docker, what the update does to your data, and how to go back.
section: Run it for a team
order: 5
---

To update TellOffice, get the new source, build it and start the server again. The server changes the database to the new layout by itself when it starts. This page gives the procedure for each way to run TellOffice.

> **Caution:** Back up the data folder before each update. A newer version can change the layout of the database, and an older version cannot read the new layout. See [Back up and restore](back-up-and-restore.md).

## Before you update

1. Read what changed in the new version. The repository shows the changes.
2. Tell the team that TellOffice will stop for a short time.
3. Make sure that no agent run is in progress. A run that is in progress when the server stops shows as failed.
4. Back up the data folder.

## Update a source installation

Use this procedure if you start TellOffice with `pnpm start`.

1. Stop the server. Press Ctrl+C in its terminal.
2. Back up the data folder.
3. Go to the TellOffice folder.
4. Get the new source.

   ```sh
   git pull
   ```

5. Install the dependencies.

   ```sh
   pnpm install
   ```

6. Build and start the server.

   ```sh
   pnpm start
   ```

The command `pnpm start` builds the program first. Then it starts the server.

## Update a systemd service

Use this procedure if you run TellOffice as the service of [Run TellOffice on a server](run-on-a-server.md).

1. Stop the service.

   ```sh
   sudo systemctl stop telloffice
   ```

2. Back up the data folder.
3. Go to the TellOffice folder, for example `/opt/telloffice`.
4. Get the new source.

   ```sh
   git pull
   ```

5. Install the dependencies.

   ```sh
   pnpm install
   ```

6. Build the program.

   ```sh
   pnpm build
   ```

7. Start the service.

   ```sh
   sudo systemctl start telloffice
   ```

> **Caution:** Stop the server before you run `pnpm build`. The build replaces the files in `apps/server/dist` that the server uses.

## Update a Docker installation

This procedure uses the container name `telloffice` and the volume name `telloffice-data` from [Run TellOffice on a server](run-on-a-server.md).

1. Back up the data volume. See [Back up and restore](back-up-and-restore.md#with-docker).
2. Get the new image.

   ```sh
   docker pull ghcr.io/mvplab-ai/telloffice:latest
   ```

   If you build the image yourself, go to the TellOffice folder, do `git pull`, and then do `docker build -f docker/Dockerfile -t telloffice .`

3. Stop the old container.

   ```sh
   docker stop telloffice
   ```

4. Remove the old container. The data stays in the volume.

   ```sh
   docker rm telloffice
   ```

5. Start a new container with the same options as before.

   ```sh
   docker run -d --name telloffice --restart unless-stopped -p 4300:4300 -v telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
   ```

> **Caution:** Give the same `-v` option as before. If you give a different volume name, TellOffice starts with no files.

## What the update does to your data

- **The database.** When the server starts, it compares the layout version of the database with its own. If the database is older, the server changes it step by step. Each step is complete or it does not occur.
- **The files, the pictures and the model keys.** They stay as they are.
- **Agent runs.** A run that was in progress when the server stopped shows as failed, with the message "The server restarted while this run was working."
- **Undo.** After the server starts again, a run from before cannot be undone with **Undo**. The **Activity** panel shows the button **Restore the version before** for such a run.

## What the people on the team see

While the server is stopped, an open tab shows **Offline. Your edits are kept and sent when the server is back**. The edits go to the server when it starts again, if the tab stays open.

After the update, each open page finds the new version. A page looks for it each 60 seconds, and when you go back to the page. The page then shows this message:

```text
TellOffice was updated on this server. Your work is saved.
```

Select **Reload to update** to get the new version of the browser app.

<!-- screenshot: the notice "TellOffice was updated on this server. Your work is saved." with the Reload to update button -->

## Make sure that the update worked

1. Ask the server for its version.

   ```sh
   curl http://127.0.0.1:4300/api/health
   ```

2. Make sure that the answer contains `"ok":true`.
3. Compare the value of `build` with the value from before the update. After an update that changed the browser app, the value is different.
4. Open TellOffice in a browser. Make sure that your files show on the Home screen.
5. Open one doc. Make sure that the top of the page shows **Saved**.
6. Go to **Models**. Test one model with the **Test** button.

## Go back to the older version

TellOffice has no procedure that changes a database back to an older layout. To go back, you must restore the backup from before the update.

1. Stop the server.
2. Restore the backup of the data folder. See [Restore a backup](back-up-and-restore.md#restore-a-backup).
3. Get the older source. Replace `<version>` with the tag or the commit of the older version.

   ```sh
   git checkout <version>
   ```

4. Install the dependencies.

   ```sh
   pnpm install
   ```

5. Build and start the server as you did before.

> **Warning:** If you go back, you lose all the work from after the backup. Go back only when the new version does not work for you.

## If the update does not work

- If `pnpm install` gives an error about the Node version, install Node 22.13 or newer.
- If the server does not start, read its messages. With systemd, run `journalctl -u telloffice`. With Docker, run `docker logs telloffice`.
- For other problems, see [Troubleshooting](../troubleshooting.md).
