// The name a request uses for the server: a page of another website that points its own name at this computer is refused.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { hostName, hostOk, knownHosts } from '../src/hosts.ts';
import { startServer } from '../src/server.ts';

/** A request that names the server as a browser on another website's page would. */
const ask = (port: number, host: string, path = '/api/files', method = 'GET') => new Promise<{ status: number; body: string }>((done, fail) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers: { host, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) } }, res => { let body = ''; res.on('data', d => { body += d; }).on('end', () => done({ status: res.statusCode ?? 0, body })); });
  req.on('error', fail);
  req.end(method === 'POST' ? '{}' : undefined);
});
const socket = (port: number, host: string) => new Promise<'open' | 'refused'>(done => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/sync`, { headers: { host } });
  ws.on('open', () => { ws.terminate(); done('open'); }).on('error', () => done('refused'));
});

describe('the name in a Host header', () => {
  it('is read without the port', () => {
    expect(hostName('localhost:4300')).toBe('localhost');
    expect(hostName('Office.Example.com.')).toBe('office.example.com');
    expect(hostName('[::1]:4300')).toBe('::1');
    expect(hostName('127.0.0.1')).toBe('127.0.0.1');
    expect(hostName('')).toBeNull();
    expect(hostName('[broken')).toBeNull();
  });
  it('is accepted when another website cannot fake it', () => {
    const known = knownHosts(['office.example.com', 'https://docs.example.org:8443/x']);
    for (const ok of ['localhost:4300', '127.0.0.1:4300', '[::1]:4300', '192.168.1.20', 'tello.localhost', 'office.example.com:443', 'docs.example.org', hostname(), `${hostname().split('.')[0]}.local:4300`, undefined]) expect(hostOk(ok, known), String(ok)).toBe(true);
    for (const no of ['evil.example.com:4300', 'office.example.com.evil.com', 'localhost.evil.com', '127.0.0.1.nip.io', 'xn--lcalhost-x4a', '[broken']) expect(hostOk(no, known), no).toBe(false);
  });
});

describe('a server with no password', () => {
  it('refuses a request that names it as another website, on every path and on the live connection', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-hosts-')), s = await startServer({ dataDir: data, port: 0, hosts: ['office.example.com'] });
    for (const path of ['/api/files', '/', '/mcp', '/f/f_x']) {
      const no = await ask(s.port, `evil.example.com:${s.port}`, path);
      expect(no.status, path).toBe(403);
      expect(no.body).toContain('does not accept requests for the name \\"evil.example.com\\"'.replace(/\\"/g, path.startsWith('/api') || path === '/mcp' ? '\\"' : '"'));
    }
    expect((await ask(s.port, `evil.example.com:${s.port}`, '/api/files', 'POST')).status).toBe(403);
    expect((await ask(s.port, `evil.example.com:${s.port}`, '/api/health')).status).toBe(200);
    for (const host of [`127.0.0.1:${s.port}`, `localhost:${s.port}`, 'office.example.com']) expect((await ask(s.port, host)).status, host).toBe(200);
    expect(await socket(s.port, `evil.example.com:${s.port}`)).toBe('refused');
    expect(await socket(s.port, `localhost:${s.port}`)).toBe('open');
    expect(await socket(s.port, 'office.example.com')).toBe('open');
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});

describe('a server with a password', () => {
  it('takes any name, because a page of another website does not have the password', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-hosts-pw-')), s = await startServer({ dataDir: data, port: 0, password: 'pw' });
    expect((await ask(s.port, 'anything.example.com')).status).toBe(401);
    const ok = await new Promise<number>(done => request({ host: '127.0.0.1', port: s.port, path: '/api/files', headers: { host: 'anything.example.com', authorization: `Basic ${Buffer.from('me:pw').toString('base64')}` } }, r => { r.resume(); done(r.statusCode ?? 0); }).end());
    expect(ok).toBe(200);
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});
