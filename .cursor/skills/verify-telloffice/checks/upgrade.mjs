#!/usr/bin/env node
// Start v0.2.0 on an empty data folder, write a doc and a sheet, then open the same folder with this build.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import {
  VIEW, api, armSaveWatch, cellsValues, docker, dockerAvailable, evidenceDir, fail, freePort,
  openFile, partsText, reclaimDataDir, root, sleep, startCurrent, stopServer, uniqueId, waitHealth,
  waitSavedAfterEdit, writeResult,
} from './lib.mjs';

const NAME = 'upgrade';
const IMAGE = 'ghcr.io/mvplab-ai/telloffice:0.2.0';
const DOC_MARK = 'Upgrade doc from 0.2.0';
const SHEET_FORMULA_RESULT = 30;

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: 'inherit', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`);
}

async function startDockerOld(dataDir) {
  chmodSync(dataDir, 0o777);
  const pull = docker(['pull', IMAGE], { stdio: 'inherit' });
  if (pull.status !== 0) throw new Error(`Could not pull ${IMAGE}`);
  const port = await freePort();
  const container = `telloffice-upgrade-${uniqueId()}`;
  const started = docker([
    'run', '-d', '--name', container,
    '-p', `127.0.0.1:${port}:4300`,
    '-v', `${dataDir}:/data`,
    IMAGE,
  ]);
  if (started.status !== 0) throw new Error(`Could not start ${IMAGE}: ${started.stderr || started.stdout}`);
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitHealth(url, 80);
  } catch (e) {
    docker(['logs', container], { stdio: 'inherit' });
    docker(['rm', '-f', container]);
    throw e;
  }
  return { kind: 'docker', source: IMAGE, container, port, url, dataDir };
}

async function startTagOld(dataDir) {
  const tagDir = join(tmpdir(), `telloffice-v020-${uniqueId()}`);
  mkdirSync(tagDir, { recursive: true });
  const work = spawnSync('git', ['-C', root, 'worktree', 'add', '--detach', tagDir, 'v0.2.0'], { encoding: 'utf8' });
  if (work.status !== 0) throw new Error(`Could not check out v0.2.0: ${work.stderr}`);
  try {
    run('pnpm', ['install', '--frozen-lockfile'], { cwd: tagDir });
    run('pnpm', ['build'], { cwd: tagDir });
  } catch (e) {
    spawnSync('git', ['-C', root, 'worktree', 'remove', '--force', tagDir]);
    throw e;
  }
  const port = await freePort();
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [join(tagDir, 'apps/server/dist/telloffice.mjs')], {
    cwd: tagDir,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      TELLOFFICE_DATA: dataDir,
      TELLOFFICE_WEB: join(tagDir, 'apps/web/dist'),
    },
    stdio: 'ignore',
    detached: true,
  });
  child.unref();
  const url = `http://127.0.0.1:${port}`;
  await waitHealth(url, 80);
  return { kind: 'node', source: 'v0.2.0-tag', pid: child.pid, port, url, dataDir, tagDir };
}

async function startOld(dataDir) {
  if (dockerAvailable()) {
    try {
      return await startDockerOld(dataDir);
    } catch (e) {
      console.error(`Docker start of ${IMAGE} failed, trying the v0.2.0 tag: ${e instanceof Error ? e.message : e}`);
    }
  } else {
    console.error('Docker is unavailable. Building the v0.2.0 tag.');
  }
  if (!existsSync(join(root, '.git'))) throw new Error('Neither Docker nor a git checkout is available to start v0.2.0');
  return startTagOld(dataDir);
}

async function writeOnOld(url) {
  const doc = await api(url, '/files', { json: { name: 'Upgrade notes', format: 'doc' } });
  if (doc.status !== 201) fail(NAME, `v0.2.0 could not create a doc: ${doc.status} ${JSON.stringify(doc.body)}`);
  const wrote = await api(url, `/tabs/${doc.body.tabs[0].id}/parts`, { json: { markdown: `# ${DOC_MARK}\n\nKeep this paragraph.` } });
  if (wrote.status !== 200) fail(NAME, `v0.2.0 could not write the doc: ${wrote.status} ${JSON.stringify(wrote.body)}`);
  const sheet = await api(url, '/files', { json: { name: 'Upgrade sheet', format: 'sheet' } });
  if (sheet.status !== 201) fail(NAME, `v0.2.0 could not create a sheet: ${sheet.status} ${JSON.stringify(sheet.body)}`);
  const cells = await api(url, `/tabs/${sheet.body.tabs[0].id}/cells`, {
    method: 'PUT',
    json: { start: 'A1', rows: [['10'], ['20'], ['=SUM(A1:A2)']] },
  });
  if (cells.status !== 200) fail(NAME, `v0.2.0 could not write the sheet: ${cells.status} ${JSON.stringify(cells.body)}`);
  await sleep(1200);
  return {
    docId: doc.body.id,
    docTab: doc.body.tabs[0].id,
    sheetId: sheet.body.id,
    sheetTab: sheet.body.tabs[0].id,
  };
}

async function assertIntact(url, ids) {
  const files = await api(url, '/files');
  if (files.status !== 200) fail(NAME, `PR build could not list files: ${files.status}`);
  const names = (files.body ?? []).map(f => f.name);
  if (!names.includes('Upgrade notes') || !names.includes('Upgrade sheet')) {
    fail(NAME, `PR build is missing upgrade files: ${JSON.stringify(names)}`);
  }
  const text = await partsText(url, ids.docTab);
  if (!text.includes(DOC_MARK) || !text.includes('Keep this paragraph.')) {
    fail(NAME, `Doc content changed across the upgrade: ${text}`);
  }
  const rows = await cellsValues(url, ids.sheetTab);
  const flat = rows.flat().map(String);
  if (!flat.includes('10') || !flat.includes('20') || !flat.includes(String(SHEET_FORMULA_RESULT))) {
    fail(NAME, `Sheet content or formula result changed across the upgrade: ${JSON.stringify(rows)}`);
  }
}

async function assertEditable(url, ids) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: VIEW });
  const page = await context.newPage();
  try {
    await openFile(page, url, ids.docId);
    await page.getByLabel('Document').getByText(DOC_MARK).waitFor();
    await page.getByLabel('Document').click();
    await armSaveWatch(page);
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Edited after upgrade.');
    await waitSavedAfterEdit(page);
    await page.getByLabel('Document').getByText('Edited after upgrade.').waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByLabel('Document').getByText(DOC_MARK).waitFor();
    await page.getByLabel('Document').getByText('Edited after upgrade.').waitFor();

    await openFile(page, url, ids.sheetId);
    await page.getByRole('grid', { name: 'Sheet cells' }).getByText(String(SHEET_FORMULA_RESULT), { exact: true }).waitFor();
    const jump = page.getByLabel('Cell or range. Type one and press Enter to go there');
    await jump.fill('A4');
    await jump.press('Enter');
    const bar = page.getByLabel('Content of cell A4');
    await bar.click();
    await armSaveWatch(page);
    await bar.fill('after-upgrade');
    await bar.press('Enter');
    await waitSavedAfterEdit(page);
    await page.getByRole('grid', { name: 'Sheet cells' }).getByText('after-upgrade', { exact: true }).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('grid', { name: 'Sheet cells' }).getByText('after-upgrade', { exact: true }).waitFor();
    await page.getByRole('grid', { name: 'Sheet cells' }).getByText(String(SHEET_FORMULA_RESULT), { exact: true }).waitFor();
  } finally {
    await context.close();
    await browser.close();
  }
}

async function main() {
  mkdirSync(evidenceDir, { recursive: true });
  const dataDir = join(tmpdir(), `telloffice-upgrade-${uniqueId()}`);
  mkdirSync(dataDir, { recursive: true });
  let old = null;
  let current = null;
  try {
    old = await startOld(dataDir);
    const source = old.source;
    if (!source) fail(NAME, 'The v0.2.0 starter did not record whether it used the image or the tag build');
    const ids = await writeOnOld(old.url);
    await stopServer(old, { removeData: false });
    reclaimDataDir(dataDir, IMAGE);
    if (old.tagDir) {
      spawnSync('git', ['-C', root, 'worktree', 'remove', '--force', old.tagDir]);
    }
    old = null;
    await sleep(500);
    current = await startCurrent({ dataDir, demo: false });
    await assertIntact(current.url, ids);
    await assertEditable(current.url, ids);
    writeResult(NAME, { name: NAME, result: 'pass', source, ...ids });
    console.log('upgrade check passed');
  } finally {
    if (old) {
      await stopServer(old, { removeData: false });
      if (old.tagDir) spawnSync('git', ['-C', root, 'worktree', 'remove', '--force', old.tagDir]);
    }
    if (current) await stopServer(current, { removeData: false });
    reclaimDataDir(dataDir, IMAGE);
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch(e => {
  console.error(e instanceof Error ? e.stack || e.message : e);
  writeResult(NAME, { name: NAME, result: 'fail', error: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
