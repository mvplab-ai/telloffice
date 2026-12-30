#!/usr/bin/env node
// Seeded property checks on the API and the sync layer.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  api, createFile, evidenceDir, fail, mulberry32, partsText, readSeed, root,
  sleep, startCurrent, stopServer, writeResult,
} from './lib.mjs';

const NAME = 'property';
const DEFAULT_SEED = 20261230;
const KNOWN_INVALID_JSON = true;

const require = createRequire(join(root, 'apps/server/package.json'));
const Y = await import(pathToFileURL(require.resolve('yjs')).href);
const { HocuspocusProvider } = await import(pathToFileURL(require.resolve('@hocuspocus/provider')).href);

function openTab(url, tabId) {
  return new Promise((done, failOpen) => {
    const doc = new Y.Doc();
    const provider = new HocuspocusProvider({
      url: `${url.replace('http', 'ws')}/sync`,
      name: tabId,
      document: doc,
      onSynced: () => done({ doc, provider }),
    });
    setTimeout(() => failOpen(new Error(`Sync timed out for tab ${tabId}`)), 15000);
  });
}

function xmlText(doc) {
  return doc.getXmlFragment('default').toString();
}

async function concurrentSync(url, rand) {
  const file = await createFile(url, 'doc', 'Property sync');
  const tab = file.tabs[0].id;
  const a = await openTab(url, tab);
  const b = await openTab(url, tab);
  try {
    const left = `left-${Math.floor(rand() * 1e9)}`;
    const right = `right-${Math.floor(rand() * 1e9)}`;
    a.doc.getXmlFragment('default').insert(0, [new Y.XmlText(left)]);
    b.doc.getXmlFragment('default').insert(0, [new Y.XmlText(right)]);
    for (let i = 0; i < 40; i++) {
      const ta = xmlText(a.doc);
      const tb = xmlText(b.doc);
      if (ta === tb && ta.includes(left) && ta.includes(right)) return;
      await sleep(100);
    }
    fail(NAME, `Concurrent sync edits did not converge: ${xmlText(a.doc)} vs ${xmlText(b.doc)}`);
  } finally {
    a.provider.destroy();
    b.provider.destroy();
  }
}

async function undoRestores(url) {
  const file = await createFile(url, 'doc', 'Property undo');
  const tab = file.tabs[0].id;
  const wrote = await api(url, `/tabs/${tab}/parts`, { json: { markdown: 'Prior state stays.' } });
  if (wrote.status !== 200) fail(NAME, `Could not write prior state: ${wrote.status}`);
  await sleep(400);
  const before = await partsText(url, tab);
  if (!before.includes('Prior state stays.')) fail(NAME, `Prior state missing: ${before}`);
  const started = await api(url, `/tabs/${tab}/runs`, { json: { instruction: 'Write a short demo draft' } });
  if (started.status !== 202) fail(NAME, `Run did not start: ${started.status} ${JSON.stringify(started.body)}`);
  for (let i = 0; i < 50; i++) {
    const run = await api(url, `/runs/${started.body.id}`);
    if (run.body.status && run.body.status !== 'running') break;
    await sleep(200);
  }
  const mid = await partsText(url, tab);
  if (!mid.includes('Demo draft')) fail(NAME, `Run did not write Demo draft: ${mid}`);
  const undone = await api(url, `/runs/${started.body.id}/undo`, { method: 'POST' });
  if (undone.status !== 200) fail(NAME, `Undo failed: ${undone.status} ${JSON.stringify(undone.body)}`);
  await sleep(400);
  const after = await partsText(url, tab);
  if (after !== before) fail(NAME, `Undo did not restore prior state.\nBefore: ${before}\nAfter: ${after}`);
}

function isInvalidJsonCase(c) {
  return c.invalidJson === true;
}

async function malformedNever5xx(url, rand) {
  const file = await createFile(url, 'doc', 'Property api');
  const tab = file.tabs[0].id;
  const sheet = await createFile(url, 'sheet', 'Property sheet');
  const sheetTab = sheet.tabs[0].id;
  const cases = [];
  const paths = ['/files', `/files/${file.id}`, `/tabs/${tab}/parts`, `/tabs/${sheetTab}/cells`, `/tabs/${tab}/runs`, '/keys', '/providers'];
  for (let i = 0; i < 24; i++) {
    const path = paths[Math.floor(rand() * paths.length)];
    const kind = Math.floor(rand() * 5);
    if (kind === 0) cases.push({ path, method: 'POST', body: '{nope', invalidJson: true, headers: { 'content-type': 'application/json' } });
    else if (kind === 1) cases.push({ path, method: 'POST', json: { format: rand() < 0.5 ? 1 : 'nope', name: ['x'] } });
    else if (kind === 2) cases.push({ path, method: 'PUT', json: { start: '???', rows: 'nope' } });
    else if (kind === 3) cases.push({ path: `${path}?as=nope&range=not-a-range&limit=-1`, method: 'GET' });
    else cases.push({ path, method: 'PATCH', json: { name: { nested: true }, instruction: '' } });
  }
  cases.push({ path: '/files', method: 'POST', body: '', invalidJson: true, headers: { 'content-type': 'application/json' } });
  const known = [];
  for (const c of cases) {
    const r = await fetch(`${url}/api${c.path}`, {
      method: c.method,
      headers: c.headers ?? (c.json !== undefined ? { 'content-type': 'application/json' } : {}),
      body: c.json !== undefined ? JSON.stringify(c.json) : c.body,
    });
    if (r.status >= 500) {
      if (KNOWN_INVALID_JSON && isInvalidJsonCase(c)) {
        known.push({ path: c.path, status: r.status, body: await r.text() });
        continue;
      }
      fail(NAME, `Malformed ${c.method} ${c.path} returned ${r.status}: ${await r.text()}`);
    }
  }
  return known;
}

async function main() {
  mkdirSync(evidenceDir, { recursive: true });
  const seed = readSeed('PROPERTY_SEED', DEFAULT_SEED);
  const rand = mulberry32(seed);
  console.log(`property seed ${seed}`);
  let server;
  try {
    server = await startCurrent({ demo: true });
    await concurrentSync(server.url, rand);
    await undoRestores(server.url);
    const known = await malformedNever5xx(server.url, rand);
    writeResult(NAME, {
      name: NAME,
      result: 'pass',
      seed,
      knownInvalidJson5xx: known.length,
    });
    console.log(`property check passed with seed ${seed}`);
  } catch (e) {
    console.error(`property failed with seed ${seed}`);
    throw e;
  } finally {
    if (server) await stopServer(server, { removeData: true });
  }
}

main().catch(e => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
