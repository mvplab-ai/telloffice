#!/usr/bin/env node
// Concurrent-edit and data-loss check for docs, sheets and slides.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import {
  VIEW, api, armSaveWatch, createFile, docText, evidenceDir, fail, openFile, sleep,
  startCurrent, stopServer, uniqueId, waitForText, waitSaved, waitSavedAfterEdit, writeResult,
} from './lib.mjs';

const NAME = 'concurrent';
const PERSON = 'Person typed this during the run.';

async function withTwoPages(fn) {
  const browser = await chromium.launch({ headless: true });
  const a = await browser.newContext({ viewport: VIEW });
  const b = await browser.newContext({ viewport: VIEW });
  const pageA = await a.newPage();
  const pageB = await b.newPage();
  try {
    return await fn(pageA, pageB);
  } finally {
    await a.close();
    await b.close();
    await browser.close();
  }
}

async function putCell(page, cell, value) {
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

async function editSlideText(page, current, next) {
  await page.locator('.sl-stage').getByText(current, { exact: true }).dblclick();
  const box = page.getByLabel('Text of this part');
  await box.waitFor();
  await box.click();
  await page.keyboard.press('Control+A');
  await armSaveWatch(page);
  await page.keyboard.type(next);
  await page.keyboard.press('Escape');
  await waitSavedAfterEdit(page);
}

async function runIsRunning(url, tabId) {
  const runs = await api(url, `/tabs/${tabId}/runs`);
  return Array.isArray(runs.body) && runs.body.some(r => r.status === 'running');
}

async function waitForRunning(url, tabId, timeout = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await runIsRunning(url, tabId)) return;
    await sleep(40);
  }
  fail(NAME, 'The demo run never reached status running');
}

async function typeDuringRun(page, url, tabId) {
  let typed = '';
  let overlapSamples = 0;
  let typing = true;
  const poll = (async () => {
    while (typing) {
      if (typed.length > 0 && await runIsRunning(url, tabId)) overlapSamples += 1;
      await sleep(30);
    }
  })();
  await page.getByLabel('Document').click();
  await armSaveWatch(page);
  for (const ch of PERSON) {
    await page.keyboard.type(ch);
    typed += ch;
    await sleep(25);
  }
  typing = false;
  await poll;
  if (overlapSamples < 1) fail(NAME, `Person typing did not overlap the agent run. Typed ${typed.length} characters.`);
  return overlapSamples;
}

async function checkDoc(server) {
  const file = await createFile(server.url, 'doc', 'Concurrent doc');
  const tab = file.tabs[0].id;
  let overlapSamples = 0;
  await withTwoPages(async (pageA, pageB) => {
    await openFile(pageA, server.url, file.id);
    await openFile(pageB, server.url, file.id);
    await pageA.getByLabel('Instruction for the agent').fill('Write a short demo draft');
    await pageA.getByRole('button', { name: 'Send' }).click();
    await waitForRunning(server.url, tab);
    overlapSamples = await typeDuringRun(pageA, server.url, tab);
    await waitSavedAfterEdit(pageA);
    await pageA.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
    await pageB.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
    await waitForText(pageA, PERSON);
    await waitForText(pageB, PERSON);
    const textA = await docText(pageA);
    const textB = await docText(pageB);
    if (textA !== textB) fail(NAME, `Doc contexts diverged.\nA: ${textA}\nB: ${textB}`);
    if (!textA.includes(PERSON)) fail(NAME, `Person typing missing after the run: ${textA}`);
    if (!textA.includes('Demo draft')) fail(NAME, `Demo draft missing after the run: ${textA}`);

    const activity = pageA.getByRole('complementary', { name: 'Activity' });
    if (!(await activity.isVisible())) await pageA.getByRole('button', { name: 'Activity' }).click();
    await activity.getByRole('button', { name: 'Undo', exact: true }).click();
    await activity.getByText('Undone').waitFor();
    await pageA.getByRole('heading', { name: 'Demo draft' }).waitFor({ state: 'detached' });
    await pageB.getByRole('heading', { name: 'Demo draft' }).waitFor({ state: 'detached', timeout: 15000 });
    const afterA = await docText(pageA);
    const afterB = await docText(pageB);
    if (!afterA.includes(PERSON) || !afterB.includes(PERSON)) fail(NAME, `Undo removed the person's typing: ${afterA} | ${afterB}`);
    if (afterA.includes('Demo draft') || afterB.includes('Demo draft')) fail(NAME, `Undo left the run text: ${afterA} | ${afterB}`);
    if (afterA !== afterB) fail(NAME, `Doc contexts diverged after undo.\nA: ${afterA}\nB: ${afterB}`);
  });

  const stored = await api(server.url, `/tabs/${tab}/parts`);
  const storedText = (stored.body.parts ?? []).map(p => p.text ?? '').join('\n');
  if (!storedText.includes(PERSON)) fail(NAME, `Stored doc lost the person's typing: ${storedText}`);
  if (storedText.includes('Demo draft')) fail(NAME, `Stored doc still has the undone run: ${storedText}`);
  return { fileId: file.id, tabId: tab, text: storedText, overlapSamples };
}

async function checkSheet(server) {
  const file = await createFile(server.url, 'sheet', 'Concurrent sheet');
  await withTwoPages(async (pageA, pageB) => {
    await openFile(pageA, server.url, file.id);
    await openFile(pageB, server.url, file.id);
    await putCell(pageA, 'A1', 'Left edit');
    await putCell(pageB, 'B1', 'Right edit');
    await pageA.getByRole('grid', { name: 'Sheet cells' }).getByText('Left edit', { exact: true }).waitFor();
    await pageA.getByRole('grid', { name: 'Sheet cells' }).getByText('Right edit', { exact: true }).waitFor({ timeout: 15000 });
    await pageB.getByRole('grid', { name: 'Sheet cells' }).getByText('Left edit', { exact: true }).waitFor({ timeout: 15000 });
    await pageB.getByRole('grid', { name: 'Sheet cells' }).getByText('Right edit', { exact: true }).waitFor();
    await pageA.reload({ waitUntil: 'networkidle' });
    await pageB.reload({ waitUntil: 'networkidle' });
    await waitSaved(pageA);
    await waitSaved(pageB);
    await pageA.getByRole('grid', { name: 'Sheet cells' }).getByText('Left edit', { exact: true }).waitFor();
    await pageA.getByRole('grid', { name: 'Sheet cells' }).getByText('Right edit', { exact: true }).waitFor();
    await pageB.getByRole('grid', { name: 'Sheet cells' }).getByText('Left edit', { exact: true }).waitFor();
    await pageB.getByRole('grid', { name: 'Sheet cells' }).getByText('Right edit', { exact: true }).waitFor();
  });
}

async function checkSlides(server) {
  const file = await createFile(server.url, 'slides', 'Concurrent slides');
  await withTwoPages(async (pageA, pageB) => {
    await openFile(pageA, server.url, file.id);
    await openFile(pageB, server.url, file.id);
    await pageA.getByRole('button', { name: 'Add a title slide' }).click();
    await pageA.getByRole('option', { name: 'Slide 1: Title' }).waitFor();
    await pageB.getByRole('option', { name: 'Slide 1: Title' }).waitFor({ timeout: 15000 });
    await editSlideText(pageA, 'Title', 'Alpha title');
    await pageB.getByRole('option', { name: 'Slide 1: Alpha title' }).waitFor({ timeout: 15000 });
    await editSlideText(pageB, 'Subtitle', 'Beta subtitle');
    await pageA.locator('.sl-stage').getByText('Alpha title', { exact: true }).waitFor({ timeout: 15000 });
    await pageA.locator('.sl-stage').getByText('Beta subtitle', { exact: true }).waitFor({ timeout: 15000 });
    await pageB.locator('.sl-stage').getByText('Alpha title', { exact: true }).waitFor();
    await pageB.locator('.sl-stage').getByText('Beta subtitle', { exact: true }).waitFor();
    await pageA.reload({ waitUntil: 'networkidle' });
    await pageB.reload({ waitUntil: 'networkidle' });
    await pageA.getByRole('option', { name: 'Slide 1: Alpha title' }).waitFor();
    await pageB.getByRole('option', { name: 'Slide 1: Alpha title' }).waitFor();
    await pageA.locator('.sl-stage').getByText('Beta subtitle', { exact: true }).waitFor();
    await pageB.locator('.sl-stage').getByText('Beta subtitle', { exact: true }).waitFor();
  });
}

async function checkRestart(dataDir, fileId) {
  const restarted = await startCurrent({ dataDir, demo: true });
  try {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: VIEW });
    const page = await context.newPage();
    try {
      await openFile(page, restarted.url, fileId);
      const text = await docText(page);
      if (!text.includes(PERSON)) fail(NAME, `After restart the person's typing is gone: ${text}`);
      if (text.includes('Demo draft')) fail(NAME, `After restart the undone run is back: ${text}`);
      await page.getByLabel('Document').click();
      await armSaveWatch(page);
      await page.keyboard.type(' Still editable.');
      await waitSavedAfterEdit(page);
      await waitForText(page, 'Still editable.');
    } finally {
      await context.close();
      await browser.close();
    }
  } finally {
    await stopServer(restarted, { removeData: false });
  }
}

async function main() {
  mkdirSync(evidenceDir, { recursive: true });
  const dataDir = join(tmpdir(), `telloffice-concurrent-${uniqueId()}`);
  mkdirSync(dataDir, { recursive: true });
  let server = await startCurrent({ dataDir, demo: true });
  try {
    const doc = await checkDoc(server);
    await checkSheet(server);
    await checkSlides(server);
    await stopServer(server, { removeData: false });
    server = null;
    await sleep(400);
    await checkRestart(dataDir, doc.fileId);
    writeResult(NAME, { name: NAME, result: 'pass', person: PERSON, fileId: doc.fileId, overlapSamples: doc.overlapSamples });
    console.log('concurrent check passed');
  } finally {
    if (server) await stopServer(server, { removeData: true });
    else {
      const { rmSync } = await import('node:fs');
      rmSync(dataDir, { recursive: true, force: true });
    }
  }
}

main().catch(e => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
