---
title: Settings
description: Every environment variable that TellOffice reads, with its default and an example.
section: Reference
order: 1
---

TellOffice has no settings file. The server reads its settings from environment variables when it starts. Each setting has a default, so TellOffice starts with no settings at all.

The connected models are not settings of the server. You add them on the **Models** screen, and TellOffice keeps them in the data folder. See [Connect a model](../get-started/connect-a-model.md).

## How to give a setting

Put the setting before the command, on the same line:

```sh
PORT=8080 pnpm start
```

To give more than one setting, put a space between them:

```sh
HOST=0.0.0.0 PORT=8080 TELLOFFICE_DATA=/var/lib/telloffice node apps/server/dist/telloffice.mjs
```

With Docker, use the option `-e` for each setting:

```sh
docker run -e PORT=8080 -p 8080:8080 -v telloffice-data:/data ghcr.io/mvplab-ai/telloffice:latest
```

In a systemd service file, use one `Environment=` line for each setting. See [Run TellOffice on a server](../self-host/run-on-a-server.md).

A setting is read only when the server starts. To change a setting, stop the server and start it again.

## Settings of the server

| Setting | Default | What it does |
| --- | --- | --- |
| `PORT` | `4300` | The port that the server listens on. |
| `HOST` | `127.0.0.1` | The network address that the server listens on. |
| `TELLOFFICE_DATA` | `./telloffice-data` | The folder for the database, the key file and the pictures. |
| `TELLOFFICE_PASSWORD` | Not set | A password that the browser asks for before TellOffice opens. |
| `TELLOFFICE_ALLOWED_HOSTS` | Not set | More names for this server, when it has no password. |
| `TELLOFFICE_ALLOWED_ORIGINS` | Not set | The websites whose pages can call the API from a browser. |
| `TELLOFFICE_WEB` | Found automatically | The folder that contains the built browser app. |
| `TELLOFFICE_DEMO_MODEL` | Not set | The value `1` adds a demo model that needs no key. |

### `PORT`

The port for the browser app, the API and the live connection. All 3 use the same port.

If a different program uses the port, the server stops with this message:

```text
Port 4300 is already in use. Set PORT to another number and try again.
```

### `HOST`

The network address that the server listens on.

| Value | Who can connect |
| --- | --- |
| `127.0.0.1` (the default) | Only programs on the same computer. |
| `0.0.0.0` | Each computer that can get to this computer on the network. |
| An address of this computer | Only computers that can get to that address. |

> **Warning:** With `HOST=0.0.0.0`, each person on the network can open TellOffice. TellOffice has no login. Before you change `HOST`, read [Security](../self-host/security.md).

### `TELLOFFICE_DATA`

The folder that holds all the data of TellOffice. The server makes the folder if it is not there.

A path that is not a full path starts at the folder that you start the server from. Thus the default, `./telloffice-data`, is a different folder when you start the server from a different folder. On a server, give a full path.

For the content of the folder, see [Back up and restore](../self-host/back-up-and-restore.md).

### `TELLOFFICE_PASSWORD`

A password for the server. When you set it, the browser shows its own sign-in box before TellOffice opens. Type the password in the password field. The user name can be any text.

```sh
TELLOFFICE_PASSWORD="choose a long password" HOST=0.0.0.0 pnpm start
```

All the people on the team use the same password. TellOffice does not make accounts. Each person who knows the password can read and change each file, and can use the models that you connect.

The check applies to each address of the server, including the live connection on `/sync`. Only `/api/health` stays open, so that a hosting service can see that the server runs. That address shows only the name and the version.

> **Caution:** Use the password only with HTTPS. Without HTTPS, other people on the network can read the password. A hosting service such as Render or Fly gives HTTPS. On your own server, put a proxy with HTTPS in front. See [Put a password in front](../self-host/put-a-password-in-front.md).

If `HOST` lets other computers connect and the password is not set, the server shows a warning when it starts.

### `TELLOFFICE_ALLOWED_HOSTS`

More names that a request can use for this server. Give each name without a port, with commas between them.

```sh
TELLOFFICE_ALLOWED_HOSTS="office.example.com" pnpm start
```

This setting has an effect only on a server with no `TELLOFFICE_PASSWORD`. Such a server accepts a request only if the `Host` header of the request has one of these:

- `localhost`, or a name that ends in `.localhost`.
- An address in numbers, for example `127.0.0.1` or `192.168.1.20`.
- The name of the computer, also with `.local` at the end.
- A name from this setting.

A request with a different name gets the status 403. The path `/api/health` stays open.

The check stops an attack with the name DNS rebinding. In that attack, a page on a different website points its own name at your computer. The browser then lets the page read your files. The page cannot use `localhost` or an address in numbers as its name, so the check stops it. A server with a password does not need the check, because the page does not have the password.

You need this setting when a proxy or a tunnel gives the server a domain name, and the proxy asks for the password. See [Put a password in front](../self-host/put-a-password-in-front.md).

This setting came after version 0.2.0. A server that people open by a domain name, with no `TELLOFFICE_PASSWORD`, needs it after the update.

### `TELLOFFICE_ALLOWED_ORIGINS`

The websites whose pages can call the API from a browser. Give the address of each website, with commas between them. An address has the scheme, the host and the port, and no path.

```sh
TELLOFFICE_ALLOWED_ORIGINS="https://app.example.com,http://localhost:5173" pnpm start
```

This setting is new in version 0.2.0.

Without this setting, TellOffice refuses each request that a page of a different website makes. See [Requests from other websites](../self-host/security.md#requests-from-other-websites).

With this setting, a page of a listed website can use each route under `/api/`, and the MCP server on `/mcp`. All other websites stay blocked. The setting does not apply to the live connection on `/sync`.

A listed website still needs the password of the server or an access key, when the server has a password. The page must send it in the `Authorization` header of each request. The browser does not send a saved password for the page.

> **Caution:** On a server without a password, a page of a listed website can read and change each file of each person who opens that page on the same network. List only a website that you control.

You cannot list all websites with one value. TellOffice does not accept `*`.

### `TELLOFFICE_WEB`

The folder that contains the built browser app. The folder must contain the file `index.html`.

Usually you do not set this. If it is not set, the server looks in 2 places:

1. A folder `web` next to the server file. The build puts the browser app there.
2. The folder `apps/web/dist`, when you run the server from the source.

If the server finds no browser app, the address `/` shows this text, and the API still works:

```text
TellOffice server is running. The browser app has not been built yet: run "pnpm build".
```

### `TELLOFFICE_DEMO_MODEL`

The value `1` lets you add a demo model on the **Models** screen. The demo model is a script, not a language model. It needs no key and no network.

Use it to see how TellOffice works before you connect a model, and for development. Do not use it for real work. Each other value, and no value, turns the demo model off.

```sh
TELLOFFICE_DEMO_MODEL=1 pnpm start
```

## Values in the Docker image

The file `docker/Dockerfile` sets 3 settings in the image. It does not set `TELLOFFICE_PASSWORD`:

| Setting | Value in the image |
| --- | --- |
| `HOST` | `0.0.0.0` |
| `PORT` | `4300` |
| `TELLOFFICE_DATA` | `/data` |

## Settings for development

These settings are for people who change the code of TellOffice.

### `PORT` with `pnpm dev`

The command `pnpm dev` starts 2 programs: the server, and a development server for the browser app on port 4301. The development server sends the paths `/api` and `/sync` to the server on `127.0.0.1` and the port in `PORT`. It keeps the `Host` header of the browser, so that the server accepts the requests. The port 4301 is fixed.

See [Development setup](../contribute/development-setup.md).

### Settings of the model checks

The commands `pnpm check:model` and `pnpm check:model:sheet` do real instructions with a real model. They read these settings:

| Setting | Default | What it does |
| --- | --- | --- |
| `MODEL_NAME` | None. You must give it. | The name of the model, as the provider writes it. |
| `MODEL_KIND` | `openai-compatible` | The provider type: `anthropic`, `openai` or `openai-compatible`. |
| `MODEL_BASE_URL` | `http://localhost:11434/v1` for `openai-compatible` | The address of the provider. |
| `MODEL_KEY` | No key | The key for the provider. |
| `MODEL_EFFORT` | `default` | How much the model thinks before it writes: `default`, `low` or `none`. |
| `LONG` | Not set | With a value, `pnpm check:model` adds one step that asks for a long text. |

If `MODEL_NAME` is not set, the command stops with the message "Set MODEL_NAME to the model to check."

See [Tests](../contribute/tests.md).

## Other variables

TellOffice reads the standard variable `PATH` in one case. When the GitHub Copilot add-on cannot start its own program, TellOffice looks for a program with the name `copilot` in the folders of `PATH`.

Some error messages of the GitHub Copilot connection name the variable `COPILOT_CLI_PATH`. The code of TellOffice does not read that variable. See [GitHub Copilot](../models/github-copilot.md).

## What is not a setting

- **A login or a password.** TellOffice has none. See [Put a password in front](../self-host/put-a-password-in-front.md).
- **HTTPS.** The server speaks only HTTP. Use a reverse proxy for HTTPS.
- **The model.** You select the model on the **Models** screen.
- **The limits.** The limits are fixed in the code. See [Limits](limits.md).
