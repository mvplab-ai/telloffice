# Agent instructions for TellOffice

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you change the code.

## Ground rules

1. **Agent first.** A feature is an agent tool with a test before it gets a button.
2. **One store.** The agent and the person change the same data.
3. **Tests run with no model.** A test must not need a network or a key.
4. **Permissive licences only.** A new dependency must have an MIT, Apache-2.0, BSD or ISC licence.
5. **Light only.** TellOffice has no dark mode.
6. **Original work only.** Do not copy the look, the templates or the text of another product.

## Factory workflow

1. A spec states the goal, the scope and the acceptance criteria.
2. A developer makes the change on a branch and opens a pull request.
3. An independent verifier checks that head SHA. The verifier did not write the code.
4. The manager merges when the self-merge bar is met.
5. Close an issue only after its whole feature is merged and verified on main. A split part says `Part of #N`.

Setup pull requests A, B and C are exempt from the size limit and from the rule that gate changes wait for Deep. Later changes to factory gates wait for Deep. Adding or updating feature-map recipes is normal work.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @telloffice/site build
scripts/factory_check.sh
```

`scripts/factory_check.sh` runs typecheck, test, build, the helper self-check, every recipe, the concurrent-edit check, the upgrade check from v0.2.0, the seeded monkey, the property checks and the touched-recipe check.

The whole suite must be green. Check each acceptance criterion of the spec.

## Rule table

| Rule | Check |
| --- | --- |
| Tests run with no model or network | `pnpm test` |
| Generated reference pages match the code | `scripts/factory_check.sh` runs `scripts/gen-reference.ts` and fails if those pages change |
| The image runs as node and keeps `/data` | Docker job `Build, check and publish the image` |
| The server refuses cross-site requests | `pnpm test` (`apps/server/test/server.test.ts`, `apps/server/test/mcp.test.ts`) |
| Provider keys are stored encrypted and never returned | `pnpm test` (`apps/server/test/server.test.ts`) |

## Self-merge bar

Required CI is green on the exact head SHA: `Typecheck, test and build`, `Build, check and publish the image`, and `factory-gate`.

`factory-gate` covers the jobs in `ci.yml`. The Docker job is a separate required check.

The job `Typecheck, test and build` fails when the factory checks fail, are cancelled, or are skipped.

The squash commit author must be `deepmehta11`, with no `Co-authored-by` trailer and no `cursoragent`. GitHub (`web-flow`) as committer is fine.

The independent verifier must PASS that head SHA. Each touched recipe must pass. A recorded browser flow of the change must exist. The breaker must be clean. The diff must stay within the size limit unless the change is a setup pull request. The risk class must be low.

## Size, rounds and comments

If a change is over the size limit, split it into smaller pull requests before you escalate.

At most 3 verification rounds per pull request, or 2 rounds with no progress on the same finding.

Developers do not react to pull request comments on their own.

## High-risk changes wait for Deep

- Auth and permissions, including the password, access keys, OAuth, MCP access, host checks, `keys.ts` and `secret.ts`
- Destructive data changes and `db.ts` migrations
- Secrets and provider connections
- Releases, version bumps, `docker.yml`, `fly.toml`, `render.yaml` and the site deploy
- Factory gates: this file's rule table, workflows, `factory_check.sh`, verify helpers, and the self-merge bar
- Dependency additions and licence changes

Changes that touch a feature listed as untested in `.cursor/skills/verify-telloffice/inventory.md` wait for Deep.
