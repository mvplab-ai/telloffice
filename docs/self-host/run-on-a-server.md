---
title: Run TellOffice on a server
description: How to run TellOffice for a team with Docker or with Node, where the data goes, and how to start it when the server starts.
section: Run it for a team
order: 1
---

TellOffice is one program. It listens on one port and it keeps all its data in one folder. This page tells you how to run it on a server, so that the people on your team can open it in a browser.

> **Warning:** Do not put TellOffice on the public internet without a password. TellOffice has no accounts. Each person who can open the address can read and change each file, and can use the models that you connect. Set `TELLOFFICE_PASSWORD`, or see [Put a password in front](put-a-password-in-front.md).

To run TellOffice on a hosting service such as Render or Fly, see [Deploy to a hosting service](deploy-to-a-host.md).

## Before you start

You need these items:

- A server that the people on your team can get to. A small Linux server is sufficient.
- Docker, or Node 22.13 or newer with pnpm. The sections below give the procedure for each.
- `git`, to get the source, if you build the image yourself or use Node.
- A model for the agent. You connect the model after the server starts. See [Connect a model](../get-started/connect-a-model.md).

If you want TellOffice only on your own computer, see [Install](../get-started/install.md).

## The 3 settings for a server

TellOffice reads its settings from environment variables. Each setting has a default. These 3 settings are important on a server.

| Setting | Default | What it does |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | The network address that the server listens on. With the default, only the same computer can connect. Set it to `0.0.0.0` to let other computers connect. |
| `PORT` | `4300` | The port that the server listens on. |
| `TELLOFFICE_DATA` | `./telloffice-data` | The folder that holds the files, the settings and the model keys. |

For all the settings, see [Settings](../reference/settings.md).

## Run it with Docker

The project publishes an image for each release at `ghcr.io/mvplab-ai/telloffice`. The image works on Intel and ARM computers. Each change to the project starts the image, makes a file, starts the image again and finds the file, before the image is published.

| Tag | What it is |
| --- | --- |
| `latest` | The newest release. |
| `0.1.0`, `0.1` | A specific release. Use a specific release on a server, so that an update occurs only when you choose. |
| `edge` | The newest change on the main branch. It is not a release. |

1. Start a container.

   ```sh
   docker run -p 4300:4300 -v telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
   ```

2. Open `http://<address of the server>:4300` in a browser.
3. Go to **Models** and connect a model.

<!-- screenshot: the Home screen in a browser, opened from the address of a server -->

### Build the image yourself

To build the image from the source, do these commands. Then use the name `telloffice` in place of `ghcr.io/mvplab-ai/telloffice:latest`.

```sh
git clone https://github.com/mvplab-ai/telloffice.git
cd telloffice
docker build -f docker/Dockerfile -t telloffice .
```

### What the image contains

The file `docker/Dockerfile` makes the image in 2 stages. The first stage installs the dependencies and builds TellOffice. The second stage keeps only the built program on the image `node:24-slim`.

The image sets these values:

| Setting | Value in the image |
| --- | --- |
| `HOST` | `0.0.0.0` |
| `PORT` | `4300` |
| `TELLOFFICE_DATA` | `/data` |

The image declares `/data` as a volume and port 4300 as the port of the program.

The program does not run as `root`. When the container starts, it gives the folder `/data` to the user `node`, and then it starts TellOffice as `node`. The image also has a health check on `/api/health`, so `docker ps` shows `healthy` when TellOffice answers.

To add the password, give `TELLOFFICE_PASSWORD` with the option `-e`:

```sh
docker run -p 4300:4300 -e TELLOFFICE_PASSWORD="choose a long password" -v telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
```

### Keep the data

The option `-v telloffice-data:/data` puts the data in a Docker volume with the name `telloffice-data`. The data stays in the volume when you remove the container.

> **Caution:** If you start the container without the `-v` option, Docker makes a new volume with a random name each time. Your files are then difficult to find. Always give the `-v` option.

To keep the data in a folder of the server, give the folder in the `-v` option:

```sh
docker run -p 4300:4300 -v /srv/telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
```

### Run the container in the background

To keep the container in operation after you close the terminal, add 3 options:

```sh
docker run -d --name telloffice --restart unless-stopped -p 4300:4300 -v telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
```

- `-d` runs the container in the background.
- `--name telloffice` gives the container a name.
- `--restart unless-stopped` starts the container again after a failure and after the server starts.

To stop the container, run `docker stop telloffice`.

### Use the container behind a reverse proxy

If a reverse proxy on the same server asks for the password, publish the port only on the server itself:

```sh
docker run -d --name telloffice --restart unless-stopped -p 127.0.0.1:4300:4300 -v telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
```

Then other computers cannot connect to port 4300 directly. They must go through the proxy.

### What does not work in the image

GitHub Copilot does not work in the image. The image contains only the built program. It does not contain the GitHub Copilot add-on or a GitHub sign-in. Use a different way to connect a model.

## Run it with Node

Use this procedure if you do not want Docker.

1. Install Node 22.13 or newer.
2. Install pnpm. The file `package.json` names the version that the project uses: pnpm 11.1.1.
3. Get the source.

   ```sh
   git clone https://github.com/mvplab-ai/telloffice.git
   cd telloffice
   ```

4. Install the dependencies.

   ```sh
   pnpm install
   ```

5. Build the program.

   ```sh
   pnpm build
   ```

6. Start the server. Give the data folder as a full path.

   ```sh
   HOST=0.0.0.0 TELLOFFICE_DATA=/var/lib/telloffice node apps/server/dist/telloffice.mjs
   ```

The server shows these lines when it is ready:

```text
  TellOffice is running at http://localhost:4300
  Your files are kept in /var/lib/telloffice
```

To stop the server, press Ctrl+C.

> **Note:** The default data folder is `./telloffice-data`. The server makes it in the folder that you start the server from. On a server, always set `TELLOFFICE_DATA` to a full path. Then the data folder does not change when you start the server from a different folder.

### What the build makes

The command `pnpm build` makes the folder `apps/server/dist`. The folder contains 2 items:

- `telloffice.mjs` is the server as one file.
- `web` is the browser app.

The server needs only this folder and Node. The Dockerfile copies only this folder into the image.

### If the port is not free

If a different program uses the port, the server stops with this message:

```text
Port 4300 is already in use. Set PORT to another number and try again.
```

Set `PORT` to a free port and start the server again.

## Start TellOffice when the server starts

On a Linux server with systemd, a service file starts TellOffice when the server starts. It also starts TellOffice again after a failure.

> **Note:** This service file is an example. The project did not test it on each Linux system. Change the paths and the user name for your server.

1. Make a user that has no other privileges.

   ```sh
   sudo useradd --system --create-home --home-dir /var/lib/telloffice telloffice
   ```

2. Put the built source in `/opt/telloffice`. Do the steps of [Run it with Node](#run-it-with-node) in that folder, but do not start the server.
3. Make the file `/etc/systemd/system/telloffice.service` with this content:

   ```ini
   [Unit]
   Description=TellOffice
   After=network.target

   [Service]
   Type=simple
   User=telloffice
   WorkingDirectory=/opt/telloffice
   Environment=HOST=127.0.0.1
   Environment=PORT=4300
   Environment=TELLOFFICE_DATA=/var/lib/telloffice
   ExecStart=/usr/bin/node /opt/telloffice/apps/server/dist/telloffice.mjs
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

4. Make sure that `/usr/bin/node` is the path of Node on your server. The command `which node` shows the path.
5. Tell systemd to read the new file.

   ```sh
   sudo systemctl daemon-reload
   ```

6. Start the service now and at each start of the server.

   ```sh
   sudo systemctl enable --now telloffice
   ```

7. Make sure that the service is in operation.

   ```sh
   systemctl status telloffice
   ```

The example sets `HOST=127.0.0.1`, for use behind a reverse proxy on the same server. If you have no reverse proxy, set `HOST=0.0.0.0` and read the warning at the top of this page.

To read the messages of the server, run `journalctl -u telloffice`.

When systemd stops the service, TellOffice stops each agent run, closes the live connections and closes the database.

## Sign in to a model from a different computer

Some ways to connect a model send your browser to the provider and back.

- **ChatGPT** sends the browser back to an address that starts with `http://127.0.0.1`. When your browser is on a different computer than the server, that page cannot open. Copy the full address from the address bar and paste it on the **Models** screen. See [Sign in with ChatGPT](../models/sign-in-with-chatgpt.md).
- **OpenRouter** sends the browser back only to an address that starts with `https://`, or to a local address such as `http://localhost:4300`. In other cases, the **Models** screen asks you to paste a code. See [Sign in with OpenRouter](../models/sign-in-with-openrouter.md).
- **GitHub Copilot** uses the GitHub sign-in of the server, not of your computer. See [GitHub Copilot](../models/github-copilot.md).

## Set the firewall

Open only the ports that the team needs.

- **With a reverse proxy on the same server:** keep `HOST=127.0.0.1`. Open only the ports of the proxy, usually 443 and 80. Do not open port 4300.
- **On a private network without a proxy:** open port 4300 only for the addresses of that network.

This example for the `ufw` firewall opens port 4300 for one private network. Change the network address to your network.

```sh
sudo ufw allow from 192.168.1.0/24 to any port 4300 proto tcp
```

If your server is at a cloud provider, the provider usually has a firewall too. Set the same rules there.

## Make sure that the server works

1. On the server, ask for the health of the program.

   ```sh
   curl http://127.0.0.1:4300/api/health
   ```

2. Make sure that the answer looks like this:

   ```text
   {"ok":true,"name":"TellOffice","version":"0.0.1","build":"3f9a1c0b7d2e"}
   ```

   The values of `version` and `build` can be different on your server.

3. From a different computer, open the address of the server in a browser.
4. Make sure that the Home screen shows.
5. Make a doc and type some text. Make sure that the top of the page shows **Saved**.

If the top of the page shows **Opening** and the doc does not show, the live connection on the path `/sync` does not get through. See [Put a password in front](put-a-password-in-front.md) and [Troubleshooting](../troubleshooting.md).

## What to do next

- [Put a password in front](put-a-password-in-front.md)
- [Back up and restore](back-up-and-restore.md)
- [Update](update.md)
- [Security](security.md)
