---
title: Deploy to a hosting service
description: How to run TellOffice on Render or Fly.io from the published image, with a disk for the data and a password.
section: Run it for a team
order: 2
---

A hosting service runs TellOffice for you and gives it an HTTPS address. This page tells you how to do it on Render and on Fly.io. Both use the published image `ghcr.io/mvplab-ai/telloffice`, a disk for the data, and the setting `TELLOFFICE_PASSWORD`.

> **Warning:** A hosting service gives TellOffice a public address. Always set `TELLOFFICE_PASSWORD`. Without it, each person who finds the address can read your files and use your models.

Both services charge for a disk. TellOffice must have a disk, because it keeps all its data in one folder. Without a disk, the data is lost when the service starts TellOffice again.

## Render

The file `render.yaml` in the project tells Render what to make: one web service from the image, a disk of 1 GB on `/data`, and a random password.

1. Open this address while you are signed in to Render:

   <https://render.com/deploy?repo=https://github.com/mvplab-ai/telloffice>

2. Render shows the service `telloffice`. Select a workspace and click **Deploy Blueprint**.
3. When the deploy is complete, open the service in the Render dashboard.
4. Click **Environment**. Copy the value of `TELLOFFICE_PASSWORD`.
5. Open the address of the service. The browser asks for a user name and a password. Type any user name, and paste the password.
6. Go to **Models** and connect a model.

To use a password that you choose, change `TELLOFFICE_PASSWORD` under **Environment**. Render then starts TellOffice again.

To update TellOffice, click **Manual Deploy** > **Deploy latest reference** in the Render dashboard. Render gets the newest `latest` image.

## Fly.io

The file `fly.toml` in the project tells Fly what to make: one machine from the image, a volume on `/data`, HTTPS, and a health check. Fly stops the machine when nobody uses TellOffice, and starts it again at the next request.

You need the command `fly`. See <https://fly.io/docs/flyctl/install/>.

1. Get the file `fly.toml`.

   ```sh
   git clone https://github.com/mvplab-ai/telloffice.git
   cd telloffice
   ```

2. Make the app. Fly asks for a name and a region.

   ```sh
   fly launch --copy-config --no-deploy
   ```

3. Make the volume for the data, in the same region.

   ```sh
   fly volumes create telloffice_data --size 1
   ```

4. Set the password.

   ```sh
   fly secrets set TELLOFFICE_PASSWORD="choose a long password"
   ```

5. Start TellOffice.

   ```sh
   fly deploy
   ```

6. Open the address that `fly deploy` shows. Type any user name and the password.
7. Go to **Models** and connect a model.

To update TellOffice, do `fly deploy` again. Fly gets the newest `latest` image.

> **Note:** Keep one machine only. TellOffice keeps its data on one volume, and 2 machines cannot share one volume.

## Railway

The project does not have a Railway template yet. To run TellOffice on Railway, make a service from the image `ghcr.io/mvplab-ai/telloffice:latest`, add a volume on `/data`, and set `TELLOFFICE_PASSWORD` and `PORT=4300`.

## After the deploy

- **Back up the data.** The disk of a hosting service is not a backup. See [Back up and restore](back-up-and-restore.md).
- **Know who can use it.** Each person who knows the password can read and change each file, and can use the models that you connect. See [Security](security.md).
