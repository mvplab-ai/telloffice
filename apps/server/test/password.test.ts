// TELLOFFICE_PASSWORD: a server on a public address asks for one password before anything opens.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer, type Running } from '../src/server.ts';
import { passwordOk } from '../src/password.ts';

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
let server: Running, dir: string;
beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'telloffice-pw-')); server = await startServer({ dataDir: dir, port: 0, password: 'river stone 42' }); });
afterAll(async () => { await server.close(); rmSync(dir, { recursive: true, force: true }); });

/** Resolves true when the sync connection opens, false when the server closes it. */
const syncOpens = (headers: Record<string, string>) => new Promise<boolean>(done => {
  const ws = new WebSocket(`${server.url.replace('http', 'ws')}/sync`, { headers });
  ws.on('open', () => { ws.close(); done(true); });
  ws.on('error', () => done(false));
});

describe('the password of a server', () => {
  it('reads the password from a Basic header, with any user name', () => {
    expect(passwordOk(basic('', 'river stone 42'), 'river stone 42')).toBe(true);
    expect(passwordOk(basic('anna', 'river stone 42'), 'river stone 42')).toBe(true);
    expect(passwordOk(basic('anna', 'river stone'), 'river stone 42')).toBe(false);
    expect(passwordOk('Bearer river stone 42', 'river stone 42')).toBe(false);
    expect(passwordOk(undefined, 'river stone 42')).toBe(false);
  });
  it('leaves the health check open and asks for the password everywhere else', async () => {
    expect((await fetch(`${server.url}/api/health`)).status).toBe(200);
    for (const path of ['/', '/api/files', '/api/providers', '/f/anything', '/auth/chatgpt/callback']) {
      const r = await fetch(`${server.url}${path}`);
      expect(r.status, path).toBe(401);
      expect(r.headers.get('www-authenticate')).toContain('Basic realm="TellOffice"');
    }
    expect((await fetch(`${server.url}/api/files`, { headers: { authorization: basic('x', 'wrong') } })).status).toBe(401);
    expect((await fetch(`${server.url}/api/files`, { headers: { authorization: basic('x', 'river stone 42') } })).status).toBe(200);
  });
  it('keeps live sync closed without the password', async () => {
    expect(await syncOpens({})).toBe(false);
    expect(await syncOpens({ authorization: basic('x', 'wrong') })).toBe(false);
    expect(await syncOpens({ authorization: basic('x', 'river stone 42') })).toBe(true);
  });
});
