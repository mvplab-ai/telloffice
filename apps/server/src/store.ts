// All reads and writes of files, tabs, runs and providers go through here.
import { createHash, randomBytes } from 'node:crypto';
import type { ApiKey, Effort, FileSummary, Format, Provider, ProviderKind, Run, RunDecision, RunStatus, Tab } from '@telloffice/kernel';
import { formatLabel, newId } from '@telloffice/kernel';
import type { Db } from './db.ts';
import type { Vault } from './secret.ts';
import * as Y from 'yjs';
import { docThumb, pageIsDefault, readPage } from '@telloffice/format-doc';

type Row = Record<string, any>;
const now = () => Date.now();
const tab = (r: Row): Tab => ({ id: r.id, fileId: r.file_id, format: r.format, title: r.title, position: r.position });
const run = (r: Row, canUndo: boolean): Run => ({ id: r.id, tabId: r.tab_id, instruction: r.instruction, scopeLabel: r.scope_label, model: r.model, status: r.status, decision: r.decision,
  activity: r.activity, summary: r.summary, error: r.error, changed: JSON.parse(r.changed), canUndo, createdAt: r.created_at, finishedAt: r.finished_at });
const apiKey = (r: Row): ApiKey => ({ id: r.id, name: r.name, access: r.access, files: r.files ? JSON.parse(r.files) : null, hint: r.hint, createdAt: r.created_at, expiresAt: r.expires_at, lastUsedAt: r.last_used_at, client: r.client ?? null });
/** How long an access token from a sign-in is good for. The assistant gets a new one with its refresh token. */
export const ACCESS_TOKEN_MS = 3600 * 1000;
/** A refresh token that was just replaced is taken once more for this long, for an assistant that did not get the answer and asks again. */
export const REFRESH_GRACE_MS = 60 * 1000;
/** A sign-in that the assistant did not renew for this long ends. */
export const SIGN_IN_UNUSED_MS = 90 * 24 * 3600 * 1000;
/** The tokens of a sign-in, as the token endpoint gives them. */
export interface Tokens { key: ApiKey; access: string; refresh: string; expiresIn: number }
const mint = () => ({ access: `tello_at_${randomBytes(32).toString('base64url')}`, refresh: `tello_rt_${randomBytes(32).toString('base64url')}` });
const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');
/** How long the answer to a request is kept for a repeat of it. */
export const REPEAT_KEPT_MS = 24 * 3600 * 1000;
const provider = (r: Row): Provider => ({ id: r.id, kind: r.kind, label: r.label, baseUrl: r.base_url, model: r.model, effort: r.effort, hasKey: r.key_enc != null, isDefault: !!r.is_default });

export class Store {
  constructor(private db: Db, private vault: Vault) {}

  // ----- files and tabs
  listFiles(): FileSummary[] {
    const tabs = (this.db.prepare('SELECT * FROM tabs ORDER BY position').all() as Row[]).map(tab);
    const docs = new Map((this.db.prepare('SELECT tab_id, preview, thumb, state, updated_at FROM documents').all() as Row[]).map(r => [r.tab_id as string, r]));
    const thumb = (raw: unknown) => { try { return typeof raw === 'string' ? JSON.parse(raw) : null; } catch { return null; } };
    const last = new Map<string, Row>();
    for (const r of this.db.prepare('SELECT r.status, r.finished_at, t.file_id FROM runs r JOIN tabs t ON t.id = r.tab_id ORDER BY r.created_at').all() as Row[]) last.set(r.file_id, r);
    return (this.db.prepare('SELECT * FROM files ORDER BY updated_at DESC').all() as Row[]).map(f => {
      const mine = tabs.filter(t => t.fileId === f.id), l = last.get(f.id), row = docs.get(mine[0]?.id ?? ''), first = mine[0];
      let picture = thumb(row?.thumb);
      let page: ReturnType<typeof readPage> | undefined;
      if (first?.format === 'doc' && row?.state) {
        try {
          const doc = new Y.Doc(); Y.applyUpdate(doc, row.state as Uint8Array);
          const setup = readPage(doc);
          if (!pageIsDefault(setup)) page = setup;
          if (picture && !Array.isArray(picture)) { picture = docThumb(doc); this.setThumb(first.id, JSON.stringify(picture)); }
        } catch { page = undefined; }
      }
      return { id: f.id, name: f.name, createdAt: f.created_at, updatedAt: f.updated_at, tabs: mine, preview: row?.preview ?? '', thumb: picture, ...(page ? { page } : {}), lastRun: l ? { status: l.status, finishedAt: l.finished_at } : undefined };
    });
  }
  getFile(id: string): FileSummary | null {
    const f = this.db.prepare('SELECT * FROM files WHERE id = ?').get(id) as Row | undefined;
    if (!f) return null;
    return { id: f.id, name: f.name, createdAt: f.created_at, updatedAt: f.updated_at, tabs: (this.db.prepare('SELECT * FROM tabs WHERE file_id = ? ORDER BY position').all(id) as Row[]).map(tab) };
  }
  createFile(name: string, format: Format): FileSummary {
    const id = newId('f'), t = now();
    this.db.prepare('INSERT INTO files (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, name, t, t);
    this.addTab(id, format);
    return this.getFile(id)!;
  }
  renameTab(id: string, title: string) { this.db.prepare('UPDATE tabs SET title = ? WHERE id = ?').run(title, id); this.touchFileOfTab(id); }
  /** Removes a tab and everything saved for it. The caller makes sure it is not the file's last tab. */
  deleteTab(id: string) { const t = this.getTab(id); if (!t) return; this.db.prepare('DELETE FROM tabs WHERE id = ?').run(id); this.db.prepare('UPDATE files SET updated_at = ? WHERE id = ?').run(now(), t.fileId); }
  addTab(fileId: string, format: Format, title?: string): Tab {
    const id = newId('t');
    const { n } = this.db.prepare('SELECT COUNT(*) AS n FROM tabs WHERE file_id = ?').get(fileId) as { n: number };
    this.db.prepare('INSERT INTO tabs (id, file_id, format, title, position) VALUES (?, ?, ?, ?, ?)').run(id, fileId, format, title ?? formatLabel(format), n);
    return this.getTab(id)!;
  }
  getTab(id: string): Tab | null { const r = this.db.prepare('SELECT * FROM tabs WHERE id = ?').get(id) as Row | undefined; return r ? tab(r) : null; }
  renameFile(id: string, name: string) { this.db.prepare('UPDATE files SET name = ?, updated_at = ? WHERE id = ?').run(name, now(), id); }
  deleteFile(id: string) { this.db.prepare('DELETE FROM files WHERE id = ?').run(id); }
  touchFileOfTab(tabId: string) { this.db.prepare('UPDATE files SET updated_at = ? WHERE id = (SELECT file_id FROM tabs WHERE id = ?)').run(now(), tabId); }

  // ----- live document state
  loadDocument(tabId: string): Uint8Array | null { const r = this.db.prepare('SELECT state FROM documents WHERE tab_id = ?').get(tabId) as Row | undefined; return r ? (r.state as Uint8Array) : null; }
  /** Tabs saved before miniatures existed. */
  tabsWithoutThumb(): string[] { return (this.db.prepare('SELECT tab_id FROM documents WHERE thumb IS NULL').all() as Row[]).map(r => r.tab_id as string); }
  setThumb(tabId: string, thumb: string) { this.db.prepare('UPDATE documents SET thumb = ? WHERE tab_id = ?').run(thumb, tabId); }
  saveDocument(tabId: string, d: { state: Uint8Array; preview: string; thumb: string }) {
    this.db.prepare('INSERT INTO documents (tab_id, state, preview, thumb, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(tab_id) DO UPDATE SET state = excluded.state, preview = excluded.preview, thumb = excluded.thumb, updated_at = excluded.updated_at').run(tabId, d.state, d.preview, d.thumb, now());
  }
  saveSnapshot(tabId: string, runId: string | null, label: string, state: Uint8Array) { this.db.prepare('INSERT INTO snapshots (id, tab_id, run_id, label, state, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(newId('s'), tabId, runId, label, state, now()); }
  snapshotOfRun(runId: string): Uint8Array | null { const r = this.db.prepare('SELECT state FROM snapshots WHERE run_id = ?').get(runId) as Row | undefined; return r ? (r.state as Uint8Array) : null; }

  // ----- agent runs
  createRun(tabId: string, instruction: string, scopeLabel: string | null, model: string): Run {
    const id = newId('r');
    this.db.prepare("INSERT INTO runs (id, tab_id, instruction, scope_label, model, status, decision, created_at) VALUES (?, ?, ?, ?, ?, 'running', 'pending', ?)").run(id, tabId, instruction, scopeLabel, model, now());
    return this.getRun(id, false)!;
  }
  getRun(id: string, canUndo: boolean): Run | null { const r = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id) as Row | undefined; return r ? run(r, canUndo) : null; }
  /** The latest runs of a tab, newest first: the last 100, or all of them for a program that reads them in pages. */
  listRuns(tabId: string, canUndo: (id: string) => boolean, all = false): Run[] { return (this.db.prepare(`SELECT * FROM runs WHERE tab_id = ? ORDER BY created_at DESC, id DESC${all ? '' : ' LIMIT 100'}`).all(tabId) as Row[]).map(r => run(r, canUndo(r.id))); }
  updateRun(id: string, p: Partial<{ status: RunStatus; decision: RunDecision; activity: string | null; summary: string | null; error: string | null; changed: string[]; finishedAt: number }>) {
    const sets: string[] = [], vals: any[] = [];
    const col: Record<string, string> = { status: 'status', decision: 'decision', activity: 'activity', summary: 'summary', error: 'error', changed: 'changed', finishedAt: 'finished_at' };
    for (const [k, v] of Object.entries(p)) { sets.push(`${col[k]} = ?`); vals.push(k === 'changed' ? JSON.stringify(v) : v); }
    if (sets.length) this.db.prepare(`UPDATE runs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
  }
  /** A change made through the API has no saved version to restore, and its undo does not outlive the server. One still waiting when the server starts is kept. */
  keepDirectRuns() { this.db.prepare("UPDATE runs SET decision = 'kept' WHERE model IN ('API', 'MCP') AND decision = 'pending'").run(); }
  /** Runs still marked as running when the server starts were cut off by a restart. */
  failInterruptedRuns() { this.db.prepare("UPDATE runs SET status = 'failed', error = 'The server restarted while this run was working.', finished_at = ? WHERE status = 'running'").run(now()); }

  // ----- model providers
  listProviders(): Provider[] { return (this.db.prepare('SELECT * FROM providers ORDER BY created_at').all() as Row[]).map(provider); }
  getProvider(id: string): Provider | null { const r = this.db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as Row | undefined; return r ? provider(r) : null; }
  defaultProvider(): Provider | null { const r = this.db.prepare('SELECT * FROM providers ORDER BY is_default DESC, created_at LIMIT 1').get() as Row | undefined; return r ? provider(r) : null; }
  providerKey(id: string): string | null { const r = this.db.prepare('SELECT key_enc FROM providers WHERE id = ?').get(id) as Row | undefined; return r?.key_enc ? this.vault.open(r.key_enc as Uint8Array) : null; }
  createProvider(p: { kind: ProviderKind; label: string; baseUrl: string | null; model: string; apiKey: string | null; effort?: Effort }): Provider {
    const id = newId('p'), first = this.listProviders().length === 0;
    this.db.prepare('INSERT INTO providers (id, kind, label, base_url, model, key_enc, is_default, created_at, effort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, p.kind, p.label, p.baseUrl, p.model, p.apiKey ? this.vault.seal(p.apiKey) : null, first ? 1 : 0, now(), p.effort ?? 'default');
    return this.getProvider(id)!;
  }
  updateProvider(id: string, p: Partial<{ label: string; model: string; baseUrl: string | null; apiKey: string; isDefault: true; effort: Effort }>) {
    if (p.effort !== undefined) this.db.prepare('UPDATE providers SET effort = ? WHERE id = ?').run(p.effort, id);
    if (p.label !== undefined) this.db.prepare('UPDATE providers SET label = ? WHERE id = ?').run(p.label, id);
    if (p.model !== undefined) this.db.prepare('UPDATE providers SET model = ? WHERE id = ?').run(p.model, id);
    if (p.baseUrl !== undefined) this.db.prepare('UPDATE providers SET base_url = ? WHERE id = ?').run(p.baseUrl, id);
    if (p.apiKey) this.db.prepare('UPDATE providers SET key_enc = ? WHERE id = ?').run(this.vault.seal(p.apiKey), id);
    if (p.isDefault) { this.db.exec('UPDATE providers SET is_default = 0'); this.db.prepare('UPDATE providers SET is_default = 1 WHERE id = ?').run(id); }
  }
  deleteProvider(id: string) {
    this.db.prepare('DELETE FROM providers WHERE id = ?').run(id);
    if (!this.db.prepare('SELECT 1 FROM providers WHERE is_default = 1').get()) this.db.exec('UPDATE providers SET is_default = 1 WHERE id = (SELECT id FROM providers ORDER BY created_at LIMIT 1)');
  }

  // ----- keys for programs. Only a digest of a key is stored, so the key itself is shown once, when it is made.
  listKeys(): ApiKey[] { return (this.db.prepare('SELECT * FROM api_keys ORDER BY created_at DESC, id').all() as Row[]).map(apiKey); }
  createKey(p: { name: string; access: 'read' | 'write'; files: string[] | null; expiresAt: number | null }): { key: ApiKey; secret: string } {
    const id = newId('k'), secret = `tello_${randomBytes(30).toString('base64url')}`;
    this.db.prepare('INSERT INTO api_keys (id, name, hash, hint, access, files, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, p.name, digest(secret), secret.slice(-4), p.access, p.files ? JSON.stringify(p.files) : null, now(), p.expiresAt);
    return { key: this.listKeys().find(k => k.id === id)!, secret };
  }
  deleteKey(id: string): boolean { return this.db.prepare('DELETE FROM api_keys WHERE id = ?').run(id).changes > 0; }
  /** The key that a secret belongs to, when it exists and its time has not ended. Notes the use, at most once a minute. */
  keyFor(secret: string): ApiKey | null {
    const r = this.db.prepare('SELECT * FROM api_keys WHERE hash = ?').get(digest(secret)) as Row | undefined;
    if (!r || (r.expires_at != null && r.expires_at <= now()) || (r.token_expires_at != null && r.token_expires_at <= now())) return null;
    if (!r.last_used_at || now() - r.last_used_at > 60_000) { r.last_used_at = now(); this.db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(r.last_used_at, r.id); }
    return apiKey(r);
  }

  // ----- sign-in for assistants (OAuth). A sign-in is an access key whose secret is an access token that changes each hour.
  createGrant(p: { name: string; client: string; access: 'read' | 'write' }): Tokens {
    // A sign-in that got no new tokens for a long time is not in use. It ends, so that old ones do not collect.
    this.db.prepare('DELETE FROM api_keys WHERE client IS NOT NULL AND COALESCE(rotated_at, created_at) < ?').run(now() - SIGN_IN_UNUSED_MS);
    const id = newId('k'), t = mint();
    this.db.prepare('INSERT INTO api_keys (id, name, hash, hint, access, files, created_at, expires_at, client, refresh, token_expires_at) VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?)').run(id, p.name, digest(t.access), '', p.access, now(), p.client, digest(t.refresh), now() + ACCESS_TOKEN_MS);
    return { key: this.listKeys().find(k => k.id === id)!, ...t, expiresIn: ACCESS_TOKEN_MS / 1000 };
  }
  /** New tokens for a refresh token. The old tokens stop. A refresh token that was replaced earlier means that somebody has a copy, so the whole sign-in ends. */
  refreshGrant(refresh: string, client: string, grace = REFRESH_GRACE_MS): Tokens | null {
    const h = digest(refresh);
    let r = this.db.prepare('SELECT * FROM api_keys WHERE refresh = ? AND client IS NOT NULL').get(h) as Row | undefined;
    if (!r) {
      const before = this.db.prepare('SELECT * FROM api_keys WHERE refresh_before = ? AND client IS NOT NULL').get(h) as Row | undefined;
      if (!before) return null;
      if (before.client !== client || now() - (before.rotated_at ?? 0) > grace) { this.deleteKey(before.id); return null; }
      r = before;
    }
    if (r.client !== client) return null;
    const t = mint();
    this.db.prepare('UPDATE api_keys SET hash = ?, refresh = ?, refresh_before = ?, rotated_at = ?, token_expires_at = ? WHERE id = ?').run(digest(t.access), digest(t.refresh), h, now(), now() + ACCESS_TOKEN_MS, r.id);
    return { key: this.listKeys().find(k => k.id === r!.id)!, ...t, expiresIn: ACCESS_TOKEN_MS / 1000 };
  }
  /** End the sign-in that a token belongs to. */
  revokeToken(token: string) { const h = digest(token); this.db.prepare('DELETE FROM api_keys WHERE client IS NOT NULL AND (hash = ? OR refresh = ?)').run(h, h); }

  // ----- answers kept for a request that is sent again with the same idempotency key
  repeatOf(key: string): { request: string; status: number; body: string } | null {
    const r = this.db.prepare('SELECT request, status, body FROM repeats WHERE key = ? AND created_at > ?').get(key, now() - REPEAT_KEPT_MS) as Row | undefined;
    return r ? { request: r.request, status: r.status, body: r.body } : null;
  }
  saveRepeat(key: string, request: string, status: number, body: string) {
    this.db.prepare('DELETE FROM repeats WHERE created_at <= ?').run(now() - REPEAT_KEPT_MS);
    this.db.prepare('INSERT INTO repeats (key, request, status, body, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET request = excluded.request, status = excluded.status, body = excluded.body, created_at = excluded.created_at').run(key, request, status, body, now());
  }
}
