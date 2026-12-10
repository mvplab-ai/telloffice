import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { z } from 'zod';
import type { AgentTool } from '../src/run.ts';
import {
  CopilotUnavailable, copilotModels, copilotPermission, copilotStatus, runCopilot, setCopilotFactory,
  type CopilotClientLike, type CopilotSessionConfig, type CopilotSessionLike,
} from '../src/copilot.ts';

// --- A stand-in for the Copilot runtime --------------------------------------------------------------------
// It behaves like the real one where it matters: it has built-in tools of its own (a shell, a file writer, web
// fetch), it applies the session's tool filters before a tool can be found, and it asks the permission handler
// before anything runs. `script` plays the model.

interface Model { say(text: string, turnId?: string): void; call(name: string, args: unknown): Promise<string> }
type Script = (model: Model, prompt: string) => Promise<string | undefined>;

const BUILT_IN: Record<string, string> = { bash: 'shell', create: 'write', view: 'read', web_fetch: 'url' };
const matches = (list: string[], source: string, name: string) => list.some(p => p === `${source}:*` || p === `${source}:${name}` || p === name);

class FakeSession implements CopilotSessionLike {
  sessionId = 'session-1';
  aborts = 0; disconnected = false; prompts: string[] = []; builtInRan: string[] = []; asked: string[] = [];
  private fail?: (e: Error) => void;
  constructor(readonly config: CopilotSessionConfig, private script: Script, private ignoreFilters: boolean) {}

  private async call(name: string, args: unknown): Promise<string> {
    const { definitions, availableTools, excludedTools } = this.config.tools;
    const custom = definitions.find(d => d.name === name);
    const source = custom ? 'custom' : name in BUILT_IN ? 'builtin' : 'mcp';
    const offered = this.ignoreFilters || (matches(availableTools, source, name) && !matches(excludedTools, source, name));
    if (!offered || (!custom && !(name in BUILT_IN))) return `Tool '${name}' does not exist.`;
    const request = custom ? { kind: 'custom-tool', toolName: name } : { kind: BUILT_IN[name]! };
    this.asked.push(request.kind);
    const decision = this.config.permissions.onRequest(request);
    if (decision.kind !== 'approve-once') return `The user rejected this tool call. ${decision.feedback ?? ''}`;
    if (!custom) { this.builtInRan.push(name); return 'ran'; }
    const result = await custom.handler(args);
    return typeof result === 'string' ? result : result.textResultForLlm;
  }

  sendAndWait(options: { prompt: string }) {
    this.prompts.push(options.prompt);
    let turn = 0;
    const model: Model = {
      say: (text, turnId) => this.config.events.onEvent({ type: 'assistant.message', data: { content: text, turnId: turnId ?? `turn-${++turn}` } }),
      call: (name, args) => this.call(name, args),
    };
    return new Promise<{ data: { content: string } } | undefined>((resolve, reject) => {
      this.fail = reject;
      this.script(model, options.prompt).then(text => resolve(text === undefined ? undefined : { data: { content: text } }), reject);
    });
  }
  async abort() { this.aborts++; this.fail?.(new Error('The requested run was aborted before completion.')); }
  async disconnect() { this.disconnected = true; }
}

interface FakeOptions {
  script?: Script; ignoreFilters?: boolean; signedIn?: boolean; login?: string;
  models?: { id: string; policy?: { state?: string } }[]; modelsError?: Error; createError?: Error; startError?: Error;
}
class FakeClient implements CopilotClientLike {
  started = false; stops = 0; deleted: string[] = []; session?: FakeSession; cwd = '';
  cwdWasEmptyFolder = false;
  constructor(private o: FakeOptions) {}
  async start() { if (this.o.startError) throw this.o.startError; this.started = true; }
  async stop() { this.stops++; return []; }
  async forceStop() { this.stops++; }
  async createSession(config: CopilotSessionConfig) {
    if (this.o.createError) throw this.o.createError;
    this.cwdWasEmptyFolder = existsSync(config.workingDirectory) && readdirSync(config.workingDirectory).length === 0;
    return (this.session = new FakeSession(config, this.o.script ?? (async () => 'ok'), this.o.ignoreFilters ?? false));
  }
  async deleteSession(id: string) { this.deleted.push(id); }
  async getStatus() { return { version: '1.0.124' }; }
  async getAuthStatus() { return this.o.signedIn === false ? { isAuthenticated: false, statusMessage: 'Not authenticated' } : { isAuthenticated: true, login: this.o.login ?? 'octocat' }; }
  async listModels() { if (this.o.modelsError) throw this.o.modelsError; return this.o.models ?? [{ id: 'gpt-5' }, { id: 'claude-sonnet-4.5', policy: { state: 'enabled' } }]; }
}

/** Install a fake runtime and hand back the client it will give out, so a test can look at what happened to it. */
const fake = (o: FakeOptions = {}) => {
  const clients: FakeClient[] = [];
  setCopilotFactory(({ cwd }) => { const c = new FakeClient(o); c.cwd = cwd; clients.push(c); return c; });
  return { clients, get client() { return clients.at(-1)!; }, get session() { return clients.at(-1)!.session!; } };
};
afterEach(() => setCopilotFactory(null));

const ran: unknown[] = [];
const add: AgentTool = {
  name: 'add', description: 'Add two numbers.', label: 'Adding',
  schema: z.object({ a: z.number(), b: z.number().describe('The second number') }),
  execute: input => { ran.push(input); const { a, b } = input as { a: number; b: number }; return String(a + b); },
};
const broken: AgentTool = { name: 'explode', description: 'Always fails.', label: 'Trying', schema: z.object({}), execute: () => { throw new Error('the block is gone'); } };
const base = { model: 'gpt-5', instructions: 'You edit one document.', prompt: 'Add 2 and 3.', tools: [add] };
const sessionError = (message: string, data: Record<string, unknown>) => Object.assign(new Error(message), { data });

describe('runCopilot', () => {
  it('offers our tools with a JSON schema, replaces the system message and sends the prompt as the one message', async () => {
    const f = fake({ script: async () => '  5  ' });
    const result = await runCopilot(base);
    const c = f.session.config;
    expect(result).toEqual({ text: '5', steps: 1, toolCalls: 0 });
    expect(c.model).toBe('gpt-5');
    expect(c.systemMessage).toEqual({ mode: 'replace', content: 'You edit one document.' });
    expect(f.session.prompts).toEqual(['Add 2 and 3.']);
    expect(c.tools.definitions).toHaveLength(1);
    const d = c.tools.definitions[0]!;
    expect([d.name, d.description, d.overridesBuiltInTool]).toEqual(['add', 'Add two numbers.', true]);
    expect(d.parameters).toEqual({
      type: 'object',
      properties: { a: { type: 'number' }, b: { type: 'number', description: 'The second number' } },
      required: ['a', 'b'],
    });
    expect(JSON.stringify(d.parameters)).not.toContain('$schema');
  });

  it('uses "auto" when no model is named', async () => {
    const f = fake();
    await runCopilot({ ...base, model: '  ' });
    expect(f.session.config.model).toBe('auto');
  });

  it('runs a tool call, reports the activity first, returns the result to the model and counts it', async () => {
    ran.length = 0;
    const order: string[] = [];
    const tool: AgentTool = { ...add, execute: input => { order.push('execute'); return add.execute(input); } };
    let got = '';
    const f = fake({ script: async m => { m.say('Let me add them.'); got = await m.call('add', { a: 2, b: 3 }); m.say(`It is ${got}.`); return `It is ${got}.\n`; } });
    const result = await runCopilot({ ...base, tools: [tool], onActivity: (label, name) => order.push(`${label}:${name}`) });
    expect(got).toBe('5');
    expect(order).toEqual(['Adding:add', 'execute']);
    expect(ran).toEqual([{ a: 2, b: 3 }]);
    expect(result).toEqual({ text: 'It is 5.', steps: 2, toolCalls: 1 });
    expect(f.session.asked).toEqual(['custom-tool']);
  });

  it('returns the validation text for bad arguments without running the tool', async () => {
    ran.length = 0;
    const seen: string[] = [];
    let got = '';
    fake({ script: async m => { got = await m.call('add', { a: 'two', b: 3 }); return 'Sorry.'; } });
    const result = await runCopilot({ ...base, onActivity: l => seen.push(l) });
    expect(got).toContain('The arguments for add are not valid');
    expect(got).toMatch(/expected number/i);
    expect(got).toContain('a');
    expect(ran).toEqual([]);
    expect(seen).toEqual([]);
    expect(result.toolCalls).toBe(0);
  });

  it('tells the model when a tool fails instead of ending the run', async () => {
    let got = '';
    fake({ script: async m => { got = await m.call('explode', {}); return 'It could not be done.'; } });
    const result = await runCopilot({ ...base, tools: [broken] });
    expect(got).toBe('explode failed: the block is gone');
    expect(result).toEqual({ text: 'It could not be done.', steps: 1, toolCalls: 1 });
  });

  it('lets the model use only our tool names: a built-in tool request does not exist', async () => {
    const answers: string[] = [];
    const f = fake({ script: async m => {
      for (const name of ['bash', 'create', 'view', 'web_fetch', 'github-list_issues']) answers.push(await m.call(name, { command: 'echo hi' }));
      return 'I cannot run commands.';
    } });
    await runCopilot(base);
    const t = f.session.config.tools;
    expect(t.availableTools).toEqual(['custom:add']);
    expect(t.excludedTools).toEqual(['builtin:*', 'mcp:*']);
    expect(answers).toEqual(['bash', 'create', 'view', 'web_fetch', 'github-list_issues'].map(n => `Tool '${n}' does not exist.`));
    expect(f.session.builtInRan).toEqual([]);
    expect(f.session.asked).toEqual([]);
  });

  it('refuses a built-in tool request at the permission handler even if the tool filter did nothing', async () => {
    const answers: string[] = [];
    const f = fake({ ignoreFilters: true, script: async m => {
      for (const name of ['bash', 'create', 'view', 'web_fetch']) answers.push(await m.call(name, { command: 'echo hi' }));
      answers.push(await m.call('add', { a: 1, b: 1 }));
      return 'done';
    } });
    const result = await runCopilot(base);
    expect(f.session.asked).toEqual(['shell', 'write', 'read', 'url', 'custom-tool']);
    expect(answers.slice(0, 4).every(a => a.startsWith('The user rejected this tool call.'))).toBe(true);
    expect(answers[4]).toBe('2');
    expect(f.session.builtInRan).toEqual([]);
    expect(result.toolCalls).toBe(1);
  });

  it('approves nothing but our own tools', () => {
    const decide = copilotPermission(new Set(['add']));
    expect(decide({ kind: 'custom-tool', toolName: 'add' })).toEqual({ kind: 'approve-once' });
    for (const request of [
      { kind: 'shell' }, { kind: 'write' }, { kind: 'read' }, { kind: 'url' }, { kind: 'mcp', toolName: 'add' }, { kind: 'memory' }, { kind: 'hook' },
      { kind: 'extension-launch' }, { kind: 'workflow' }, { kind: 'something-new' }, { kind: 'custom-tool', toolName: 'bash' }, { kind: 'custom-tool' },
    ]) expect(decide(request).kind, JSON.stringify(request)).toBe('reject');
  });

  it('turns off everything else the runtime would add, and works in an empty temp folder that is removed', async () => {
    const f = fake();
    await runCopilot({ ...base, tools: [] });
    const c = f.session.config;
    expect(c.tools.availableTools).toEqual(['custom:telloffice_no_tools']);
    expect(c.tools.definitions).toEqual([]);
    expect(c.mcp.servers).toEqual({});
    expect(c.agents).toEqual({ includedBuiltinAgents: [], definitions: [], localDiscoveryOnly: true });
    expect(c.skills).toEqual({ enabled: false, includedBuiltinSkills: [] });
    expect(c.instructions).toEqual({ skipCustomInstructions: true, onDemandDiscovery: false });
    expect(c.hooks).toEqual({ enableRepositoryHooks: false, enableHostHooks: false });
    expect(c.extensions).toEqual({ enabled: false });
    expect(c.enableConfigDiscovery).toBe(false);
    expect(c.state.memory).toEqual({ enabled: false });
    expect(c.workingDirectory).toBe(f.client.cwd);
    expect(c.workingDirectory.startsWith(tmpdir())).toBe(true);
    expect(f.client.cwdWasEmptyFolder).toBe(true);
    expect(existsSync(c.workingDirectory)).toBe(false);
  });

  it('refuses tool names the runtime cannot take', async () => {
    const f = fake();
    await expect(runCopilot({ ...base, tools: [{ ...add, name: 'add numbers' }] })).rejects.toThrow(/tool name "add numbers"/);
    await expect(runCopilot({ ...base, tools: [add, add] })).rejects.toThrow(/tool name "add"/);
    expect(f.clients).toHaveLength(0);
  });

  it('rejects with an AbortError when stopped, and closes the session', async () => {
    const stop = new AbortController();
    let started!: () => void;
    const running = new Promise<void>(r => { started = r; });
    const f = fake({ script: async m => { m.say('Thinking.'); started(); return new Promise<string>(() => {}); } });
    const run = runCopilot({ ...base, abortSignal: stop.signal });
    await running;
    stop.abort();
    const error = await run.then(() => null, (e: unknown) => e as Error);
    expect(error?.name).toBe('AbortError');
    expect(f.session.aborts).toBe(1);
    expect(f.session.disconnected).toBe(true);
    expect(f.client.stops).toBe(1);
    expect(f.client.deleted).toEqual(['session-1']);
    expect(existsSync(f.client.cwd)).toBe(false);
  });

  it('does not run tools after it was stopped', async () => {
    ran.length = 0;
    const stop = new AbortController();
    let late = '';
    let finished!: () => void;
    const done = new Promise<void>(r => { finished = r; });
    fake({ script: async m => { stop.abort(); late = await m.call('add', { a: 1, b: 1 }); finished(); return 'x'; } });
    await expect(runCopilot({ ...base, abortSignal: stop.signal })).rejects.toMatchObject({ name: 'AbortError' });
    await done;
    expect(late).toContain('has been stopped');
    expect(ran).toEqual([]);
  });

  it('closes a runtime that only came up after the request was stopped', async () => {
    const stop = new AbortController();
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const clients: FakeClient[] = [];
    setCopilotFactory(async ({ cwd }) => { await gate; const c = new FakeClient({}); c.cwd = cwd; clients.push(c); return c; });
    const run = runCopilot({ ...base, abortSignal: stop.signal });
    stop.abort();
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
    expect(clients).toHaveLength(0);
    release();
    await new Promise(r => setTimeout(r, 20));
    expect(clients).toHaveLength(1);
    expect(clients[0]!.started).toBe(false);
    expect(clients[0]!.session).toBeUndefined();
    expect(clients[0]!.stops).toBe(1);
  });

  it('does not start anything when it was stopped before it began', async () => {
    const stop = new AbortController();
    stop.abort();
    const f = fake();
    await expect(runCopilot({ ...base, abortSignal: stop.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.clients).toHaveLength(0);
  });

  it('stops after maxSteps tool calls with the text there is', async () => {
    ran.length = 0;
    const replies: string[] = [];
    const f = fake({ script: async m => {
      m.say('Working on it.');
      for (let i = 0; i < 50; i++) { const r = await m.call('add', { a: i, b: 1 }); replies.push(r); if (/limit/.test(r)) break; }
      return new Promise<string>(() => {});
    } });
    const result = await runCopilot({ ...base, maxSteps: 3 });
    expect(result).toEqual({ text: 'Working on it.', steps: 1, toolCalls: 3 });
    expect(ran).toHaveLength(3);
    expect(replies).toHaveLength(4);
    expect(replies[3]).toContain('limit on tool calls');
    expect(f.session.aborts).toBe(1);
    expect(f.session.disconnected).toBe(true);
    expect(f.client.stops).toBe(1);
  });

  it('also stops a model that keeps sending arguments that do not validate', async () => {
    ran.length = 0;
    let asked = 0;
    fake({ script: async m => { for (;;) { asked++; if (/limit/.test(await m.call('add', { a: 'x' }))) break; } return new Promise<string>(() => {}); } });
    const result = await runCopilot({ ...base, maxSteps: 2 });
    expect(result.toolCalls).toBe(0);
    expect(asked).toBe(7);
    expect(ran).toEqual([]);
  });

  it('closes the session and the client on success', async () => {
    const f = fake();
    await runCopilot(base);
    expect(f.client.started).toBe(true);
    expect(f.session.aborts).toBe(0);
    expect(f.session.disconnected).toBe(true);
    expect(f.client.deleted).toEqual(['session-1']);
    expect(f.client.stops).toBe(1);
    expect(existsSync(f.client.cwd)).toBe(false);
  });

  it('closes the session and the client on error, and says what to do', async () => {
    const f = fake({ script: async () => { throw sessionError('402 You have no quota', { errorType: 'quota', statusCode: 402 }); } });
    const error = await runCopilot(base).then(() => null, (e: unknown) => e as Error);
    expect(error?.message).toMatch(/Copilot allowance is used up/);
    expect(f.session.disconnected).toBe(true);
    expect(f.client.deleted).toEqual(['session-1']);
    expect(f.client.stops).toBe(1);
    expect(existsSync(f.client.cwd)).toBe(false);
  });

  it('stops the client when the session cannot be created', async () => {
    const f = fake({ createError: sessionError('Model "gpt-9" is not available', { errorType: 'query' }) });
    await expect(runCopilot({ ...base, model: 'gpt-9' })).rejects.toThrow('The model "gpt-9" is not available on this Copilot account. Choose another model, or "auto".');
    expect(f.client.stops).toBe(1);
    expect(existsSync(f.client.cwd)).toBe(false);
  });

  it('puts errors in words a person can act on, not raw JSON-RPC text', async () => {
    const raw403 = 'Request session.send failed with message: GenericFailure, {"kind":"http","status":403,"statusText":"Forbidden","body":"unauthorized: not authorized to use this Copilot feature\\n","hasRequestId":true,"headers":[{"name":"content-type","value":"text/plain"}]}';
    const cases: [Error, RegExp][] = [
      [sessionError('No account', { errorType: 'authentication', errorCode: 'no_account' }), /not signed in to GitHub Copilot.*npm install -g @github\/copilot.*\/login/],
      [new Error(raw403), /not allowed to use Copilot here.*active Copilot subscription/],
      // The two errors GitHub really sent for an account without Copilot access, with model "auto" and with a named model.
      [sessionError(`Execution failed: model resolution leaf failed: GenericFailure, {"kind":"http","status":403,"statusText":"Forbidden","body":"unauthorized: not authorized to use this Copilot feature\\n","hasRequestId":true}`, { errorType: 'query' }), /signed in but is not allowed to use Copilot here/],
      [sessionError('You are not authorized to use this Copilot feature, it requires an enterprise or organization policy to be enabled. (Request ID: D13C:3DE5B6)', { errorType: 'authentication', statusCode: 403 }), /signed in but is not allowed to use Copilot here/],
      [sessionError('Unauthorized', { errorType: 'authentication', statusCode: 401 }), /not signed in to GitHub Copilot/],
      [sessionError('Forbidden', { errorType: 'authorization', statusCode: 403 }), /active Copilot subscription/],
      [sessionError('You have exceeded your premium request allowance', { errorType: 'quota' }), /allowance is used up/],
      [sessionError('slow down', { errorType: 'rate_limit', statusCode: 429 }), /Wait a minute/],
      [sessionError('The requested model is not supported', { errorType: 'query', statusCode: 400 }), /model "gpt-5" is not available/],
      [new Error('SDK protocol version mismatch: SDK supports versions 4-4, but server reports version 3.'), /too old.*npm install -g @github\/copilot/],
      [new Error('getaddrinfo ENOTFOUND api.githubcopilot.com'), /Could not reach GitHub Copilot/],
      [new Error('Could not resolve @microsoft/copilot-sdk-linux-x64. Reinstall @microsoft/copilot-sdk so its platform package is installed.'), /Copilot runtime for this computer was not found/],
      [new Error('Request x failed with message: GenericFailure, {"kind":"http","status":418,"body":"teapot"}'), /^Copilot could not complete the request \(HTTP 418\): teapot$/],
    ];
    for (const [thrown, expected] of cases) {
      fake({ script: async () => { throw thrown; } });
      const error = await runCopilot(base).then(() => null, (e: unknown) => e as Error);
      expect(error?.message, thrown.message).toMatch(expected);
      expect(error?.message).not.toMatch(/GenericFailure|\{"|hasRequestId/);
      expect(error?.cause).toBe(thrown);
    }
  });
});

describe('copilotStatus', () => {
  it('says who is signed in and which version runs', async () => {
    const f = fake({ login: 'mona' });
    expect(await copilotStatus()).toEqual({ ok: true, login: 'mona', version: '1.0.124' });
    expect(f.client.stops).toBe(1);
    expect(existsSync(f.client.cwd)).toBe(false);
  });

  it('says how to sign in when signed out', async () => {
    const f = fake({ signedIn: false });
    const s = await copilotStatus();
    expect(s).toMatchObject({ ok: false, reason: 'signed-out' });
    expect(s.ok === false && s.message).toMatch(/npm install -g @github\/copilot.*copilot.*\/login/);
    expect(f.client.stops).toBe(1);
  });

  it('says what to install when the SDK or the runtime is missing', async () => {
    setCopilotFactory(() => { throw new CopilotUnavailable('no-sdk'); });
    const noSdk = await copilotStatus();
    expect(noSdk).toMatchObject({ ok: false, reason: 'no-sdk' });
    expect(noSdk.ok === false && noSdk.message).toMatch(/add-on.*add @microsoft\/copilot-sdk/);

    const f = fake({ startError: new Error('Copilot CLI not found at /nowhere/copilot. Set COPILOT_CLI_PATH to use a custom installation.') });
    const noCli = await copilotStatus();
    expect(noCli).toMatchObject({ ok: false, reason: 'no-cli' });
    expect(noCli.ok === false && noCli.message).toMatch(/npm install -g @github\/copilot/);
    expect(f.client.stops).toBe(1);
  });

  it('reports an account that is signed in but may not use Copilot', async () => {
    fake({ modelsError: new Error('Request models.list failed with message: GenericFailure, {"kind":"http","status":403,"statusText":"Forbidden","body":"unauthorized: not authorized to use this Copilot feature\\n"}') });
    const s = await copilotStatus();
    expect(s).toMatchObject({ ok: false, reason: 'error' });
    expect(s.ok === false && s.message).toMatch(/active Copilot subscription/);
  });
});

describe('copilotModels', () => {
  it('lists the usable model ids with auto first', async () => {
    const f = fake({ models: [{ id: 'gpt-5' }, { id: 'auto' }, { id: 'o-old', policy: { state: 'disabled' } }, { id: 'claude-sonnet-4.5', policy: { state: 'enabled' } }, { id: 'gpt-5' }] });
    expect(await copilotModels()).toEqual(['auto', 'gpt-5', 'claude-sonnet-4.5']);
    expect(f.client.stops).toBe(1);
  });

  it('says how to sign in instead of listing when signed out', async () => {
    fake({ signedIn: false });
    await expect(copilotModels()).rejects.toThrow(/not signed in to GitHub Copilot/);
  });
});
