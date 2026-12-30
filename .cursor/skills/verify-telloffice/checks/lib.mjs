// Shared launch, API and evidence helpers for the PR B factory checks.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
export const evidenceDir = resolve(process.env.TELLOFFICE_VERIFY_EVIDENCE ?? join(root, 'factory-evidence'));
export const VIEW = { width: 1280, height: 800 };

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const uniqueId = () => `${Date.now()}-${process.pid}-${randomBytes(4).toString('hex')}`;

export function ensureEvidence() {
  mkdirSync(evidenceDir, { recursive: true });
}

export function writeResult(name, body) {
  ensureEvidence();
  writeFileSync(join(evidenceDir, `${name}.json`), JSON.stringify(body, null, 2));
}

export function fail(name, message, extra = {}) {
  writeResult(name, { name, result: 'fail', error: message, ...extra });
  const err = new Error(message);
  err.extra = extra;
  throw err;
}

export const freePort = () => new Promise((ok, failPort) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const addr = s.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    s.close(err => (err ? failPort(err) : ok(port)));
  });
  s.on('error', failPort);
});

export async function waitHealth(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return await r.json();
    } catch { /* still starting */ }
    await sleep(200);
  }
  throw new Error(`TellOffice did not become healthy at ${url}`);
}

export async function api(url, path, init = {}) {
  const r = await fetch(`${url}/api${path}`, {
    method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
    headers: { ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}), ...init.headers },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const text = await r.text();
  let body = text;
  try { body = JSON.parse(text); } catch { /* keep text */ }
  return { status: r.status, body, headers: r.headers };
}

export async function ensureBuild() {
  if (existsSync(join(root, 'apps/server/dist/telloffice.mjs')) && existsSync(join(root, 'apps/web/dist/index.html'))) return;
  const code = await new Promise(ok => {
    const c = spawn('pnpm', ['build'], { cwd: root, stdio: 'inherit' });
    c.on('exit', ok);
  });
  if (code !== 0) throw new Error('pnpm build failed');
}

export async function connectDemo(url) {
  const made = await fetch(`${url}/api/providers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'mock', label: 'Demo', model: 'scripted' }),
  });
  if (!made.ok && made.status !== 409) {
    const providers = await api(url, '/providers');
    if (!Array.isArray(providers.body) || !providers.body.some(p => p.kind === 'mock')) {
      throw new Error(`Could not add the demo model: ${made.status} ${await made.text()}`);
    }
  }
}

export async function startCurrent({ dataDir, demo = true, keepData = true } = {}) {
  await ensureBuild();
  ensureEvidence();
  const id = uniqueId();
  const dir = dataDir ?? join(tmpdir(), `telloffice-check-${id}`);
  mkdirSync(dir, { recursive: true });
  const port = await freePort();
  const logPath = join(evidenceDir, `server-${id}.log`);
  const logFd = openSync(logPath, 'a');
  const child = spawn(process.execPath, [join(root, 'apps/server/dist/telloffice.mjs')], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      TELLOFFICE_DATA: dir,
      TELLOFFICE_DEMO_MODEL: demo ? '1' : '0',
      TELLOFFICE_WEB: join(root, 'apps/web/dist'),
    },
    stdio: ['ignore', logFd, logFd],
    detached: true,
  });
  closeSync(logFd);
  child.unref();
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitHealth(url);
    if (demo) await connectDemo(url);
  } catch (e) {
    try { process.kill(child.pid, 'SIGTERM'); } catch { /* already gone */ }
    throw e;
  }
  return { kind: 'node', id, pid: child.pid, port, url, dataDir: dir, logPath, keepData };
}

const alive = pid => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

export async function stopServer(instance, { removeData = false } = {}) {
  if (!instance) return;
  if (instance.kind === 'docker' && instance.container) {
    docker(['rm', '-f', instance.container]);
  } else if (instance.pid && alive(instance.pid)) {
    let cmd = '';
    try { cmd = readFileSync(`/proc/${instance.pid}/cmdline`, 'utf8'); } catch { /* gone */ }
    if (cmd && !cmd.includes('telloffice.mjs')) {
      throw new Error(`PID ${instance.pid} is not TellOffice. Refusing to kill it.`);
    }
    process.kill(instance.pid, 'SIGTERM');
    for (let i = 0; i < 50 && alive(instance.pid); i++) await sleep(100);
    if (alive(instance.pid)) process.kill(instance.pid, 'SIGKILL');
  }
  if (instance.port) {
    for (let i = 0; i < 20; i++) {
      const still = await fetch(`http://127.0.0.1:${instance.port}/api/health`).then(() => true).catch(() => false);
      if (!still) break;
      await sleep(100);
    }
  }
  if (removeData && instance.dataDir && existsSync(instance.dataDir)) {
    rmSync(instance.dataDir, { recursive: true, force: true });
  }
}

let dockerBin = null;
export function docker(args, opts = {}) {
  if (!dockerBin) {
    const plain = spawnSync('docker', ['info'], { encoding: 'utf8' });
    dockerBin = plain.status === 0 ? ['docker'] : ['sudo', '-n', 'docker'];
  }
  return spawnSync(dockerBin[0], [...dockerBin.slice(1), ...args], { encoding: 'utf8', ...opts });
}

export function dockerAvailable() {
  return docker(['info']).status === 0;
}

/** Docker images often chown a bind mount to another uid. Give the folder back to this user. */
export function reclaimDataDir(dataDir, image) {
  if (!dataDir || !existsSync(dataDir)) return;
  try { chmodSync(dataDir, 0o700); } catch { /* may already belong to another uid */ }
  if (!dockerAvailable()) return;
  const uid = process.getuid?.() ?? 1000;
  const gid = process.getgid?.() ?? 1000;
  const tag = image ?? 'ghcr.io/mvplab-ai/telloffice:0.2.0';
  docker(['run', '--rm', '--user', '0', '--entrypoint', 'chown', '-v', `${dataDir}:/data`, tag, '-R', `${uid}:${gid}`, '/data']);
  try { chmodSync(dataDir, 0o700); } catch { /* startCurrent will fail if this did not work */ }
}

export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function readSeed(envName, fallback) {
  const raw = process.env[envName];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new Error(`${envName} must be an integer, got ${raw}`);
  return n >>> 0;
}

export async function waitSaved(page) {
  await page.locator('span.saved[role="status"]').filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
}

export async function armSaveWatch(page) {
  await page.evaluate(() => {
    const el = document.querySelector('span.saved[role="status"]');
    window.__sawSaving = el?.textContent === 'Saving';
    window.__saveObs?.disconnect();
    const obs = new MutationObserver(() => {
      if (el?.textContent === 'Saving') window.__sawSaving = true;
    });
    if (el) obs.observe(el, { childList: true, characterData: true, subtree: true });
    window.__saveObs = obs;
  });
}

export async function waitSavedAfterEdit(page) {
  await page.waitForFunction(() => window.__sawSaving === true, null, { timeout: 8000 });
  await waitSaved(page);
}

/** After Undo, Saving may never appear when there is nothing to undo. A stuck save still fails. */
export async function waitSettledAfterUndo(page) {
  const status = page.locator('span.saved[role="status"]');
  await status.waitFor({ timeout: 5000 });
  const started = Date.now();
  let sawSaving = false;
  while (Date.now() - started < 8000) {
    const text = (await status.innerText()).trim();
    if (text === 'Saving') sawSaving = true;
    if (text.startsWith('Offline')) throw new Error(`Save status after undo is ${text}`);
    if (text === 'Saved' && (sawSaving || Date.now() - started >= 400)) return sawSaving ? 'saved-after-change' : 'saved-unchanged';
    await sleep(50);
  }
  const text = (await status.innerText()).trim();
  throw new Error(`Save did not settle after undo: ${text}`);
}

export async function docText(page) {
  return page.getByLabel('Document').innerText();
}

export async function waitForText(page, text, timeout = 15000) {
  await page.getByText(text, { exact: false }).first().waitFor({ timeout });
}

export async function openFile(page, url, fileId) {
  await page.goto(`${url}/f/${fileId}`, { waitUntil: 'networkidle' });
  await page.getByLabel('File name').waitFor();
  await waitSaved(page);
}

export async function createFile(url, format, name) {
  const made = await api(url, '/files', { json: { name, format } });
  if (made.status !== 201) throw new Error(`Create ${format} failed: ${made.status} ${JSON.stringify(made.body)}`);
  return made.body;
}

export async function partsText(url, tabId) {
  const parts = await api(url, `/tabs/${tabId}/parts`);
  if (parts.status !== 200) throw new Error(`Read parts failed: ${parts.status}`);
  return (parts.body.parts ?? []).map(p => p.text ?? '').join('\n');
}

export async function cellsValues(url, tabId) {
  const cells = await api(url, `/tabs/${tabId}/cells`);
  if (cells.status !== 200) throw new Error(`Read cells failed: ${cells.status} ${JSON.stringify(cells.body)}`);
  return cells.body.rows;
}

export async function slidesJson(url, tabId) {
  const slides = await api(url, `/tabs/${tabId}/slides`);
  if (slides.status !== 200) throw new Error(`Read slides failed: ${slides.status}`);
  return slides.body;
}
