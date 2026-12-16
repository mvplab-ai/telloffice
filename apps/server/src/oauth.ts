// Sign-in for assistants (OAuth 2.1, as the MCP authorization specification asks). An assistant that cannot send a
// fixed access key, such as a connector of a chat app, sends the person to this server. The person gives the password
// of the server and chooses what the assistant can do. The server then gives the assistant tokens, which are an access
// key with a secret that changes each hour. Only a server with a password has sign-in: without one there is nothing to protect.
import { createHash, randomBytes } from 'node:crypto';
import type { Context, Hono } from 'hono';
import { Clients, loopback, redirectOk, type ClientInfo } from './clients.ts';
import { publicOrigin } from './hosts.ts';
import { passwordOk, samePassword } from './password.ts';
import { crossSite } from './sync.ts';
import type { Store, Tokens } from './store.ts';

export interface OAuthDeps { store: Store; password: string; /** Read the document of a client. Tests give their own. */ clientDocument?: (url: URL) => Promise<unknown> }

/** The paths of sign-in that must answer without the password of the server. The page that asks for consent checks the password itself. */
export const SIGN_IN_PATHS = new Set(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server', '/oauth/authorize', '/oauth/token', '/oauth/revoke']);
export const SCOPES = ['files:read', 'files:write'];
/** What a request to /mcp gets when it shows no key or a key that is not valid: where an assistant can learn how to sign in. */
export const challenge = (origin: string, invalid = false) => `Bearer ${invalid ? 'error="invalid_token", ' : ''}resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`;

const TICKET_MS = 10 * 60 * 1000, CODE_MS = 2 * 60 * 1000, MAX_WAITING = 500, MAX_TRIES = 5;
const sha256 = (s: string) => createHash('sha256').update(s).digest();
const esc = (s: string) => s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const open = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };

/** A sign-in that waits for the answer of the person. */
interface Ticket { client: ClientInfo; redirect: string; state: string | null; challenge: string; write: boolean; until: number; tries: number }
/** A code that the assistant changes for tokens, one time. */
interface Code { client: string; name: string; redirect: string; challenge: string; access: 'read' | 'write'; until: number }

export function oauthRoutes(app: Hono<any>, { store, password, clientDocument }: OAuthDeps) {
  const clients = new Clients(clientDocument), tickets = new Map<string, Ticket>(), codes = new Map<string, Code>(), spent = new Map<string, { key: string; until: number }>();
  const tidy = <T extends { until: number }>(map: Map<string, T>) => { const now = Date.now(); for (const [k, v] of map) if (v.until <= now) map.delete(k); while (map.size >= MAX_WAITING) map.delete(map.keys().next().value!); };
  /** True when a `resource` that an assistant names is the MCP server of this server. */
  const ours = (resource: string | undefined | null, origin: string) => {
    if (!resource) return true;
    try { const r = new URL(resource); return r.host === new URL(origin).host && ['', '/', '/mcp', '/mcp/'].includes(r.pathname); } catch { return false; }
  };

  // ----- what an assistant reads first: where to sign in for /mcp, and how this server does sign-in
  const resource = (c: Context) => { const o = publicOrigin(c.req.raw); return c.json({ resource: `${o}/mcp`, authorization_servers: [o], scopes_supported: SCOPES, bearer_methods_supported: ['header'], resource_name: 'TellOffice', resource_documentation: 'https://telloffice.com/docs/use/connect-an-agent/' }, 200, open); };
  app.get('/.well-known/oauth-protected-resource', resource);
  app.get('/.well-known/oauth-protected-resource/mcp', resource);
  app.get('/.well-known/oauth-authorization-server', c => {
    const o = publicOrigin(c.req.raw);
    return c.json({
      issuer: o, authorization_endpoint: `${o}/oauth/authorize`, token_endpoint: `${o}/oauth/token`, revocation_endpoint: `${o}/oauth/revoke`,
      response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true, scopes_supported: SCOPES,
      service_documentation: 'https://telloffice.com/docs/use/connect-an-agent/',
    }, 200, open);
  });

  // ----- the page where the person answers
  const page = (c: Context, status: 200 | 400 | 403, body: string) => c.html(shell(body), status, { 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'", 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  const stop = (c: Context, why: string) => page(c, 400, `<h1>This sign-in cannot continue</h1><p>${esc(why)}</p><p class="quiet">Close this page and start again from your assistant. If the problem stays, see the documentation of TellOffice.</p>`);
  /** Send the browser back to the assistant, with the answer and with the name of this server (so the assistant knows which server answered). */
  const back = (c: Context, redirect: string, state: string | null, answer: Record<string, string>) => {
    const to = new URL(redirect);
    for (const [k, v] of Object.entries({ ...answer, ...(state !== null ? { state } : {}), iss: publicOrigin(c.req.raw) })) to.searchParams.set(k, v);
    return c.redirect(to.href, c.req.method === 'POST' ? 303 : 302);
  };
  const ask = (c: Context, id: string, t: Ticket, problem = '') => {
    const signedIn = passwordOk(c.req.header('authorization'), password), goes = new URL(t.redirect), from = new URL(t.client.id).hostname, name = esc(t.client.name);
    return page(c, problem ? 403 : 200, `
      <h1>Connect ${name} to TellOffice?</h1>
      <p>${name} wants to use the files on this TellOffice server, <b>${esc(new URL(publicOrigin(c.req.raw)).host)}</b>.</p>
      <dl>
        <div><dt>The request comes from</dt><dd>${esc(from)}</dd></div>
        <div><dt>After your answer, the browser goes to</dt><dd>${esc(goes.host)}</dd></div>
      </dl>
      ${loopback(goes) ? '<p class="warn">This is a program on a computer, not a website. Connect it only if you started this sign-in yourself.</p>' : ''}
      <form method="post" action="/oauth/authorize">
        <input type="hidden" name="ticket" value="${esc(id)}">
        <fieldset>
          <legend>What ${name} can do</legend>
          ${t.write ? `<label class="pick"><input type="radio" name="access" value="write" checked><span><b>Read and change files</b><small>It can make files, change them, and give instructions to the agent. An instruction uses your model credit.</small></span></label>` : ''}
          <label class="pick"><input type="radio" name="access" value="read"${t.write ? '' : ' checked'}><span><b>Read files only</b><small>It can read each file. It cannot change a file.</small></span></label>
        </fieldset>
        ${signedIn ? '' : `<label class="field" for="password">Password of this server</label><input id="password" name="password" type="password" autocomplete="current-password" required autofocus${problem ? ' aria-invalid="true" aria-describedby="problem"' : ''}>`}
        ${problem ? `<p class="bad" id="problem" role="alert">${esc(problem)}</p>` : ''}
        <div class="row"><button class="go" name="decision" value="allow">Connect</button><button name="decision" value="deny" formnovalidate>Do not connect</button></div>
      </form>
      <p class="quiet">${name} gets all the files of this server. You can end the connection at any time: see <a href="https://telloffice.com/docs/use/connect-an-agent/#end-a-connection" rel="noreferrer">End a connection</a>.</p>`);
  };

  app.get('/oauth/authorize', async c => {
    const q = (k: string) => c.req.query(k), id = q('client_id'), redirect = q('redirect_uri'), state = q('state') ?? null;
    if (!id) return stop(c, 'The assistant did not say who it is (no client id).');
    let client: ClientInfo;
    try { client = await clients.find(id); } catch (e) { return stop(c, e instanceof Error ? e.message : 'The assistant could not be identified.'); }
    if (!redirect || !redirectOk(client, redirect)) return stop(c, 'The assistant asked to send you to an address that is not in its own list.');
    // Anybody can publish a document and name its own website in it. So before the person answers, a problem shows on
    // this page: the server never sends a browser to another website by itself, and a link to it cannot be used for that.
    if (q('response_type') !== 'code') return stop(c, 'The assistant asked for a kind of sign-in that this server does not have (only response_type=code).');
    const pkce = q('code_challenge');
    if (!pkce || q('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(pkce)) return stop(c, 'The assistant did not protect the sign-in in the way that this server needs (PKCE with the method S256).');
    if (!ours(q('resource'), publicOrigin(c.req.raw))) return stop(c, 'The assistant asked for a different server than this one (the resource is not the MCP address of this server).');
    const scope = (q('scope') ?? '').split(/\s+/).filter(Boolean);
    tidy(tickets);
    const ticket = randomBytes(24).toString('base64url');
    tickets.set(ticket, { client, redirect, state, challenge: pkce, write: !scope.length || scope.includes('files:write') || !scope.some(s => SCOPES.includes(s)), until: Date.now() + TICKET_MS, tries: 0 });
    return ask(c, ticket, tickets.get(ticket)!);
  });

  app.post('/oauth/authorize', async c => {
    // The answer must come from the page above. A page of another website cannot read the ticket, and its form is refused here.
    if (crossSite(c.req.header('origin'), c.req.header('host'))) return page(c, 403, '<h1>This sign-in cannot continue</h1><p>The answer did not come from the page of this server.</p>');
    const form = await c.req.parseBody(), id = String(form.ticket ?? ''), t = tickets.get(id);
    if (!t || t.until <= Date.now()) { tickets.delete(id); return stop(c, 'This sign-in page is too old, or it was used before.'); }
    if (form.decision !== 'allow') { tickets.delete(id); return back(c, t.redirect, t.state, { error: 'access_denied', error_description: 'The person did not connect the assistant.' }); }
    if (!passwordOk(c.req.header('authorization'), password) && !samePassword(String(form.password ?? ''), password)) {
      if (++t.tries >= MAX_TRIES) { tickets.delete(id); return stop(c, 'The password was not correct too many times.'); }
      return ask(c, id, t, 'That password is not correct.');
    }
    tickets.delete(id);
    tidy(codes);
    const code = randomBytes(32).toString('base64url');
    codes.set(sha256(code).toString('hex'), { client: t.client.id, name: t.client.name, redirect: t.redirect, challenge: t.challenge, access: t.write && form.access !== 'read' ? 'write' : 'read', until: Date.now() + CODE_MS });
    return back(c, t.redirect, t.state, { code });
  });

  // ----- where the assistant changes the code for tokens, and later gets new tokens
  const refuse = (c: Context, error: string, error_description: string) => c.json({ error, error_description }, 400, { ...open, pragma: 'no-cache' });
  const give = (c: Context, t: Tokens) => c.json({ access_token: t.access, token_type: 'Bearer', expires_in: t.expiresIn, refresh_token: t.refresh, scope: t.key.access === 'write' ? SCOPES.join(' ') : SCOPES[0] }, 200, { ...open, pragma: 'no-cache' });
  app.post('/oauth/token', async c => {
    const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>)), f = (k: string) => (typeof form[k] === 'string' ? form[k] as string : ''), client = f('client_id');
    if (f('grant_type') === 'authorization_code') {
      const key = sha256(f('code')).toString('hex'), code = codes.get(key);
      codes.delete(key);
      if (!code) {
        // A code that comes a second time may be a copy. The sign-in that the first use made ends.
        const used = spent.get(key);
        if (used) { store.deleteKey(used.key); spent.delete(key); }
        return refuse(c, 'invalid_grant', 'The code is not valid, or it was used before.');
      }
      const verifier = f('code_verifier');
      if (code.until <= Date.now() || code.client !== client || (f('redirect_uri') && f('redirect_uri') !== code.redirect) || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || sha256(verifier).toString('base64url') !== code.challenge) return refuse(c, 'invalid_grant', 'The code does not belong to this request.');
      if (!ours(f('resource'), publicOrigin(c.req.raw))) return refuse(c, 'invalid_target', 'The resource is not the MCP server of this TellOffice server.');
      const tokens = store.createGrant({ name: code.name, client: code.client, access: code.access });
      tidy(spent);
      spent.set(key, { key: tokens.key.id, until: Date.now() + TICKET_MS });
      return give(c, tokens);
    }
    if (f('grant_type') === 'refresh_token') {
      const tokens = store.refreshGrant(f('refresh_token'), client);
      return tokens ? give(c, tokens) : refuse(c, 'invalid_grant', 'The refresh token is not valid. Sign in again.');
    }
    return refuse(c, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
  });
  app.post('/oauth/revoke', async c => {
    const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
    if (typeof form.token === 'string') store.revokeToken(form.token);
    return c.body(null, 200, open);
  });
  for (const path of ['/oauth/token', '/oauth/revoke', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server']) app.options(path, c => c.body(null, 204, { ...open, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': c.req.header('access-control-request-headers') ?? 'content-type' }));
}

/** The frame of the sign-in page. It loads nothing from a different place. */
const shell = (body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Connect to TellOffice</title>
<style>
:root{color-scheme:light;--bg:#FAF9F5;--surface:#fff;--ink:#141413;--ink2:#3D3D3A;--muted:#6B6A63;--line:#E8E6DC;--line2:#D8D5C8;--acc:#B4532E;--acc-ink:#8F3F20;--acc-tint:#F7E9E1;--bad:#B42318}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:var(--bg);color:var(--ink);font:15px/1.5 Figtree,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
main{width:min(440px,100%);background:var(--surface);border-radius:14px;box-shadow:0 0 0 1px var(--line),0 12px 40px rgba(20,20,19,.08);padding:28px 28px 22px}
.brand{display:flex;align-items:center;gap:9px;margin-bottom:22px;font-weight:600;font-size:14px;color:var(--ink2)}
h1{margin:0 0 10px;font:500 25px/1.2 Newsreader,"Iowan Old Style","Palatino Linotype",Georgia,serif;letter-spacing:-.01em}
p{margin:0 0 14px;color:var(--ink2)}
dl{margin:0 0 16px;border:1px solid var(--line);border-radius:10px}
dl div{display:flex;justify-content:space-between;gap:16px;padding:9px 12px}
dl div+div{border-top:1px solid var(--line)}
dt{color:var(--muted);font-size:13.5px}
dd{margin:0;font-weight:600;font-size:13.5px;text-align:right;overflow-wrap:anywhere}
fieldset{margin:0 0 16px;padding:0;border:0}
legend{padding:0;margin-bottom:8px;font-weight:600;font-size:13.5px}
.pick{display:flex;gap:10px;padding:10px 12px;border:1px solid var(--line2);border-radius:10px;cursor:pointer}
.pick+.pick{margin-top:8px}
.pick:has(input:checked){border-color:var(--acc);background:var(--acc-tint)}
.pick input{margin:3px 0 0;accent-color:var(--acc)}
.pick b{display:block;font-weight:600;font-size:14px}
.pick small{display:block;color:var(--muted);font-size:13px;line-height:1.4}
.field{display:block;margin-bottom:6px;font-weight:600;font-size:13.5px}
input[type=password]{width:100%;height:40px;margin-bottom:14px;padding:0 12px;border:1px solid var(--line2);border-radius:9px;background:var(--surface);color:var(--ink);font:inherit}
input[aria-invalid=true]{border-color:var(--bad)}
.row{display:flex;gap:8px;margin:4px 0 16px}
button{height:40px;padding:0 16px;border:1px solid var(--line2);border-radius:9px;background:var(--surface);color:var(--ink);font:600 14px/1 inherit;font-family:inherit;cursor:pointer}
button.go{flex:1;border-color:var(--acc);background:var(--acc);color:#fff}
button:hover{filter:brightness(.97)}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.warn{padding:10px 12px;border-radius:10px;background:var(--acc-tint);color:var(--acc-ink);font-size:13.5px}
.bad{margin:-6px 0 12px;color:var(--bad);font-size:13.5px}
.quiet{margin:0;color:var(--muted);font-size:13px}
a{color:var(--acc-ink)}
@media (max-width:420px){main{padding:22px 18px 18px}.row{flex-direction:column}}
</style></head>
<body><main>
<div class="brand"><svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true"><path d="M20.5 11.5H37L49.5 24V39.5a5.5 5.5 0 0 1-5.5 5.5H31L20.5 54V45a5.5 5.5 0 0 1-5.5-5.5V17a5.5 5.5 0 0 1 5.5-5.5Z" fill="#141413"/><rect x="22" y="27.5" width="20.5" height="4.6" rx="2.3" fill="#fff"/><rect x="22" y="35.4" width="12.5" height="4.6" rx="2.3" fill="#E07B50"/></svg>TellOffice</div>
${body}
</main></body></html>`;
