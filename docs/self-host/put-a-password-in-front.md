---
title: Put a password in front
description: How to put a reverse proxy that asks for a password in front of TellOffice, with full examples for Caddy and nginx and an outline for Cloudflare Tunnel.
section: Run it for a team
order: 3
---

TellOffice has no accounts. To let a team use it across a network, the team needs a password. You can get it in 2 ways:

- **The setting `TELLOFFICE_PASSWORD`.** TellOffice itself asks for one shared password. This is the shortest way. You still need HTTPS: on your own server, put a proxy with HTTPS in front, as this page shows, but without the password part. See [Settings](../reference/settings.md#telloffice_password).
- **A reverse proxy that asks for the password.** The proxy asks before it sends a request to TellOffice. Use this way when you want a different password for each person, or a sign-in with email.

This page gives 3 ways to put a proxy in front.

| Way | Use it when |
| --- | --- |
| [Caddy](#caddy-with-a-password) | You want the shortest configuration. Caddy gets the HTTPS certificate for you. |
| [nginx](#nginx-with-a-password) | You already use nginx. |
| [Cloudflare Tunnel with Access](#cloudflare-tunnel-with-access) | You do not want to open a port on the server, or you want each person to sign in with their own email address. |

> **Note:** The project did not test these examples on a server. They use the documented options of each tool. Make sure that they work on your server before the team uses them.

## What the proxy must do

All 3 ways must obey the same 6 rules.

1. **Send all paths to TellOffice.** TellOffice uses `/api/`, `/assets/`, `/auth/` and `/sync`, and page addresses such as `/f/...` and `/models`. Do not send only some of them.
2. **Pass the WebSocket on `/sync`.** Each open tab keeps a WebSocket connection on the path `/sync`. Without it, a doc or a sheet does not open.
3. **Keep the `Host` header.** TellOffice compares the `Origin` header of the browser with the `Host` header. If they are different, TellOffice refuses the request.
4. **Use HTTPS.** With a password in the browser, the browser sends the password with each request. Without HTTPS, other people on the network can read it.
5. **Let a request body of 30 MB through.** A file that a person opens in TellOffice can be as large as 30 MB.
6. **Tell TellOffice its name.** If the proxy asks for the password and TellOffice has no `TELLOFFICE_PASSWORD`, set `TELLOFFICE_ALLOWED_HOSTS` to the domain name, for example `office.example.com`. Without a password of its own, TellOffice accepts only `localhost`, an address in numbers and the names in that setting. See [Settings](../reference/settings.md#telloffice_allowed_hosts).

Also keep TellOffice itself away from the network. Leave `HOST` at its default, `127.0.0.1`. Then the proxy is the only way in. With Docker, publish the port as `127.0.0.1:4300:4300`. See [Run TellOffice on a server](run-on-a-server.md).

### How you know that a rule is broken

| What you see | Rule that is broken |
| --- | --- |
| The Home screen shows. A doc stays on **Opening**. | Rule 2 or rule 3 |
| The server answers with the status 403 and the text "Requests from other sites are not allowed." | Rule 3 |
| A large file does not open, and the proxy answers with the status 413. | Rule 5 |
| The server answers with the status 403 and the text "This server does not accept requests for the name ..." | Rule 6 |

## Caddy with a password

Caddy passes the `Host` header and the WebSocket without more configuration. For a public domain name, Caddy also gets the HTTPS certificate.

1. Make a hash of the password. Caddy asks you for the password.

   ```sh
   caddy hash-password
   ```

2. Copy the hash that the command shows.
3. Put this configuration in your `Caddyfile`. Change the domain name, the user name and the hash.

   ```text
   office.example.com {
       basic_auth {
           team <the hash from step 1>
       }
       reverse_proxy 127.0.0.1:4300
   }
   ```

4. Load the configuration. Run this command in the folder of the `Caddyfile`.

   ```sh
   caddy reload
   ```

5. Open `https://office.example.com` in a browser.
6. Make sure that the browser asks for a user name and a password.
7. Open a doc. Make sure that the top of the page shows **Saved**.

To give each person their own password, add one line for each person in the `basic_auth` block.

> **Note:** Caddy before version 2.8 names this directive `basicauth`.

## nginx with a password

nginx needs more lines, because its defaults do not obey rules 2, 3 and 5.

1. Make the password file. The command asks you for the password.

   ```sh
   sudo htpasswd -c /etc/nginx/telloffice.htpasswd team
   ```

   The command `htpasswd` is in the package `apache2-utils` on Debian and Ubuntu, and in `httpd-tools` on Fedora and RHEL.

2. Put this configuration in a file that nginx reads, for example `/etc/nginx/conf.d/telloffice.conf`. Change the domain name and the paths of the certificate.

   ```nginx
   map $http_upgrade $connection_upgrade {
       default upgrade;
       ''      close;
   }

   server {
       listen 443 ssl;
       server_name office.example.com;

       ssl_certificate     /etc/ssl/certs/office.example.com.pem;
       ssl_certificate_key /etc/ssl/private/office.example.com.key;

       auth_basic           "TellOffice";
       auth_basic_user_file /etc/nginx/telloffice.htpasswd;

       client_max_body_size 30m;

       location / {
           proxy_pass         http://127.0.0.1:4300;
           proxy_http_version 1.1;
           proxy_set_header   Host $http_host;
           proxy_set_header   Upgrade $http_upgrade;
           proxy_set_header   Connection $connection_upgrade;
           proxy_read_timeout 300s;
       }
   }

   server {
       listen 80;
       server_name office.example.com;
       return 301 https://$host$request_uri;
   }
   ```

3. Make sure that the configuration has no errors.

   ```sh
   sudo nginx -t
   ```

4. Load the configuration.

   ```sh
   sudo nginx -s reload
   ```

5. Open `https://office.example.com` in a browser.
6. Make sure that the browser asks for a user name and a password.
7. Open a doc. Make sure that the top of the page shows **Saved**.

### What the important lines do

| Line | What it does |
| --- | --- |
| `auth_basic` and `auth_basic_user_file` | Ask for the user name and the password of the password file. |
| `client_max_body_size 30m` | Lets a file of 30 MB through. The default of nginx is 1 MB. |
| `proxy_set_header Host $http_host` | Keeps the `Host` header of the browser. By default, nginx sends the address of TellOffice instead. |
| `proxy_set_header Upgrade` and `proxy_set_header Connection` | Pass the WebSocket on `/sync`. |
| `proxy_read_timeout 300s` | Keeps a connection without data open for 300 seconds. The default of nginx is 60 seconds. |

You need a certificate for HTTPS. The example does not get one. Use the tool that you use for your other sites.

To add a person, run `htpasswd` again without the `-c` option and with a new user name.

## Cloudflare Tunnel with Access

With this way, the server opens no port. A program on the server makes a connection out to Cloudflare. Cloudflare asks each person to sign in before it sends a request to TellOffice.

This section is an outline. Cloudflare changes its screens, so use the Cloudflare documentation for the exact steps.

1. Keep TellOffice on `127.0.0.1` and port 4300.
2. Put your domain name on Cloudflare.
3. In Cloudflare Zero Trust, make a tunnel.
4. Install the tunnel program (`cloudflared`) on the server, as the Cloudflare screen tells you.
5. Add a public hostname to the tunnel, for example `office.example.com`. Point it to `http://127.0.0.1:4300`.
6. In Access, make an application for that hostname.
7. Add a policy to the application that lets in only the people on your team, for example by email address.
8. Open the hostname in a browser.
9. Make sure that Cloudflare asks you to sign in before TellOffice shows.
10. Open a doc. Make sure that the top of the page shows **Saved**.

> **Caution:** Make the Access application before you tell people the hostname. A tunnel without an Access policy is open to everyone who knows the hostname.

With this way, TellOffice does not know who each person is. Cloudflare only decides who gets in.

## Model sign-ins behind a proxy

Some ways to connect a model send the browser to the provider and back.

- **OpenRouter** sends the browser back to your address when the address starts with `https://`. If it cannot, the **Models** screen asks you to paste a code.
- **ChatGPT** always sends the browser back to an address that starts with `http://127.0.0.1`. From a different computer, that page cannot open. Copy the full address from the address bar and paste it on the **Models** screen.

See [Sign in with OpenRouter](../models/sign-in-with-openrouter.md) and [Sign in with ChatGPT](../models/sign-in-with-chatgpt.md).

## What a password does not do

A password decides who gets in. It does not make the people who get in different from each other.

- Each person who gets in can read, change and delete each file.
- Each person who gets in can use each model that is connected, and can add or remove models.
- TellOffice does not record which person made a change.

See [Security](security.md).
