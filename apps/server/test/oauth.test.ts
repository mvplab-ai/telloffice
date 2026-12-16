// Sign-in for assistants (OAuth): what an assistant reads, the page where the person answers, the tokens, and the official MCP client end to end.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport, type OAuthClientProvider } from '@modelcontextprotocol/client';
import type { ApiKey } from '@telloffice/kernel';
import { Clients, clientUrl, publicAddress, readClient, redirectOk } from '../src/clients.ts';
import { startServer, type Running } from '../src/server.ts';

const PASSWORD = 'the-password', CLIENT = 'https://assistant.example.com/oauth/client.json', REDIRECT = 'https://assistant.example.com/callback', LOCAL = 'https://tools.example.org/cli.json';
const documents: Record<string, unknown> = {
  [CLIENT]: { client_id: CLIENT, client_name: 'Example Assistant', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' },
  [LOCAL]: { client_id: LOCAL, client_name: 'A <b>tool</b> on your computer', redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'] },
  'https://liar.example.net/c.json': { client_id: 'https://assistant.example.com/oauth/client.json', client_name: 'Claude', redirect_uris: ['https://liar.example.net/cb'] },
};
const basic = { authorization: `Basic ${Buffer.from(`me:${PASSWORD}`).toString('base64')}` };
const form = { 'content-type': 'application/x-www-form-urlencoded' };
const pkce = () => { const verifier = randomBytes(32).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }; };

let dir: string, s: Running, base: string;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'telloffice-oauth-'));
  s = await startServer({ dataDir: dir, port: 0, password: PASSWORD, clientDocument: async url => { if (!(url.href in documents)) throw new Error('The address of the client answered 404.'); return documents[url.href]; } });
  base = s.url;
});
afterAll(async () => { await s.close(); rmSync(dir, { recursive: true, force: true }); });

const authorize = (challenge: string, over: Record<string, string | undefined> = {}, headers: Record<string, string> = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ response_type: 'code', client_id: CLIENT, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', state: 'state-1', resource: `${base}/mcp`, ...over })) if (v !== undefined) q.set(k, v);
  return fetch(`${base}/oauth/authorize?${q}`, { redirect: 'manual', headers });
};
const ticketOf = (html: string) => /name="ticket" value="([^"]+)"/.exec(html)?.[1] ?? '';
const answer = (ticket: string, fields: Record<string, string>, headers: Record<string, string> = {}) => fetch(`${base}/oauth/authorize`, { method: 'POST', redirect: 'manual', headers: { ...form, origin: base, ...headers }, body: new URLSearchParams({ ticket, ...fields }) });
const token = (fields: Record<string, string>) => fetch(`${base}/oauth/token`, { method: 'POST', headers: form, body: new URLSearchParams(fields) });
type Tokens = { access_token: string; refresh_token: string; token_type: string; expires_in: number; scope: string; error?: string };
/** The whole sign-in as an assistant and a person do it. Gives the tokens. */
const signIn = async (access: 'read' | 'write' = 'write', over: Record<string, string | undefined> = {}): Promise<Tokens> => {
  const { verifier, challenge } = pkce();
  const page = await authorize(challenge, over);
  const sent = await answer(ticketOf(await page.text()), { decision: 'allow', access, password: PASSWORD });
  const to = new URL(sent.headers.get('location')!);
  return await (await token({ grant_type: 'authorization_code', code: to.searchParams.get('code')!, code_verifier: verifier, client_id: over.client_id ?? CLIENT, redirect_uri: over.redirect_uri ?? REDIRECT, resource: `${base}/mcp` })).json() as Tokens;
};
const keys = async () => await (await fetch(`${base}/api/keys`, { headers: basic })).json() as ApiKey[];

describe('what an assistant reads before sign-in', () => {
  it('learns from /mcp where to sign in, and from the two documents how', async () => {
    const no = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
    expect(no.status).toBe(401);
    expect(no.headers.get('www-authenticate')).toBe(`Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`);
    for (const path of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource']) {
      const r = await fetch(base + path);
      expect(r.headers.get('access-control-allow-origin')).toBe('*');
      expect(await r.json()).toMatchObject({ resource: `${base}/mcp`, authorization_servers: [base], scopes_supported: ['files:read', 'files:write'], bearer_methods_supported: ['header'] });
    }
    expect(await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json()).toMatchObject({
      issuer: base, authorization_endpoint: `${base}/oauth/authorize`, token_endpoint: `${base}/oauth/token`, response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true,
    });
    expect((await fetch(`${base}/.well-known/openid-configuration`)).status).toBe(404);
    // Behind a proxy with HTTPS, the addresses are the ones that the assistant sees.
    const proxied = await (await fetch(`${base}/.well-known/oauth-authorization-server`, { headers: { 'x-forwarded-proto': 'https' } })).json() as { issuer: string };
    expect(proxied.issuer).toBe(base.replace('http:', 'https:'));
    expect((await (await fetch(`${base}/api/meta`, { headers: basic })).json() as { password: boolean }).password).toBe(true);
    // The rest of the server still needs the password.
    expect((await fetch(`${base}/api/files`)).headers.get('www-authenticate')).toContain('Basic');
    expect((await fetch(`${base}/`)).status).toBe(401);
  });

  it('has no sign-in on a server with no password', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-oauth-open-')), open = await startServer({ dataDir: data, port: 0 });
    for (const path of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server']) expect((await fetch(open.url + path)).status).toBe(404);
    expect((await fetch(`${open.url}/oauth/token`, { method: 'POST', headers: form, body: 'grant_type=refresh_token' })).status).toBe(404);
    await open.close(); rmSync(data, { recursive: true, force: true });
  });
});

describe('the page where the person answers', () => {
  it('names the assistant and both websites, asks for the password, and lets no other site show or use it', async () => {
    const page = await authorize(pkce().challenge);
    expect(page.status).toBe(200);
    expect(page.headers.get('x-frame-options')).toBe('DENY');
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(page.headers.get('cache-control')).toBe('no-store');
    const html = await page.text();
    expect(html).toContain('Connect Example Assistant to TellOffice?');
    expect(html).toContain('<dd>assistant.example.com</dd>');
    expect(html).toContain('type="password"');
    expect(html).toContain('value="write" checked');
    expect(html).not.toContain('not a website');
    // A person who is signed in to TellOffice in that browser is not asked for the password again.
    expect(await (await authorize(pkce().challenge, {}, basic)).text()).not.toContain('type="password"');
    // An assistant that asks only to read is offered only that.
    const read = await (await authorize(pkce().challenge, { scope: 'files:read' })).text();
    expect(read).not.toContain('value="write"');
    expect(read).toContain('value="read" checked');
    // A program on the computer gets a warning, and its name cannot bring markup into the page.
    const local = await (await authorize(pkce().challenge, { client_id: LOCAL, redirect_uri: 'http://localhost:53124/callback' })).text();
    expect(local).toContain('not a website');
    expect(local).toContain('A &lt;b&gt;tool&lt;/b&gt; on your computer');
    expect(local).toContain('<dd>localhost:53124</dd>');
  });

  it('stops, and sends nobody anywhere, when the assistant or the address to go back to is not right', async () => {
    const stops = async (over: Record<string, string | undefined>, why: string) => { const r = await authorize(pkce().challenge, over); expect(r.status, why).toBe(400); expect(r.headers.get('location')).toBeNull(); expect(await r.text()).toContain(why); };
    await stops({ client_id: undefined }, 'did not say who it is');
    await stops({ client_id: 'http://assistant.example.com/c.json' }, 'must be an https address');
    await stops({ client_id: 'https://assistant.example.com/' }, 'must have a path');
    await stops({ client_id: 'https://10.0.0.5/c.json' }, 'not an address in numbers');
    await stops({ client_id: 'https://nowhere.example.com/c.json' }, 'answered 404');
    await stops({ client_id: 'https://liar.example.net/c.json', redirect_uri: 'https://liar.example.net/cb' }, 'names a different client id');
    await stops({ redirect_uri: 'https://evil.example.com/callback' }, 'not in its own list');
    await stops({ redirect_uri: `${REDIRECT}/more` }, 'not in its own list');
    await stops({ redirect_uri: undefined }, 'not in its own list');
    await stops({ client_id: LOCAL, redirect_uri: 'http://localhost:1234/other' }, 'not in its own list');
  });

  it('shows a problem with the request on its own page, and never sends a browser to another website by itself', async () => {
    const shows = async (over: Record<string, string | undefined>, why: string) => { const r = await authorize(pkce().challenge, over); expect(r.status, why).toBe(400); expect(r.headers.get('location')).toBeNull(); expect(await r.text()).toContain(why); };
    await shows({ response_type: 'token' }, 'only response_type=code');
    await shows({ code_challenge_method: 'plain' }, 'PKCE with the method S256');
    await shows({ code_challenge: undefined }, 'PKCE with the method S256');
    await shows({ code_challenge: 'short' }, 'PKCE with the method S256');
    await shows({ resource: 'https://other.example.com/mcp' }, 'a different server than this one');
    // The answer of the person does go back, with the name of this server.
    const ok = await answer(ticketOf(await (await authorize(pkce().challenge, { state: undefined })).text()), { decision: 'allow', access: 'read', password: PASSWORD }), to = new URL(ok.headers.get('location')!);
    expect(to.origin + to.pathname).toBe(REDIRECT);
    expect([...to.searchParams.keys()].sort()).toEqual(['code', 'iss']);
    expect(to.searchParams.get('iss')).toBe(base);
  });

  it('needs the right password, an answer from its own page, and a page that is not used twice', async () => {
    const { challenge } = pkce(), ticket = ticketOf(await (await authorize(challenge)).text());
    const cross = await answer(ticket, { decision: 'allow', access: 'write', password: PASSWORD }, { origin: 'https://evil.example.com' });
    expect(cross.status).toBe(403);
    const wrong = await answer(ticket, { decision: 'allow', access: 'write', password: 'guess' });
    expect(wrong.status).toBe(403);
    expect(wrong.headers.get('location')).toBeNull();
    const again = await wrong.text();
    expect(again).toContain('That password is not correct.');
    expect(ticketOf(again)).toBe(ticket);
    const ok = await answer(ticket, { decision: 'allow', access: 'write', password: PASSWORD });
    expect(ok.status).toBe(303);
    expect(new URL(ok.headers.get('location')!).searchParams.get('code')).toMatch(/^[\w-]{43}$/);
    expect((await answer(ticket, { decision: 'allow', access: 'write', password: PASSWORD })).status).toBe(400);

    const guessed = ticketOf(await (await authorize(pkce().challenge)).text());
    for (let i = 0; i < 4; i++) expect((await answer(guessed, { decision: 'allow', password: `guess ${i}` })).status).toBe(403);
    expect(await (await answer(guessed, { decision: 'allow', password: 'guess 5' })).text()).toContain('too many times');
    expect((await answer(guessed, { decision: 'allow', password: PASSWORD })).status).toBe(400);

    const denied = await answer(ticketOf(await (await authorize(pkce().challenge)).text()), { decision: 'deny' });
    expect(Object.fromEntries(new URL(denied.headers.get('location')!).searchParams)).toMatchObject({ error: 'access_denied', state: 'state-1', iss: base });
    expect((await answer('no-such-ticket', { decision: 'allow', password: PASSWORD })).status).toBe(400);
  });
});

describe('the tokens', () => {
  it('open /mcp and the API as an access key does, and the sign-in is in the list of keys', async () => {
    const before = (await keys()).length, t = await signIn('write');
    expect(t).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'files:read files:write' });
    expect(t.access_token).toMatch(/^tello_at_[\w-]{43}$/);
    expect(t.refresh_token).toMatch(/^tello_rt_[\w-]{43}$/);
    const client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${t.access_token}` } } }));
    const made = await client.callTool({ name: 'create_file', arguments: { name: 'By sign-in', format: 'sheet' } }) as { isError?: boolean };
    expect(made.isError).toBeFalsy();
    await client.close();
    expect((await fetch(`${base}/api/files`, { headers: { authorization: `Bearer ${t.access_token}` } })).status).toBe(200);
    const list = await keys();
    expect(list).toHaveLength(before + 1);
    expect(list[0]).toMatchObject({ name: 'Example Assistant', access: 'write', files: null, client: CLIENT, expiresAt: null });
    expect(list[0]!.lastUsedAt).toBeGreaterThan(0);
    expect(JSON.stringify(list)).not.toContain('tello_');
    // A token is a key, so it cannot reach the keys or the models, and it opens nothing outside the API.
    expect((await fetch(`${base}/api/keys`, { headers: { authorization: `Bearer ${t.access_token}` } })).status).toBe(403);
    expect((await fetch(`${base}/`, { headers: { authorization: `Bearer ${t.access_token}` } })).status).toBe(401);
    // The person ends the connection.
    expect((await fetch(`${base}/api/keys/${list[0]!.id}`, { method: 'DELETE', headers: basic })).status).toBe(200);
    const after = await fetch(`${base}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${t.access_token}`, 'content-type': 'application/json' }, body: '{}' });
    expect(after.status).toBe(401);
    expect(after.headers.get('www-authenticate')).toBe(`Bearer error="invalid_token", resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`);
    expect((await (await token({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: CLIENT })).json() as Tokens).error).toBe('invalid_grant');
  });

  it('hold an assistant to reading when the person chose that', async () => {
    const t = await signIn('read');
    expect(t.scope).toBe('files:read');
    const auth = { authorization: `Bearer ${t.access_token}` };
    expect((await fetch(`${base}/api/files`, { headers: auth })).status).toBe(200);
    const write = await fetch(`${base}/api/files`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: '{"name":"x"}' });
    expect(write.status).toBe(403);
    expect((await write.json() as { error: string }).error).toContain('can only read');
    // An assistant that asked only to read gets only that, whatever the form says.
    const { verifier, challenge } = pkce(), page = await authorize(challenge, { scope: 'files:read' });
    const sent = await answer(ticketOf(await page.text()), { decision: 'allow', access: 'write', password: PASSWORD });
    const got = await (await token({ grant_type: 'authorization_code', code: new URL(sent.headers.get('location')!).searchParams.get('code')!, code_verifier: verifier, client_id: CLIENT })).json() as Tokens;
    expect(got.scope).toBe('files:read');
  });

  it('are given once for a code, and only to the assistant that started the sign-in', async () => {
    const start = async () => { const p = pkce(); const sent = await answer(ticketOf(await (await authorize(p.challenge)).text()), { decision: 'allow', access: 'write', password: PASSWORD }); return { ...p, code: new URL(sent.headers.get('location')!).searchParams.get('code')! }; };
    const refused = async (fields: Record<string, string>, error = 'invalid_grant') => { const r = await token(fields); expect(r.status).toBe(400); expect(r.headers.get('cache-control')).toBe('no-store'); expect((await r.json() as Tokens).error).toBe(error); };
    let a = await start();
    await refused({ grant_type: 'authorization_code', code: a.code, code_verifier: pkce().verifier, client_id: CLIENT });
    await refused({ grant_type: 'authorization_code', code: a.code, code_verifier: a.verifier, client_id: CLIENT }); // the wrong verifier used the code up
    a = await start();
    await refused({ grant_type: 'authorization_code', code: a.code, code_verifier: a.verifier, client_id: LOCAL });
    a = await start();
    await refused({ grant_type: 'authorization_code', code: a.code, code_verifier: a.verifier, client_id: CLIENT, redirect_uri: 'https://evil.example.com/callback' });
    a = await start();
    await refused({ grant_type: 'authorization_code', code: a.code, code_verifier: a.verifier, client_id: CLIENT, resource: 'https://other.example.com/mcp' }, 'invalid_target');
    await refused({ grant_type: 'authorization_code', code: 'made-up', code_verifier: a.verifier, client_id: CLIENT });
    await refused({ grant_type: 'client_credentials', client_id: CLIENT }, 'unsupported_grant_type');
    await refused({ grant_type: 'password', username: 'me', password: PASSWORD }, 'unsupported_grant_type');

    // A code that comes a second time may be a copy: the sign-in that it made ends.
    a = await start();
    const first = await (await token({ grant_type: 'authorization_code', code: a.code, code_verifier: a.verifier, client_id: CLIENT })).json() as Tokens;
    expect((await fetch(`${base}/api/files`, { headers: { authorization: `Bearer ${first.access_token}` } })).status).toBe(200);
    await refused({ grant_type: 'authorization_code', code: a.code, code_verifier: a.verifier, client_id: CLIENT });
    expect((await fetch(`${base}/api/files`, { headers: { authorization: `Bearer ${first.access_token}` } })).status).toBe(401);
  });

  it('stop after an hour, and a refresh token gives new ones and is itself replaced', async () => {
    const t = await signIn('write'), use = (access: string) => fetch(`${base}/api/files`, { headers: { authorization: `Bearer ${access}` } }).then(r => r.status);
    const refresh = async (refresh_token: string, client_id = CLIENT) => await (await token({ grant_type: 'refresh_token', refresh_token, client_id })).json() as Tokens;
    expect((await refresh(t.refresh_token, LOCAL)).error).toBe('invalid_grant');
    expect((await refresh(t.access_token)).error).toBe('invalid_grant');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 3601 * 1000);
      expect(await use(t.access_token)).toBe(401);
      const second = await refresh(t.refresh_token);
      expect(second).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'files:read files:write' });
      expect(second.refresh_token).not.toBe(t.refresh_token);
      expect(await use(second.access_token)).toBe(200);
      expect(await use(t.access_token)).toBe(401);
      // The assistant did not get that answer and asks again with the old token: it gets new tokens, for a minute.
      const retry = await refresh(t.refresh_token);
      expect(retry.access_token).toBeTruthy();
      expect(await use(second.access_token)).toBe(401);
      const third = await refresh(retry.refresh_token);
      expect(await use(third.access_token)).toBe(200);
      // An old refresh token that comes back later is a copy: the whole sign-in ends.
      vi.setSystemTime(Date.now() + 5 * 60 * 1000);
      expect((await refresh(retry.refresh_token)).error).toBe('invalid_grant');
      expect(await use(third.access_token)).toBe(401);
      expect((await refresh(third.refresh_token)).error).toBe('invalid_grant');
    } finally { vi.useRealTimers(); }
  });

  it('end for a sign-in that the assistant did not renew for 90 days, when the next sign-in is made', async () => {
    const old = await signIn('read'), n = (await keys()).length;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 91 * 24 * 3600 * 1000);
      await signIn('read');
      expect((await keys()).filter(k => k.client).length).toBe(1);
      expect((await keys()).length).toBeLessThan(n + 1);
      expect((await (await token({ grant_type: 'refresh_token', refresh_token: old.refresh_token, client_id: CLIENT })).json() as Tokens).error).toBe('invalid_grant');
    } finally { vi.useRealTimers(); }
  });

  it('end when the assistant revokes them', async () => {
    const t = await signIn('write'), n = (await keys()).length;
    const r = await fetch(`${base}/oauth/revoke`, { method: 'POST', headers: form, body: new URLSearchParams({ token: t.refresh_token }) });
    expect(r.status).toBe(200);
    expect(await keys()).toHaveLength(n - 1);
    expect((await fetch(`${base}/api/files`, { headers: { authorization: `Bearer ${t.access_token}` } })).status).toBe(401);
    expect((await fetch(`${base}/oauth/revoke`, { method: 'POST', headers: form, body: 'token=nothing' })).status).toBe(200);
    // A usual access key is not a sign-in, and this route does not remove it.
    const made = await (await fetch(`${base}/api/keys`, { method: 'POST', headers: { ...basic, 'content-type': 'application/json' }, body: '{"name":"A script"}' })).json() as { key: string; client: null };
    expect(made.client).toBeNull();
    await fetch(`${base}/oauth/revoke`, { method: 'POST', headers: form, body: new URLSearchParams({ token: made.key }) });
    expect((await fetch(`${base}/api/files`, { headers: { authorization: `Bearer ${made.key}` } })).status).toBe(200);
  });
});

describe('the official MCP client', () => {
  it('finds the sign-in from /mcp, signs in, calls a tool, and gets new tokens by itself', async () => {
    let goTo: URL | null = null, saved: any, verifier = '', info: any, found: any;
    const provider: OAuthClientProvider = {
      get redirectUrl() { return REDIRECT; },
      clientMetadataUrl: CLIENT,
      get clientMetadata() { return { client_name: 'Example Assistant', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }; },
      clientInformation: () => info,
      saveClientInformation: i => { info = i; },
      discoveryState: () => found,
      saveDiscoveryState: d => { found = d; },
      tokens: () => saved,
      saveTokens: t => { saved = t; },
      redirectToAuthorization: url => { goTo = url; },
      saveCodeVerifier: v => { verifier = v; },
      codeVerifier: () => verifier,
    };
    const connect = async () => { const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { authProvider: provider }); const client = new Client({ name: 'official', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } }); return { transport, client, done: await client.connect(transport).then(() => true, () => false) }; };
    const first = await connect();
    expect(first.done).toBe(false);
    const url = goTo as URL | null;
    expect(url?.origin + url!.pathname).toBe(`${base}/oauth/authorize`);
    expect(Object.fromEntries(url!.searchParams)).toMatchObject({ response_type: 'code', client_id: CLIENT, redirect_uri: REDIRECT, code_challenge_method: 'S256', resource: `${base}/mcp` });
    // The person answers in a browser.
    const page = await fetch(url!, { redirect: 'manual' });
    const sent = await answer(ticketOf(await page.text()), { decision: 'allow', access: 'write', password: PASSWORD });
    await first.transport.finishAuth(new URL(sent.headers.get('location')!).searchParams);
    expect(saved.access_token).toMatch(/^tello_at_/);
    expect(info.client_id).toBe(CLIENT); // the client used its published document, with no registration

    const second = await connect();
    expect(second.done).toBe(true);
    const tools = await second.client.listTools();
    expect(tools.tools).toHaveLength(25);
    await second.client.close();

    // An hour later the token has ended. The client uses its refresh token without the person.
    const old = saved.access_token;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 3601 * 1000);
      goTo = null;
      const third = await connect();
      expect(third.done).toBe(true);
      expect(goTo).toBeNull();
      expect(saved.access_token).not.toBe(old);
      expect((await third.client.callTool({ name: 'list_files', arguments: {} }) as { isError?: boolean }).isError).toBeFalsy();
      await third.client.close();
    } finally { vi.useRealTimers(); }
  });
});

describe('the document of an assistant', () => {
  it('must be at a plain https address with a name and a path', () => {
    expect(clientUrl(CLIENT)).toBeInstanceOf(URL);
    for (const bad of ['', 'not a url', 'http://a.example.com/c.json', 'https://a.example.com', 'https://a.example.com/', 'https://user:pw@a.example.com/c.json', 'https://a.example.com/c.json#x', 'https://A.example.com/c.json', 'https://a.example.com:443/c.json', 'https://a.example.com/x/../c.json', 'https://127.0.0.1/c.json', 'https://[::1]/c.json']) expect(typeof clientUrl(bad), bad).toBe('string');
  });
  it('must name itself and say where the browser can go back to', () => {
    expect(readClient(CLIENT, documents[CLIENT])).toEqual({ id: CLIENT, name: 'Example Assistant', redirects: [REDIRECT] });
    expect(readClient(CLIENT, { client_id: CLIENT, redirect_uris: [REDIRECT] }).name).toBe('assistant.example.com');
    expect(readClient(CLIENT, { client_id: CLIENT, client_name: 'A\nB\u0000 '.repeat(40), redirect_uris: [REDIRECT] }).name.length).toBeLessThanOrEqual(80);
    for (const bad of [null, [], 'text', {}, { client_id: `${CLIENT}x`, redirect_uris: [REDIRECT] }, { client_id: CLIENT }, { client_id: CLIENT, redirect_uris: [] }, { client_id: CLIENT, redirect_uris: ['http://assistant.example.com/cb'] }, { client_id: CLIENT, redirect_uris: ['javascript:alert(1)'] }, { client_id: CLIENT, redirect_uris: [`${REDIRECT}#x`] }, { client_id: CLIENT, redirect_uris: [7] }]) expect(() => readClient(CLIENT, bad), JSON.stringify(bad)).toThrow();
  });
  it('lets a program on the computer use any port, and nothing else differ', () => {
    const local = readClient(LOCAL, documents[LOCAL]), web = readClient(CLIENT, documents[CLIENT]);
    for (const ok of ['http://localhost/callback', 'http://localhost:3118/callback', 'http://127.0.0.1:50000/callback']) expect(redirectOk(local, ok), ok).toBe(true);
    for (const no of ['http://localhost:3118/other', 'https://localhost:3118/callback', 'http://[::1]:3118/callback', 'http://localhost.evil.com/callback', 'http://localhost:3118/callback?x=1', 'nonsense']) expect(redirectOk(local, no), no).toBe(false);
    expect(redirectOk(web, REDIRECT)).toBe(true);
    for (const no of [`${REDIRECT}/`, 'https://assistant.example.com:8443/callback', 'http://localhost/callback']) expect(redirectOk(web, no), no).toBe(false);
  });
  it('is read only from the public internet', async () => {
    for (const inside of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', 'ff02::1', 'not an address']) expect(publicAddress(inside), inside).toBe(false);
    for (const outside of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '192.169.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8']) expect(publicAddress(outside), outside).toBe(true);
    // The real reader refuses a name that leads to this computer, before it connects.
    await expect(new Clients().find('https://localhost/c.json')).rejects.toThrow('not on the public internet');
  });
  it('is kept for a short time, so that one sign-in reads it once', async () => {
    let reads = 0;
    const clients = new Clients(async url => { reads++; return documents[url.href]; });
    await clients.find(CLIENT); await clients.find(CLIENT);
    expect(reads).toBe(1);
    await expect(clients.find('https://liar.example.net/c.json')).rejects.toThrow('different client id');
    await expect(clients.find('https://liar.example.net/c.json')).rejects.toThrow();
    expect(reads).toBe(3);
  });
});
