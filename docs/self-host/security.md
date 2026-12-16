---
title: Security
description: What TellOffice protects and what it does not, who can do what, how model keys are kept, what goes to the model provider, and how to report a security problem.
section: Run it for a team
order: 6
---

TellOffice is made for one person on one computer, or for a small team that trusts each other. It has no user accounts. It can ask for one shared password, the setting `TELLOFFICE_PASSWORD`. This page tells you what TellOffice protects, what it does not protect, and what you must do yourself.

## The short version

- TellOffice has no accounts. Each person who can open the address, or who knows the shared password, can do all things.
- By default, TellOffice listens only on the computer that it runs on.
- If you let other computers connect, you must use a password: set `TELLOFFICE_PASSWORD`, or put a proxy with a password in front. Use HTTPS with either. See [Settings](../reference/settings.md#telloffice_password) and [Put a password in front](put-a-password-in-front.md).
- A program can use an access key in place of the password. An access key can be limited to some files and to reading.
- Model keys are encrypted in the database. The key file is in the same data folder.
- The parts of a file that the agent reads go to the model provider that you connect.

## Who can do what

TellOffice has only one role. A person who can open the address can do each of these things:

- Read, change and delete each file.
- Open and download files.
- Give instructions to the agent, with each connected model.
- Add, change and remove connected models.
- Keep, undo and restore the work of the agent.

TellOffice does not record which person made a change. It has no audit log.

## Access keys for programs

An access key lets a program use the API. It does not open the browser app. You make an access key on the **Agents** screen, or with a request to `POST /api/keys`. See [Use TellOffice from a program](../use/use-the-api.md#give-a-program-an-access-key).

An access key has less power than the password:

- It cannot make, see or cancel access keys.
- It cannot add, change or remove a connected model, and it cannot use a sign-in route.
- A key with the access `read` cannot change a file.
- A key with a list of files can open only those files, and it cannot make a file.
- A key stops at its end date, if it has one.

TellOffice keeps only a SHA-256 digest of each access key. A person who reads the database cannot get a key from it. TellOffice shows a key one time, when you make it.

Know these limits of an access key:

- A key with the access `write` can start runs of the agent. Those runs use your model credit.
- Each key can read a picture, if the program knows the address of the picture. The address has a random name of 24 characters.
- On a server without a password, a program does not need a key. A key then limits only the program that sends it.

### Sign-in for an assistant

An assistant that cannot send a fixed key, for example a connector of a chat app, can sign in. The assistant sends you to a page of your TellOffice server. On that page you give the password of the server, and you select what the assistant can do. See [Connect an agent (MCP)](../use/connect-an-agent.md#sign-in-for-an-assistant).

- Sign-in is there only on a server with a password.
- A sign-in is an access key. It is in the list of `GET /api/keys`, and you end it with `DELETE /api/keys/<key id>`.
- The assistant gets a token that stops after 1 hour, and a second token to get the next one. The server keeps only a SHA-256 digest of each token.
- The assistant gets all the files of the server, to read or to read and change. To give an agent only some files, use an access key with a list of files.
- The page shows the name that the assistant gives, the website that the request comes from, and the website that the browser goes to after your answer. Read the 2 websites before you connect. An assistant can give a false name, but it cannot give a false website.
- TellOffice reads the description of an assistant from the web address that the assistant gives. It reads only an HTTPS address on the public internet, and never an address of your own network.

An agent that connects through MCP uses the path `/mcp`. It needs the same password or an access key, and the limits of the key apply to each of its tools. See [Connect an agent (MCP)](../use/connect-an-agent.md).

Give each program and each agent its own access key, with the smallest limits that it needs. Cancel a key when you stop the program: send `DELETE /api/keys/<key id>`.

> **Warning:** Do not open the TellOffice port to the public internet without a password. A stranger who finds the address can read your files and use your model credit.

## The default is the local computer only

With no settings, the server listens on `127.0.0.1` and port 4300. Programs on other computers cannot connect.

Other computers can connect only when you set `HOST` to `0.0.0.0` or to a network address. The Docker image sets `HOST=0.0.0.0`, because a container needs that. With Docker, the option `-p` decides who can connect. See [Run TellOffice on a server](run-on-a-server.md).

> **Caution:** On a computer that many people use, each program and each user of that computer can connect to `127.0.0.1:4300`. The default protects you from the network, not from other users of the same computer.

## Requests from other websites

A website that you visit in the same browser must not be able to use your TellOffice. TellOffice has one rule for that.

A browser adds an `Origin` header to a request that a website makes. TellOffice compares that header with the `Host` header of the request. If the 2 are different, TellOffice refuses the request:

- A request to a path under `/api/`, or to `/mcp`, gets the status 403 and the text "Requests from other sites are not allowed."
- A live connection on `/sync` is closed.

A request that has no `Origin` header is not checked. Thus this rule does not stop a program such as `curl`. It is not a login.

You can make an exception for a website that you control. The setting `TELLOFFICE_ALLOWED_ORIGINS` lists the websites whose pages can call the API. The exception applies only to paths under `/api/` and to `/mcp`, and not to the live connection. See [Settings](../reference/settings.md#telloffice_allowed_origins).

A reverse proxy must pass the original `Host` header, or this rule refuses the requests of your own team.

### A page that uses its own name for your computer

A page on a different website can point its own domain name at your computer. This attack has the name DNS rebinding. The browser then sends the same name in the `Origin` header and in the `Host` header, and the rule above does not stop the request.

TellOffice has a second rule for that. A server with no password accepts a request only when the `Host` header has `localhost`, an address in numbers, the name of the computer, or a name from the setting `TELLOFFICE_ALLOWED_HOSTS`. The rule applies to each path and to the live connection. Only `/api/health` stays open. See [Settings](../reference/settings.md#telloffice_allowed_hosts).

A server with a password does not use this rule. The page of the other website does not have the password. See [Put a password in front](put-a-password-in-front.md).

## Model keys and sign-ins

### How TellOffice keeps them

- TellOffice encrypts each model key before it writes the key to the database. It uses AES-256-GCM.
- The sign-in tokens of a ChatGPT sign-in are encrypted in the same way.
- The encryption key is the file `secret.key` in the data folder. TellOffice makes it at the first start, with 32 random bytes. Only the user that runs the server can read the file.
- The server never sends a key back to the browser. The **Models** screen learns only that a key is there.

### What this protects, and what it does not

The encryption protects the keys when a person gets only the database file. For example, a copy of `telloffice.db` without `secret.key` does not show the keys.

The encryption does not protect the keys from a person who can read the full data folder. The key file is in the same folder. Thus you must protect the data folder and each backup of it. See [Back up and restore](back-up-and-restore.md).

### Connected models belong to everyone

A connected model is not private to the person who connected it. Each person who can open TellOffice can use it.

- If you connect a key, each person uses the credit of that key.
- If you sign in with ChatGPT, each person uses your ChatGPT plan.
- If you connect GitHub Copilot, each person uses the GitHub account of the server.

On a server for a team, connect a key that the team pays for. Do not connect a personal plan.

When you remove a ChatGPT sign-in on the **Models** screen, TellOffice also tells OpenAI to end that sign-in. If OpenAI does not confirm it, the **Models** screen tells you so.

For the ways to connect a model, see [Keys](../models/keys.md), [Sign in with ChatGPT](../models/sign-in-with-chatgpt.md), [Sign in with OpenRouter](../models/sign-in-with-openrouter.md), [GitHub Copilot](../models/github-copilot.md) and [Local models](../models/local-models.md).

## What goes to the model provider

The agent runs on the server. For each instruction, the server sends these things to the provider of the model that you use:

- The instructions that tell the model how to work in TellOffice, and the descriptions of the agent tools.
- An outline of the open tab. The outline contains text from the tab.
- Your instruction.
- The text that you selected, if you selected some.
- The earlier messages of the comment thread, if you asked the agent in a comment.
- The results of the tools that the agent uses. A tool that reads a part of the tab returns the text of that part.
- The text of a different tab of the same file, if the agent reads it.

The server also sends a short test message when you select **Test** on the **Models** screen.

These things do not go to the provider through TellOffice:

- Files that the agent does not work on.
- Your other model keys.

What the provider does with the data depends on the provider and on your agreement with it. Read the terms of your provider.

To keep all data on your own computers, use a model that runs on your own computer or your own network. See [Local models](../models/local-models.md).

## Other outside connections

The source of TellOffice contains no address for usage statistics. The server connects to an outside address only in these cases:

| When | Where |
| --- | --- |
| The agent works, or you test a model | The address of that model provider |
| You ask for the model list on the **Models** screen | The address of that model provider |
| You sign in with OpenRouter | `openrouter.ai` |
| You sign in with ChatGPT, or you remove that sign-in | `auth.openai.com` |

The fonts of the browser app are part of the app. The browser does not get them from a different site.

> **Caution:** A person who can open TellOffice can add a model with an address of their choice. The server then sends requests to that address. On a server, this lets that person make the server connect to addresses on its own network.

## GitHub Copilot

The GitHub Copilot connection is an add-on that you install yourself. It starts a separate program on the server, with the GitHub sign-in of the server.

TellOffice gives that program only the TellOffice agent tools. It turns off the built-in tools of the program, such as the shell, the file tools and the web tools. It also replaces the instructions of the program with its own.

See [GitHub Copilot](../models/github-copilot.md).

## Pictures

People can put pictures in a doc. TellOffice accepts only these picture types: PNG, JPEG, GIF, WebP and SVG. A picture can be 10 MB at most.

TellOffice gives each picture a random name and keeps it in the folder `assets`. The server reads a picture only when the name has the correct form, so a request cannot read a different file.

An SVG picture can contain a script. To make such a picture safe, the server sends each picture with these headers:

| Header | What it does |
| --- | --- |
| `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` | The browser does not run scripts in the picture, and the picture cannot load other things. |
| `X-Content-Type-Options: nosniff` | The browser uses the picture type that the server gives. |

A picture address contains a random name of 24 characters. A person who knows the address and can connect to the server can get the picture.

## Files that people open

A file that a person opens in TellOffice goes to the server, and the server reads it. A damaged or hostile file must not stop the server. Thus the server has limits:

- A file can be 30 MB at most.
- An Excel file can be 300 MB at most after it is unpacked.
- Each part of a Word file can be 40 MB at most after it is unpacked.
- An Excel file can have 400,000 filled or formatted cells at most.

The server refuses a file that is larger. For all the limits, see [Limits](../reference/limits.md).

## What TellOffice does not have

Know these gaps before you put TellOffice on a server:

- No user accounts and no roles. The optional password is one password for all people. An access key limits a program, not a person.
- No sharing of one file with only some people.
- No audit log.
- No HTTPS in the server itself. Use a reverse proxy for HTTPS.
- No limit on the number of requests from one address. The sign-in page for an assistant stops after 5 wrong passwords, but a new sign-in gives 5 more.
- No encryption of the files in the database. Only model keys and sign-in tokens are encrypted.

To protect the files on the disk, use the disk encryption of your operating system.

## A list for a team server

1. Keep `HOST` at `127.0.0.1`, or publish the Docker port only on `127.0.0.1`.
2. Put a reverse proxy with HTTPS in front, and set `TELLOFFICE_PASSWORD` or let the proxy ask for a password.
3. Run the server as a user that has no other privileges.
4. Let only that user read the data folder.
5. Keep each backup as safe as the data folder.
6. Connect a model key that belongs to the team.
7. Set a spend limit for that key at the provider, if the provider has one.
8. Give each program its own access key with the smallest limits, and an end date.
9. Update TellOffice when a new version is available. See [Update](update.md).

## Report a security problem

Do not open a public issue for a security problem.

1. Go to the **Security** tab of the repository: <https://github.com/mvplab-ai/telloffice/security>.
2. Select **Report a vulnerability**.
3. Tell us what you found, how to see it, and which version you use.

This sends a private report to the maintainers. The project has no email address for reports. For the full policy, see [SECURITY.md](https://github.com/mvplab-ai/telloffice/blob/main/SECURITY.md).
