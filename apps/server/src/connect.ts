// Signing in to a model provider instead of pasting a key. Two providers offer this to an open-source app that a
// person runs themselves: OpenRouter hands over a key of the person's own, and OpenAI lets requests run on the
// person's ChatGPT plan. Both are the providers' published flows (PKCE; no client secret exists to keep).
import { createHash, createPublicKey, randomBytes, randomUUID, verify as verifySignature } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Provider } from '@telloffice/kernel';
import { CHATGPT_API, chatgptModels, listModels, type PlanAccess } from '@telloffice/agent';
import type { Store } from './store.ts';

export interface ConnectUrls { openrouter: string; openaiAuth: string; openaiApi: string }
const URLS: ConnectUrls = { openrouter: 'https://openrouter.ai', openaiAuth: 'https://auth.openai.com', openaiApi: CHATGPT_API };
const APP = 'TellOffice';
const SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const TEN_MINUTES = 10 * 60_000;

/** What is kept, encrypted, for one ChatGPT sign-in. */
interface PlanTokens { clientId: string; access: string; refresh: string; idToken: string; expiresAt: number; email: string | null; subject: string; scopes: string[] }
interface Pending { kind: 'openrouter' | 'chatgpt'; verifier: string; nonce?: string; redirect?: string; clientId?: string; providerId?: string; at: number }

const b64url = (b: Buffer | Uint8Array) => Buffer.from(b).toString('base64url');
const challenge = (verifier: string) => b64url(createHash('sha256').update(verifier).digest());
const loopback = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
export class ConnectError extends Error {}

export class Connect {
  private pending = new Map<string, Pending>();
  private refreshing = new Map<string, Promise<string>>();
  private readonly urls: ConnectUrls;
  /** Set once the server is listening: ChatGPT sends the browser back to this machine on that port. */
  port = 0;
  constructor(private store: Store, private dataDir: string, urls?: Partial<ConnectUrls>, private net: typeof fetch = (...a) => fetch(...a)) { this.urls = { ...URLS, ...urls }; }

  private begin(p: Omit<Pending, 'at' | 'verifier'>): { state: string; verifier: string } {
    for (const [k, v] of this.pending) if (Date.now() - v.at > TEN_MINUTES) this.pending.delete(k);
    const state = b64url(randomBytes(24)), verifier = b64url(randomBytes(48));
    this.pending.set(state, { ...p, verifier, at: Date.now() });
    return { state, verifier };
  }
  /** A sign-in attempt is used once, and only for the provider it was started with. */
  private take(state: string | null, kind: Pending['kind']): Pending {
    const p = state ? this.pending.get(state) : undefined;
    if (state) this.pending.delete(state);
    if (!p || p.kind !== kind || Date.now() - p.at > TEN_MINUTES) throw new ConnectError('This sign-in was not started here, or it took longer than ten minutes. Start it again from the Models screen.');
    return p;
  }

  // ----- OpenRouter

  /** Where to send the browser. `origin` is the address the person has TellOffice open at; OpenRouter sends them back there. */
  openrouterStart(origin: string): { url: string; paste: boolean; state?: string } {
    let back: URL | null = null;
    try { back = new URL(origin); } catch { /* no way back: the code is pasted instead */ }
    // OpenRouter returns to https addresses and to this machine. Anywhere else it shows the code for the person to paste.
    const returns = !!back && (back.protocol === 'https:' || (back.protocol === 'http:' && loopback(back.hostname)));
    const { state, verifier } = this.begin({ kind: 'openrouter' });
    const q = new URLSearchParams({ code_challenge: challenge(verifier), code_challenge_method: 'S256', key_label: APP });
    if (returns) { q.set('callback_url', `${back!.origin}/auth/openrouter`); q.set('state', state); }
    return { url: `${this.urls.openrouter}/auth?${q}`, paste: !returns, ...(returns ? {} : { state }) };
  }
  async openrouterFinish(code: string | null, state: string | null): Promise<Provider> {
    const p = this.take(state, 'openrouter');
    if (!code) throw new ConnectError('OpenRouter did not send a code back. Start the sign-in again.');
    const res = await this.net(`${this.urls.openrouter}/api/v1/auth/keys`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code.trim(), code_verifier: p.verifier, code_challenge_method: 'S256' }), signal: AbortSignal.timeout(20_000) });
    const body = await res.json().catch(() => ({})) as { key?: string; error?: { message?: string } | string };
    if (!res.ok || !body.key) throw new ConnectError(`OpenRouter did not give a key: ${typeof body.error === 'string' ? body.error : body.error?.message ?? `it answered ${res.status}`}. Start the sign-in again.`);
    const baseUrl = `${this.urls.openrouter}/api/v1`;
    const models = await listModels({ kind: 'openai-compatible', baseUrl, apiKey: body.key }).catch(() => [] as string[]);
    // "auto" lets OpenRouter pick a model that can do the request; the person chooses their own right after.
    const model = models.includes('openrouter/auto') ? 'openrouter/auto' : models[0] ?? 'openrouter/auto';
    return this.store.createProvider({ kind: 'openai-compatible', label: 'OpenRouter', baseUrl, model, apiKey: body.key });
  }

  // ----- ChatGPT plan

  /** An opaque name for this installation, made once. OpenAI counts plan usage per place an app runs. */
  private hostId(): string {
    const path = join(this.dataDir, 'host-id');
    if (!existsSync(path)) writeFileSync(path, `urn:uuid:${randomUUID()}`, { mode: 0o600 });
    return readFileSync(path, 'utf8').trim();
  }
  /** The saved tokens, or null when there are none or they cannot be read (secret.key was lost or replaced). */
  private tokens(providerId: string): PlanTokens | null {
    try { const raw = this.store.providerKey(providerId); return raw ? JSON.parse(raw) as PlanTokens : null; } catch { return null; }
  }
  private unreadable(providerId: string): boolean {
    try { this.store.providerKey(providerId); return false; } catch { return true; }
  }
  /** `providerId` signs the same account in again, keeping its registration. `port` is the one the browser reaches this server on, when that is not the one it listens on (a container's published port). */
  chatgptStart(providerId?: string, port = this.port): { url: string; redirect: string } {
    if (!port) throw new ConnectError('The server is still starting. Try again in a moment.');
    const old = providerId ? this.tokens(providerId) : null;
    // Only the port of this address may ever differ: OpenAI matches the rest exactly, and "localhost" is not accepted.
    const redirect = `http://127.0.0.1:${port}/auth/callback`, nonce = b64url(randomBytes(24));
    const { state, verifier } = this.begin({ kind: 'chatgpt', nonce, redirect, clientId: old?.clientId, providerId: old ? providerId : undefined });
    const q = new URLSearchParams({ client_id: old?.clientId ?? 'dynamic_agent_client', ext_agent_host_id: this.hostId(), response_type: 'code', redirect_uri: redirect, scope: SCOPES, resource: this.urls.openaiApi, state, nonce, code_challenge_method: 'S256', code_challenge: challenge(verifier) });
    if (old) { if (old.idToken) q.set('id_token_hint', old.idToken); if (old.email) q.set('login_hint', old.email); } else q.set('agent_name_hint', APP);
    return { url: `${this.urls.openaiAuth}/api/accounts/authorize?${q}`, redirect };
  }
  private async tokenCall(form: Record<string, string>): Promise<{ access_token: string; refresh_token?: string; id_token?: string; expires_in?: number; scope?: string }> {
    const res = await this.net(`${this.urls.openaiAuth}/api/accounts/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...form, resource: this.urls.openaiApi }).toString(), signal: AbortSignal.timeout(20_000) });
    const body = await res.json().catch(() => ({})) as { access_token?: string; error?: string | { code?: string; message?: string }; error_description?: string; code?: string };
    if (!res.ok || !body.access_token) {
      const code = typeof body.error === 'string' ? body.error : body.error?.code ?? body.code ?? `status ${res.status}`;
      throw Object.assign(new ConnectError(`ChatGPT did not accept the sign-in (${code}).`), { code });
    }
    return body as { access_token: string };
  }
  private discovery?: Promise<{ issuer: string; jwks_uri: string; revocation_endpoint?: string }>;
  private discover() {
    return this.discovery ??= this.net(`${this.urls.openaiAuth}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(15_000) })
      .then(async r => { if (!r.ok) throw new ConnectError(`ChatGPT's sign-in service answered ${r.status}.`); return await r.json() as { issuer: string; jwks_uri: string; revocation_endpoint?: string }; })
      .catch(e => { this.discovery = undefined; throw e; });
  }
  /** Proves the identity token is OpenAI's, for this registration and this attempt, before anything is saved under it. */
  private async identity(idToken: string, clientId: string, nonce: string | undefined): Promise<{ sub: string; email: string | null }> {
    const [h, b, s] = idToken.split('.');
    const bad = () => new ConnectError('ChatGPT sent an identity that could not be verified. Nothing was saved. Start the sign-in again.');
    if (!h || !b || !s) throw bad();
    let head: { alg?: string; kid?: string }, claims: { iss?: string; aud?: string | string[]; exp?: number; nonce?: string; sub?: string; email?: string };
    try { head = JSON.parse(Buffer.from(h, 'base64url').toString()); claims = JSON.parse(Buffer.from(b, 'base64url').toString()); } catch { throw bad(); }
    const conf = await this.discover();
    const keys = await this.net(conf.jwks_uri, { signal: AbortSignal.timeout(15_000) }).then(r => r.json()) as { keys?: ({ kid?: string; kty?: string } & Record<string, unknown>)[] };
    const jwk = keys.keys?.find(k => k.kid === head.kid) ?? (keys.keys?.length === 1 ? keys.keys[0] : undefined);
    if (!jwk) throw bad();
    const data = Buffer.from(`${h}.${b}`), sig = Buffer.from(s, 'base64url'), key = createPublicKey({ key: jwk as never, format: 'jwk' });
    const good = head.alg === 'RS256' ? verifySignature('RSA-SHA256', data, key, sig)
      : head.alg === 'ES256' ? verifySignature('SHA256', data, { key, dsaEncoding: 'ieee-p1363' }, sig)
      : head.alg === 'EdDSA' ? verifySignature(null, data, key, sig) : false;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!good || claims.iss !== conf.issuer || !aud.includes(clientId) || !claims.exp || claims.exp * 1000 < Date.now() - 60_000 || (nonce && claims.nonce !== nonce) || !claims.sub) throw bad();
    return { sub: claims.sub, email: claims.email ?? null };
  }
  /** The browser came back from ChatGPT with these address parameters. */
  async chatgptFinish(q: URLSearchParams): Promise<Provider> {
    const p = this.take(q.get('state'), 'chatgpt');
    if (q.get('error')) throw new ConnectError(q.get('error') === 'access_denied' ? 'You did not allow TellOffice to use your ChatGPT plan, so nothing was connected.' : `ChatGPT refused the sign-in: ${q.get('error_description') ?? q.get('error')}.`);
    const code = q.get('code'), issued = q.get('client_id');
    if (!code) throw new ConnectError('ChatGPT did not send a code back. Start the sign-in again.');
    // A first sign-in is handed its registration here. A later one must come back as the registration it left with.
    if (p.clientId && issued && issued !== p.clientId) throw new ConnectError('ChatGPT answered for a different registration than the one being signed in. Nothing was changed.');
    const clientId = p.clientId ?? issued;
    if (!clientId || clientId === 'dynamic_agent_client') throw new ConnectError('ChatGPT did not finish registering TellOffice. Start the sign-in again.');
    const t = await this.tokenCall({ grant_type: 'authorization_code', client_id: clientId, code, code_verifier: p.verifier, redirect_uri: p.redirect! });
    if (!t.id_token || !t.refresh_token) throw new ConnectError('ChatGPT did not send a complete sign-in. Start it again.');
    const who = await this.identity(t.id_token, clientId, p.nonce);
    const scopes = (t.scope ?? '').split(/\s+/).filter(Boolean);
    if (!scopes.includes(PLAN_SCOPE)) throw new ConnectError('You are signed in, but ChatGPT did not grant use of your plan, so the agent cannot run on it. Start the sign-in again and allow plan use, or use an API key.');
    const tokens: PlanTokens = { clientId, access: t.access_token, refresh: t.refresh_token, idToken: t.id_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000, email: who.email, subject: who.sub, scopes };
    const same = (id: string) => { const o = this.tokens(id); return !!o && o.subject === who.sub && o.clientId === clientId; };
    if (p.providerId && !same(p.providerId)) throw new ConnectError('That is a different ChatGPT account from the one being signed in again. Nothing was changed. To add it, use Continue with ChatGPT.');
    const existing = p.providerId ?? this.store.listProviders().find(x => x.kind === 'chatgpt' && same(x.id))?.id;
    if (existing) { this.store.updateProvider(existing, { apiKey: JSON.stringify(tokens) }); return this.store.getProvider(existing)!; }
    const made = this.store.createProvider({ kind: 'chatgpt', label: who.email ? `ChatGPT plan · ${who.email}` : 'ChatGPT plan', baseUrl: null, model: 'pending', apiKey: JSON.stringify(tokens) });
    const models = await chatgptModels(this.access(made.id)).catch(() => []);
    if (models[0]) this.store.updateProvider(made.id, { model: models[0].id });
    return this.store.getProvider(made.id)!;
  }
  /** A token that works now. Renewals swap the refresh token too, so only one may run at a time for a sign-in. */
  private async token(providerId: string, fresh = false): Promise<string> {
    const t = this.tokens(providerId);
    if (!t) throw new ConnectError('This ChatGPT sign-in is no longer saved. Sign in with ChatGPT again on the Models screen.');
    if (!fresh && t.expiresAt - Date.now() > 5 * 60_000) return t.access;
    const running = this.refreshing.get(providerId);
    if (running) return running;
    const job = (async () => {
      try {
        const n = await this.tokenCall({ grant_type: 'refresh_token', client_id: t.clientId, refresh_token: t.refresh });
        this.store.updateProvider(providerId, { apiKey: JSON.stringify({ ...t, access: n.access_token, refresh: n.refresh_token ?? t.refresh, idToken: n.id_token ?? t.idToken, expiresAt: Date.now() + (n.expires_in ?? 3600) * 1000, scopes: n.scope ? n.scope.split(/\s+/).filter(Boolean) : t.scopes } satisfies PlanTokens) });
        return n.access_token;
      } catch (e) {
        const code = String((e as { code?: string }).code ?? '');
        // Only a refused token ends the sign-in. A network failure leaves it as it is.
        if (/invalid_grant|invalid_refresh_token|token_expired|refresh_token_(expired|invalidated|reused)/.test(code)) throw new ConnectError('Your ChatGPT sign-in has ended. Sign in with ChatGPT again on the Models screen.');
        if (e instanceof ConnectError) throw e;
        throw new ConnectError(`ChatGPT could not be reached to renew the sign-in: ${(e as Error).message}`);
      } finally { this.refreshing.delete(providerId); }
    })();
    this.refreshing.set(providerId, job);
    return job;
  }
  access(providerId: string): PlanAccess { return { token: fresh => this.token(providerId, fresh), api: this.urls.openaiApi, fetch: this.net }; }
  /** The account behind a ChatGPT sign-in, for the Models screen. Never the tokens. */
  account(providerId: string): string | null { return this.tokens(providerId)?.email ?? null; }
  /** Ends the session at OpenAI, so a removed model cannot be used with tokens left behind. True when OpenAI confirmed it. */
  async signOut(providerId: string): Promise<boolean> {
    const t = this.tokens(providerId);
    // Tokens that cannot be read cannot be ended at OpenAI either; the person can end the session in their ChatGPT settings.
    if (!t) return !this.unreadable(providerId);
    try {
      const conf = await this.discover();
      if (!conf.revocation_endpoint) return false;
      const res = await this.net(conf.revocation_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t.refresh, token_type_hint: 'refresh_token', client_id: t.clientId }).toString(), signal: AbortSignal.timeout(15_000) });
      return res.ok;
    } catch { return false; }
  }
}
