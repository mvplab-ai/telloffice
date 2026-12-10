# Connect a model

TellOffice works with the model that you select. The agent needs a model that can call tools.

| Way | What it uses | Read |
| --- | --- | --- |
| A key | Anthropic, OpenAI, Kimi, DeepSeek, OpenRouter, Ollama, or a server that is compatible with OpenAI | [Connect a model with a key](https://telloffice.com/docs/models/keys/) |
| Continue with ChatGPT | Your ChatGPT plan, with no API key | [Sign in with ChatGPT](https://telloffice.com/docs/models/sign-in-with-chatgpt/) |
| Sign in with OpenRouter | Your OpenRouter credits | [Sign in with OpenRouter](https://telloffice.com/docs/models/sign-in-with-openrouter/) |
| Use GitHub Copilot | The Copilot plan of the GitHub account on the server | [GitHub Copilot](https://telloffice.com/docs/models/github-copilot/) |
| A local model | Ollama on your computer. The content stays on your computer. | [Local models with Ollama](https://telloffice.com/docs/models/local-models/) |

**Note:** The project did not test the three sign-ins with real accounts. If a sign-in fails, connect the model with a key, and report the problem in [issue 36](https://github.com/mvplab-ai/telloffice/issues/36).

A connected model belongs to the server. Each person who can open the server uses it.

Claude Pro and Claude Max plans cannot be connected. Anthropic does not permit other applications to use these plans. To use Claude models, add an Anthropic API key.

## Read more

- [Connect a model](https://telloffice.com/docs/get-started/connect-a-model/)
- [Troubleshooting: models and keys](https://telloffice.com/docs/troubleshooting/#models-and-keys)
- [[Run it for a team]]
