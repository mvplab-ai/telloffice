#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  api, armSaveWatch, assertGridValue, blankFile, evidenceDir, mcpCall, openHome,
  skill, statusOf, stubPrint, waitSavedAfterEdit,
} from './lib.mjs';
import { moreRecipes } from './more.mjs';

const control = join(skill, 'helpers/control.mjs');

export const recipes = {
  async docs({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Type a sentence in the doc');
    const editor = page.getByLabel('Document');
    await editor.click();
    await armSaveWatch(page);
    await page.keyboard.type('The quarterly plan is ready.');
    await waitSavedAfterEdit(page);
    await editor.getByText('The quarterly plan is ready.').waitFor();
    await caption('Zoom in and confirm the page scale changes');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Zoom in', exact: true }).click();
    const zoom = await page.locator('#tzoom').inputValue();
    if (zoom !== '125') throw new Error(`Zoom after Zoom in was ${zoom}`);
    const scale = await page.locator('article.doc').evaluate(el => el.style.zoom);
    if (scale !== '1.25') throw new Error(`Doc zoom style was ${scale}`);
    await caption('Print the doc and confirm the print layout shows the sentence');
    await stubPrint(page);
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Print or save as PDF/ }).click();
    await page.waitForFunction(() => window.__verifyPrinted === true);
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => {
      const doc = document.querySelector('[aria-label="Document"]');
      const tools = document.querySelector('.toolrow');
      return {
        text: doc?.textContent ?? '',
        tools: tools ? getComputedStyle(tools).display : 'missing',
      };
    });
    if (!printed.text.includes('The quarterly plan is ready.')) throw new Error(`Print layout missed the sentence: ${printed.text}`);
    if (printed.tools !== 'none') throw new Error(`Print layout still showed the toolbar: ${printed.tools}`);
    await page.emulateMedia({ media: 'screen' });
    await caption('Reload and confirm the sentence is still there');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.waitFor();
    await editor.getByText('The quarterly plan is ready.').waitFor();
  },

  async sheets({ page, state, caption }) {
    await blankFile(page, state, caption, 'Sheet');
    await caption('Enter 10, 20 and a SUM formula');
    const jump = page.getByLabel('Cell or range. Type one and press Enter to go there');
    const put = async (cell, value) => {
      await jump.fill(cell);
      await jump.press('Enter');
      const bar = page.getByLabel(`Content of cell ${cell}`);
      await bar.click();
      await armSaveWatch(page);
      await bar.fill(value);
      await bar.press('Enter');
      await waitSavedAfterEdit(page);
    };
    await put('A1', '10');
    await put('A2', '20');
    await put('A3', '=SUM(A1:A2)');
    await caption('Confirm the grid shows 30, then reload');
    await assertGridValue(page, '30');
    await page.reload({ waitUntil: 'networkidle' });
    await statusOf(page).filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
    await caption('Confirm the grid still shows 30 after reload');
    await assertGridValue(page, '30');
  },

  async slides({ page, state, caption }) {
    await blankFile(page, state, caption, 'Slides');
    await caption('Add a title slide and type Verify deck');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await page.getByRole('option', { name: 'Slide 1: Title' }).waitFor();
    await armSaveWatch(page);
    await page.locator('.sl-stage').getByText('Title', { exact: true }).dblclick();
    const box = page.getByLabel('Text of this part');
    await box.waitFor();
    await box.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Verify deck');
    await page.keyboard.press('Escape');
    await page.getByRole('option', { name: 'Slide 1: Verify deck' }).waitFor();
    await page.locator('.sl-stage').getByText('Verify deck', { exact: true }).waitFor();
    await waitSavedAfterEdit(page);
    await caption('Reload and confirm Verify deck is still on the slide');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('option', { name: 'Slide 1: Verify deck' }).waitFor();
    await page.locator('.sl-stage').getByText('Verify deck', { exact: true }).waitFor();
  },

  async 'agent-runs'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Ask the demo model to write');
    await page.getByLabel('Instruction for the agent').fill('Write a short demo draft');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
    await caption('Undo removes the demo draft');
    const activity = page.getByRole('complementary', { name: 'Activity' });
    if (!(await activity.isVisible())) await page.getByRole('button', { name: 'Activity' }).click();
    await activity.getByRole('button', { name: 'Undo', exact: true }).click();
    await activity.getByText('Undone').waitFor();
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ state: 'detached' });
    await caption('A second run stays after Keep and reload');
    await page.getByLabel('Instruction for the agent').fill('Write the demo draft again');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
    await armSaveWatch(page);
    await activity.getByRole('button', { name: 'Keep', exact: true }).click();
    await activity.getByRole('button', { name: 'Keep', exact: true }).waitFor({ state: 'detached' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor();
  },

  async files({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Rename the file');
    const name = page.getByLabel('File name');
    await name.fill('Verify notes');
    await name.press('Enter');
    await page.locator('#fname').waitFor();
    const renamed = await page.locator('#fname').inputValue();
    if (renamed !== 'Verify notes') throw new Error(`Rename left the file name ${renamed}`);
    await caption('Make a second doc from the File menu');
    const firstUrl = page.url();
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New doc', exact: true }).click();
    await page.waitForURL(url => url.href !== firstUrl);
    await page.locator('#fname').waitFor();
    await page.waitForFunction(() => document.querySelector('#fname')?.value === 'Untitled doc');
    const fresh = await page.locator('#fname').inputValue();
    if (fresh !== 'Untitled doc') throw new Error(`New doc name was ${fresh}`);
    await page.getByRole('link', { name: 'Files' }).click();
    await page.getByRole('link', { name: 'Open Untitled doc' }).waitFor();
    await page.getByRole('link', { name: 'Open Verify notes' }).waitFor();
    await caption('Delete the file from Home');
    await page.getByRole('button', { name: 'Delete Verify notes' }).click();
    await page.getByRole('button', { name: 'Delete Verify notes for good' }).click();
    await page.getByRole('link', { name: 'Open Verify notes' }).waitFor({ state: 'detached' });
  },

  async models({ page, state, caption }) {
    await caption('Open Models and confirm the demo model is connected');
    await page.goto(`${state.url}/models`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Models', exact: true }).waitFor();
    await page.getByRole('main').getByText('scripted', { exact: true }).waitFor();
    await page.getByRole('main').getByText('a fixed script').waitFor();
    const providers = await api(state, '/providers');
    if (!providers.body.some(p => p.kind === 'mock' && p.model === 'scripted')) {
      throw new Error('Demo provider missing from /api/providers');
    }
  },

  async comments({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Leave a note on the doc');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    await page.getByRole('textbox', { name: 'Comment', exact: true }).fill('Check the opening line.');
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Leave a note' }).click();
    await page.getByRole('complementary', { name: 'Comments' }).getByText('Check the opening line.', { exact: true }).waitFor();
    await waitSavedAfterEdit(page);
    await caption('Reload and confirm the note is still there');
    await page.reload({ waitUntil: 'networkidle' });
    const comments = page.getByRole('complementary', { name: 'Comments' });
    if (!(await comments.isVisible())) await page.getByRole('button', { name: 'Comments' }).click();
    await comments.getByText('Check the opening line.', { exact: true }).waitFor();
  },

  async templates({ page, state, caption }) {
    await openHome(page, state, caption, 'Start from the Project proposal template');
    await page.getByRole('button', { name: 'Start from the Project proposal template' }).click();
    await page.getByLabel('File name').waitFor();
    const editor = page.getByLabel('Document');
    await editor.getByRole('heading', { name: 'A faster ordering system for wholesale customers' }).waitFor();
    await editor.getByRole('heading', { name: 'The problem' }).waitFor();
    await caption('Reload and confirm the same proposal headings remain');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.getByRole('heading', { name: 'A faster ordering system for wholesale customers' }).waitFor();
    await editor.getByRole('heading', { name: 'The problem' }).waitFor();
  },

  async tabs({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Add a sheet tab to the file');
    await page.getByRole('button', { name: 'Add a tab to this file' }).click();
    await page.getByRole('button', { name: 'Sheet' }).click();
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    const tabs = page.getByRole('navigation', { name: 'Tabs in this file' });
    await tabs.getByText('Sheet').waitFor();
    await caption('Reload and confirm both tabs remain');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await tabs.getByText('Doc').waitFor();
    await tabs.getByText('Sheet').waitFor();
  },

  async 'sharing-access'({ page, state, caption }) {
    await caption('Make a read-only key on the Agents screen');
    await page.goto(`${state.url}/agents`, { waitUntil: 'networkidle' });
    await page.getByLabel('Name').fill('Verify reader');
    await page.getByRole('button', { name: 'Read files only' }).click();
    await page.getByRole('button', { name: 'Make key' }).click();
    const keyText = await page.getByLabel('The new key').innerText();
    if (!keyText.startsWith('tello_')) throw new Error(`Key was not shown: ${keyText}`);
    await caption('The read-only key can list files and cannot create one');
    const listed = await api(state, '/files', { headers: { authorization: `Bearer ${keyText}` } });
    if (listed.status !== 200) throw new Error(`Read key list failed: ${listed.status}`);
    const denied = await api(state, '/files', { method: 'POST', json: { name: 'Nope' }, headers: { authorization: `Bearer ${keyText}` } });
    if (denied.status !== 403) throw new Error(`Read key was allowed to create a file: ${denied.status}`);
    await caption('A request from another site is refused');
    const cross = await fetch(`${state.url}/api/files`, { headers: { origin: 'https://evil.example' } });
    if (cross.status !== 403) throw new Error(`Cross-site request status ${cross.status}`);
  },

  async api({ state, caption, page }) {
    await caption('Create a doc through the HTTP API and write Markdown');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    const made = await api(state, '/files', { json: { name: 'API report', format: 'doc' } });
    if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id;
    const wrote = await api(state, `/tabs/${tab}/parts`, { json: { markdown: '# Weekly report\n\nSales went up.' } });
    if (wrote.status !== 200) throw new Error(`Write parts status ${wrote.status} ${JSON.stringify(wrote.body)}`);
    const parts = await api(state, `/tabs/${tab}/parts`);
    const texts = (parts.body.parts ?? []).map(p => p.text).join('\n');
    if (!texts.includes('Weekly report') || !texts.includes('Sales went up.')) {
      throw new Error(`API content mismatch: ${texts}`);
    }
    await caption('Open the file in the browser and confirm the API content');
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Weekly report' }).waitFor();
    await page.getByLabel('Document').getByText('Sales went up.').waitFor();
  },

  async mcp({ state, caption, page }) {
    await caption('Open Agents and confirm the MCP address');
    await page.goto(`${state.url}/agents`, { waitUntil: 'networkidle' });
    await page.getByLabel('The MCP address of this server').waitFor();
    const address = await page.getByLabel('The MCP address of this server').innerText();
    if (!address.endsWith('/mcp')) throw new Error(`MCP address was ${address}`);
    await caption('Create a sheet through MCP and write a formula');
    await mcpCall(state.url, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'verify-telloffice', version: '1.0.0' },
    });
    const created = await mcpCall(state.url, 'tools/call', { name: 'create_file', arguments: { name: 'MCP budget', format: 'sheet' } }, 2);
    const payload = created.body.result?.content?.[0]?.text;
    const file = JSON.parse(payload);
    const tab = file.tabs[0].id;
    await mcpCall(state.url, 'tools/call', {
      name: 'write_cells',
      arguments: { tab_id: tab, start: 'A1', rows: [['Item', 'Cost'], ['Design', 1200], ['Build', 3400], ['Total', '=SUM(B2:B3)']] },
    }, 3);
    const read = await mcpCall(state.url, 'tools/call', { name: 'read_cells', arguments: { tab_id: tab } }, 4);
    const data = JSON.parse(read.body.result.content[0].text);
    if (JSON.stringify(data.rows) !== JSON.stringify([['Item', 'Cost'], ['Design', 1200], ['Build', 3400], ['Total', 4600]])) {
      throw new Error(`MCP read_cells mismatch: ${JSON.stringify(data.rows)}`);
    }
    await caption('Open the sheet in the browser and confirm the grid shows 4600');
    await page.goto(`${state.url}/f/${file.id}`, { waitUntil: 'networkidle' });
    await assertGridValue(page, '4600');
  },

  ...moreRecipes,
};

function mappedIds() {
  const dir = join(skill, 'features');
  const ids = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.md') || name === 'README.md') continue;
    const text = readFileSync(join(dir, name), 'utf8');
    const m = /^Recipe:\s*(\S+)/m.exec(text);
    if (!m) throw new Error(`${name} has no Recipe: id`);
    ids.push(m[1]);
  }
  return ids;
}

function shardIds(ids) {
  const spec = process.env.FACTORY_RECIPE_SHARD ?? '';
  if (!spec) return ids;
  const m = /^(\d+)\/(\d+)$/.exec(spec);
  if (!m) throw new Error(`FACTORY_RECIPE_SHARD must look like 1/4, got ${spec}`);
  const shard = Number(m[1]);
  const total = Number(m[2]);
  if (shard < 1 || shard > total) throw new Error(`Shard ${spec} is out of range`);
  return ids.filter((_, i) => i % total === shard - 1);
}

function wantsRecord() {
  if (process.env.TELLOFFICE_VERIFY_RECORD === '1') return true;
  if (process.env.TELLOFFICE_VERIFY_RECORD === '0') return false;
  return !process.env.CI;
}

async function runControl(args) {
  const code = await new Promise(ok => {
    const c = spawn(process.execPath, [control, ...args], { stdio: 'inherit', env: process.env });
    c.on('exit', ok);
  });
  if (code !== 0) throw new Error(`control.mjs ${args.join(' ')} failed`);
}

async function drive(id, record) {
  await runControl(record ? ['drive', id, '--record'] : ['drive', id]);
}

async function main() {
  mkdirSync(evidenceDir, { recursive: true });
  const ids = mappedIds();
  if (!ids.length) throw new Error('The feature map lists zero recipes');
  for (const id of ids) {
    if (typeof recipes[id] !== 'function') throw new Error(`Recipe ${id} has no executable check`);
  }
  const only = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : '';
  const runIds = only ? [only] : shardIds(ids);
  if (only && !ids.includes(only)) throw new Error(`Recipe ${only} is not in the feature map`);
  if (!runIds.length) throw new Error('This shard lists zero recipes');
  const results = [];
  let launched = false;
  const record = wantsRecord() || process.argv.includes('--record');
  try {
    if (!existsSync(process.env.TELLOFFICE_VERIFY_STATE ?? join(evidenceDir, 'state.json'))) {
      await runControl(['launch']);
      launched = true;
    }
    await runControl(['doctor']);
    for (const id of runIds) {
      try {
        await drive(id, record);
        results.push({ id, result: 'pass' });
      } catch (e) {
        if (!record) {
          try { await drive(id, true); } catch { /* keep the first failure */ }
        }
        results.push({ id, result: 'fail', error: e instanceof Error ? e.message : String(e) });
        writeFileSync(join(evidenceDir, 'recipes.json'), JSON.stringify(results, null, 2));
        throw e;
      }
    }
    if (!results.length) throw new Error('Zero recipes ran');
    writeFileSync(join(evidenceDir, 'recipes.json'), JSON.stringify(results, null, 2));
    console.log(`Ran ${results.length} recipes`);
  } finally {
    if (launched || process.env.TELLOFFICE_VERIFY_CLEANUP === '1') await runControl(['cleanup']);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch(e => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
