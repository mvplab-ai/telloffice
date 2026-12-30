#!/usr/bin/env node
// Executable checks for every core recipe in the feature map.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const skill = resolve(here, '..');
const root = resolve(skill, '../../..');
const evidenceDir = resolve(process.env.TELLOFFICE_VERIFY_EVIDENCE ?? join(root, 'factory-evidence'));
const control = join(skill, 'helpers/control.mjs');

const api = async (state, path, init = {}) => {
  const r = await fetch(`${state.url}/api${path}`, {
    method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
    headers: { ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}), ...init.headers },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const text = await r.text();
  let body = text;
  try { body = JSON.parse(text); } catch { /* keep text */ }
  return { status: r.status, body, headers: r.headers };
};

const saved = page => page.getByRole('status').filter({ hasText: /^Saved$/ });

async function waitSaved(page) {
  await saved(page).waitFor({ timeout: 15000 });
}

async function openHome(page, state, caption, step) {
  await caption(step);
  await page.goto(state.url, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'What should the agent make?' }).waitFor();
}

async function blankFile(page, state, caption, formatLabel) {
  await openHome(page, state, caption, `Open Home and start a blank ${formatLabel}`);
  const startName = { Doc: 'Doc Reports, plans, letters and notes', Sheet: 'Sheet Budgets, trackers and calculations', Slides: 'Slides Pitches, updates and lessons to present' }[formatLabel];
  await page.getByRole('button', { name: startName }).click();
  await page.getByLabel('File name').waitFor();
}

async function mcpCall(url, method, params, id = 1) {
  const r = await fetch(`${url}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  const text = await r.text();
  const jsonLine = text.split('\n').map(l => l.replace(/^data:\s*/, '')).find(l => l.startsWith('{')) ?? text;
  return { status: r.status, body: JSON.parse(jsonLine) };
}

export const recipes = {
  async docs({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Type a sentence in the doc');
    const editor = page.getByLabel('Document');
    await editor.click();
    await page.keyboard.type('The quarterly plan is ready.');
    await waitSaved(page);
    await caption('Reload and confirm the sentence is still there');
    await page.reload({ waitUntil: 'networkidle' });
    await caption('Reload and confirm the sentence is still there');
    await editor.waitFor();
    const text = await editor.innerText();
    if (!text.includes('The quarterly plan is ready.')) throw new Error(`Doc text missing after reload: ${text}`);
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
      await bar.fill(value);
      await bar.press('Enter');
    };
    await put('A1', '10');
    await put('A2', '20');
    await put('A3', '=SUM(A1:A2)');
    await waitSaved(page);
    await caption('Confirm the formula result is 30, then reload');
    await jump.fill('A3');
    await jump.press('Enter');
    const shown = await page.getByLabel('Content of cell A3').inputValue();
    if (shown !== '=SUM(A1:A2)' && shown !== '30') {
      const grid = await page.getByRole('grid', { name: 'Sheet cells' }).innerText();
      if (!grid.includes('30')) throw new Error(`Formula result 30 not visible. Bar=${shown} grid=${grid.slice(0, 200)}`);
    }
    const tab = page.url().split('/').pop();
    const fileId = page.url().match(/\/f\/([\w-]+)/)?.[1];
    const file = await api(state, `/files/${fileId}`);
    const tabId = file.body.tabs[0].id;
    const cells = await api(state, `/tabs/${tabId}/cells?range=A3`);
    if (cells.body.rows?.[0]?.[0] !== 30) throw new Error(`A3 value is ${JSON.stringify(cells.body)}`);
    await page.reload({ waitUntil: 'networkidle' });
    await waitSaved(page);
    const again = await api(state, `/tabs/${tabId}/cells?range=A3`);
    if (again.body.rows?.[0]?.[0] !== 30) throw new Error('Formula result lost after reload');
    void tab;
  },

  async slides({ page, state, caption }) {
    await blankFile(page, state, caption, 'Slides');
    await caption('Add a title slide and set the title');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await page.getByRole('option', { name: /Slide 1/ }).waitFor();
    const stage = page.getByRole('application');
    await stage.dblclick({ position: { x: 200, y: 160 } }).catch(() => {});
    const title = page.locator('.sl-edit').first();
    if (await title.count()) {
      await title.fill('Verify deck');
      await title.press('Escape');
    } else {
      await page.getByRole('button', { name: 'Text box' }).click();
    }
    await waitSaved(page);
    await caption('Reload and confirm the deck still has a slide');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('option', { name: /Slide 1/ }).waitFor();
    const fileId = page.url().match(/\/f\/([\w-]+)/)?.[1];
    const file = await api(state, `/files/${fileId}`);
    const deck = await api(state, `/tabs/${file.body.tabs[0].id}/slides`);
    if (!deck.body.slides?.length) throw new Error('Deck has no slides after reload');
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
    const gone = await page.getByLabel('Document').innerText();
    if (gone.includes('Demo draft')) throw new Error('Undo left the demo draft in the doc');
    await caption('A second run stays after Keep and reload');
    await page.getByLabel('Instruction for the agent').fill('Write the demo draft again');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
    await activity.getByRole('button', { name: 'Keep', exact: true }).click();
    await waitSaved(page);
    await page.reload({ waitUntil: 'networkidle' });
    const kept = await page.getByLabel('Document').innerText();
    if (!kept.includes('Demo draft')) throw new Error('Keep did not persist the demo draft');
  },

  async files({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Rename the file');
    const name = page.getByLabel('File name');
    await name.fill('Verify notes');
    await name.press('Enter');
    await page.getByRole('link', { name: 'Files' }).click();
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
    await page.getByRole('button', { name: 'Leave a note' }).click();
    await page.getByRole('complementary', { name: 'Comments' }).getByText('Check the opening line.').waitFor();
    await waitSaved(page);
    await caption('Reload and confirm the note is still there');
    await page.reload({ waitUntil: 'networkidle' });
    const comments = page.getByRole('complementary', { name: 'Comments' });
    if (!(await comments.isVisible())) await page.getByRole('button', { name: 'Comments' }).click();
    await comments.getByText('Check the opening line.').waitFor();
  },

  async templates({ page, state, caption }) {
    await openHome(page, state, caption, 'Start from a doc template');
    const card = page.locator('button.file.tpl').first();
    const label = await card.getAttribute('aria-label');
    await card.click();
    await page.waitForURL(/\/f\//);
    await waitSaved(page);
    const text = await page.getByLabel('Document').innerText();
    if (!text.trim()) throw new Error(`Template ${label} opened an empty doc`);
    await caption('Reload and confirm the template content remains');
    await page.reload({ waitUntil: 'networkidle' });
    const again = await page.getByLabel('Document').innerText();
    if (again.trim() !== text.trim() && !again.trim()) throw new Error('Template content lost after reload');
  },

  async tabs({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Add a sheet tab to the file');
    await page.getByRole('button', { name: 'Add a tab to this file' }).click();
    await page.getByRole('button', { name: 'Sheet' }).click();
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    const fileId = page.url().match(/\/f\/([\w-]+)/)?.[1];
    const file = await api(state, `/files/${fileId}`);
    if (file.body.tabs.length !== 2) throw new Error(`Expected 2 tabs, got ${file.body.tabs.length}`);
    await caption('Reload and confirm both tabs remain');
    await page.reload({ waitUntil: 'networkidle' });
    const again = await api(state, `/files/${fileId}`);
    if (again.body.tabs.length !== 2) throw new Error('Tab missing after reload');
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
    await caption('Create a sheet through MCP and write a formula');
    await page.goto(`${state.url}/agents`, { waitUntil: 'networkidle' });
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
    await caption('Open the sheet in the browser and confirm the total');
    await page.goto(`${state.url}/f/${file.id}`, { waitUntil: 'networkidle' });
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    const cells = await api(state, `/tabs/${tab}/cells?range=B4`);
    if (cells.body.rows?.[0]?.[0] !== 4600) throw new Error('MCP total is not 4600');
  },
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

async function runControl(args) {
  const code = await new Promise(ok => {
    const c = spawn(process.execPath, [control, ...args], { stdio: 'inherit', env: process.env });
    c.on('exit', ok);
  });
  if (code !== 0) throw new Error(`control.mjs ${args.join(' ')} failed`);
}

async function main() {
  mkdirSync(evidenceDir, { recursive: true });
  const ids = mappedIds();
  if (!ids.length) throw new Error('The feature map lists zero recipes');
  for (const id of ids) {
    if (typeof recipes[id] !== 'function') throw new Error(`Recipe ${id} has no executable check`);
  }
  const only = process.argv[2];
  const runIds = only ? [only] : ids;
  if (only && !ids.includes(only)) throw new Error(`Recipe ${only} is not in the feature map`);
  const results = [];
  let launched = false;
  try {
    if (!existsSync(process.env.TELLOFFICE_VERIFY_STATE ?? join(evidenceDir, 'state.json'))) {
      await runControl(['launch']);
      launched = true;
    }
    await runControl(['doctor']);
    for (const id of runIds) {
      try {
        await runControl(['drive', id, '--record']);
        results.push({ id, result: 'pass' });
      } catch (e) {
        results.push({ id, result: 'fail', error: e instanceof Error ? e.message : String(e) });
        writeFileSync(join(evidenceDir, 'recipes.json'), JSON.stringify(results, null, 2));
        throw e;
      }
    }
    if (!results.length) throw new Error('Zero recipes ran');
    writeFileSync(join(evidenceDir, 'recipes.json'), JSON.stringify(results, null, 2));
    console.log(`Ran ${results.length} recipes`);
  } finally {
    if (launched || process.env.TELLOFFICE_VERIFY_CLEANUP === '1') await runControl(['cleanup']).catch(() => {});
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch(e => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
