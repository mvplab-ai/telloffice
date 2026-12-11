// Signing in to OpenRouter and to a ChatGPT plan, against stand-ins for their servers that check what the real ones check.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, createSign, generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { listBlocks } from '@telloffice/format-doc';
import type { FileSummary, Provider, Run } from '@telloffice/kernel';
import { setCopilotFactory, type CopilotClientLike, type CopilotSessionConfig } from '@telloffice/agent';
import { startServer, type Running } from '../src/server.ts';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const sha = (s: string) => createHash('sha256').update(s).digest('base64url');

let dir: string, server: Running, mock: Server, base: string;
/** What the stand-in servers saw and were told to expect. */
const seen = { challenge: '', nonce: '', bearer: [] as string[], bodies: [] as Record<string, any>[], refreshes: 0, revoked: 0, expiresIn: 3600, fail: '' as '' | 'limit' | 'detail', badSignature: false, scope: 'chatgpt.tokens.use.direct email offline_access openid profile resource.invoke' };
const read = (req: IncomingMessage) => new Promise<string>(ok => { let s = ''; req.on('data', d => (s += d)); req.on('end', () => ok(s)); });
const idToken = (clientId: string) => {
  const head = b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' }), body = b64({ iss: base, aud: clientId, sub: 'user-1', email: 'dana@example.com', nonce: seen.nonce, exp: Math.floor(Date.now() / 1000) + 600 });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey).toString('base64url');
  return `${head}.${body}.${seen.badSignature ? sig.replace(/^./, c => (c === 'A' ? 'B' : 'A')) : sig}`;
};
const sse = (events: unknown[]) => events.map(e => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const answer = (output: unknown[]) => ({ id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: 'gpt-test', output, incomplete_details: null, usage: { input_tokens: 5, output_tokens: 3, total_tokens: 8, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } } });
const words = (text: string) => ({ type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] });

beforeAll(async () => {
  mock = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x'), body = await read(req);
    const json = (status: number, v: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (url.pathname === '/.well-known/openid-configuration') return json(200, { issuer: base, jwks_uri: `${base}/jwks`, revocation_endpoint: `${base}/revoke` });
    if (url.pathname === '/jwks') return json(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
    if (url.pathname === '/revoke') { seen.revoked++; res.writeHead(200); return res.end(); }
    if (url.pathname === '/api/accounts/oauth/token') {
      const f = new URLSearchParams(body);
      if (f.get('resource') !== `${base}/v1`) return json(400, { error: 'invalid_target' });
      if (f.get('grant_type') === 'authorization_code') {
        if (f.get('code') !== 'good-code' || sha(f.get('code_verifier') ?? '') !== seen.challenge || f.get('client_id') !== 'oaiapp_issued' || !f.get('redirect_uri')?.endsWith('/auth/callback')) return json(400, { error: 'invalid_grant' });
        return json(200, { access_token: 'access-1', refresh_token: 'refresh-1', id_token: idToken('oaiapp_issued'), token_type: 'Bearer', expires_in: seen.expiresIn, scope: seen.scope });
      }
      if (f.get('refresh_token') !== `refresh-${seen.refreshes + 1}` || f.get('client_id') !== 'oaiapp_issued') return json(400, { error: 'invalid_grant' });
      seen.refreshes++;
      return json(200, { access_token: `access-${seen.refreshes + 1}`, refresh_token: `refresh-${seen.refreshes + 1}`, token_type: 'Bearer', expires_in: 3600 });
    }
    if (url.pathname === '/v1/models' || url.pathname === '/v1/responses') {
      const bearer = (req.headers.authorization ?? '').replace('Bearer ', '');
      seen.bearer.push(bearer);
      if (!/^access-\d+$/.test(bearer)) return json(401, { error: { message: 'bad token', code: 'invalid_token' } });
      if (url.pathname === '/v1/models') return json(200, { models: [{ slug: 'gpt-test', display_name: 'GPT Test', visibility: 'list' }, { slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide' }, { slug: 'gpt-small', display_name: 'GPT Small', visibility: 'list' }] });
      const b = JSON.parse(body) as Record<string, any>;
      seen.bodies.push(b);
      // The plan route refuses what the key route accepts.
      const refused = ['max_output_tokens', 'temperature', 'top_p', 'metadata', 'user', 'truncation', 'previous_response_id'].find(k => k in b);
      if (b.store !== false || b.stream !== true || refused || b.input.some((i: any) => i.role === 'system') || (b.tools ?? []).some((t: any) => t.type === 'function')) return json(400, { error: { message: 'unsupported', code: 'subscription_sharing_unsupported_capability', param: refused ?? 'shape' } });
      if (seen.fail === 'detail') return json(403, { detail: 'Not available in your region' });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      if (seen.fail === 'limit') return res.end(sse([{ type: 'response.created', response: {} }, { type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'limit' } } }]));
      const called = b.input.some((i: any) => i.type === 'function_call_output');
      const fn = b.tools?.[0]?.tools?.find((t: any) => t.name === 'insert_blocks');
      const out = fn && !called ? [{ type: 'function_call', id: 'fc_1', call_id: 'call_1', status: 'completed', name: 'insert_blocks', namespace: 'telloffice', arguments: JSON.stringify({ after: 'end', blocks: [{ type: 'paragraph', text: 'Written on a ChatGPT plan.' }] }) }] : [words(fn ? 'Added a paragraph.' : 'ready')];
      return res.end(sse([{ type: 'response.created', response: {} }, { type: 'response.completed', response: answer(out) }]));
    }
    if (url.pathname === '/api/v1/auth/keys') {
      const b = JSON.parse(body) as { code: string; code_verifier: string; code_challenge_method: string };
      return b.code === 'or-code' && sha(b.code_verifier) === seen.challenge && b.code_challenge_method === 'S256' ? json(200, { key: 'sk-or-test' }) : json(400, { error: { message: 'Invalid code' } });
    }
    if (url.pathname === '/api/v1/models') return req.headers.authorization === 'Bearer sk-or-test' ? json(200, { data: [{ id: 'acme/writer' }, { id: 'openrouter/auto' }] }) : json(401, {});
    json(404, {});
  });
  await new Promise<void>(ok => mock.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(mock.address() as { port: number }).port}`;
  dir = mkdtempSync(join(tmpdir(), 'telloffice-connect-'));
  server = await startServer({ dataDir: dir, port: 0, webDir: null, connect: { openrouter: base, openaiAuth: base, openaiApi: `${base}/v1` } });
});
afterAll(async () => { await server.close(); await new Promise(r => mock.close(r)); rmSync(dir, { recursive: true, force: true }); });

const api = async <T>(path: string, init?: { method?: string; json?: unknown }) => {
  const res = await fetch(`${server.url}/api${path}`, { method: init?.method ?? (init?.json !== undefined ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: init?.json !== undefined ? JSON.stringify(init.json) : undefined });
  return { status: res.status, body: (await res.json()) as T };
};
/** Plays the browser: starts a sign-in, "approves" at the provider, and follows the way back. */
async function chatgptSignIn(back: Record<string, string>, providerId?: string) {
  const start = (await api<{ url: string; paste: boolean; redirect: string }>('/connect/chatgpt/start', { json: { origin: server.url, providerId } })).body;
  const q = new URL(start.url).searchParams;
  seen.challenge = q.get('code_challenge')!; seen.nonce = q.get('nonce')!;
  const res = await fetch(`${start.redirect}?${new URLSearchParams({ state: q.get('state')!, ...back })}`, { redirect: 'manual' });
  return { start, q, to: new URL(res.headers.get('location') ?? '/none', server.url) };
}

describe('signing in instead of pasting a key', () => {
  it('connects OpenRouter: the person approves there and their own key arrives here', async () => {
    const start = (await api<{ url: string; paste: boolean }>('/connect/openrouter/start', { json: { origin: server.url } })).body;
    const q = new URL(start.url).searchParams;
    expect(start.url.startsWith(`${base}/auth?`)).toBe(true);
    expect(start.paste).toBe(false);
    expect(q.get('callback_url')).toBe(`${server.url}/auth/openrouter`);
    expect(q.get('code_challenge_method')).toBe('S256');
    seen.challenge = q.get('code_challenge')!;
    const res = await fetch(`${server.url}/auth/openrouter?code=or-code&state=${q.get('state')}`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    const id = new URL(res.headers.get('location')!, server.url).searchParams.get('connected')!;
    const p = (await api<Provider[]>('/providers')).body.find(x => x.id === id)!;
    expect(p).toMatchObject({ kind: 'openai-compatible', label: 'OpenRouter', baseUrl: `${base}/api/v1`, model: 'openrouter/auto', hasKey: true });
    expect(JSON.stringify(p)).not.toContain('sk-or-test');
    expect((await api<{ models: string[] }>('/providers/models', { json: { providerId: id } })).body.models).toEqual(['acme/writer', 'openrouter/auto']);
    // The same way back cannot be walked twice, and a code that was never asked for is refused.
    const again = await fetch(`${server.url}/auth/openrouter?code=or-code&state=${q.get('state')}`, { redirect: 'manual' });
    expect(new URL(again.headers.get('location')!, server.url).searchParams.get('connect_error')).toContain('not started here');
  });

  it('asks for the code to be pasted when OpenRouter cannot send the browser back', async () => {
    const start = (await api<{ url: string; paste: boolean; state: string }>('/connect/openrouter/start', { json: { origin: 'http://192.168.1.20:4300' } })).body;
    const q = new URL(start.url).searchParams;
    expect(start.paste).toBe(true);
    expect(q.has('callback_url')).toBe(false);
    seen.challenge = q.get('code_challenge')!;
    expect((await api<{ error: string }>('/connect/openrouter/finish', { json: { code: 'wrong', state: start.state } })).status).toBe(400);
    const second = (await api<{ url: string; state: string }>('/connect/openrouter/start', { json: { origin: 'http://192.168.1.20:4300' } })).body;
    seen.challenge = new URL(second.url).searchParams.get('code_challenge')!;
    expect((await api<Provider>('/connect/openrouter/finish', { json: { code: ' or-code ', state: second.state } })).body.label).toBe('OpenRouter');
  });

  it('connects a ChatGPT plan, and the agent then works on it in the shape that route demands', async () => {
    const { start, q, to } = await chatgptSignIn({ code: 'good-code', client_id: 'oaiapp_issued', scope: seen.scope });
    expect(start.url.startsWith(`${base}/api/accounts/authorize?`)).toBe(true);
    expect(start.redirect).toBe(`http://127.0.0.1:${server.port}/auth/callback`);
    expect(Object.fromEntries(q)).toMatchObject({ client_id: 'dynamic_agent_client', agent_name_hint: 'TellOffice', response_type: 'code', redirect_uri: start.redirect, resource: `${base}/v1`, code_challenge_method: 'S256', scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct' });
    expect(q.get('ext_agent_host_id')).toMatch(/^urn:uuid:[0-9a-f-]{36}$/);
    const id = to.searchParams.get('connected')!;
    expect(id, to.search).toBeTruthy();
    const p = (await api<Provider[]>('/providers')).body.find(x => x.id === id)!;
    expect(p).toMatchObject({ kind: 'chatgpt', label: 'ChatGPT plan · dana@example.com', model: 'gpt-test', hasKey: true });
    expect((await api<{ models: string[] }>('/providers/models', { json: { providerId: id } })).body.models).toEqual(['gpt-test', 'gpt-small']);

    // "Test" asks for 512 tokens at most, which this route refuses: the request has to arrive without it.
    seen.bodies.length = 0;
    expect((await api<{ ok: boolean; reply?: string; error?: string }>(`/providers/${id}/test`, { method: 'POST' })).body).toMatchObject({ ok: true, reply: 'ready' });
    expect(seen.bodies[0]).toMatchObject({ store: false, stream: true, model: 'gpt-test' });

    await api(`/providers/${id}`, { method: 'PATCH', json: { isDefault: true } });
    const file = (await api<FileSummary>('/files', { json: {} })).body, tab = file.tabs[0]!.id;
    const doc = new Y.Doc(), events: Run[] = [];
    const live = await new Promise<HocuspocusProvider>(done => { const h = new HocuspocusProvider({ url: `${server.url.replace('http', 'ws')}/sync`, name: tab, document: doc, onStateless: ({ payload }) => { const e = JSON.parse(payload); if (e.type === 'run') events.push(e.run); }, onSynced: () => done(h) }); });
    seen.bodies.length = 0;
    const run = (await api<Run>(`/tabs/${tab}/runs`, { json: { instruction: 'Add one paragraph' } })).body;
    for (let i = 0; i < 80 && !events.some(e => e.id === run.id && e.status !== 'running'); i++) await new Promise(r => setTimeout(r, 50));
    const end = events.filter(e => e.id === run.id).pop()!;
    expect(end.error ?? '').toBe('');
    expect(end).toMatchObject({ status: 'done', summary: 'Added a paragraph.' });
    expect(listBlocks(doc).map(b => b.text)).toContain('Written on a ChatGPT plan.');
    const [first, second] = seen.bodies;
    expect(first!.tools).toHaveLength(1);
    expect(first!.tools[0]).toMatchObject({ type: 'namespace', name: 'telloffice' });
    expect(first!.tools[0].tools.map((t: any) => t.name)).toContain('insert_blocks');
    expect(first!.input[0].role).toBe('developer');
    expect(second!.input.find((i: any) => i.type === 'function_call')).toMatchObject({ name: 'insert_blocks', namespace: 'telloffice', call_id: 'call_1' });
    expect(second!.input.some((i: any) => i.type === 'function_call_output' && i.call_id === 'call_1')).toBe(true);
    expect(second!.input.some((i: any) => i.type === 'item_reference')).toBe(false);
    live.destroy();

    // A limit that arrives inside the stream, and a refusal that arrives before it, both end in words a person can act on.
    seen.fail = 'limit';
    expect((await api<{ ok: boolean; error: string }>(`/providers/${id}/test`, { method: 'POST' })).body.error).toContain('chatgpt.com/settings/usage');
    seen.fail = 'detail';
    expect((await api<{ ok: boolean; error: string }>(`/providers/${id}/test`, { method: 'POST' })).body.error).toContain('Not available in your region');
    seen.fail = '';
  });

  it('renews the sign-in when it has run out, once, and signs the same account in again without a second copy', async () => {
    const id = (await api<Provider[]>('/providers')).body.find(x => x.kind === 'chatgpt')!.id;
    // Sign in again with a token that lasts one second: the next request has to renew before it is sent.
    seen.expiresIn = 1;
    const { q, to } = await chatgptSignIn({ code: 'good-code' }, id);
    expect(Object.fromEntries(q)).toMatchObject({ client_id: 'oaiapp_issued', login_hint: 'dana@example.com' });
    expect(q.has('agent_name_hint')).toBe(false);
    expect(q.get('id_token_hint')).toBeTruthy();
    expect(to.searchParams.get('connected')).toBe(id);
    expect((await api<Provider[]>('/providers')).body.filter(x => x.kind === 'chatgpt')).toHaveLength(1);
    seen.expiresIn = 3600; seen.bearer.length = 0;
    const [a, b] = await Promise.all([api<{ ok: boolean }>(`/providers/${id}/test`, { method: 'POST' }), api<{ ok: boolean }>(`/providers/${id}/test`, { method: 'POST' })]);
    expect([a.body.ok, b.body.ok]).toEqual([true, true]);
    expect(seen.refreshes).toBe(1);
    expect(new Set(seen.bearer)).toEqual(new Set(['access-2']));
  });

  it('saves nothing when the identity cannot be verified, plan use was not granted, or the person said no', async () => {
    const before = (await api<Provider[]>('/providers')).body.length;
    seen.badSignature = true;
    expect((await chatgptSignIn({ code: 'good-code', client_id: 'oaiapp_issued' })).to.searchParams.get('connect_error')).toContain('could not be verified');
    seen.badSignature = false; seen.scope = 'email offline_access openid profile';
    expect((await chatgptSignIn({ code: 'good-code', client_id: 'oaiapp_issued' })).to.searchParams.get('connect_error')).toContain('did not grant use of your plan');
    seen.scope = 'chatgpt.tokens.use.direct email offline_access openid profile resource.invoke';
    expect((await chatgptSignIn({ error: 'access_denied' })).to.searchParams.get('connect_error')).toContain('did not allow');
    expect((await chatgptSignIn({ code: 'good-code' })).to.searchParams.get('connect_error')).toContain('did not finish registering');
    const forged = await fetch(`${server.url}/auth/callback?code=good-code&state=made-up&client_id=oaiapp_issued`, { redirect: 'manual' });
    expect(new URL(forged.headers.get('location')!, server.url).searchParams.get('connect_error')).toContain('not started here');
    expect((await api<Provider[]>('/providers')).body.length).toBe(before);
  });

  it('takes the pasted address when the browser is on another machine, and ends the session at OpenAI on removal', async () => {
    const start = (await api<{ url: string; paste: boolean; redirect: string }>('/connect/chatgpt/start', { json: { origin: 'https://office.example.com' } })).body;
    expect(start.paste).toBe(true);
    const q = new URL(start.url).searchParams;
    seen.challenge = q.get('code_challenge')!; seen.nonce = q.get('nonce')!;
    expect((await api<{ error: string }>('/connect/chatgpt/finish', { json: { url: 'good-code' } })).body.error).toContain('not a whole address');
    const p = (await api<Provider>('/connect/chatgpt/finish', { json: { url: `${start.redirect}?code=good-code&state=${q.get('state')}&client_id=oaiapp_issued` } })).body;
    expect(p.kind).toBe('chatgpt');
    expect((await api<{ ok: boolean; revoked: boolean }>(`/providers/${p.id}`, { method: 'DELETE' })).body).toEqual({ ok: true, revoked: true });
    expect(seen.revoked).toBe(1);
    expect((await api<Provider[]>('/providers')).body.some(x => x.kind === 'chatgpt')).toBe(false);
  });

  it('cannot be given a ChatGPT plan by hand', async () => {
    expect((await api('/providers', { json: { kind: 'chatgpt', label: 'x', model: 'y' } })).status).toBe(400);
  });

  it('removes a sign-in, and signs in again, after secret.key was lost', async () => {
    expect((await chatgptSignIn({ code: 'good-code', client_id: 'oaiapp_issued' })).to.searchParams.get('connected')).toBeTruthy();
    const id = (await api<Provider[]>('/providers')).body.find(x => x.kind === 'chatgpt')!.id;
    // A new secret.key: every saved key can no longer be read.
    await server.close();
    writeFileSync(join(dir, 'secret.key'), randomBytes(32));
    server = await startServer({ dataDir: dir, port: 0, webDir: null, connect: { openrouter: base, openaiAuth: base, openaiApi: `${base}/v1` } });
    expect((await api<Provider[]>('/providers')).status).toBe(200);
    const removed = await api<{ ok: boolean; revoked: boolean }>(`/providers/${id}`, { method: 'DELETE' });
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ ok: true, revoked: false });
    expect((await chatgptSignIn({ code: 'good-code', client_id: 'oaiapp_issued' })).to.searchParams.get('connected')).toBeTruthy();
    expect((await api<Provider[]>('/providers')).body.filter(x => x.kind === 'chatgpt')).toHaveLength(1);
  });
});

describe('GitHub Copilot', () => {
  // A stand-in for GitHub's runtime: it is "signed in", and its model calls the one tool it is offered.
  const fake = (o: { signedIn?: boolean; allowed?: boolean } = {}): CopilotClientLike & { configs: CopilotSessionConfig[] } => ({
    configs: [],
    async start() {}, async stop() {}, async getStatus() { return { version: '9.9.9' }; },
    async getAuthStatus() { return { isAuthenticated: o.signedIn ?? true, login: 'dana' }; },
    async listModels() { if (o.allowed === false) throw new Error('Request failed with status 403: You are not authorized to use this Copilot feature'); return [{ id: 'gpt-test' }, { id: 'off', policy: { state: 'disabled' } }]; },
    async createSession(config) {
      this.configs.push(config);
      return { sessionId: 's1', async abort() {}, async disconnect() {}, async sendAndWait() {
        const tool = config.tools.definitions.find(d => d.name === 'insert_blocks');
        if (!tool) return { data: { content: 'ready' } };
        if (config.permissions.onRequest({ kind: 'custom-tool', toolName: 'insert_blocks' }).kind !== 'approve-once') throw new Error('our own tool was refused');
        await tool.handler({ after: 'end', blocks: [{ type: 'paragraph', text: 'Written on a Copilot plan.' }] });
        return { data: { content: 'Added a paragraph.' } };
      } };
    },
  });
  afterAll(() => setCopilotFactory(null));

  it('is refused with the reason when the machine is not signed in or the account has no Copilot', async () => {
    setCopilotFactory(() => fake({ signedIn: false }));
    expect((await api<{ ok: boolean; reason: string; install: string }>('/connect/copilot')).body).toMatchObject({ ok: false, reason: 'signed-out', install: expect.stringContaining('@microsoft/copilot-sdk') });
    expect((await api<{ error: string }>('/connect/copilot', { method: 'POST' })).status).toBe(400);
    setCopilotFactory(() => fake({ allowed: false }));
    const refused = await api<{ error: string }>('/connect/copilot', { method: 'POST' });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatch(/Copilot/);
    expect((await api<Provider[]>('/providers')).body.some(p => p.kind === 'copilot')).toBe(false);
    expect((await api('/providers', { json: { kind: 'copilot', label: 'x', model: 'auto' } })).status).toBe(400);
  });

  it('connects once, lists its models, and runs the agent on it with only our tools', async () => {
    const client = fake();
    setCopilotFactory(() => client);
    const made = (await api<Provider>('/connect/copilot', { method: 'POST' })).body;
    expect(made).toMatchObject({ kind: 'copilot', label: 'GitHub Copilot · dana', model: 'auto', hasKey: false });
    expect((await api<Provider>('/connect/copilot', { method: 'POST' })).body.id).toBe(made.id);
    expect((await api<{ models: string[] }>('/providers/models', { json: { providerId: made.id } })).body.models).toEqual(['auto', 'gpt-test']);
    expect((await api<{ ok: boolean; reply: string }>(`/providers/${made.id}/test`, { method: 'POST' })).body).toEqual({ ok: true, reply: 'ready' });

    await api(`/providers/${made.id}`, { method: 'PATCH', json: { isDefault: true, model: 'gpt-test' } });
    const file = (await api<FileSummary>('/files', { json: {} })).body, tab = file.tabs[0]!.id;
    const doc = new Y.Doc(), events: Run[] = [];
    const live = await new Promise<HocuspocusProvider>(done => { const h = new HocuspocusProvider({ url: `${server.url.replace('http', 'ws')}/sync`, name: tab, document: doc, onStateless: ({ payload }) => { const e = JSON.parse(payload); if (e.type === 'run') events.push(e.run); }, onSynced: () => done(h) }); });
    const run = (await api<Run>(`/tabs/${tab}/runs`, { json: { instruction: 'Add one paragraph' } })).body;
    for (let i = 0; i < 80 && !events.some(e => e.id === run.id && e.status !== 'running'); i++) await new Promise(r => setTimeout(r, 50));
    const end = events.filter(e => e.id === run.id).pop()!;
    expect(end.error ?? '').toBe('');
    expect(end).toMatchObject({ status: 'done', summary: 'Added a paragraph.' });
    expect(listBlocks(doc).map(b => b.text)).toContain('Written on a Copilot plan.');
    const session = client.configs.at(-1)!;
    expect(session.model).toBe('gpt-test');
    expect(session.tools.excludedTools).toEqual(['builtin:*', 'mcp:*']);
    expect(session.tools.availableTools.every(t => t.startsWith('custom:'))).toBe(true);
    expect(session.permissions.onRequest({ kind: 'shell' }).kind).toBe('reject');
    live.destroy();
  });
});
