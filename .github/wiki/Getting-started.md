# Getting started

You need Node.js 22.13 or newer, pnpm and git.

```sh
git clone https://github.com/deepmehta11/telloffice.git
cd telloffice
pnpm install
pnpm start
```

1. Open <http://127.0.0.1:4300> in a browser.
2. Click **Models** and connect a model.
3. Click **Home**.
4. Write what you need in the box, and press Enter.

The agent makes a new file and does the work. When the run is complete, click **Keep** or **Undo**.

To try TellOffice with no model, start it with the demo model:

```sh
TELLOFFICE_DEMO_MODEL=1 pnpm start
```

The demo model follows a fixed script. It does not understand instructions.

The full procedure is in [Install TellOffice](https://telloffice.com/docs/get-started/install/).
