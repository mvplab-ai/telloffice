// The GitHub Copilot connector: runs the agent on a person's Copilot subscription.
//
// The loop runs inside the Copilot runtime that ships with the official SDK (@microsoft/copilot-sdk,
// the successor of @github/copilot-sdk). That runtime is a coding agent with a shell, file tools and
// web fetch, and this server runs on the person's own machine, so every run is locked down three ways:
//   1. the session is offered our tools and nothing else (tools.availableTools / tools.excludedTools),
//   2. the permission handler refuses every request that is not one of our tools,
//   3. the runtime works in a new, empty folder in the OS temp folder, removed after the run.
// The SDK is an optional dependency, loaded only when one of these functions is called.

import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { z } from 'zod';
import type { AgentRunOptions, AgentRunResult, AgentTool } from './run.ts';

// --- The part of the SDK this module uses, so a fake can stand in for it in tests -------------------------

export interface CopilotToolResult { textResultForLlm: string; resultType: 'success' | 'failure'; error?: string }
export interface CopilotToolDefinition {
  name: string;
  description: string;
  /** JSON Schema of the arguments. */
  parameters: Record<string, unknown>;
  /** Ours wins if the runtime has a built-in tool of the same name. */
  overridesBuiltInTool: true;
  handler: (args: unknown) => Promise<string | CopilotToolResult>;
}
export interface CopilotPermissionRequest { kind: string; toolName?: string }
export type CopilotPermissionDecision = { kind: 'approve-once' } | { kind: 'reject'; feedback?: string };
export interface CopilotEvent { type: string; agentId?: string; data?: Record<string, unknown> }

/** Everything a session is created with. Each group is spelled out so nothing is left to the runtime's coding-agent defaults. */
export interface CopilotSessionConfig {
  model: string;
  workingDirectory: string;
  enableConfigDiscovery: false;
  systemMessage: { mode: 'replace'; content: string };
  tools: { definitions: CopilotToolDefinition[]; availableTools: string[]; excludedTools: string[]; manageScheduleEnabled: false };
  permissions: { onRequest: (request: CopilotPermissionRequest) => CopilotPermissionDecision };
  mcp: { servers: Record<string, never>; oauthTokenStorage: 'in-memory' };
  agents: { includedBuiltinAgents: string[]; definitions: never[]; localDiscoveryOnly: true };
  skills: { enabled: false; includedBuiltinSkills: string[] };
  instructions: { skipCustomInstructions: true; onDemandDiscovery: false };
  hooks: { enableRepositoryHooks: false; enableHostHooks: false };
  git: { enableHostGitOperations: false; coauthorEnabled: false };
  extensions: { enabled: false };
  state: { infiniteSessions: { enabled: false }; memory: { enabled: false }; enableCrossSessionStore: false; skipEmbeddingRetrieval: true; embeddingCacheStorage: 'in-memory' };
  github: { telemetryEnabled: false };
  experiments: { enableExperimentalMode: false };
  events: { streaming: false; onEvent: (event: CopilotEvent) => void };
}

export interface CopilotSessionLike {
  sessionId?: string;
  sendAndWait(options: { prompt: string }, timeoutMs?: number): Promise<{ data: { content: string } } | undefined>;
  abort(): Promise<void>;
  disconnect(): Promise<void>;
}
export interface CopilotClientLike {
  start(): Promise<void>;
  stop(): Promise<unknown>;
  forceStop?(): Promise<void>;
  createSession(config: CopilotSessionConfig): Promise<CopilotSessionLike>;
  deleteSession?(sessionId: string): Promise<void>;
  getStatus(): Promise<{ version?: string }>;
  getAuthStatus(): Promise<{ isAuthenticated: boolean; login?: string; statusMessage?: string }>;
  listModels(): Promise<{ id: string; policy?: { state?: string } }[]>;
}
/** Makes a client whose runtime works in `cwd`. The default loads the real SDK; tests pass a fake. */
export type CopilotFactory = (o: { cwd: string }) => Promise<CopilotClientLike> | CopilotClientLike;

let factory: CopilotFactory | null = null;
/** For tests only: use this instead of the real SDK. Pass null to go back to the real one. */
export function setCopilotFactory(f: CopilotFactory | null): void { factory = f; }

// --- Errors a person can act on ----------------------------------------------------------------------------

const SIGN_IN = 'Install the Copilot CLI with "npm install -g @github/copilot", run "copilot" in a terminal and type /login, then try again.';
// The SDK brings GitHub's own Copilot runtime with it (about 245 MB), so it is added only by those who want it.
export const COPILOT_INSTALL = 'pnpm --filter @telloffice/agent add @microsoft/copilot-sdk';
const NO_SDK = `GitHub Copilot support is an add-on that is not installed on this server. In the TellOffice folder run "${COPILOT_INSTALL}", then start TellOffice again.`;
const NO_CLI = `The Copilot runtime for this computer was not found. Reinstall TellOffice's dependencies ("pnpm install"), or install the Copilot CLI with "npm install -g @github/copilot" and set COPILOT_CLI_PATH to it. To sign in, run "copilot" and type /login.`;
const SIGNED_OUT = `You are not signed in to GitHub Copilot. ${SIGN_IN}`;

/** Copilot cannot be used at all from this server: the SDK or the runtime is missing. */
export class CopilotUnavailable extends Error {
  readonly reason: 'no-sdk' | 'no-cli';
  constructor(reason: 'no-sdk' | 'no-cli', cause?: unknown) { super(reason === 'no-sdk' ? NO_SDK : NO_CLI, { cause }); this.name = 'CopilotUnavailable'; this.reason = reason; }
}
/** An error whose message is already written for a person. `kind` says which case it is (signed-out, quota, model, ...). */
export class CopilotError extends Error {
  readonly kind: string;
  constructor(kind: string, message: string, cause?: unknown) { super(message, { cause }); this.name = 'CopilotError'; this.kind = kind; }
}

const text = (e: unknown): string => (e instanceof Error ? e.message : String(e ?? ''));
const field = (e: unknown, key: string): unknown => (e && typeof e === 'object' ? (e as Record<string, unknown>)[key] : undefined);

/** Whether an SDK error says there is no Copilot runtime to start (as opposed to one that started and failed). */
function runtimeMissing(e: unknown): boolean {
  const m = text(e), code = field(e, 'code');
  return ((code === 'ENOENT' || code === 'EACCES') && /spawn|copilot/i.test(m)) || /Could not resolve @(microsoft|github)\/copilot|Copilot CLI not found|Path to Copilot CLI is required|Copilot runtime (wrapper|\.node)|runtime\.node|Unsupported Copilot CLI (platform|architecture)|spawn .* ENOENT/i.test(m);
}

/**
 * Turn whatever the SDK or the runtime threw into an Error a person can act on. The raw error stays on `cause`.
 * The runtime reports failures two ways: a session error with a category (`data.errorType`, `data.statusCode`),
 * or a JSON-RPC error whose message ends in a JSON dump of the HTTP response; both are read here.
 */
function friendly(e: unknown, model?: string): Error {
  if (e instanceof CopilotUnavailable || e instanceof CopilotError) return e;
  if (runtimeMissing(e)) return new CopilotUnavailable('no-cli', e);
  const raw = text(e), data = field(e, 'data');
  const type = String(field(data, 'errorType') ?? ''), code = String(field(data, 'errorCode') ?? '');
  const status = Number(field(data, 'statusCode') ?? /"status":\s*(\d{3})/.exec(raw)?.[1] ?? /\b(?:HTTP|status)\s*(\d{3})\b/i.exec(raw)?.[1] ?? 0);
  const body = /"body":\s*"((?:[^"\\]|\\.)*)"/.exec(raw)?.[1]?.replace(/\\n/g, ' ').replace(/\\(.)/g, '$1').trim();
  const said = (body || raw).replace(/^Request [\w.]+ failed with message:\s*/i, '').replace(/^GenericFailure,?\s*/i, '').replace(/\{"kind":.*$/s, '').trim();
  const all = `${type} ${code} ${raw}`;
  const make = (kind: string, message: string) => new CopilotError(kind, message, e);

  const NO_ACCESS = 'This GitHub account is signed in but is not allowed to use Copilot here. It needs an active Copilot subscription (github.com/settings/copilot), or, for an organisation account, a policy that enables Copilot CLI. Then try again.';
  if (/protocol version mismatch/i.test(raw)) return make('old-cli', 'The Copilot CLI on this computer is too old for this version of TellOffice. Update it with "npm install -g @github/copilot". If COPILOT_CLI_PATH is set, unsetting it uses the built-in runtime instead.');
  if (/Timeout after \d+ms/i.test(raw)) return make('timeout', 'Copilot did not finish in time. Try again, or ask for a smaller change.');
  // GitHub's own words for an account without Copilot access; the runtime files it under "authentication", with HTTP 403.
  if (/not authorized to use this Copilot feature|enterprise or organi[sz]ation policy/i.test(all)) return make('no-subscription', NO_ACCESS);
  if (type === 'quota' || type === 'session_limits' || status === 402 || /quota|premium requests?|credits? (exhausted|used)|soft_cap|usage limit|billing/i.test(all)) return make('quota', 'Your Copilot allowance is used up for now. Wait for it to reset, upgrade the Copilot plan, or choose another model.');
  if (type === 'rate_limit' || status === 429 || /rate.?limit|too many requests/i.test(all)) return make('rate-limit', 'Copilot is limiting how fast this account can send requests. Wait a minute and try again.');
  if ((type === 'authentication' && status !== 403) || status === 401 || /no_account|not authenticated|not logged in|sign in to|authentication (required|failed)|bad credentials/i.test(all)) return make('signed-out', SIGNED_OUT);
  if (/model/i.test(all) && /not (available|supported|found|enabled|allowed)|unknown|unsupported|invalid|does not exist|no access|disabled/i.test(all)) return make('model', `The model "${model ?? 'chosen'}" is not available on this Copilot account. Choose another model, or "auto".`);
  if (type === 'authorization' || status === 403 || /no (active )?(copilot )?(subscription|license|seat)|copilot (access|subscription)|forbidden/i.test(all)) return make('no-subscription', NO_ACCESS);
  if (type === 'policy') return make('policy', `Your organisation's Copilot policy blocked this request${said ? `: ${said}` : '.'}`);
  if (type === 'context_limit' || /context (window|length|limit)|too many tokens|maximum context/i.test(all)) return make('context', 'This document is too large for the chosen model. Choose a model with a larger context window, or work on a smaller part.');
  if (type === 'capacity' || status >= 500 || /overloaded|capacity|service unavailable|bad gateway/i.test(all)) return make('busy', 'Copilot is busy right now. Try again in a moment.');
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|network|socket hang up|getaddrinfo/i.test(all)) return make('network', 'Could not reach GitHub Copilot. Check the internet connection and try again.');
  return make('error', `Copilot could not complete the request${status ? ` (HTTP ${status})` : ''}${said ? `: ${said.slice(0, 300)}` : '.'}`);
}

// --- The real client ---------------------------------------------------------------------------------------

// Built at run time so the server bundle does not pull the SDK in: it must stay an ordinary package on disk,
// because it loads its runtime from a platform package next to itself.
const SDK = ['@microsoft', 'copilot-sdk'].join('/');

interface Sdk {
  CopilotClient: new (options: Record<string, unknown>) => CopilotClientLike;
  RuntimeConnection: { forSpawnedStdio(o: { workingDirectory: string; path?: string }): unknown };
}

/** Import the SDK from wherever it is installed: next to this code, or in the folder the server was started from. */
async function loadSdk(): Promise<Sdk> {
  let first: unknown;
  try { return (await import(SDK)) as Sdk; } catch (e) { first = e; }
  const here = dirname(fileURLToPath(import.meta.url));
  // A bundled server (apps/server/dist) does not have the agent package's dependencies beside it.
  for (const base of [process.cwd(), join(process.cwd(), 'packages', 'agent'), join(here, '..', '..', '..', 'packages', 'agent')]) {
    try { return (await import(pathToFileURL(createRequire(join(base, 'package.json')).resolve(SDK)).href)) as Sdk; } catch { /* try the next place */ }
  }
  throw new CopilotUnavailable('no-sdk', first);
}

/** A `copilot` program on the PATH, used only when the SDK's own runtime is not installed. */
function copilotOnPath(): string | undefined {
  const names = process.platform === 'win32' ? ['copilot.exe', 'copilot.cmd'] : ['copilot'];
  for (const dir of (process.env.PATH ?? '').split(delimiter)) for (const n of names) if (dir && existsSync(join(dir, n))) return join(dir, n);
  return undefined;
}

/**
 * The real client. The runtime is a child process of its own (never loaded into this server), started in `cwd`,
 * signed in as whoever is signed in to Copilot on this machine. "coding-agent" is the only SDK mode that can see
 * that sign-in ("empty" mode turns the keychain off), so the lock-down is done per session in `sessionConfig`.
 */
const realFactory: CopilotFactory = async ({ cwd }) => {
  const sdk = await loadSdk();
  const make = (path?: string) => new sdk.CopilotClient({
    mode: 'coding-agent',
    runtime: sdk.RuntimeConnection.forSpawnedStdio(path ? { workingDirectory: cwd, path } : { workingDirectory: cwd }),
    observability: { logLevel: 'error' },
  });
  let client = make();
  let started = false;
  return {
    async start() {
      if (started) return;
      try { await client.start(); } catch (e) {
        if (!runtimeMissing(e)) throw e;
        const path = copilotOnPath();
        if (!path) throw new CopilotUnavailable('no-cli', e);
        await client.forceStop?.().catch(() => {});
        client = make(path);
        await client.start();
      }
      started = true;
    },
    stop: () => client.stop(),
    forceStop: async () => { await client.forceStop?.(); },
    createSession: c => client.createSession(c),
    deleteSession: async id => { await client.deleteSession?.(id); },
    getStatus: () => client.getStatus(),
    getAuthStatus: () => client.getAuthStatus(),
    listModels: () => client.listModels(),
  };
};

// --- Lock-down ---------------------------------------------------------------------------------------------

const TOOL_NAME = /^[a-zA-Z0-9_-]+$/;
/** Offered when a run has no tools, because an empty allow-list could be read as "no filter". No tool has this name. */
const NO_TOOLS = 'custom:telloffice_no_tools';

/** The only decision ever made for the runtime: one of our tools may run, everything else may not. */
export function copilotPermission(allowed: ReadonlySet<string>): (request: CopilotPermissionRequest) => CopilotPermissionDecision {
  return request => request.kind === 'custom-tool' && typeof request.toolName === 'string' && allowed.has(request.toolName)
    ? { kind: 'approve-once' }
    : { kind: 'reject', feedback: 'Not available. Only the document tools you were given can be used: no shell, files, web or other tools.' };
}

function jsonSchema(t: AgentTool): Record<string, unknown> {
  const { $schema: _, ...schema } = z.toJSONSchema(t.schema, { target: 'draft-07', io: 'input', reused: 'inline', unrepresentable: 'any' }) as Record<string, unknown>;
  return schema.type === 'object' ? schema : { type: 'object', properties: {}, ...schema };
}

const failed = (message: string): CopilotToolResult => ({ textResultForLlm: message, resultType: 'failure', error: message });

function sessionConfig(o: { model: string; instructions: string; cwd: string; definitions: CopilotToolDefinition[]; onEvent: (e: CopilotEvent) => void }): CopilotSessionConfig {
  const names = o.definitions.map(d => d.name);
  return {
    model: o.model,
    workingDirectory: o.cwd,
    enableConfigDiscovery: false,
    // Replaces the runtime's whole coding-assistant prompt; nothing of it is kept.
    systemMessage: { mode: 'replace', content: o.instructions },
    tools: {
      definitions: o.definitions,
      // Only tools we registered, by name. Built-in tools (shell, files, web fetch, sub-agents) and MCP tools match neither.
      availableTools: names.length ? names.map(n => `custom:${n}`) : [NO_TOOLS],
      // Exclusion wins over the allow-list, so this holds even if the allow-list were ever widened.
      excludedTools: ['builtin:*', 'mcp:*'],
      manageScheduleEnabled: false,
    },
    permissions: { onRequest: copilotPermission(new Set(names)) },
    mcp: { servers: {}, oauthTokenStorage: 'in-memory' },
    agents: { includedBuiltinAgents: [], definitions: [], localDiscoveryOnly: true },
    skills: { enabled: false, includedBuiltinSkills: [] },
    instructions: { skipCustomInstructions: true, onDemandDiscovery: false },
    hooks: { enableRepositoryHooks: false, enableHostHooks: false },
    git: { enableHostGitOperations: false, coauthorEnabled: false },
    extensions: { enabled: false },
    state: { infiniteSessions: { enabled: false }, memory: { enabled: false }, enableCrossSessionStore: false, skipEmbeddingRetrieval: true, embeddingCacheStorage: 'in-memory' },
    github: { telemetryEnabled: false },
    experiments: { enableExperimentalMode: false },
    events: { streaming: false, onEvent: o.onEvent },
  };
}

// --- Running -----------------------------------------------------------------------------------------------

/** How long one request may take before it is given up on. A person can stop it sooner. */
const RUN_TIMEOUT_MS = 30 * 60_000;

const within = <T>(p: Promise<T>, ms: number): Promise<T | 'timeout'> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<'timeout'>(done => { timer = setTimeout(() => done('timeout'), ms); timer.unref?.(); })]).finally(() => clearTimeout(timer));
};

/** Stop the client: politely first, by force if that takes too long. Never throws. */
async function close(client: CopilotClientLike): Promise<void> {
  const stopped = await within(Promise.resolve().then(() => client.stop()).catch(() => 'failed' as const), 4000);
  if (stopped === 'timeout' || stopped === 'failed') await within(Promise.resolve().then(() => client.forceStop?.()).catch(() => {}), 2000);
}

async function tempDir(): Promise<string> { return mkdtemp(join(tmpdir(), 'telloffice-copilot-')); }
async function removeDir(dir: string): Promise<void> { await rm(dir, { recursive: true, force: true }).catch(() => {}); }

function abortError(signal: AbortSignal): Error {
  const r: unknown = signal.reason;
  return r instanceof Error && r.name === 'AbortError' ? r : new DOMException('The request was stopped.', 'AbortError');
}

/** Same contract as runAgent, but the loop runs inside the Copilot CLI. `model` is a Copilot model id, or 'auto'. */
export async function runCopilot(o: Omit<AgentRunOptions, 'model'> & { model: string }): Promise<AgentRunResult> {
  const signal = o.abortSignal;
  if (signal?.aborted) throw abortError(signal);
  const model = o.model.trim() || 'auto';
  const maxSteps = Math.max(1, Math.floor(o.maxSteps ?? 30));
  const seen = new Set<string>();
  for (const t of o.tools) {
    if (!TOOL_NAME.test(t.name) || seen.has(t.name)) throw new CopilotError('tool-name', `The tool name "${t.name}" cannot be used with Copilot: names must be unique and use only letters, digits, "_" and "-".`);
    seen.add(t.name);
  }

  let toolCalls = 0, asked = 0, stopping = false, finished = false;
  let lastText = '';
  const turns = new Set<string>();
  let untaggedTurns = 0;
  let session: CopilotSessionLike | undefined;
  let reachedLimit!: () => void;
  const limit = new Promise<'limit'>(done => { reachedLimit = () => done('limit'); });

  const definitions = o.tools.map((t): CopilotToolDefinition => ({
    name: t.name,
    description: t.description,
    parameters: jsonSchema(t),
    overridesBuiltInTool: true,
    handler: async args => {
      if (stopping || signal?.aborted) return failed('The request has been stopped. Do not call more tools.');
      asked++;
      // The limit is on tools that ran; `asked` also ends a model that keeps sending arguments that do not validate.
      if (toolCalls >= maxSteps || asked > maxSteps * 3) {
        stopping = true;
        reachedLimit();
        return failed('The limit on tool calls for one request has been reached. Do not call more tools.');
      }
      const parsed = t.schema.safeParse(args);
      if (!parsed.success) return failed(`The arguments for ${t.name} are not valid, so it did not run. Fix them and call it again.\n${z.prettifyError(parsed.error)}`);
      toolCalls++;
      o.onActivity?.(t.label, t.name);
      try { return String(await t.execute(parsed.data)); } catch (e) { return failed(`${t.name} failed: ${text(e) || 'unknown error'}`); }
    },
  }));

  const onEvent = (e: CopilotEvent) => {
    if (e.agentId || e.type !== 'assistant.message') return;
    const turn = e.data?.turnId;
    if (typeof turn === 'string' && turn) turns.add(turn); else untaggedTurns++;
    const content = e.data?.content;
    if (typeof content === 'string' && content.trim()) lastText = content.trim();
  };

  const cwd = await tempDir();
  let client: CopilotClientLike | undefined;
  let onAbort: (() => void) | undefined;
  const closed = new Set<object>();
  /** Close whatever exists by now. Safe to call again later for what was made in between. Never throws. */
  const cleanUp = async (): Promise<void> => {
    const s = session, c = client;
    if (s && !closed.has(s)) {
      closed.add(s);
      // Stopped, over the limit or failed: end the model's turn at once, so nothing more is asked for while closing.
      if (!finished) await within(Promise.resolve().then(() => s.abort()).catch(() => {}), 2000);
      await within(Promise.resolve().then(() => s.disconnect()).catch(() => {}), 2000);
      // The runtime keeps every session, with the document text in it, under ~/.copilot: remove this one.
      const id = s.sessionId;
      if (id && c?.deleteSession) await within(Promise.resolve().then(() => c.deleteSession?.(id)).catch(() => {}), 2000);
    }
    if (c && !closed.has(c)) { closed.add(c); await close(c); }
    await removeDir(cwd);
  };
  let settled = false;
  const stopped = () => { if (stopping) throw signal?.aborted ? abortError(signal) : new Error('The request has ended.'); };
  const work = (async (): Promise<string> => {
    client = await (factory ?? realFactory)({ cwd });
    stopped();
    await client.start();
    stopped();
    session = await client.createSession(sessionConfig({ model, instructions: o.instructions, cwd, definitions, onEvent }));
    stopped();
    const sent = session.sendAndWait({ prompt: o.prompt }, RUN_TIMEOUT_MS);
    sent.catch(() => {});
    const outcome = await Promise.race([sent, limit]);
    if (outcome === 'limit') return lastText;
    finished = true;
    return outcome?.data.content.trim() || lastText;
  })();
  const whenSettled = work.then(() => {}, () => {}).then(() => { settled = true; });
  try {
    const aborted = new Promise<never>((_, reject) => {
      if (!signal) return;
      onAbort = () => { stopping = true; reject(abortError(signal)); };
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) onAbort();
    });
    aborted.catch(() => {});
    const result = await Promise.race([work, aborted]);
    return { text: result.trim(), steps: Math.max(1, turns.size + untaggedTurns), toolCalls };
  } catch (e) {
    if (signal?.aborted) throw abortError(signal);
    throw friendly(e, model);
  } finally {
    stopping = true;
    if (onAbort) signal?.removeEventListener('abort', onAbort);
    await cleanUp();
    // Stopped while the runtime was still starting: close what that start still brings up, once it is there.
    if (!settled) void whenSettled.then(cleanUp);
  }
}

/** Run `f` with a started client, and always stop the client and remove its folder afterwards. */
async function withClient<T>(f: (client: CopilotClientLike) => Promise<T>): Promise<T> {
  const cwd = await tempDir();
  let client: CopilotClientLike | undefined;
  try {
    client = await (factory ?? realFactory)({ cwd });
    await client.start();
    return await f(client);
  } finally {
    if (client) await close(client);
    await removeDir(cwd);
  }
}

const usable = (models: { id: string; policy?: { state?: string } }[]): string[] =>
  [...new Set(['auto', ...models.filter(m => m.id && m.policy?.state !== 'disabled').map(m => m.id)])];

/** Whether Copilot can be used from this server right now, in words a person can act on. */
export async function copilotStatus(): Promise<{ ok: true; login: string | null; version: string | null } | { ok: false; reason: 'no-sdk' | 'no-cli' | 'signed-out' | 'error'; message: string }> {
  try {
    return await withClient(async client => {
      const version = await client.getStatus().then(s => s.version ?? null, () => null);
      const auth = await client.getAuthStatus();
      if (!auth.isAuthenticated) return { ok: false as const, reason: 'signed-out' as const, message: SIGNED_OUT };
      // Being signed in to GitHub is not enough: the account must also be allowed to use Copilot. Listing models asks that.
      await client.listModels();
      return { ok: true as const, login: auth.login ?? null, version };
    });
  } catch (e) {
    const err = friendly(e);
    if (err instanceof CopilotUnavailable) return { ok: false, reason: err.reason, message: err.message };
    if (err instanceof CopilotError && err.kind === 'signed-out') return { ok: false, reason: 'signed-out', message: err.message };
    return { ok: false, reason: 'error', message: err.message };
  }
}

/** The model ids the signed-in account can use, 'auto' first. */
export async function copilotModels(): Promise<string[]> {
  try {
    return await withClient(async client => {
      const auth = await client.getAuthStatus();
      if (!auth.isAuthenticated) throw new CopilotError('signed-out', SIGNED_OUT);
      return usable(await client.listModels());
    });
  } catch (e) { throw friendly(e); }
}
