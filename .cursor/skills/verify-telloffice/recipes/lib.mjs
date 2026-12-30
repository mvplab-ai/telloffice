import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

export const here = dirname(fileURLToPath(import.meta.url));
export const skill = resolve(here, '..');
export const root = resolve(skill, '../../..');
export const evidenceDir = resolve(process.env.TELLOFFICE_VERIFY_EVIDENCE ?? join(root, 'factory-evidence'));
export const VIEW = { width: 1280, height: 800 };
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export const api = async (state, path, init = {}) => {
  const r = await fetch(`${state.url}/api${path}`, {
    method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
    headers: { ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}), ...init.headers },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const buf = Buffer.from(await r.arrayBuffer());
  const text = buf.toString('utf8');
  let body = text;
  try { body = JSON.parse(text); } catch { /* keep text */ }
  return { status: r.status, body, headers: r.headers, bytes: buf };
};

export const statusOf = page => page.locator('span.saved[role="status"]');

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

export async function waitSaved(page) {
  await statusOf(page).filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
}

export async function waitSavedAfterEdit(page) {
  try {
    await page.waitForFunction(() => window.__sawSaving === true, null, { timeout: 8000 });
  } catch (e) {
    const status = await statusOf(page).innerText().catch(() => '');
    throw new Error(`Save status never showed Saving (now ${JSON.stringify(status)})`);
  }
  await statusOf(page).filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
}

export async function assertGridValue(page, value) {
  await page.getByRole('grid', { name: 'Sheet cells' }).getByText(String(value), { exact: true }).waitFor();
}

export async function openHome(page, state, caption, step) {
  await caption(step);
  await page.goto(state.url, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'What should the agent make?' }).waitFor();
}

export async function blankFile(page, state, caption, formatLabel) {
  await openHome(page, state, caption, `Open Home and start a blank ${formatLabel}`);
  const startName = { Doc: 'Doc Reports, plans, letters and notes', Sheet: 'Sheet Budgets, trackers and calculations', Slides: 'Slides Pitches, updates and lessons to present' }[formatLabel];
  await page.getByRole('button', { name: startName }).click();
  await page.getByLabel('File name').waitFor();
  await statusOf(page).filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
}

export async function putCell(page, cell, value) {
  const jump = page.getByLabel('Cell or range. Type one and press Enter to go there');
  await jump.fill(cell);
  await jump.press('Enter');
  const bar = page.getByLabel(`Content of cell ${cell}`);
  await bar.click();
  await armSaveWatch(page);
  await bar.fill(value);
  await bar.press('Enter');
  await waitSavedAfterEdit(page);
}

export async function mcpCall(url, method, params, id = 1) {
  const r = await fetch(`${url}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  const text = await r.text();
  const jsonLine = text.split('\n').map(l => l.replace(/^data:\s*/, '')).find(l => l.startsWith('{')) ?? text;
  return { status: r.status, body: JSON.parse(jsonLine) };
}

export function unzipText(buf) {
  const parts = [];
  let i = 0;
  while (i < buf.length - 30) {
    if (buf[i] !== 0x50 || buf[i + 1] !== 0x4b || buf[i + 2] !== 0x03 || buf[i + 3] !== 0x04) { i++; continue; }
    const method = buf.readUInt16LE(i + 8);
    const comp = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const start = i + 30 + nameLen + extra;
    const slice = buf.subarray(start, start + comp);
    const raw = method === 0 ? slice : method === 8 ? inflateRawSync(slice) : slice;
    parts.push(raw.toString('utf8'));
    i = start + comp;
  }
  return parts.join('\n');
}

export async function assertWorkbook(state, bytes, values) {
  const imported = await api(state, '/import', {
    method: 'POST',
    headers: { 'x-file-name': encodeURIComponent('verify-workbook.xlsx'), 'content-type': 'application/octet-stream' },
    body: bytes,
  });
  if (imported.status !== 201) throw new Error(`Workbook import status ${imported.status} ${JSON.stringify(imported.body)}`);
  const tab = imported.body.tabs?.[0]?.id;
  if (!tab) throw new Error('Workbook import made no sheet tab');
  const cells = await api(state, `/tabs/${tab}/cells`);
  if (cells.status !== 200) throw new Error(`Workbook cells status ${cells.status}`);
  const flat = JSON.stringify(cells.body.rows ?? []);
  for (const value of values) {
    if (!flat.includes(JSON.stringify(value)) && !flat.includes(String(value))) {
      throw new Error(`Workbook missed ${JSON.stringify(value)}: ${flat}`);
    }
  }
  return cells.body.rows;
}

export async function stubPrint(page) {
  await page.evaluate(() => {
    window.__verifyPrinted = false;
    window.print = () => { window.__verifyPrinted = true; };
  });
}

export async function downloadNamed(page, menu, item) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await page.getByRole('button', { name: menu, exact: true }).click();
      await page.getByRole('menuitem', { name: item }).click();
    })(),
  ]);
  const path = await download.path();
  if (!path) throw new Error(`Download ${item} had no file`);
  return { download, path, name: download.suggestedFilename(), bytes: readFileSync(path) };
}

const freePort = () => new Promise((ok, fail) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const addr = s.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    s.close(err => (err ? fail(err) : ok(port)));
  });
  s.on('error', fail);
});

const waitHealth = async (url, tries = 50) => {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return;
    } catch { /* still starting */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`TellOffice did not become healthy at ${url}`);
};

const alive = pid => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

export async function startIsolated({ password, dataDir, demo = true } = {}) {
  if (!existsSync(join(root, 'apps/server/dist/telloffice.mjs'))) {
    const code = await new Promise(ok => {
      const c = spawn('pnpm', ['build'], { cwd: root, stdio: 'inherit' });
      c.on('exit', ok);
    });
    if (code !== 0) throw new Error('pnpm build failed');
  }
  const id = `${Date.now()}-${process.pid}`;
  const dir = dataDir ?? join(tmpdir(), `telloffice-recipe-${id}`);
  mkdirSync(dir, { recursive: true });
  mkdirSync(evidenceDir, { recursive: true });
  const port = await freePort();
  const logPath = join(evidenceDir, `server-recipe-${id}.log`);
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
      ...(password ? { TELLOFFICE_PASSWORD: password } : {}),
    },
    stdio: ['ignore', logFd, logFd],
    detached: true,
  });
  closeSync(logFd);
  child.unref();
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitHealth(url);
    if (demo && !password) {
      const made = await fetch(`${url}/api/providers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'mock', label: 'Demo', model: 'scripted' }),
      });
      if (!made.ok) throw new Error(`Could not add the demo model: ${made.status}`);
    }
    if (demo && password) {
      const made = await fetch(`${url}/api/providers`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Basic ${Buffer.from(`anyone:${password}`).toString('base64')}`,
        },
        body: JSON.stringify({ kind: 'mock', label: 'Demo', model: 'scripted' }),
      });
      if (!made.ok) throw new Error(`Could not add the demo model: ${made.status}`);
    }
  } catch (e) {
    try { process.kill(child.pid, 'SIGTERM'); } catch { /* already gone */ }
    throw e;
  }
  return { pid: child.pid, port, url, dataDir: dir, password };
}

export async function stopIsolated(instance, { removeData = true } = {}) {
  if (!instance) return;
  if (instance.pid && alive(instance.pid)) {
    let cmd = '';
    try { cmd = readFileSync(`/proc/${instance.pid}/cmdline`, 'utf8'); } catch { /* gone */ }
    if (cmd && !cmd.includes('telloffice.mjs')) throw new Error(`PID ${instance.pid} is not TellOffice`);
    process.kill(instance.pid, 'SIGTERM');
    for (let i = 0; i < 40 && alive(instance.pid); i++) await new Promise(r => setTimeout(r, 100));
    if (alive(instance.pid)) process.kill(instance.pid, 'SIGKILL');
  }
  if (instance.port) {
    const still = await fetch(`http://127.0.0.1:${instance.port}/api/health`).then(() => true).catch(() => false);
    if (still) throw new Error(`Port ${instance.port} still answers after stop`);
  }
  if (removeData && instance.dataDir && existsSync(instance.dataDir)) rmSync(instance.dataDir, { recursive: true, force: true });
}

export async function setBasicAuth(context, username, password) {
  await context.setHTTPCredentials(username || password ? { username, password } : null);
}
