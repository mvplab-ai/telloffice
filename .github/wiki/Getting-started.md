# Getting started

This page tells you how to install TellOffice on your computer and do a first run. The procedure takes approximately 10 minutes.

## What you need

| Item | Version |
| --- | --- |
| Node.js | 22.13 or newer |
| pnpm | A current version |
| git | A current version |
| A browser | A current version of Chrome, Edge, Firefox or Safari |
| A model | A key from a provider, a plan that you can sign in to, or a local model with Ollama |

## Install and start

1. Get the source and install the dependencies.

   ```sh
   git clone https://github.com/mvplab-ai/telloffice.git
   cd telloffice
   pnpm install
   ```

2. Start TellOffice.

   ```sh
   pnpm start
   ```

3. Open <http://127.0.0.1:4300> in a browser.

The first start builds the application. This takes some seconds.

## Connect a model

1. Click **Models**.
2. Select a provider, and give the key and the model name.
3. Click **Add and test**.

The page [[Connect a model]] shows each way to connect a model.

## Do a first run

1. Click **Home**.
2. Type an instruction in the box, for example `A launch plan for a new mobile app, with a timeline table and a budget`.
3. Press Enter.
4. Look at the work in the file. The **Activity** list shows each step.
5. When the run is complete, click **Keep** or **Undo**.

## Try it with no model

The demo model follows a fixed script. It does not understand instructions. Use it to see how a run looks.

```sh
TELLOFFICE_DEMO_MODEL=1 pnpm start
```

## Where your data is

TellOffice keeps all files and settings in the folder `telloffice-data`. To make a backup, stop TellOffice and copy that folder.

## Read more

- [Install TellOffice](https://telloffice.com/docs/get-started/install/)
- [Your first doc](https://telloffice.com/docs/get-started/your-first-doc/)
- [Your first sheet](https://telloffice.com/docs/get-started/your-first-sheet/)
- [Troubleshooting](https://telloffice.com/docs/troubleshooting/)
