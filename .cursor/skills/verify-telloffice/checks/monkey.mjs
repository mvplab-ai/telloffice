#!/usr/bin/env node
// Seeded Playwright monkey on docs, sheets and slides.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import {
  VIEW, armSaveWatch, createFile, evidenceDir, fail, mulberry32, openFile, readSeed,
  startCurrent, stopServer, waitSaved, waitSavedAfterEdit, waitSettledAfterUndo, writeResult,
} from './lib.mjs';

const NAME = 'monkey';
const DEFAULT_SEED = 20261230;
const STEPS = 36;

function attachGuards(page, bag) {
  page.on('pageerror', err => bag.errors.push(String(err)));
  page.on('crash', () => bag.crashes.push('page crashed'));
}

async function snapshot(page, format) {
  if (format === 'doc') return page.getByLabel('Document').innerText();
  if (format === 'sheet') return page.getByRole('grid', { name: 'Sheet cells' }).innerText();
  return page.locator('.sl-stage').innerText();
}

async function ensureFormatReady(page, format) {
  if (format === 'doc') await page.getByLabel('Document').waitFor();
  if (format === 'sheet') await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
  if (format === 'slides') {
    const add = page.getByRole('button', { name: 'Add a title slide' });
    if (await add.count() && await add.isVisible()) {
      await add.click();
      await page.getByRole('option', { name: /Slide 1:/ }).waitFor();
    }
    await page.locator('.sl-stage').waitFor();
  }
}

async function typeSomething(page, format, token) {
  if (format === 'doc') {
    await page.getByLabel('Document').click();
    await armSaveWatch(page);
    await page.keyboard.type(` ${token}`);
    await waitSavedAfterEdit(page);
    return;
  }
  if (format === 'sheet') {
    const jump = page.getByLabel('Cell or range. Type one and press Enter to go there');
    await jump.fill('C1');
    await jump.press('Enter');
    const bar = page.getByLabel('Content of cell C1');
    await bar.click();
    await armSaveWatch(page);
    await bar.fill(token);
    await bar.press('Enter');
    await waitSavedAfterEdit(page);
    return;
  }
  await page.locator('.sl-stage').getByText(/./).first().dblclick();
  const box = page.getByLabel('Text of this part');
  await box.waitFor({ timeout: 5000 });
  await box.click();
  await page.keyboard.press('Control+A');
  await armSaveWatch(page);
  await page.keyboard.type(token);
  await page.keyboard.press('Escape');
  await page.locator('.sl-stage').getByText(token, { exact: true }).waitFor();
  await waitSavedAfterEdit(page);
}

async function main() {
  mkdirSync(evidenceDir, { recursive: true });
  const seed = readSeed('MONKEY_SEED', DEFAULT_SEED);
  const rand = mulberry32(seed);
  const pick = list => list[Math.floor(rand() * list.length)];
  console.log(`monkey seed ${seed}`);
  const bag = { errors: [], crashes: [] };
  let server;
  const browser = await chromium.launch({ headless: true });
  try {
    server = await startCurrent({ demo: true });
    const files = {
      doc: await createFile(server.url, 'doc', 'Monkey doc'),
      sheet: await createFile(server.url, 'sheet', 'Monkey sheet'),
      slides: await createFile(server.url, 'slides', 'Monkey slides'),
    };
    const ctxA = await browser.newContext({ viewport: VIEW });
    const ctxB = await browser.newContext({ viewport: VIEW });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    attachGuards(pageA, bag);
    attachGuards(pageB, bag);
    let format = 'doc';
    await openFile(pageA, server.url, files.doc.id);
    await openFile(pageB, server.url, files.doc.id);
    await ensureFormatReady(pageA, format);
    await ensureFormatReady(pageB, format);

    const actions = ['click', 'type', 'undo', 'tab', 'reload'];
    for (let step = 0; step < STEPS; step++) {
      if (bag.errors.length) fail(NAME, `Page error at step ${step}: ${bag.errors[0]}`, { seed });
      if (bag.crashes.length) fail(NAME, `Crash at step ${step}`, { seed });
      const page = rand() < 0.5 ? pageA : pageB;
      const action = pick(actions);
      if (action === 'tab') {
        format = pick(['doc', 'sheet', 'slides']);
        await openFile(pageA, server.url, files[format].id);
        await openFile(pageB, server.url, files[format].id);
        await ensureFormatReady(pageA, format);
        await ensureFormatReady(pageB, format);
      } else if (action === 'reload') {
        const beforeA = await snapshot(pageA, format);
        const beforeB = await snapshot(pageB, format);
        await pageA.reload({ waitUntil: 'networkidle' });
        await pageB.reload({ waitUntil: 'networkidle' });
        await ensureFormatReady(pageA, format);
        await ensureFormatReady(pageB, format);
        await waitSaved(pageA);
        await waitSaved(pageB);
        const afterA = await snapshot(pageA, format);
        const afterB = await snapshot(pageB, format);
        if (afterA !== beforeA) fail(NAME, `Lost text after reload on context A at step ${step}`, { seed, beforeA, afterA });
        if (afterB !== beforeB) fail(NAME, `Lost text after reload on context B at step ${step}`, { seed, beforeB, afterB });
      } else if (action === 'undo') {
        await page.keyboard.press('Control+Z');
        await waitSettledAfterUndo(page);
      } else if (action === 'click') {
        if (format === 'doc') await page.getByLabel('Document').click();
        else if (format === 'sheet') await page.getByRole('grid', { name: 'Sheet cells' }).click();
        else await page.locator('.sl-stage').click();
      } else if (action === 'type') {
        await typeSomething(page, format, `mk${seed}-${step}`);
      }
      const textA = await snapshot(pageA, format);
      const textB = await snapshot(pageB, format);
      if (textA !== textB) fail(NAME, `Contexts diverged at step ${step}`, { seed, textA, textB });
    }

    const beforeA = await snapshot(pageA, format);
    await pageA.reload({ waitUntil: 'networkidle' });
    await ensureFormatReady(pageA, format);
    const afterA = await snapshot(pageA, format);
    if (afterA !== beforeA) fail(NAME, 'Lost text after the final reload', { seed, beforeA, afterA });
    if (bag.errors.length) fail(NAME, `Page error: ${bag.errors[0]}`, { seed });
    if (bag.crashes.length) fail(NAME, 'Page crashed', { seed });
    await ctxA.close();
    await ctxB.close();
    writeResult(NAME, { name: NAME, result: 'pass', seed, steps: STEPS });
    console.log(`monkey check passed with seed ${seed}`);
  } catch (e) {
    const seed = process.env.MONKEY_SEED || String(DEFAULT_SEED);
    console.error(`monkey failed with seed ${seed}`);
    throw e;
  } finally {
    await browser.close();
    if (server) await stopServer(server, { removeData: true });
  }
}

main().catch(e => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
