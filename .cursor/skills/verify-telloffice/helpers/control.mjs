#!/usr/bin/env node
// Launch, doctor, drive, record and clean up an isolated TellOffice for verification.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const evidenceDir = resolve(process.env.TELLOFFICE_VERIFY_EVIDENCE ?? join(root, 'factory-evidence'));
const statePath = resolve(process.env.TELLOFFICE_VERIFY_STATE ?? join(evidenceDir, 'state.json'));
const VIEW = { width: 1280, height: 800 };

const uniqueId = () => `${Date.now()}-${process.pid}-${randomBytes(4).toString('hex')}`;

const readState = () => {
  if (!existsSync(statePath)) throw new Error(`No verification state at ${statePath}. Run launch first.`);
  return JSON.parse(readFileSync(statePath, 'utf8'));
};

const alive = pid => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

const freePort = () => new Promise((ok, fail) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const addr = s.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    s.close(err => (err ? fail(err) : ok(port)));
  });
  s.on('error', fail);
});

const portOwner = port => {
  try {
    const hex = port.toString(16).toUpperCase().padStart(4, '0');
    const lines = readFileSync('/proc/net/tcp', 'utf8').trim().split('\n').slice(1);
    const row = lines.find(l => {
      const local = l.trim().split(/\s+/)[1] ?? '';
      return local.endsWith(`:${hex}`) && l.trim().split(/\s+/)[3] === '0A';
    });
    if (!row) return null;
    const inode = row.trim().split(/\s+/)[9];
    for (const pid of readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
      let fds = [];
      try { fds = readdirSync(`/proc/${pid}/fd`); } catch { continue; }
      for (const fd of fds) {
        try {
          if (readlinkSync(`/proc/${pid}/fd/${fd}`) === `socket:[${inode}]`) return Number(pid);
        } catch { /* fd gone */ }
      }
    }
  } catch { /* /proc may be unavailable */ }
  return null;
};

const waitHealth = async (url, tries = 50) => {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return await r.json();
    } catch { /* still starting */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`TellOffice did not become healthy at ${url}`);
};

const ensureBuild = async () => {
  if (existsSync(join(root, 'apps/server/dist/telloffice.mjs')) && existsSync(join(root, 'apps/web/dist/index.html'))) return;
  const code = await new Promise(ok => {
    const c = spawn('pnpm', ['build'], { cwd: root, stdio: 'inherit' });
    c.on('exit', ok);
  });
  if (code !== 0) throw new Error('pnpm build failed');
};

async function launch() {
  mkdirSync(evidenceDir, { recursive: true });
  if (existsSync(statePath)) {
    const prev = JSON.parse(readFileSync(statePath, 'utf8'));
    if (prev.pid && alive(prev.pid)) throw new Error(`A verification server is already running as PID ${prev.pid}. Run cleanup first.`);
  }
  await ensureBuild();
  const id = uniqueId();
  const dataDir = join(tmpdir(), `telloffice-verify-${id}`);
  mkdirSync(dataDir, { recursive: true });
  const port = await freePort();
  const logPath = join(evidenceDir, `server-${id}.log`);
  const logFd = openSync(logPath, 'a');
  const child = spawn(process.execPath, [join(root, 'apps/server/dist/telloffice.mjs')], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      TELLOFFICE_DATA: dataDir,
      TELLOFFICE_DEMO_MODEL: '1',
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
    const made = await fetch(`${url}/api/providers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'mock', label: 'Demo', model: 'scripted' }),
    });
    if (!made.ok) throw new Error(`Could not add the demo model: ${made.status} ${await made.text()}`);
  } catch (e) {
    try { process.kill(child.pid, 'SIGTERM'); } catch { /* already gone */ }
    throw e;
  }
  const state = { id, pid: child.pid, port, url, dataDir, logPath, startedAt: new Date().toISOString() };
  writeFileSync(statePath, JSON.stringify(state, null, 2));
  console.log(JSON.stringify(state));
}

async function doctor() {
  const s = readState();
  if (!alive(s.pid)) throw new Error(`Recorded PID ${s.pid} is not running`);
  const health = await waitHealth(s.url, 5);
  if (!health?.ok) throw new Error('Health check failed');
  const meta = await fetch(`${s.url}/api/meta`).then(r => r.json());
  if (!meta.demo) throw new Error('Demo model is not enabled');
  const providers = await fetch(`${s.url}/api/providers`).then(r => r.json());
  if (!providers.some(p => p.kind === 'mock')) throw new Error('Demo provider is not connected');
  const owner = portOwner(s.port);
  if (owner && owner !== s.pid) throw new Error(`Port ${s.port} is owned by PID ${owner}, not recorded PID ${s.pid}`);
  console.log(JSON.stringify({ ok: true, url: s.url, pid: s.pid, dataDir: s.dataDir, demo: true }));
}

async function withBrowser(record, fn) {
  const s = readState();
  mkdirSync(evidenceDir, { recursive: true });
  const videoDir = join(evidenceDir, 'video-raw');
  if (record) mkdirSync(videoDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIEW,
    permissions: ['clipboard-read', 'clipboard-write'],
    ...(record ? { recordVideo: { dir: videoDir, size: VIEW } } : {}),
  });
  await context.addInitScript(() => {
    const paint = () => {
      const text = sessionStorage.getItem('verify-caption');
      if (!text || !document.body) return;
      let el = document.getElementById('verify-caption');
      if (!el) {
        el = document.createElement('div');
        el.id = 'verify-caption';
        el.setAttribute('data-verify-caption', '1');
        Object.assign(el.style, {
          position: 'fixed', left: '12px', bottom: '12px', zIndex: '2147483647',
          background: '#111', color: '#fff', padding: '8px 12px', borderRadius: '6px',
          font: '14px/1.3 sans-serif', maxWidth: '70%', pointerEvents: 'none',
        });
        document.body.appendChild(el);
      }
      el.textContent = text;
    };
    paint();
    document.addEventListener('DOMContentLoaded', paint);
  });
  const page = await context.newPage();
  const caption = async text => {
    await page.evaluate(t => {
      sessionStorage.setItem('verify-caption', t);
      let el = document.getElementById('verify-caption');
      if (!el) {
        el = document.createElement('div');
        el.id = 'verify-caption';
        el.setAttribute('data-verify-caption', '1');
        Object.assign(el.style, {
          position: 'fixed', left: '12px', bottom: '12px', zIndex: '2147483647',
          background: '#111', color: '#fff', padding: '8px 12px', borderRadius: '6px',
          font: '14px/1.3 sans-serif', maxWidth: '70%', pointerEvents: 'none',
        });
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, text).catch(() => {});
  };
  try {
    const result = await fn({ page, context, state: s, caption, evidenceDir });
    return result;
  } finally {
    const video = page.video();
    await context.close();
    await browser.close();
    if (record && video) {
      const src = await video.path();
      const dest = join(evidenceDir, `${record}.webm`);
      const { renameSync, copyFileSync } = await import('node:fs');
      try { renameSync(src, dest); } catch { copyFileSync(src, dest); }
    }
  }
}

async function screenshot(name) {
  await withBrowser(false, async ({ page, state, caption }) => {
    await page.goto(state.url, { waitUntil: 'networkidle' });
    await caption('Screenshot of Home');
    const path = join(evidenceDir, `${name || 'screenshot'}.png`);
    await page.screenshot({ path, fullPage: false });
    console.log(path);
  });
}

async function drive(recipeId, record) {
  const { recipes } = await import('../recipes/run.mjs');
  const recipe = recipes[recipeId];
  if (!recipe) throw new Error(`No executable recipe named ${recipeId}`);
  await doctor();
  await withBrowser(record ? recipeId : false, async ctx => {
    await recipe(ctx);
    const shot = join(evidenceDir, `${recipeId}.png`);
    await ctx.page.screenshot({ path: shot }).catch(() => {});
    console.log(`PASS ${recipeId}`);
  });
}

async function cleanup() {
  if (!existsSync(statePath)) {
    console.log('No state file. Nothing to stop.');
    return;
  }
  const s = JSON.parse(readFileSync(statePath, 'utf8'));
  if (s.pid && alive(s.pid)) {
    let cmd = '';
    try { cmd = readFileSync(`/proc/${s.pid}/cmdline`, 'utf8'); } catch { /* gone */ }
    if (cmd && !cmd.includes('telloffice.mjs')) {
      throw new Error(`PID ${s.pid} is not the recorded TellOffice process. Refusing to kill it.`);
    }
    process.kill(s.pid, 'SIGTERM');
    for (let i = 0; i < 40 && alive(s.pid); i++) await new Promise(r => setTimeout(r, 100));
    if (alive(s.pid)) process.kill(s.pid, 'SIGKILL');
  }
  if (s.dataDir && existsSync(s.dataDir)) rmSync(s.dataDir, { recursive: true, force: true });
  rmSync(statePath, { force: true });
  if (s.port) {
    const still = await fetch(`http://127.0.0.1:${s.port}/api/health`).then(() => true).catch(() => false);
    if (still) throw new Error(`Port ${s.port} still answers after cleanup`);
  }
  console.log(JSON.stringify({ cleaned: true, pid: s.pid, port: s.port, evidenceDir }));
}

const [cmd, ...args] = process.argv.slice(2);
const flag = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

try {
  if (cmd === 'launch') await launch();
  else if (cmd === 'doctor') await doctor();
  else if (cmd === 'cleanup') await cleanup();
  else if (cmd === 'screenshot') await screenshot(flag('--name') ?? args[0]);
  else if (cmd === 'drive') await drive(args[0], args.includes('--record'));
  else if (cmd === 'id') console.log(uniqueId());
  else {
    console.error('Usage: control.mjs launch|doctor|drive <recipe> [--record]|screenshot|cleanup|id');
    process.exit(2);
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
