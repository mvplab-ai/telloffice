# Security policy

## Report a vulnerability

Do not open a public issue for a security problem.

1. Go to the [Security tab](https://github.com/deepmehta11/telloffice/security) of the repository.
2. Click **Report a vulnerability**.
3. Tell us what the problem is, how to cause it, and what a person can do with it.

GitHub sends the report only to the maintainers. We answer as soon as we can. We tell you when a correction is available, and we give you credit if you want it.

## Supported versions

TellOffice is in early development. Only the latest commit on the `main` branch gets security corrections.

## What you must know before you run TellOffice

- **TellOffice has no login.** Every person who can open the address can read and change every file. They can also use the models that you connected, and that can cost money. Keep TellOffice on your computer or on a private network, or put it behind a service that asks for a password. See [Put a password in front](docs/self-host/put-a-password-in-front.md).
- **A connected account belongs to the server.** If you sign in with ChatGPT, OpenRouter or GitHub Copilot, every person who can open the server uses that account.
- **Model keys are encrypted in the data folder.** The file `secret.key` in the same folder unlocks them. Protect the data folder, and never commit it to a repository.
- **The agent sends content to the model provider.** When the agent works on a file, the text of that file goes to the model that you selected. Use a local model if the content must not leave your computer.

The [security page](docs/self-host/security.md) of the documentation gives more detail.
