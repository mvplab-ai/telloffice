import { mkdtempSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import {
  PNG, api, armSaveWatch, assertGridValue, assertWorkbook, blankFile, downloadNamed, openHome, putCell,
  setBasicAuth, startIsolated, statusOf, stopIsolated, stubPrint, unzipText, waitSaved, waitSavedAfterEdit,
} from './lib.mjs';

async function typeDoc(page, text) {
  const editor = page.getByLabel('Document');
  await editor.click();
  await armSaveWatch(page);
  await page.keyboard.type(text);
  await waitSavedAfterEdit(page);
  return editor;
}

async function clickDocTool(page, name) {
  const button = page.getByRole('button', { name, exact: true });
  if (!(await button.isVisible())) await page.getByRole('button', { name: 'More formatting', exact: true }).click();
  await button.click();
}

async function editSlideText(page, current, next) {
  await page.locator('.sl-stage').getByText(current, { exact: true }).locator('visible=true').dblclick();
  const box = page.getByLabel('Text of this part');
  await box.waitFor();
  await box.click();
  await page.keyboard.press('Control+A');
  await armSaveWatch(page);
  await page.keyboard.type(next);
  await page.keyboard.press('Escape');
  await waitSavedAfterEdit(page);
}

async function openActivity(page) {
  const activity = page.getByRole('complementary', { name: 'Activity' });
  if (!(await activity.isVisible())) await page.getByRole('button', { name: 'Activity' }).click();
  return activity;
}

export const moreRecipes = {
  async 'docs-format'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    const editor = await typeDoc(page, 'Format sample');
    await caption('Make the sentence bold, a heading, and set a second line in Lora');
    await editor.click();
    await page.keyboard.press('Control+A');
    await armSaveWatch(page);
    await page.getByRole('button', { name: /Bold/ }).click();
    await waitSavedAfterEdit(page);
    await editor.locator('strong').getByText('Format sample', { exact: true }).waitFor();
    await caption('Undo the bold mark, then redo it');
    await page.getByRole('button', { name: /Undo your last edit/ }).click();
    await editor.locator('strong').getByText('Format sample', { exact: true }).waitFor({ state: 'detached' });
    await page.getByRole('button', { name: /Redo/ }).click();
    await editor.locator('strong').getByText('Format sample', { exact: true }).waitFor();
    await page.locator('#tstyle').selectOption('2');
    await editor.getByRole('heading', { name: 'Format sample', exact: true }).waitFor();
    await editor.getByRole('heading', { name: 'Format sample', exact: true }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.locator('#tstyle').selectOption('p');
    await editor.click();
    await armSaveWatch(page);
    await page.keyboard.type('Font sample');
    await waitSavedAfterEdit(page);
    await editor.getByText('Font sample', { exact: true }).waitFor();
    await editor.locator('p').filter({ hasText: 'Font sample' }).click({ clickCount: 3 });
    await page.getByRole('button', { name: 'Font' }).click();
    await page.getByLabel('Find a font').fill('Lora');
    await page.getByRole('button', { name: 'Lora', exact: true }).click();
    await waitSaved(page);
    await editor.locator('p').filter({ hasText: 'Font sample' }).click({ clickCount: 3 });
    await armSaveWatch(page);
    await page.getByRole('button', { name: /Italic/ }).click();
    await waitSavedAfterEdit(page);
    await editor.locator('em').getByText('Font sample', { exact: true }).waitFor();
    const fontOf = () => page.evaluate(() => {
      const root = document.querySelector('[aria-label="Document"]');
      const nodes = [...(root?.querySelectorAll('span, p, em') ?? [])].filter(n => n.textContent === 'Font sample');
      const el = nodes.find(n => n.tagName === 'SPAN') ?? nodes[0];
      return el ? getComputedStyle(el).fontFamily : '';
    });
    const font = await fontOf();
    if (!/Lora/i.test(font)) throw new Error(`Paragraph font was ${font}`);
    await waitSaved(page);
    if (!(await editor.innerText()).includes('Font sample')) throw new Error('Font sample lost before the table');
    await editor.locator('p').filter({ hasText: 'Font sample' }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await caption('Insert a 2 by 2 table and a picture');
    await page.getByRole('button', { name: 'Insert a table' }).click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: '2 rows by 2 columns' }).click();
    await waitSavedAfterEdit(page);
    await editor.locator('table').waitFor();
    await editor.locator('table td, table th').first().click();
    await armSaveWatch(page);
    await page.keyboard.type('North');
    await waitSavedAfterEdit(page);
    await editor.locator('table').getByText('North', { exact: true }).waitFor();
    await editor.locator('table td, table th').first().click();
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: 'Insert row below', exact: true }).click();
    await waitSavedAfterEdit(page);
    const rows = await editor.locator('table tr').count();
    if (rows !== 3) throw new Error(`Table rows after insert were ${rows}`);
    if (!(await editor.innerText()).includes('Font sample')) throw new Error('Font sample lost after the table');
    await editor.locator('p').last().click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Insert a picture from this computer' }).click();
    await (await chooser).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG });
    await editor.locator('img').waitFor();
    await caption('Reload and confirm bold, heading, Lora, table and picture remain');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.getByRole('heading', { name: 'Format sample', exact: true }).waitFor();
    await editor.locator('strong').getByText('Format sample', { exact: true }).waitFor();
    const hasFontSample = await page.evaluate(() => document.querySelector('[aria-label="Document"]')?.textContent?.includes('Font sample') === true);
    if (!hasFontSample) throw new Error('Font sample missing after reload');
    const fontAgain = await fontOf();
    if (!/Lora/i.test(fontAgain)) throw new Error(`Paragraph font after reload was ${fontAgain}`);
    await editor.locator('table').getByText('North', { exact: true }).waitFor();
    const rowsAgain = await editor.locator('table tr').count();
    if (rowsAgain !== 3) throw new Error(`Table rows after reload were ${rowsAgain}`);
    await editor.locator('em').getByText('Font sample', { exact: true }).waitFor();
    await editor.locator('img').waitFor();
  },

  async 'docs-table-font'({ page, state, caption }) {
    const fontOf = text => page.evaluate(want => {
      const root = document.querySelector('[aria-label="Document"]');
      const nodes = [...(root?.querySelectorAll('span, p, td, th') ?? [])].filter(n => n.textContent === want);
      const el = nodes.find(n => n.tagName === 'SPAN') ?? nodes[0];
      return el ? getComputedStyle(el).fontFamily : '';
    }, text);
    const setLora = async editor => {
      await editor.locator('p').filter({ hasText: 'Body in Lora' }).click({ clickCount: 3 });
      await page.getByRole('button', { name: 'Font' }).click();
      await page.getByLabel('Find a font').fill('Lora');
      await armSaveWatch(page);
      await page.getByRole('button', { name: 'Lora', exact: true }).click();
      await waitSavedAfterEdit(page);
    };
    const insertTable = async () => {
      await page.getByRole('button', { name: 'Insert a table' }).click();
      await armSaveWatch(page);
      await page.getByRole('button', { name: '2 rows by 2 columns' }).click();
      await waitSavedAfterEdit(page);
    };

    await blankFile(page, state, caption, 'Doc');
    await caption('Insert a table in a default-font doc and type in a cell');
    const plain = await typeDoc(page, 'Plain body');
    await plain.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await insertTable();
    await plain.locator('table td, table th').first().click();
    await armSaveWatch(page);
    await page.keyboard.type('Plain cell');
    await waitSavedAfterEdit(page);
    await plain.locator('table').getByText('Plain cell', { exact: true }).waitFor();
    const plainFont = await fontOf('Plain cell');
    if (!/Newsreader/i.test(plainFont) || /Lora/i.test(plainFont)) throw new Error(`Default table cell font was ${plainFont}`);

    await blankFile(page, state, caption, 'Doc');
    await caption('Set Lora, insert a table and type in two cells');
    const editor = await typeDoc(page, 'Body in Lora');
    await setLora(editor);
    const bodyFont = await fontOf('Body in Lora');
    if (!/Lora/i.test(bodyFont)) throw new Error(`Doc font was ${bodyFont}`);
    await editor.locator('p').filter({ hasText: 'Body in Lora' }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await insertTable();
    await caption('Reload the empty table, then type in a cell');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.locator('table').waitFor();
    await editor.locator('table td, table th').first().click();
    await armSaveWatch(page);
    await page.keyboard.type('North');
    await waitSavedAfterEdit(page);
    await editor.locator('table td').first().click();
    await armSaveWatch(page);
    await page.keyboard.type('South');
    await waitSavedAfterEdit(page);
    await editor.locator('table').getByText('North', { exact: true }).waitFor();
    await editor.locator('table').getByText('South', { exact: true }).waitFor();
    const northFont = await fontOf('North');
    const southFont = await fontOf('South');
    if (!/Lora/i.test(northFont)) throw new Error(`Hand table header font was ${northFont}`);
    if (!/Lora/i.test(southFont)) throw new Error(`Hand table body font was ${southFont}`);

    await caption('Reload and confirm the hand-typed cells keep Lora');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.locator('table').getByText('North', { exact: true }).waitFor();
    const northReload = await fontOf('North');
    const southReload = await fontOf('South');
    if (!/Lora/i.test(northReload)) throw new Error(`Header font after reload was ${northReload}`);
    if (!/Lora/i.test(southReload)) throw new Error(`Body font after reload was ${southReload}`);

    await caption('Insert a table through the agent tools and confirm Lora');
    const fileId = new URL(page.url()).pathname.split('/').filter(Boolean).pop();
    const file = await api(state, `/files/${fileId}`);
    const tab = file.body.tabs?.[0]?.id;
    if (!tab) throw new Error(`No tab on file ${fileId}`);
    const wrote = await api(state, `/tabs/${tab}/parts`, { json: { after: 'end', parts: [{ type: 'table', rows: [['Agent cell', 'B2'], ['A2', 'B2']] }] } });
    if (wrote.status !== 200) throw new Error(`Agent table status ${wrote.status} ${JSON.stringify(wrote.body)}`);
    await editor.locator('table').nth(1).getByText('Agent cell', { exact: true }).waitFor();
    const agentFont = await fontOf('Agent cell');
    if (!/Lora/i.test(agentFont)) throw new Error(`Agent table font was ${agentFont}`);
    await page.reload({ waitUntil: 'networkidle' });
    await editor.locator('table').getByText('Agent cell', { exact: true }).waitFor();
    const agentReload = await fontOf('Agent cell');
    if (!/Lora/i.test(agentReload)) throw new Error(`Agent table font after reload was ${agentReload}`);

    await caption('Choose Default font on North and confirm it sticks');
    await editor.locator('table').getByText('North', { exact: true }).click({ clickCount: 3 });
    await page.getByRole('button', { name: 'Font' }).click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Default font', exact: true }).click();
    await waitSavedAfterEdit(page);
    const northReset = await fontOf('North');
    if (!/Newsreader/i.test(northReset) || /Lora/i.test(northReset)) throw new Error(`North after Default font was ${northReset}`);
    await editor.locator('table').getByText('North', { exact: true }).click();
    await page.keyboard.press('End');
    await armSaveWatch(page);
    await page.keyboard.type('er');
    await waitSavedAfterEdit(page);
    await editor.locator('table').getByText('Norther', { exact: true }).waitFor();
    const northerFont = await fontOf('Norther');
    if (!/Newsreader/i.test(northerFont) || /Lora/i.test(northerFont)) throw new Error(`Norther after more typing was ${northerFont}`);
    await page.reload({ waitUntil: 'networkidle' });
    await editor.locator('table').getByText('Norther', { exact: true }).waitFor();
    const northerReload = await fontOf('Norther');
    if (!/Newsreader/i.test(northerReload) || /Lora/i.test(northerReload)) throw new Error(`Norther after reload was ${northerReload}`);
    await editor.locator('table td, table th').nth(1).click();
    await armSaveWatch(page);
    await page.keyboard.type('Later');
    await waitSavedAfterEdit(page);
    const laterFont = await fontOf('Later');
    if (!/Lora/i.test(laterFont)) throw new Error(`Later cell font was ${laterFont}`);

    await caption('Clear the agent cell font and confirm the default sticks');
    const parts = await api(state, `/tabs/${tab}/parts`);
    const agentTable = (parts.body.parts ?? []).find(p => p.type === 'table' && (p.rows ?? []).flat().includes('Agent cell'));
    if (!agentTable?.id) throw new Error('Agent table id missing');
    const cleared = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'format', input: { ids: [agentTable.id], find: 'Agent cell', font: 'default' } }] } });
    if (cleared.status !== 200) throw new Error(`Agent clear font status ${cleared.status} ${JSON.stringify(cleared.body)}`);
    await editor.locator('table').getByText('Agent cell', { exact: true }).waitFor();
    const agentCleared = await fontOf('Agent cell');
    if (!/Newsreader/i.test(agentCleared) || /Lora/i.test(agentCleared)) throw new Error(`Agent cell after default font was ${agentCleared}`);
    await page.reload({ waitUntil: 'networkidle' });
    await editor.locator('table').getByText('Agent cell', { exact: true }).waitFor();
    const agentClearedReload = await fontOf('Agent cell');
    if (!/Newsreader/i.test(agentClearedReload) || /Lora/i.test(agentClearedReload)) throw new Error(`Agent cell after clear and reload was ${agentClearedReload}`);
  },

  async 'docs-styles'({ page, state, caption }) {
    const look = text => page.evaluate(want => {
      const root = document.querySelector('[aria-label="Document"]');
      const nodes = [...(root?.querySelectorAll('h1, h2, h3, p, span') ?? [])].filter(n => n.textContent === want);
      const el = nodes.find(n => n.tagName === 'SPAN') ?? nodes[0];
      if (!el) return { color: '', size: '', font: '' };
      const s = getComputedStyle(el);
      return { color: s.color, size: s.fontSize, font: s.fontFamily };
    }, text);
    await caption('Create a doc with two headings and one paragraph');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    const stamp = String(Date.now());
    const namedName = `Named styles ${stamp}`, otherName = `Other styles ${stamp}`;
    const made = await api(state, '/files', { json: { name: namedName, format: 'doc' } });
    if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id;
    const wrote = await api(state, `/tabs/${tab}/parts`, { json: { parts: [
      { type: 'heading', level: 2, text: 'Alpha' },
      { type: 'heading', level: 2, text: 'Beta' },
      { type: 'paragraph', text: 'Body line' },
    ] } });
    if (wrote.status !== 200) throw new Error(`Write parts status ${wrote.status} ${JSON.stringify(wrote.body)}`);
    const parts = await api(state, `/tabs/${tab}/parts`);
    const beta = (parts.body.parts ?? []).find(p => p.text === 'Beta');
    if (!beta?.id) throw new Error('Beta heading id missing');
    await caption('Give Beta a direct colour, then change the Heading style');
    const direct = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'format', input: { ids: [beta.id], color: '#B42318' } }] } });
    if (direct.status !== 200) throw new Error(`Direct colour status ${direct.status} ${JSON.stringify(direct.body)}`);
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    const editor = page.getByLabel('Document');
    await editor.getByRole('heading', { name: 'Alpha', exact: true }).waitFor();
    await editor.getByText('Body line', { exact: true }).waitFor();
    const bodyBefore = await look('Body line');
    if (!bodyBefore.color || !bodyBefore.size) throw new Error('Body line look missing before the style change');
    const styled = await api(state, `/tabs/${tab}/changes`, { json: { changes: [
      { tool: 'set_style', input: { style: 'Heading', color: '#1D4ED8', size: 22, font: 'Lora' } },
      { tool: 'set_style', input: { style: 'Normal text', color: '#0F766E' } },
    ] } });
    if (styled.status !== 200) throw new Error(`set_style status ${styled.status} ${JSON.stringify(styled.body)}`);
    await page.waitForFunction(() => {
      const el = [...document.querySelectorAll('[aria-label="Document"] h2')].find(n => n.textContent === 'Alpha');
      return el ? getComputedStyle(el).color === 'rgb(29, 78, 216)' : false;
    });
    await caption('Confirm Alpha follows the style, Beta keeps direct colour, and Body line takes Normal colour');
    const headingPx = String(22 * 96 / 72);
    const lora = '"Lora Variable", Lora, Georgia, serif';
    const alpha = await look('Alpha'), betaLook = await look('Beta'), body = await look('Body line');
    if (alpha.color !== 'rgb(29, 78, 216)') throw new Error(`Alpha colour was ${alpha.color}`);
    if (Math.abs(parseFloat(alpha.size) - Number(headingPx)) > 0.1) throw new Error(`Alpha size was ${alpha.size}`);
    if (alpha.font !== lora) throw new Error(`Alpha font was ${alpha.font}`);
    if (betaLook.color !== 'rgb(180, 35, 24)') throw new Error(`Beta colour was ${betaLook.color}`);
    if (body.color !== 'rgb(15, 118, 110)') throw new Error(`Body line colour was ${body.color}`);
    if (body.size !== bodyBefore.size) throw new Error(`Body line size changed from ${bodyBefore.size} to ${body.size}`);
    await caption('Reload and confirm the same computed styles');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.getByRole('heading', { name: 'Alpha', exact: true }).waitFor();
    await editor.getByRole('heading', { name: 'Beta', exact: true }).waitFor();
    await editor.getByText('Body line', { exact: true }).waitFor();
    const alpha2 = await look('Alpha'), beta2 = await look('Beta'), body2 = await look('Body line');
    if (alpha2.color !== 'rgb(29, 78, 216)') throw new Error(`Alpha colour after reload was ${alpha2.color}`);
    if (Math.abs(parseFloat(alpha2.size) - Number(headingPx)) > 0.1) throw new Error(`Alpha size after reload was ${alpha2.size}`);
    if (alpha2.font !== lora) throw new Error(`Alpha font after reload was ${alpha2.font}`);
    if (beta2.color !== 'rgb(180, 35, 24)') throw new Error(`Beta colour after reload was ${beta2.color}`);
    if (body2.color !== 'rgb(15, 118, 110)') throw new Error(`Body line colour after reload was ${body2.color}`);
    if (body2.size !== bodyBefore.size) throw new Error(`Body line size after reload changed from ${bodyBefore.size} to ${body2.size}`);
    await caption('Show the Heading size in the toolbar, then update Heading to match');
    await editor.getByRole('heading', { name: 'Alpha', exact: true }).click();
    const toolbarSize = await page.locator('#tsize').inputValue();
    if (toolbarSize !== '22') throw new Error(`Toolbar size for styled Heading was ${toolbarSize}`);
    await editor.getByRole('heading', { name: 'Alpha', exact: true }).selectText();
    await page.waitForTimeout(600);
    await armSaveWatch(page);
    await page.locator('#tsize').selectOption('28');
    await waitSavedAfterEdit(page);
    const alphaSized = await look('Alpha');
    if (Math.abs(parseFloat(alphaSized.size) - 28 * 96 / 72) > 0.1) throw new Error(`Alpha size after toolbar change was ${alphaSized.size}`);
    await page.waitForTimeout(600);
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Format', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Update Heading to match', exact: true }).click();
    await waitSavedAfterEdit(page);
    await page.waitForFunction(() => {
      const el = [...document.querySelectorAll('[aria-label="Document"] h2')].find(n => n.textContent === 'Beta');
      return el ? Math.abs(parseFloat(getComputedStyle(el).fontSize) - 28 * 96 / 72) < 0.1 : false;
    });
    const alphaHand = await look('Alpha'), betaHand = await look('Beta'), bodyHand = await look('Body line');
    if (Math.abs(parseFloat(alphaHand.size) - 28 * 96 / 72) > 0.1) throw new Error(`Alpha size after update to match was ${alphaHand.size}`);
    if (Math.abs(parseFloat(betaHand.size) - 28 * 96 / 72) > 0.1) throw new Error(`Beta size after update to match was ${betaHand.size}`);
    if (betaHand.color !== 'rgb(180, 35, 24)') throw new Error(`Beta colour after update to match was ${betaHand.color}`);
    if (bodyHand.color !== 'rgb(15, 118, 110)') throw new Error(`Body line colour after Heading update was ${bodyHand.color}`);
    await caption('Undo the hand update and confirm Heading returns to 22pt');
    await page.waitForTimeout(600);
    await armSaveWatch(page);
    await page.getByRole('button', { name: /Undo your last edit/ }).click();
    await waitSavedAfterEdit(page);
    await page.waitForFunction(() => {
      const el = [...document.querySelectorAll('[aria-label="Document"] h2')].find(n => n.textContent === 'Beta');
      return el ? Math.abs(parseFloat(getComputedStyle(el).fontSize) - 22 * 96 / 72) < 0.1 : false;
    });
    const alphaUndo = await look('Alpha'), betaUndo = await look('Beta');
    if (Math.abs(parseFloat(alphaUndo.size) - 28 * 96 / 72) > 0.1) throw new Error(`Alpha size after undo was ${alphaUndo.size}`);
    if (Math.abs(parseFloat(betaUndo.size) - Number(headingPx)) > 0.1) throw new Error(`Beta size after undo was ${betaUndo.size}`);
    if (alphaUndo.color !== 'rgb(29, 78, 216)') throw new Error(`Alpha colour after undo was ${alphaUndo.color}`);
    if (betaUndo.color !== 'rgb(180, 35, 24)') throw new Error(`Beta colour after undo was ${betaUndo.color}`);
    await page.reload({ waitUntil: 'networkidle' });
    await editor.getByRole('heading', { name: 'Alpha', exact: true }).waitFor();
    const alphaUndoReload = await look('Alpha'), betaUndoReload = await look('Beta');
    if (Math.abs(parseFloat(alphaUndoReload.size) - 28 * 96 / 72) > 0.1) throw new Error(`Alpha size after undo and reload was ${alphaUndoReload.size}`);
    if (Math.abs(parseFloat(betaUndoReload.size) - Number(headingPx)) > 0.1) throw new Error(`Beta size after undo and reload was ${betaUndoReload.size}`);
    await caption('Turn bold off on Alpha, then download HTML with the named styles');
    await editor.getByRole('heading', { name: 'Alpha', exact: true }).selectText();
    await page.getByRole('button', { name: /^Bold/ }).click();
    await page.waitForFunction(() => {
      const root = document.querySelector('[aria-label="Document"]');
      const nodes = [...(root?.querySelectorAll('h2, span') ?? [])].filter(n => n.textContent === 'Alpha');
      const el = nodes.find(n => n.tagName === 'SPAN') ?? nodes[0];
      return el ? getComputedStyle(el).fontWeight === '400' : false;
    });
    const html = await downloadNamed(page, 'File', 'Download as web page (.html)');
    const pageHtml = html.bytes.toString('utf8');
    const headingCss = `h2{font-family:${lora};font-size:22pt;color:#1D4ED8}`;
    const normalCss = 'body>p,li>p,td p,th p{color:#0F766E}';
    if (!pageHtml.includes(headingCss)) throw new Error(`HTML download missed Heading CSS ${headingCss}`);
    if (!pageHtml.includes(normalCss)) throw new Error(`HTML download missed Normal CSS ${normalCss}`);
    if (pageHtml.includes('h1{font-family:') || pageHtml.includes('blockquote,blockquote p{')) throw new Error('HTML download leaked unused Title or Quote CSS');
    if (!pageHtml.includes('data-font-weight="off"') || !pageHtml.includes('font-weight: 400')) throw new Error('HTML download missed the bold-off mark');
    if (!pageHtml.includes('#B42318') && !pageHtml.includes('rgb(180, 35, 24)')) throw new Error('HTML download missed the direct Beta colour');
    await caption('Open Home and confirm each thumbnail follows only its own doc styles');
    await page.goto(state.url, { waitUntil: 'networkidle' });
    const card = page.getByRole('link', { name: `Open ${namedName}` });
    await card.waitFor();
    const thumb = await card.locator('.pm .h2').filter({ hasText: 'Alpha' }).evaluate(el => {
      const s = getComputedStyle(el);
      return { color: s.color, font: s.fontFamily, weight: s.fontWeight, text: el.textContent };
    });
    if (thumb.text !== 'Alpha') throw new Error(`Named styles thumbnail heading was ${thumb.text}`);
    if (thumb.color !== 'rgb(29, 78, 216)') throw new Error(`Named styles thumbnail colour was ${thumb.color}`);
    if (thumb.font !== lora) throw new Error(`Named styles thumbnail font was ${thumb.font}`);
    const other = await api(state, '/files', { json: { name: otherName, format: 'doc' } });
    if (other.status !== 201) throw new Error(`Create other file status ${other.status}`);
    const otherTab = other.body.tabs[0].id;
    const otherWrote = await api(state, `/tabs/${otherTab}/parts`, { json: { parts: [{ type: 'heading', level: 2, text: 'Zeta' }] } });
    if (otherWrote.status !== 200) throw new Error(`Write other parts status ${otherWrote.status}`);
    const otherStyled = await api(state, `/tabs/${otherTab}/changes`, { json: { changes: [{ tool: 'set_style', input: { style: 'Heading', color: '#B42318' } }] } });
    if (otherStyled.status !== 200) throw new Error(`Other set_style status ${otherStyled.status}`);
    await page.goto(`${state.url}/f/${other.body.id}`, { waitUntil: 'networkidle' });
    await page.getByLabel('Document').getByRole('heading', { name: 'Zeta', exact: true }).waitFor();
    await page.waitForFunction(() => {
      const el = [...document.querySelectorAll('[aria-label="Document"] h2')].find(n => n.textContent === 'Zeta');
      return el ? getComputedStyle(el).color === 'rgb(180, 35, 24)' : false;
    });
    await page.goto(state.url, { waitUntil: 'networkidle' });
    const firstAgain = await page.getByRole('link', { name: `Open ${namedName}` }).locator('.pm .h2').filter({ hasText: 'Alpha' }).evaluate(el => getComputedStyle(el).color);
    const second = await page.getByRole('link', { name: `Open ${otherName}` }).locator('.pm .h2').evaluate(el => {
      const s = getComputedStyle(el);
      return { color: s.color, text: el.textContent };
    });
    if (firstAgain !== 'rgb(29, 78, 216)') throw new Error(`Named styles thumbnail colour after the other doc was ${firstAgain}`);
    if (second.text !== 'Zeta') throw new Error(`Other styles thumbnail heading was ${second.text}`);
    if (second.color !== 'rgb(180, 35, 24)') throw new Error(`Other styles thumbnail colour was ${second.color}`);
  },

  async 'docs-blocks'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    const editor = page.getByLabel('Document');
    await caption('Add a heading, a bulleted item and a link');
    await editor.click();
    await page.locator('#tstyle').selectOption('2');
    await armSaveWatch(page);
    await page.keyboard.type('Plan outline');
    await waitSavedAfterEdit(page);
    await page.keyboard.press('Enter');
    await page.locator('#tstyle').selectOption('p');
    await page.getByRole('button', { name: 'Bulleted list' }).click();
    await armSaveWatch(page);
    await page.keyboard.type('First task');
    await waitSavedAfterEdit(page);
    await editor.getByRole('listitem').getByText('First task').waitFor();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Numbered list' }).click();
    await armSaveWatch(page);
    await page.keyboard.type('Second task');
    await waitSavedAfterEdit(page);
    await editor.locator('ol').getByText('Second task').waitFor();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await clickDocTool(page, 'Quote');
    await armSaveWatch(page);
    await page.keyboard.type('Quoted line');
    await waitSavedAfterEdit(page);
    await editor.locator('blockquote').getByText('Quoted line').waitFor();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: 'Code block', exact: true }).click();
    await page.keyboard.type('code line');
    await waitSavedAfterEdit(page);
    await editor.locator('pre').getByText('code line').waitFor();
    await page.keyboard.press('Enter');
    await clickDocTool(page, 'Divider');
    await editor.locator('hr').waitFor();
    await waitSaved(page);
    await page.keyboard.press('Enter');
    await armSaveWatch(page);
    await page.keyboard.type('example.com');
    await waitSavedAfterEdit(page);
    await editor.getByText('example.com', { exact: true }).click({ clickCount: 3 });
    await page.getByRole('button', { name: 'Link' }).click();
    await page.getByLabel('Web address').fill('https://example.com');
    await page.getByRole('button', { name: 'Add link' }).click();
    await editor.locator('a[href="https://example.com"]').waitFor();
    await caption('The outline lists Plan outline, then reload keeps the list and the link');
    await page.getByRole('navigation', { name: 'Outline' }).getByRole('button', { name: 'Plan outline' }).waitFor();
    await page.getByRole('status').filter({ hasText: /words$/ }).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await editor.getByRole('heading', { name: 'Plan outline' }).waitFor();
    await editor.getByRole('listitem').getByText('First task').waitFor();
    await editor.locator('ol').getByText('Second task').waitFor();
    await editor.locator('blockquote').getByText('Quoted line').waitFor();
    await editor.locator('pre').getByText('code line').waitFor();
    await editor.locator('hr').waitFor();
    await editor.locator('a[href="https://example.com"]').waitFor();
  },

  async 'sheets-tools'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Sheet');
    await caption('Enter a small table, add a sheet, filter, rule and chart');
    await putCell(page, 'A1', 'Item');
    await putCell(page, 'B1', 'Cost');
    await putCell(page, 'A2', 'Tea');
    await putCell(page, 'B2', '4');
    await putCell(page, 'A3', 'Cake');
    await putCell(page, 'B3', '9');
    await page.getByRole('button', { name: 'Add a sheet' }).click();
    await page.getByRole('tab', { name: 'Sheet 2' }).waitFor();
    await waitSaved(page);
    await page.getByRole('tab', { name: 'Sheet 1' }).click();
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Create a filter' }).click();
    await page.locator('[data-fc="0"]').waitFor();
    await waitSaved(page);
    await page.locator('[data-fc="0"]').click();
    await page.getByRole('dialog', { name: 'Filter and sort by column A' }).waitFor();
    await page.getByRole('group', { name: 'Values to show' }).getByText('Cake', { exact: true }).click();
    await waitSaved(page);
    await page.keyboard.press('Escape');
    await page.getByRole('status').filter({ hasText: /1 of 2 rows/ }).waitFor();
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    const teaNow = await page.getByLabel('Content of cell A2').inputValue();
    if (teaNow !== 'Tea') throw new Error(`A2 after filter was ${teaNow}`);
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('B2:B3');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Conditional formatting' }).click();
    await page.getByRole('complementary', { name: 'Conditional formatting' }).getByRole('button', { name: 'Add a rule' }).click();
    await page.getByLabel('Value', { exact: true }).fill('5');
    await page.getByRole('button', { name: 'Add rule' }).click();
    await waitSaved(page);
    await page.getByRole('complementary', { name: 'Conditional formatting' }).getByText('Greater than 5').waitFor();
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A1:B3');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Insert a chart of the selected cells' }).click();
    await page.getByRole('dialog', { name: 'Edit chart' }).waitFor();
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Verify sales');
    await page.getByRole('textbox', { name: 'Title', exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Done' }).click();
    await waitSaved(page);
    await page.getByRole('img', { name: 'Column chart: Verify sales' }).waitFor();
    await caption('Reload and confirm the extra sheet, filter, rule and chart remain');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: 'Sheet 2' }).waitFor();
    await page.getByRole('img', { name: 'Column chart: Verify sales' }).waitFor();
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    const tea = await page.getByLabel('Content of cell A2').inputValue();
    if (tea !== 'Tea') throw new Error(`A2 after reload was ${tea}`);
    await page.getByRole('status').filter({ hasText: /1 of 2 rows/ }).waitFor();
    await page.getByRole('button', { name: 'Conditional formatting' }).click();
    await page.getByRole('complementary', { name: 'Conditional formatting' }).getByText('Greater than 5').waitFor();
  },

  async 'sheets-format'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Sheet');
    await caption('Format currency, merge, freeze and sort');
    await putCell(page, 'A1', 'Name');
    await putCell(page, 'B1', 'Amount');
    await putCell(page, 'A2', 'Zed');
    await putCell(page, 'B2', '12.5');
    await putCell(page, 'A3', 'Amy');
    await putCell(page, 'B3', '3');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('B2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Format as currency' }).click();
    await assertGridValue(page, '$12.50');
    await waitSaved(page);
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Sort A to Z' }).click();
    await waitSaved(page);
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    const sorted = await page.getByLabel('Content of cell A2').inputValue();
    if (sorted !== 'Amy') throw new Error(`After sort A2 was ${sorted}`);
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A1:B1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Merge cells' }).click();
    await page.getByRole('button', { name: 'Unmerge cells' }).waitFor();
    await waitSaved(page);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Freeze 1 row' }).click();
    await waitSaved(page);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Freeze 1 row' }).locator('svg').waitFor();
    await page.keyboard.press('Escape');
    await caption('Reload and confirm currency, merge, freeze and sort remain');
    await page.reload({ waitUntil: 'networkidle' });
    await assertGridValue(page, '$12.50');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Unmerge cells' }).waitFor();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Freeze 1 row' }).locator('svg').waitFor();
    await page.keyboard.press('Escape');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    const again = await page.getByLabel('Content of cell A2').inputValue();
    if (again !== 'Amy') throw new Error(`After reload A2 was ${again}`);
    await caption('Fill down, copy, wrap and fit a column');
    await putCell(page, 'C1', 'Seed');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('C1:C2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Fill down/ }).click();
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('C2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByLabel('Content of cell C2').waitFor();
    const filled = await page.getByLabel('Content of cell C2').inputValue();
    if (filled !== 'Seed') throw new Error(`C2 after fill down was ${filled}`);
    await waitSaved(page);
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('C1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('grid', { name: 'Sheet cells' }).focus();
    await page.keyboard.press('Control+C');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('D1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('grid', { name: 'Sheet cells' }).focus();
    await page.keyboard.press('Control+V');
    await waitSaved(page);
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('D1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    const pasted = await page.getByLabel('Content of cell D1').inputValue();
    if (pasted !== 'Seed') throw new Error(`D1 after paste was ${pasted}`);
    await putCell(page, 'E1', 'A long wrapped sentence for the sheet');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('E1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Wrap text', exact: true }).click();
    await page.locator('.sh-c.wrap').waitFor();
    await waitSaved(page);
    const beforeFit = await page.locator('.sh-ch').filter({ hasText: /^E$/ }).evaluate(el => el.getBoundingClientRect().width);
    await page.getByRole('button', { name: 'Fit column width to content', exact: true }).click();
    await waitSaved(page);
    const afterFit = await page.locator('.sh-ch').filter({ hasText: /^E$/ }).evaluate(el => el.getBoundingClientRect().width);
    if (!(afterFit > beforeFit)) throw new Error(`Column E width stayed ${afterFit} after fit`);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('C2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    const filledAgain = await page.getByLabel('Content of cell C2').inputValue();
    if (filledAgain !== 'Seed') throw new Error(`C2 after reload was ${filledAgain}`);
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('D1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    const pastedAgain = await page.getByLabel('Content of cell D1').inputValue();
    if (pastedAgain !== 'Seed') throw new Error(`D1 after reload was ${pastedAgain}`);
    await page.locator('.sh-c.wrap').waitFor();
  },

  async 'slides-present'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Slides');
    await caption('Add a title slide, change layout and theme, then present');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await page.getByRole('option', { name: 'Slide 1: Title' }).waitFor();
    await editSlideText(page, 'Title', 'Opening talk');
    await page.getByRole('option', { name: 'Slide 1: Opening talk' }).waitFor();
    await page.getByRole('button', { name: 'New slide' }).first().click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Title and content: A title, and text or a list below it' }).click();
    await waitSavedAfterEdit(page);
    await page.getByRole('option', { name: 'Slide 2: Title' }).waitFor();
    await editSlideText(page, 'Title', 'Agenda items');
    await editSlideText(page, 'Text', 'First point');
    await page.getByRole('option', { name: 'Slide 2: Agenda items' }).waitFor();
    await page.locator('.sl-stage').getByText('First point', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Layout of this slide' }).click();
    await page.getByRole('button', { name: 'Title and content: A title, and text or a list below it' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Theme of the deck' }).click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Midnight: Dark navy, with white text and a cyan accent' }).click();
    await waitSavedAfterEdit(page);
    const bg = await page.locator('.sl-page').first().evaluate(el => getComputedStyle(el).backgroundColor);
    if (bg !== 'rgb(14, 22, 40)') throw new Error(`Midnight background was ${bg}`);
    await page.getByRole('button', { name: 'Text box', exact: true }).click();
    const stepBox = page.getByLabel('Text of this part');
    await stepBox.waitFor();
    await stepBox.click();
    await page.keyboard.press('Control+A');
    await armSaveWatch(page);
    await page.keyboard.type('Later point');
    await page.keyboard.press('Escape');
    await waitSavedAfterEdit(page);
    await page.locator('.sl-stage').getByText('Later point', { exact: true }).click();
    await page.getByRole('button', { name: 'Slide', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: 'Show this part as a step' }).click();
    await waitSavedAfterEdit(page);
    await page.getByRole('button', { name: 'Slide', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: 'Transition: slide' }).click();
    await waitSavedAfterEdit(page);
    await caption('Present from this slide, then check fullscreen, fit, steps and the slide transition');
    await page.getByRole('button', { name: 'Present' }).click();
    const show = page.getByRole('dialog', { name: 'Slide 2 of 2' });
    await show.waitFor();
    await page.waitForFunction(() => document.fullscreenElement?.classList.contains('sl-show') === true);
    const full = await page.evaluate(() => document.fullscreenElement?.classList.contains('sl-show') === true);
    if (!full) throw new Error('Present mode was not in fullscreen');
    const frame = page.locator('.sl-show .sl-frame').first();
    await frame.waitFor();
    const fit = await frame.evaluate(el => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
    if (fit.w !== 1280 || fit.h !== 720) throw new Error(`Slide fit was ${fit.w}x${fit.h}`);
    if (await show.getByText('Later point', { exact: true }).count()) throw new Error('The step showed before it was revealed');
    await page.keyboard.press('ArrowRight');
    await show.getByText('Later point', { exact: true }).waitFor();
    await page.keyboard.press('ArrowLeft');
    await show.getByText('Later point', { exact: true }).waitFor({ state: 'detached' });
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('dialog', { name: 'Slide 1 of 2' }).waitFor();
    await page.getByRole('dialog', { name: 'Slide 1 of 2' }).getByText('Opening talk', { exact: true }).waitFor();
    await page.keyboard.press('ArrowRight');
    await page.getByRole('dialog', { name: 'Slide 2 of 2' }).waitFor();
    const kind = await page.locator('.sl-show [data-transition]').getAttribute('data-transition');
    if (kind !== 'slide') throw new Error(`Transition was ${kind}`);
    const anim = await page.locator('.sl-show .slide').evaluate(el => getComputedStyle(el).animationName);
    if (anim !== 'sl-slide') throw new Error(`Transition animation was ${anim}`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('dialog', { name: 'Slide 1 of 2' }).waitFor();
    await page.keyboard.press('ArrowRight');
    await page.getByRole('dialog', { name: 'Slide 2 of 2' }).waitFor();
    const reduced = await page.locator('.sl-show .slide').evaluate(el => getComputedStyle(el).animationName);
    if (reduced !== 'none') throw new Error(`Reduced motion animation was ${reduced}`);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Slide 2 of 2' }).waitFor({ state: 'detached' });
    await page.getByRole('option', { name: 'Slide 2: Agenda items' }).waitFor();
    await page.keyboard.press('F5');
    await page.getByRole('dialog', { name: 'Slide 1 of 2' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Slide 1 of 2' }).waitFor({ state: 'detached' });
    await page.getByRole('option', { name: 'Slide 2: Agenda items' }).click();
    await page.keyboard.press('Control+Enter');
    await page.getByRole('dialog', { name: 'Slide 2 of 2' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Slide 2 of 2' }).waitFor({ state: 'detached' });
    await caption('Print the deck and confirm one print page per slide');
    await stubPrint(page);
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Print, or save as PDF' }).click();
    await page.locator('.sl-print').waitFor({ state: 'attached' });
    await page.waitForFunction(() => window.__verifyPrinted === true);
    await page.emulateMedia({ media: 'print' });
    await page.locator('.sl-print').waitFor();
    const frames = page.locator('.sl-print .sl-frame');
    const count = await frames.count();
    if (count !== 2) throw new Error(`Print layout had ${count} slides`);
    await frames.nth(0).getByText('Opening talk', { exact: true }).waitFor();
    await frames.nth(0).getByText('Subtitle', { exact: true }).waitFor();
    if (await frames.nth(0).getByText('Agenda items', { exact: true }).count()) throw new Error('Print frame 1 showed the second slide');
    await frames.nth(1).getByText('Agenda items', { exact: true }).waitFor();
    await frames.nth(1).getByText('First point', { exact: true }).waitFor();
    if (await frames.nth(1).getByText('Opening talk', { exact: true }).count()) throw new Error('Print frame 2 showed the first slide');
    const shown = await page.locator('.sl-print').evaluate(el => getComputedStyle(el).display);
    if (shown !== 'block') throw new Error(`Print layout display was ${shown}`);
    const breakAfter = await frames.first().evaluate(el => getComputedStyle(el).breakAfter);
    if (breakAfter !== 'page') throw new Error(`Print page break was ${breakAfter}`);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await page.locator('.sl-print').waitFor({ state: 'detached' });
    await caption('Reload and confirm the layout, Midnight theme, step and transition remain');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('option', { name: 'Slide 2: Agenda items' }).click();
    await page.locator('.sl-stage').getByText('First point', { exact: true }).waitFor();
    await page.locator('.sl-stage').getByText('Later point', { exact: true }).waitFor();
    const bgAgain = await page.locator('.sl-page').first().evaluate(el => getComputedStyle(el).backgroundColor);
    if (bgAgain !== 'rgb(14, 22, 40)') throw new Error(`Midnight background after reload was ${bgAgain}`);
    await page.getByRole('option', { name: 'Slide 1: Opening talk' }).click();
    await page.getByRole('button', { name: 'Present' }).click();
    await page.getByRole('dialog', { name: 'Slide 1 of 2' }).waitFor();
    await page.keyboard.press('ArrowRight');
    await page.getByRole('dialog', { name: 'Slide 2 of 2' }).waitFor();
    const stored = await page.locator('.sl-show [data-transition]').getAttribute('data-transition');
    if (stored !== 'slide') throw new Error(`Stored transition after reload was ${stored}`);
    if (await page.getByRole('dialog', { name: 'Slide 2 of 2' }).getByText('Later point', { exact: true }).count()) throw new Error('The step was lost after reload');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Slide 2 of 2' }).waitFor({ state: 'detached' });
  },

  async 'slides-edit'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Slides');
    await caption('Add speaker notes, duplicate the slide, then add a table');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await page.getByLabel('Speaker notes').fill('Say the opening line.');
    await page.getByLabel('Speaker notes').blur();
    await statusOf(page).filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Slide', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: 'Duplicate slide' }).click();
    await waitSavedAfterEdit(page);
    await page.getByRole('option', { name: 'Slide 2: Title' }).waitFor();
    await page.getByRole('option', { name: 'Slide 1: Title' }).click();
    await editSlideText(page, 'Title', 'Keep slide');
    await page.getByRole('option', { name: 'Slide 2: Title' }).click();
    await editSlideText(page, 'Title', 'Move slide');
    await page.getByRole('button', { name: 'Table' }).click();
    await page.locator('.sl-stage').getByRole('table').waitFor();
    await page.locator('.sl-stage').getByRole('cell').first().dblclick();
    await armSaveWatch(page);
    await page.getByLabel('Row 1, column 1').fill('Owner');
    await page.keyboard.press('Escape');
    await waitSavedAfterEdit(page);
    await page.locator('.sl-stage').getByRole('cell').getByText('Owner', { exact: true }).waitFor();
    await caption('Reload and confirm notes, the second slide and the table cell remain');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('option', { name: 'Slide 2: Move slide' }).waitFor();
    await page.getByLabel('Speaker notes').waitFor();
    await page.getByRole('option', { name: 'Slide 1: Keep slide' }).click();
    const firstNotes = await page.getByLabel('Speaker notes').inputValue();
    if (firstNotes !== 'Say the opening line.') throw new Error(`Speaker notes were ${firstNotes}`);
    await page.getByRole('option', { name: 'Slide 2: Move slide' }).click();
    await page.locator('.sl-stage').getByRole('cell').getByText('Owner', { exact: true }).waitFor();
    await caption('Add a text box and a picture, change order, move and delete a slide');
    await page.getByRole('option', { name: 'Slide 1: Keep slide' }).click();
    await page.getByRole('button', { name: 'Text box', exact: true }).click();
    const firstBox = page.getByLabel('Text of this part');
    await firstBox.waitFor();
    await firstBox.click();
    await page.keyboard.press('Control+A');
    await armSaveWatch(page);
    await page.keyboard.type('Back box');
    await page.keyboard.press('Escape');
    await waitSavedAfterEdit(page);
    await page.locator('.sl-stage').getByText('Back box', { exact: true }).waitFor();
    await page.locator('.sl-stage').getByText('Back box', { exact: true }).click();
    for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowUp');
    await waitSaved(page);
    await page.getByRole('button', { name: 'Text box', exact: true }).click();
    const secondBox = page.getByLabel('Text of this part');
    await secondBox.waitFor();
    await secondBox.click();
    await page.keyboard.press('Control+A');
    await armSaveWatch(page);
    await page.keyboard.type('Front box');
    await page.keyboard.press('Escape');
    await waitSavedAfterEdit(page);
    await page.locator('.sl-stage').getByText('Front box', { exact: true }).waitFor();
    await page.locator('.sl-stage').getByText('Back box', { exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Bring to front', exact: true }).click();
    await waitSavedAfterEdit(page);
    const order = await page.locator('.sl-stage .sl-part').evaluateAll(nodes => nodes.map(n => n.textContent ?? ''));
    if (order.findIndex(t => t.includes('Back box')) <= order.findIndex(t => t.includes('Front box'))) {
      throw new Error(`Bring to front left order ${JSON.stringify(order)}`);
    }
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Picture', exact: true }).click();
    await (await chooser).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG });
    await page.locator('.sl-stage img').waitFor();
    await page.getByRole('option', { name: 'Slide 2: Move slide' }).click();
    await page.getByRole('button', { name: 'Slide', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: 'Move slide up', exact: true }).click();
    await waitSavedAfterEdit(page);
    await page.getByRole('option', { name: 'Slide 1: Move slide' }).waitFor();
    await page.getByRole('option', { name: 'Slide 2: Keep slide' }).waitFor();
    await page.getByRole('button', { name: 'New slide' }).first().click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Title: The first slide: a large title and a line below it' }).click();
    await waitSavedAfterEdit(page);
    await page.getByRole('option', { name: 'Slide 2: Title' }).waitFor();
    await page.getByRole('button', { name: 'Slide', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: 'Delete slide', exact: true }).click();
    await waitSavedAfterEdit(page);
    await page.getByRole('option', { name: 'Slide 2: Title' }).waitFor({ state: 'detached' });
    await page.getByRole('option', { name: 'Slide 2: Keep slide' }).waitFor();
    await caption('Reload and confirm the moved slides, text box, picture and order remain');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('option', { name: 'Slide 1: Move slide' }).waitFor();
    await page.getByRole('option', { name: 'Slide 2: Keep slide' }).waitFor();
    await page.getByRole('option', { name: 'Slide 2: Keep slide' }).click();
    await page.locator('.sl-stage').getByText('Back box', { exact: true }).waitFor();
    await page.locator('.sl-stage').getByText('Front box', { exact: true }).waitFor();
    await page.locator('.sl-stage img').waitFor();
    const orderAgain = await page.locator('.sl-stage .sl-part').evaluateAll(nodes => nodes.map(n => n.textContent ?? ''));
    if (orderAgain.findIndex(t => t.includes('Back box')) <= orderAgain.findIndex(t => t.includes('Front box'))) {
      throw new Error(`Order after reload was ${JSON.stringify(orderAgain)}`);
    }
  },

  async 'comments-agent'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Ask the agent from a comment');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    await page.getByRole('textbox', { name: 'Comment', exact: true }).fill('Write a short demo draft');
    await page.getByRole('button', { name: 'Ask the agent' }).click();
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
    await page.getByRole('complementary', { name: 'Comments' }).getByText('Added a demo draft with a heading, a paragraph and a short list.').waitFor({ timeout: 20000 });
    await caption('Reload and confirm the draft and the agent reply remain');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor();
    const comments = page.getByRole('complementary', { name: 'Comments' });
    if (!(await comments.isVisible())) await page.getByRole('button', { name: /Comments/ }).click();
    await comments.getByText('Added a demo draft with a heading, a paragraph and a short list.').waitFor();
  },

  async 'comments-thread'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Leave a note, reply, resolve and reopen');
    await page.getByRole('button', { name: 'Comment', exact: true }).click();
    await page.getByRole('textbox', { name: 'Comment', exact: true }).fill('Check the opening line.');
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Leave a note' }).click();
    await waitSavedAfterEdit(page);
    const comments = page.getByRole('complementary', { name: 'Comments' });
    await comments.getByPlaceholder('Reply, or tell the agent what to do next').fill('I will fix it.');
    await armSaveWatch(page);
    await comments.getByRole('button', { name: 'Leave a note' }).click();
    await waitSavedAfterEdit(page);
    await comments.getByText('I will fix it.', { exact: true }).waitFor();
    await comments.getByRole('button', { name: 'Resolve', exact: true }).click();
    await comments.getByRole('button', { name: /^Resolved/ }).click();
    await comments.getByText('Check the opening line.', { exact: true }).waitFor();
    await comments.getByRole('button', { name: /The whole doc/ }).click();
    await comments.getByRole('button', { name: 'Reopen', exact: true }).waitFor();
    await comments.getByRole('button', { name: 'Reopen', exact: true }).click();
    await comments.getByRole('button', { name: /^Open/ }).click();
    await comments.getByText('Check the opening line.', { exact: true }).waitFor();
    await caption('Reload and confirm the reply is still on the open thread');
    await page.reload({ waitUntil: 'networkidle' });
    const again = page.getByRole('complementary', { name: 'Comments' });
    if (!(await again.isVisible())) await page.getByRole('button', { name: /Comments/ }).click();
    await again.getByRole('button', { name: /The whole doc/ }).click();
    await again.getByText('I will fix it.', { exact: true }).waitFor();
  },

  async 'templates-formats'({ page, state, caption }) {
    await openHome(page, state, caption, 'Start the Monthly budget sheet template');
    const more = page.getByRole('button', { name: /Show all \d+ templates/ });
    if (await more.isVisible()) await more.click();
    await page.getByRole('button', { name: 'Start from the Monthly budget template' }).click();
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await assertGridValue(page, 'Monthly budget');
    await page.getByRole('grid', { name: 'Sheet cells' }).getByText('$4,200.00', { exact: true }).first().waitFor();
    await caption('Reload the budget, then start the Pitch deck template');
    await page.reload({ waitUntil: 'networkidle' });
    await assertGridValue(page, 'Monthly budget');
    await page.getByRole('grid', { name: 'Sheet cells' }).getByText('$4,200.00', { exact: true }).first().waitFor();
    await openHome(page, state, caption, 'Start the Pitch deck template');
    if (await more.isVisible()) await more.click();
    await page.getByRole('button', { name: 'Start from the Pitch deck template' }).click();
    await page.getByRole('option', { name: 'Slide 1: Company name' }).waitFor();
    await page.locator('.sl-stage').getByText('Company name', { exact: true }).waitFor();
    const bg = await page.locator('.sl-page').first().evaluate(el => getComputedStyle(el).backgroundColor);
    if (bg !== 'rgb(14, 22, 40)') throw new Error(`Pitch deck background was ${bg}`);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('option', { name: 'Slide 1: Company name' }).waitFor();
  },

  async 'tabs-edit'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Add a sheet tab, rename it, then delete it');
    await page.getByRole('button', { name: 'Add a tab to this file' }).click();
    await page.getByRole('button', { name: 'Sheet' }).click();
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await page.getByRole('button', { name: 'Rename or delete the Sheet tab' }).click();
    await page.getByLabel('Tab name').fill('Budget');
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    const tabs = page.getByRole('navigation', { name: 'Tabs in this file' });
    await tabs.getByText('Budget').waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await tabs.getByText('Budget').waitFor();
    await page.getByRole('button', { name: 'Rename or delete the Budget tab' }).click();
    await page.getByRole('button', { name: 'Delete tab' }).click();
    await page.getByRole('button', { name: 'Delete this tab for good?' }).click();
    await tabs.getByText('Budget').waitFor({ state: 'detached' });
    await tabs.getByText('Doc').waitFor();
    await page.getByLabel('Document').waitFor();
    await caption('Reload and confirm only the Doc tab remains');
    await page.reload({ waitUntil: 'networkidle' });
    await tabs.getByText('Doc').waitFor();
    await tabs.getByText('Budget').waitFor({ state: 'detached' });
  },

  async 'import-export'({ page, state, caption }) {
    const dir = mkdtempSync(join(tmpdir(), 'telloffice-io-'));
    const csvPath = join(dir, 'prices.csv');
    writeFileSync(csvPath, 'Item,Price\r\nTea,4.5\r\nCake,3\r\n');
    await openHome(page, state, caption, 'Open a CSV file from Home');
    await page.locator('input[type=file]').setInputFiles(csvPath);
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await assertGridValue(page, 'Tea');
    await assertGridValue(page, '4.5');
    await caption('Download the sheet as CSV and as Excel');
    const csv = await downloadNamed(page, 'File', 'Download as CSV');
    const csvText = csv.bytes.toString('utf8').replace(/^\uFEFF/, '');
    if (!csvText.includes('Tea,4.5') || !csvText.includes('Cake,3')) throw new Error(`CSV download was ${csvText}`);
    const xlsx = await downloadNamed(page, 'File', 'Download as Excel (.xlsx)');
    await assertWorkbook(state, xlsx.bytes, ['Tea', 4.5, 'Cake', 3]);
    await caption('Import the Excel file again and confirm Tea is still there');
    await openHome(page, state, caption, 'Open the downloaded Excel file');
    const xlsxPath = join(dir, 'prices.xlsx');
    writeFileSync(xlsxPath, xlsx.bytes);
    await page.locator('input[type=file]').setInputFiles(xlsxPath);
    await assertGridValue(page, 'Tea');
    await blankFile(page, state, caption, 'Doc');
    const editor = await typeDoc(page, 'Exported sentence.');
    await editor.getByText('Exported sentence.').waitFor();
    const docx = await downloadNamed(page, 'File', 'Download as Word (.docx)');
    if (!unzipText(docx.bytes).includes('Exported sentence.')) throw new Error('Word download missed the sentence');
    const md = await downloadNamed(page, 'File', 'Download as Markdown (.md)');
    if (!md.bytes.toString('utf8').includes('Exported sentence.')) throw new Error('Markdown download missed the sentence');
    const html = await downloadNamed(page, 'File', 'Download as web page (.html)');
    if (!html.bytes.toString('utf8').includes('Exported sentence.')) throw new Error('HTML download missed the sentence');
    const txt = await downloadNamed(page, 'File', 'Download as plain text (.txt)');
    if (!txt.bytes.toString('utf8').includes('Exported sentence.')) throw new Error('Plain text download missed the sentence');
    const docxPath = join(dir, 'notes.docx');
    writeFileSync(docxPath, docx.bytes);
    await openHome(page, state, caption, 'Open the downloaded Word file');
    await page.locator('input[type=file]').setInputFiles(docxPath);
    await page.getByLabel('Document').getByText('Exported sentence.').waitFor();
    await blankFile(page, state, caption, 'Slides');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await page.locator('.sl-stage').getByText('Title', { exact: true }).dblclick();
    const box = page.getByLabel('Text of this part');
    await box.waitFor();
    await box.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Export deck');
    await page.keyboard.press('Escape');
    await page.getByRole('option', { name: 'Slide 1: Export deck' }).waitFor();
    const pptx = await downloadNamed(page, 'File', 'Download as PowerPoint (.pptx)');
    if (!unzipText(pptx.bytes).includes('Export deck')) throw new Error('PowerPoint file missed Export deck');
  },

  async 'convert-fill'({ page, state, caption }) {
    await caption('Convert Markdown to text and CSV to Excel, saving nothing');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    const before = await api(state, '/files');
    const txt = await api(state, '/convert?to=txt', {
      method: 'POST',
      headers: { 'x-file-name': 'note.md', 'content-type': 'application/octet-stream' },
      body: '# Title\n\nSome *words*.\n',
    });
    if (txt.status !== 200 || txt.body !== 'Title\nSome words.\n') throw new Error(`Convert text was ${JSON.stringify(txt.body)}`);
    const xlsx = await api(state, '/convert?to=xlsx', {
      method: 'POST',
      headers: { 'x-file-name': 'prices.csv', 'content-type': 'application/octet-stream' },
      body: 'Item,Price\r\nTea,4.5\r\n',
    });
    if (xlsx.status !== 200) throw new Error(`Convert to Excel status ${xlsx.status}`);
    const afterConvert = await api(state, '/files');
    if (afterConvert.body.length !== before.body.length) throw new Error('Convert saved a file');
    await assertWorkbook(state, xlsx.bytes, ['Tea', 4.5]);
    await caption('Fill a doc template and open the filled file');
    const made = await api(state, '/files', { json: { name: 'Letter', format: 'doc' } });
    if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id;
    const wrote = await api(state, `/tabs/${tab}/parts`, { json: { markdown: 'Dear {{name}},\n\nThank you.' } });
    if (wrote.status !== 200) throw new Error(`Write parts status ${wrote.status}`);
    const filled = await api(state, '/fill', { json: { template: made.body.id, data: { name: 'Ada' }, name: 'Letter to {{name}}' } });
    if (filled.status !== 201) throw new Error(`Fill status ${filled.status} ${JSON.stringify(filled.body)}`);
    const file = filled.body.files[0];
    if (file.name !== 'Letter to Ada') throw new Error(`Filled name was ${file.name}`);
    await page.goto(`${state.url}/f/${file.id}`, { waitUntil: 'networkidle' });
    await page.getByLabel('Document').getByText('Dear Ada,').waitFor();
    await page.getByLabel('Document').getByText('Thank you.').waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByLabel('Document').getByText('Dear Ada,').waitFor();
  },

  async 'home-prompt'({ page, state, caption }) {
    await openHome(page, state, caption, 'Send a Home prompt with Doc selected');
    await page.getByLabel('Describe what you need').fill('Write a short demo draft');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
    await caption('Reload and confirm the demo draft is still in the new file');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Demo draft' }).waitFor();
  },

  async restore({ page, caption }) {
    let server = await startIsolated();
    let fileUrl = '';
    try {
      await caption('Write a sentence, run the demo model, then restart the server');
      await page.goto(server.url, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Doc Reports, plans, letters and notes' }).click();
      await page.getByLabel('Document').waitFor();
      const editor = page.getByLabel('Document');
      await editor.click();
      await armSaveWatch(page);
      await page.keyboard.type('Keep this sentence.');
      await waitSavedAfterEdit(page);
      await page.getByLabel('Instruction for the agent').fill('Write a short demo draft');
      await page.getByRole('button', { name: 'Send' }).click();
      await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ timeout: 20000 });
      fileUrl = page.url();
      const dataDir = server.dataDir;
      await stopIsolated(server, { removeData: false });
      server = await startIsolated({ dataDir });
      await caption('Restore the version before the run and confirm the earlier sentence');
      if (!fileUrl) throw new Error('The file URL was not saved before the restart');
      await page.goto(`${server.url}${new URL(fileUrl).pathname}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Demo draft' }).waitFor();
      const activity = await openActivity(page);
      await activity.getByRole('button', { name: 'Restore the version before' }).click();
      await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ state: 'detached' });
      await page.getByLabel('Document').getByText('Keep this sentence.').waitFor();
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByLabel('Document').getByText('Keep this sentence.').waitFor();
      await page.getByRole('heading', { name: 'Demo draft' }).waitFor({ state: 'detached' });
    } finally {
      await stopIsolated(server, { removeData: true });
    }
  },

  async stop({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    await caption('Start a run and stop it before it finishes');
    await page.getByLabel('Instruction for the agent').fill('Write a short demo draft');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('button', { name: 'Stop the agent' }).click();
    const activity = await openActivity(page);
    await activity.getByText('Stopped before it finished.').waitFor({ timeout: 15000 });
    await caption('Reload and confirm the run is still marked stopped');
    await page.reload({ waitUntil: 'networkidle' });
    const again = await openActivity(page);
    await again.getByText('Stopped before it finished.').waitFor();
  },

  async 'docs-find'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Doc');
    const editor = await typeDoc(page, 'cat and Cat and catalog');
    await caption('Open find from the toolbar and count matches');
    await page.getByRole('button', { name: /Find and replace/ }).click();
    const bar = page.getByRole('search', { name: 'Find and replace' });
    await bar.waitFor();
    await page.getByLabel('Find', { exact: true }).fill('cat');
    const count = page.getByLabel('Match count', { exact: true });
    await count.filter({ hasText: /^1 of 3$/ }).waitFor();
    if (await page.locator('.findhit').count() !== 3) throw new Error(`Find highlights were ${await page.locator('.findhit').count()}, expected 3`);
    await page.getByRole('button', { name: 'Next match' }).click();
    await count.filter({ hasText: /^2 of 3$/ }).waitFor();
    await caption('Whole word and match case change the matches');
    await page.getByLabel('Whole word', { exact: true }).check();
    await count.filter({ hasText: /^1 of 2$/ }).waitFor();
    await page.getByLabel('Match case', { exact: true }).check();
    await count.filter({ hasText: /^1 of 1$/ }).waitFor();
    await page.keyboard.press('Escape');
    if (await bar.isVisible()) throw new Error('Escape did not close find');
    await caption('Ctrl+F opens find, a missing query shows No matches');
    await page.keyboard.press('Control+f');
    await bar.waitFor();
    await page.getByLabel('Find', { exact: true }).fill('zzz');
    await count.filter({ hasText: /^No matches$/ }).waitFor();
    await page.getByLabel('Find', { exact: true }).fill('cat');
    await page.getByLabel('Match case', { exact: true }).uncheck();
    await page.getByLabel('Whole word', { exact: true }).uncheck();
    await count.filter({ hasText: /^1 of 3$/ }).waitFor();
    await page.getByLabel('Replace', { exact: true }).fill('cats');
    await page.waitForTimeout(600);
    await caption('Replace one match and move to the next match after the replacement');
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Replace', exact: true }).click();
    await waitSavedAfterEdit(page);
    const once = (await editor.innerText()).replace(/\s+/g, ' ').trim();
    if (once !== 'cats and Cat and catalog') throw new Error(`After replace one the doc was ${JSON.stringify(once)}`);
    await count.filter({ hasText: /^2 of 3$/ }).waitFor();
    await page.getByRole('button', { name: /Undo your last edit/ }).click();
    await editor.getByText('cat and Cat and catalog').waitFor();
    await page.getByLabel('Replace', { exact: true }).click();
    await page.getByLabel('Replace', { exact: true }).fill('dog');
    await page.waitForTimeout(600);
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Replace all', exact: true }).click();
    await waitSavedAfterEdit(page);
    const replaced = (await editor.innerText()).replace(/\s+/g, ' ').trim();
    if (replaced !== 'dog and dog and dogalog') throw new Error(`After replace all the doc was ${JSON.stringify(replaced)}`);
    await page.getByRole('button', { name: /Undo your last edit/ }).click();
    await editor.getByText('cat and Cat and catalog').waitFor();
    await page.waitForTimeout(600);
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Replace all', exact: true }).click();
    await waitSavedAfterEdit(page);
    await page.reload({ waitUntil: 'networkidle' });
    await editor.getByText('dog and dog and dogalog').waitFor();
    await editor.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Say ');
    await page.keyboard.press('Control+B');
    await page.keyboard.type('hello');
    await page.keyboard.press('Control+B');
    await page.keyboard.type(' there');
    await page.waitForTimeout(600);
    await page.keyboard.press('Control+f');
    await page.getByLabel('Find', { exact: true }).fill('hello');
    await page.getByLabel('Replace', { exact: true }).fill('hi');
    await page.getByRole('button', { name: 'Replace', exact: true }).click();
    if (!(await editor.innerHTML()).includes('<strong>hi</strong>')) throw new Error(`Bold was lost after replace: ${await editor.innerHTML()}`);
  },

  async 'docs-page'({ page, state, caption }) {
    const box = target => target.locator('article.doc').evaluate(el => {
      const s = getComputedStyle(el), body = el.querySelector('.ProseMirror');
      return { width: parseFloat(s.width), padT: parseFloat(s.paddingTop), padR: parseFloat(s.paddingRight), padB: parseFloat(s.paddingBottom), padL: parseFloat(s.paddingLeft), content: body ? parseFloat(getComputedStyle(body).width) : 0 };
    });
    const assertBox = async (width, pad, label, target = page) => {
      const got = await box(target);
      for (const [k, want] of [['width', width], ['padT', pad], ['padR', pad], ['padB', pad], ['padL', pad], ['content', width - pad * 2]]) {
        if (Math.abs(got[k] - want) > 1) throw new Error(`${label} ${k} was ${got[k]}, expected ${want}`);
      }
    };
    const firstLine = target => target.evaluate(() => {
      const p = document.querySelector('[aria-label="Document"] p'), text = p?.textContent ?? '', node = p?.firstChild;
      if (!p || !node || node.nodeType !== Node.TEXT_NODE) return '';
      const r = document.createRange(); r.setStart(node, 0);
      let end = 0;
      for (let i = 1; i <= text.length; i++) { r.setEnd(node, i); if (r.getClientRects().length > 1) break; end = i; }
      return text.slice(0, end);
    });
    await caption('Create a doc and confirm the default Letter page');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    const made = await api(state, '/files', { json: { name: 'Page setup', format: 'doc' } });
    if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id;
    const line = 'The quarterly plan is ready for the board and this longer sentence must wrap at the same word on the page and on paper even when the sheet is landscape with unequal margins on the left and the right.';
    const wrote = await api(state, `/tabs/${tab}/parts`, { json: { parts: [{ type: 'paragraph', text: line }] } });
    if (wrote.status !== 200) throw new Error(`Write parts status ${wrote.status} ${JSON.stringify(wrote.body)}`);
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    const editor = page.getByLabel('Document');
    await editor.getByText(line, { exact: true }).waitFor();
    await assertBox(816, 96, 'Default Letter page');
    const defaultLine = await firstLine(page);
    if (!defaultLine || defaultLine === line || !line.startsWith(defaultLine)) throw new Error(`Default first line was ${JSON.stringify(defaultLine)}`);
    const wordSect = bytes => {
      const xml = unzipText(bytes);
      const sz = /<w:pgSz\b[^>]*>/.exec(xml)?.[0] ?? '', mar = /<w:pgMar\b[^>]*>/.exec(xml)?.[0] ?? '';
      const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
      return { w: attr(sz, 'w:w'), h: attr(sz, 'w:h'), orient: attr(sz, 'w:orient') || 'portrait', top: attr(mar, 'w:top'), right: attr(mar, 'w:right'), bottom: attr(mar, 'w:bottom'), left: attr(mar, 'w:left') };
    };
    const assertWord = (got, want, label) => {
      for (const k of ['w', 'h', 'orient', 'top', 'right', 'bottom', 'left']) if (got[k] !== want[k]) throw new Error(`${label} Word ${k} was ${got[k]}, expected ${want[k]}`);
    };
    const pdfBox = raw => {
      const m = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(Buffer.from(raw).toString('latin1'));
      if (!m) throw new Error('PDF had no MediaBox');
      return { w: Math.round(Number(m[3]) - Number(m[1])), h: Math.round(Number(m[4]) - Number(m[2])) };
    };
    const pdfLine = async raw => {
      const text = Buffer.from(raw).toString('latin1');
      const streams = [...text.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].map(m => { try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return m[1]; } });
      const map = new Map();
      for (const cmap of streams.filter(s => s.includes('begincmap'))) {
        for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) for (let i = parseInt(m[1], 16); i <= parseInt(m[2], 16); i++) map.set(i.toString(16).toUpperCase().padStart(m[1].length, '0'), String.fromCharCode(parseInt(m[3], 16) + i - parseInt(m[1], 16)));
        for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(m[1].toUpperCase(), String.fromCharCode(parseInt(m[2], 16)));
      }
      const decode = hex => {
        const key = hex.toUpperCase();
        if (map.has(key)) return map.get(key);
        const width = [...map.keys()][0]?.length ?? 2;
        let out = '';
        for (let i = 0; i < key.length; i += width) out += map.get(key.slice(i, i + width)) ?? '';
        return out;
      };
      const content = streams.find(s => s.includes('BT') && s.includes('Tj')) ?? '';
      let y = null, line = '';
      for (const m of content.matchAll(/(?:1 0 0 -1 [\d.\-]+ ([\d.\-]+) Tm)|<([0-9A-Fa-f]+)>\s*Tj/g)) {
        if (m[1] !== undefined) { if (y === null) y = m[1]; else if (m[1] !== y) break; }
        if (m[2]) line += decode(m[2]);
      }
      return line.trimEnd();
    };
    const htmlPdf = async html => {
      const dir = mkdtempSync(join(tmpdir(), 'telloffice-page-html-'));
      const file = join(dir, 'page.html');
      writeFileSync(file, html);
      const tab = await page.context().newPage();
      await tab.goto(`file://${file}`, { waitUntil: 'load' });
      await tab.evaluate(() => document.fonts.ready);
      const raw = await tab.pdf({ preferCSSPageSize: true });
      await tab.close();
      return raw;
    };
    const thumbBox = async () => {
      const card = page.locator(`a[aria-label="Open Page setup"][href="/f/${made.body.id}"]`);
      await card.scrollIntoViewIfNeeded();
      return card.evaluate(node => {
        const thumb = node.querySelector('.thumb'), el = node.querySelector('.pm');
        const box = thumb.getBoundingClientRect(), r = el.getBoundingClientRect(), s = getComputedStyle(el);
        return { tw: box.width, w: r.width, h: r.height, padT: parseFloat(s.paddingTop), padR: parseFloat(s.paddingRight), padB: parseFloat(s.paddingBottom), padL: parseFloat(s.paddingLeft), styled: !!el.getAttribute('style') };
      });
    };
    await caption('A doc with no setting keeps today\'s Word, HTML and thumbnail');
    const defaultDocx = await downloadNamed(page, 'File', 'Download as Word (.docx)');
    assertWord(wordSect(defaultDocx.bytes), { w: '12240', h: '15840', orient: 'portrait', top: '1440', right: '1440', bottom: '1440', left: '1440' }, 'Default');
    const defaultHtml = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8');
    if (!defaultHtml.includes('body{max-width:6.5in;margin:1in auto;padding:0 24px;font:12pt/1.5 Georgia,serif;color:#222}')) throw new Error('Default HTML download lost today\'s body CSS');
    await page.goto(state.url, { waitUntil: 'networkidle' });
    const defaultThumb = await thumbBox();
    if (defaultThumb.styled) throw new Error('Default thumbnail had a custom page style');
    if (Math.abs(defaultThumb.padT / defaultThumb.tw - 0.11) > 0.005) throw new Error(`Default thumbnail top inset was ${defaultThumb.padT / defaultThumb.tw}`);
    if (Math.abs(defaultThumb.padL / defaultThumb.tw - 0.10) > 0.005) throw new Error(`Default thumbnail left inset was ${defaultThumb.padL / defaultThumb.tw}`);
    if (Math.abs(defaultThumb.w / defaultThumb.tw - 0.70) > 0.01) throw new Error(`Default thumbnail paper width was ${defaultThumb.w / defaultThumb.tw}`);
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    await editor.getByText(line, { exact: true }).waitFor();
    await caption('Change page setup by hand to A4 portrait with 0.75 inch margins');
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Page setup', exact: true }).click();
    await page.getByRole('heading', { name: 'Page setup', exact: true }).waitFor();
    await page.locator('#page-size').selectOption('a4');
    await page.locator('#page-orient').selectOption('portrait');
    for (const id of ['#page-top', '#page-bottom', '#page-left', '#page-right']) await page.locator(id).fill('0.75');
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await waitSavedAfterEdit(page);
    const a4w = 594.96 * 96 / 72, a4h = 841.92 * 96 / 72;
    const pdfFirst = async () => {
      const raw = Buffer.from(await page.pdf({ preferCSSPageSize: true })).toString('latin1');
      const streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].map(m => { try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return m[1]; } });
      const map = new Map();
      for (const cmap of streams.filter(s => s.includes('begincmap'))) {
        for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) for (let i = parseInt(m[1], 16); i <= parseInt(m[2], 16); i++) map.set(i.toString(16).toUpperCase().padStart(m[1].length, '0'), String.fromCharCode(parseInt(m[3], 16) + i - parseInt(m[1], 16)));
        for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(m[1].toUpperCase(), String.fromCharCode(parseInt(m[2], 16)));
      }
      const block = /BT([\s\S]*?)ET/.exec(streams.find(s => s.includes('BT') && s.includes('Tj')) ?? '')?.[1] ?? '';
      return [...block.matchAll(/<([0-9A-Fa-f]+)>/g)].map(m => map.get(m[1].toUpperCase()) ?? '').join('').trimEnd();
    };
    await assertBox(a4w, 72, 'Hand A4 portrait');
    const handLine = await firstLine(page);
    if (!handLine || handLine === defaultLine) throw new Error(`Hand A4 first line stayed ${JSON.stringify(handLine)}`);
    await caption('Hand A4 Word, HTML PDF and Home thumbnail follow the page setup');
    assertWord(wordSect((await downloadNamed(page, 'File', 'Download as Word (.docx)')).bytes), { w: '11906', h: '16838', orient: 'portrait', top: '1080', right: '1080', bottom: '1080', left: '1080' }, 'Hand A4');
    const editorPrint = await pdfLine(await page.pdf({ preferCSSPageSize: true }));
    const handHtml = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8');
    if (!handHtml.includes('@page{size:594.96pt 841.92pt;margin:0.75in 0.75in 0.75in 0.75in}')) throw new Error('Hand A4 HTML missed the print page CSS');
    const handHtmlPdf = await htmlPdf(handHtml);
    const handBox = pdfBox(handHtmlPdf);
    if (handBox.w !== 595 || handBox.h !== 842) throw new Error(`Hand A4 HTML PDF size was ${handBox.w}x${handBox.h}`);
    const handHtmlLine = await pdfLine(handHtmlPdf);
    if (!editorPrint || handHtmlLine !== editorPrint) throw new Error(`Hand A4 wrap editor ${JSON.stringify(editorPrint)} HTML ${JSON.stringify(handHtmlLine)}`);
    let mine;
    for (let i = 0; i < 20; i++) {
      const listed = await api(state, '/files');
      mine = (listed.body ?? []).find(f => f.id === made.body.id);
      if (mine?.page?.size === 'a4' && mine?.page?.orientation === 'portrait') break;
      if (i === 19) throw new Error(`Listed page setup was ${JSON.stringify(mine?.page)}`);
      await page.waitForTimeout(250);
    }
    if (!Array.isArray(mine?.thumb)) throw new Error(`Custom-page thumb was not an array: ${JSON.stringify(mine?.thumb)}`);
    const db = new DatabaseSync(`${state.dataDir}/telloffice.db`);
    db.exec('PRAGMA busy_timeout = 4000');
    db.prepare('UPDATE documents SET thumb = ? WHERE tab_id = ?').run(JSON.stringify([{ t: 'paragraph', text: line.slice(0, 160) }]), tab);
    db.close();
    await page.goto(state.url, { waitUntil: 'networkidle' });
    const handThumb = await thumbBox();
    if (!handThumb.styled) throw new Error('Home thumbnail ignored a page map whose thumb was an old line array');
    if (Math.abs(handThumb.w / handThumb.h - 210 / 297) > 0.02) throw new Error(`Hand A4 thumbnail aspect was ${handThumb.w / handThumb.h}`);
    if (Math.abs(handThumb.padL / handThumb.w - 0.75 / (210 / 25.4)) > 0.02) throw new Error(`Hand A4 thumbnail left inset was ${handThumb.padL / handThumb.w}`);
    if (Math.abs(handThumb.padT / handThumb.h - 0.75 / (297 / 25.4)) > 0.02) throw new Error(`Hand A4 thumbnail top inset was ${handThumb.padT / handThumb.h}`);
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    await editor.getByText(line, { exact: true }).waitFor();
    await caption('Change page setup through the agent path to A4 landscape with 0.5 inch margins');
    const agent = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_page', input: { orientation: 'landscape', margin: 0.5 } }] } });
    if (agent.status !== 200) throw new Error(`set_page status ${agent.status} ${JSON.stringify(agent.body)}`);
    await page.waitForFunction(want => Math.abs(parseFloat(getComputedStyle(document.querySelector('article.doc')).width) - want) < 1, a4h);
    await assertBox(a4h, 48, 'Agent A4 landscape');
    const agentLine = await firstLine(page);
    if (!agentLine || agentLine === handLine) throw new Error(`Agent landscape first line stayed ${JSON.stringify(agentLine)}`);
    await caption('Agent A4 landscape Word, HTML PDF and Home thumbnail follow the page setup');
    assertWord(wordSect((await downloadNamed(page, 'File', 'Download as Word (.docx)')).bytes), { w: '16838', h: '11906', orient: 'landscape', top: '720', right: '720', bottom: '720', left: '720' }, 'Agent landscape');
    const landHtml = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8');
    const landHtmlPdf = await htmlPdf(landHtml);
    const landBox = pdfBox(landHtmlPdf);
    if (landBox.w !== 842 || landBox.h !== 595) throw new Error(`Agent landscape HTML PDF size was ${landBox.w}x${landBox.h}`);
    const landEditorPrint = await pdfLine(await page.pdf({ preferCSSPageSize: true }));
    const landHtmlLine = await pdfLine(landHtmlPdf);
    if (!landEditorPrint || landHtmlLine !== landEditorPrint) throw new Error(`Agent landscape wrap editor ${JSON.stringify(landEditorPrint)} HTML ${JSON.stringify(landHtmlLine)}`);
    let landMine;
    for (let i = 0; i < 20; i++) {
      const landListed = await api(state, '/files');
      landMine = (landListed.body ?? []).find(f => f.id === made.body.id);
      if (landMine?.page?.orientation === 'landscape') break;
      if (i === 19) throw new Error(`Listed landscape page was ${JSON.stringify(landMine?.page)}`);
      await page.waitForTimeout(250);
    }
    if (!Array.isArray(landMine?.thumb)) throw new Error(`Landscape thumb was not an array: ${JSON.stringify(landMine?.thumb)}`);
    await page.goto(state.url, { waitUntil: 'networkidle' });
    const landThumb = await thumbBox();
    if (Math.abs(landThumb.w / landThumb.h - 297 / 210) > 0.02) throw new Error(`Agent landscape thumbnail aspect was ${landThumb.w / landThumb.h}`);
    if (Math.abs(landThumb.padL / landThumb.w - 0.5 / (297 / 25.4)) > 0.02) throw new Error(`Agent landscape thumbnail left inset was ${landThumb.padL / landThumb.w}`);
    if (Math.abs(landThumb.padT / landThumb.h - 0.5 / (210 / 25.4)) > 0.02) throw new Error(`Agent landscape thumbnail top inset was ${landThumb.padT / landThumb.h}`);
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    await editor.getByText(line, { exact: true }).waitFor();
    await caption('A second editor shows the same page width and margins');
    const other = await page.context().newPage();
    await other.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    await other.getByLabel('Document').getByText(line, { exact: true }).waitFor();
    await assertBox(a4h, 48, 'Second editor', other);
    await other.close();
    await caption('Print A4 landscape to PDF and match the first screen line');
    const landScreen = await firstLine(page), landPdf = await pdfFirst();
    if (!landScreen || landPdf !== landScreen.trimEnd()) throw new Error(`A4 landscape wrap screen ${JSON.stringify(landScreen)} PDF ${JSON.stringify(landPdf)}`);
    const portrait = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_page', input: { orientation: 'portrait', top: 0.5, right: 1.75, bottom: 1.25, left: 0.35 } }] } });
    if (portrait.status !== 200) throw new Error(`portrait set_page status ${portrait.status}`);
    await page.waitForFunction(want => Math.abs(parseFloat(getComputedStyle(document.querySelector('article.doc')).width) - want) < 1, a4w);
    const portScreen = await firstLine(page), portPdf = await pdfFirst();
    if (!portScreen || portPdf !== portScreen.trimEnd()) throw new Error(`A4 portrait wrap screen ${JSON.stringify(portScreen)} PDF ${JSON.stringify(portPdf)}`);
    assertWord(wordSect((await downloadNamed(page, 'File', 'Download as Word (.docx)')).bytes), { w: '11906', h: '16838', orient: 'portrait', top: '720', right: '2520', bottom: '1800', left: '504' }, 'Unequal margins');
    await caption('Undo the agent change and confirm the hand page setup returns');
    await page.waitForTimeout(600);
    const activity = await openActivity(page);
    await armSaveWatch(page);
    await activity.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await page.waitForFunction(want => Math.abs(parseFloat(getComputedStyle(document.querySelector('article.doc')).width) - want) < 1, a4h);
    await activity.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await page.waitForFunction(want => Math.abs(parseFloat(getComputedStyle(document.querySelector('article.doc')).width) - want) < 1, a4w);
    await statusOf(page).filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
    await assertBox(a4w, 72, 'Undo A4 portrait');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.getByText(line, { exact: true }).waitFor();
    await assertBox(a4w, 72, 'Reload A4 portrait');
    const read = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'read_page', input: {} }] } });
    if (read.status !== 200) throw new Error(`read_page status ${read.status} ${JSON.stringify(read.body)}`);
    const message = read.body.results?.[0]?.message ?? '';
    if (message !== 'A4, portrait, margins 0.75 in top, 0.75 in right, 0.75 in bottom, 0.75 in left') throw new Error(`read_page after reload was ${JSON.stringify(message)}`);
    const bad = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_page', input: { size: 'Legal' } }] } });
    if (bad.status !== 400) throw new Error(`Invalid set_page status ${bad.status}`);
  },

  async 'docs-break'({ page, state, caption }) {
    const marker = () => page.locator('[aria-label="Document"] [data-break="page"]');
    const pagesOf = raw => {
      const text = Buffer.from(raw).toString('latin1');
      const streams = [...text.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].map(m => { try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return m[1]; } });
      const map = new Map();
      for (const cmap of streams.filter(s => s.includes('begincmap'))) {
        for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) for (let i = parseInt(m[1], 16); i <= parseInt(m[2], 16); i++) map.set(i.toString(16).toUpperCase().padStart(m[1].length, '0'), String.fromCharCode(parseInt(m[3], 16) + i - parseInt(m[1], 16)));
        for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(m[1].toUpperCase(), String.fromCharCode(parseInt(m[2], 16)));
      }
      const decode = hex => { const key = hex.toUpperCase(); if (map.has(key)) return map.get(key); const width = [...map.keys()][0]?.length ?? 2; let out = ''; for (let i = 0; i < key.length; i += width) out += map.get(key.slice(i, i + width)) ?? ''; return out; };
      return streams.filter(s => s.includes('BT') && s.includes('Tj')).map(s => [...s.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map(m => decode(m[1])).join('').replace(/\s+/g, ' ').trim()).filter(Boolean);
    };
    const assertSplit = (pages, label) => {
      if (pages.length < 2) throw new Error(`${label} printed ${pages.length} page(s)`);
      if (!pages[0].includes('BEFORE PAGE') || pages[0].includes('AFTER PAGE')) throw new Error(`${label} page 1 was ${JSON.stringify(pages[0])}`);
      if (!pages[1].includes('AFTER PAGE') || pages[1].includes('BEFORE PAGE')) throw new Error(`${label} page 2 was ${JSON.stringify(pages[1])}`);
    };
    await caption('Create a doc and insert a page break from Insert > Page break');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    const made = await api(state, '/files', { json: { name: 'Page break', format: 'doc' } });
    if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id;
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    const editor = page.getByLabel('Document');
    await editor.click();
    await armSaveWatch(page);
    await page.keyboard.type('BEFORE PAGE');
    await waitSavedAfterEdit(page);
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await armSaveWatch(page);
    await page.getByRole('menuitem', { name: /^Page break/ }).click();
    await waitSavedAfterEdit(page);
    await marker().waitFor();
    if (await marker().count() !== 1) throw new Error(`Hand insert showed ${await marker().count()} markers`);
    const label = marker().getByText('Page break', { exact: true });
    await label.waitFor();
    const box = await label.boundingBox();
    if (!box || box.width < 8 || box.height < 8) throw new Error(`Page break label box was ${JSON.stringify(box)}`);
    if ((await label.innerText()) !== 'Page break') throw new Error(`Page break label text was ${JSON.stringify(await label.innerText())}`);
    await editor.click();
    await armSaveWatch(page);
    await page.keyboard.type('AFTER PAGE');
    await waitSavedAfterEdit(page);
    await editor.getByText('BEFORE PAGE', { exact: true }).waitFor();
    await editor.getByText('AFTER PAGE', { exact: true }).waitFor();
    await caption('Print Letter, A4, portrait and landscape and read each page from page.pdf()');
    const setups = [
      { size: 'Letter', orientation: 'portrait', label: 'Letter portrait' },
      { size: 'Letter', orientation: 'landscape', label: 'Letter landscape' },
      { size: 'A4', orientation: 'portrait', label: 'A4 portrait' },
      { size: 'A4', orientation: 'landscape', label: 'A4 landscape' },
    ];
    for (const setup of setups) {
      const changed = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_page', input: { size: setup.size, orientation: setup.orientation } }] } });
      if (changed.status !== 200) throw new Error(`${setup.label} set_page status ${changed.status}`);
      await page.waitForTimeout(200);
      assertSplit(pagesOf(await page.pdf({ preferCSSPageSize: true })), setup.label);
    }
    await caption('Insert a second break with Ctrl+Enter, then undo that insert');
    await editor.click();
    await page.keyboard.press('Control+End');
    await page.waitForTimeout(600);
    await armSaveWatch(page);
    await page.keyboard.press('Control+Enter');
    await waitSavedAfterEdit(page);
    if (await marker().count() !== 2) throw new Error(`Ctrl+Enter marker count was ${await marker().count()}`);
    await page.waitForTimeout(600);
    await armSaveWatch(page);
    await page.keyboard.press('Control+Z');
    await waitSavedAfterEdit(page);
    if (await marker().count() !== 1) throw new Error(`Undo left ${await marker().count()} markers`);
    await caption('Read, remove and restore the break through the agent tools');
    const listed = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'read_document', input: {} }] } });
    const listing = listed.body.results?.[0]?.message ?? '';
    if (!listing.includes('page_break') || !listing.includes('BEFORE PAGE') || !listing.includes('AFTER PAGE')) throw new Error(`read_document was ${JSON.stringify(listing)}`);
    const parts = (await api(state, `/tabs/${tab}/parts`)).body.parts;
    if (parts.map(p => p.type).join() !== 'paragraph,page_break,paragraph') throw new Error(`Parts were ${JSON.stringify(parts.map(p => p.type))}`);
    const br = parts.find(p => p.type === 'page_break');
    const gone = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'delete_blocks', input: { ids: [br.id] } }] } });
    if (gone.status !== 200) throw new Error(`delete_blocks status ${gone.status}`);
    await marker().waitFor({ state: 'detached' });
    const back = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'insert_blocks', input: { after: parts[0].id, blocks: [{ type: 'page_break' }] } }] } });
    if (back.status !== 200) throw new Error(`insert_blocks status ${back.status}`);
    await marker().waitFor();
    await caption('Word export writes a page break and Word import restores it');
    const docx = await downloadNamed(page, 'File', 'Download as Word (.docx)');
    if (!unzipText(docx.bytes).includes('w:type="page"')) throw new Error('Word export missed w:type="page"');
    const html = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8');
    if (!html.includes('data-break="page"') || !html.includes('break-after:page')) throw new Error('HTML download missed the page-break markup or print CSS');
    const htmlPages = pagesOf(await (async () => {
      const dir = mkdtempSync(join(tmpdir(), 'telloffice-break-html-')), file = join(dir, 'page.html');
      writeFileSync(file, html);
      const tabPage = await page.context().newPage();
      await tabPage.goto(`file://${file}`, { waitUntil: 'load' });
      const raw = await tabPage.pdf({ preferCSSPageSize: true });
      await tabPage.close();
      return raw;
    })());
    assertSplit(htmlPages, 'HTML');
    const md = (await downloadNamed(page, 'File', 'Download as Markdown (.md)')).bytes.toString('utf8');
    if (md !== 'BEFORE PAGE\n\n<!-- page-break -->\n\nAFTER PAGE\n') throw new Error(`Markdown was ${JSON.stringify(md)}`);
    const txt = (await downloadNamed(page, 'File', 'Download as plain text (.txt)')).bytes.toString('utf8');
    if (txt !== 'BEFORE PAGE\n\n[page break]\n\nAFTER PAGE') throw new Error(`Plain text was ${JSON.stringify(txt)}`);
    await caption('A doc with no break downloads the same plain text as main');
    const plain = await api(state, '/files', { json: { name: 'No break text', format: 'doc' } });
    await api(state, `/tabs/${plain.body.tabs[0].id}/parts`, { json: { parts: [{ type: 'paragraph', text: 'Line one' }, { type: 'paragraph', text: 'Line two' }] } });
    await page.goto(`${state.url}/f/${plain.body.id}`, { waitUntil: 'networkidle' });
    await page.getByLabel('Document').getByText('Line two', { exact: true }).waitFor();
    const plainTxt = (await downloadNamed(page, 'File', 'Download as plain text (.txt)')).bytes.toString('utf8');
    if (plainTxt !== 'Line one\n\nLine two') throw new Error(`No-break plain text was ${JSON.stringify(plainTxt)}`);
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    await marker().waitFor();
    await caption('A second editor shows the marker, then reload keeps it');
    const other = await page.context().newPage();
    await other.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    await other.locator('[aria-label="Document"] [data-break="page"]').waitFor();
    await other.close();
    await page.reload({ waitUntil: 'networkidle' });
    await marker().waitFor();
    await editor.getByText('BEFORE PAGE', { exact: true }).waitFor();
    await editor.getByText('AFTER PAGE', { exact: true }).waitFor();
    const dir = mkdtempSync(join(tmpdir(), 'telloffice-break-docx-')), path = join(dir, 'break.docx');
    writeFileSync(path, docx.bytes);
    await page.goto(state.url, { waitUntil: 'networkidle' });
    await page.locator('input[type=file]').setInputFiles(path);
    await page.getByLabel('Document').locator('[data-break="page"]').waitFor();
    await page.getByLabel('Document').getByText('BEFORE PAGE', { exact: true }).waitFor();
    await page.getByLabel('Document').getByText('AFTER PAGE', { exact: true }).waitFor();
    const fileId = /\/f\/([^/?#]+)/.exec(page.url())?.[1];
    if (!fileId) throw new Error(`Imported file url was ${page.url()}`);
    const file = (await api(state, `/files/${fileId}`)).body;
    const importedParts = (await api(state, `/tabs/${file.tabs[0].id}/parts`)).body.parts;
    if (importedParts.map(p => p.type).join() !== 'paragraph,page_break,paragraph') throw new Error(`Imported parts were ${JSON.stringify(importedParts.map(p => ({ type: p.type, text: p.text })))}`);
    if (importedParts[0].text !== 'BEFORE PAGE' || importedParts[2].text !== 'AFTER PAGE') throw new Error(`Imported text was ${JSON.stringify(importedParts.map(p => p.text))}`);
    await caption('A break inside a list is stored after the list and shown by read_document');
    const nested = await api(state, '/files', { json: { name: 'Nested break', format: 'doc' } });
    await api(state, `/tabs/${nested.body.tabs[0].id}/parts`, { json: { parts: [{ type: 'bullet_list', items: ['Keep item'] }] } });
    await page.goto(`${state.url}/f/${nested.body.id}`, { waitUntil: 'networkidle' });
    await page.getByLabel('Document').getByText('Keep item', { exact: true }).click();
    await armSaveWatch(page);
    await page.keyboard.press('Control+Enter');
    await waitSavedAfterEdit(page);
    const nestedParts = (await api(state, `/tabs/${nested.body.tabs[0].id}/parts`)).body.parts;
    if (nestedParts[0]?.type !== 'bullet_list' || nestedParts[1]?.type !== 'page_break') throw new Error(`Nested parts were ${JSON.stringify(nestedParts.map(p => p.type))}`);
    const nestedRead = await api(state, `/tabs/${nested.body.tabs[0].id}/changes`, { json: { changes: [{ tool: 'read_document', input: {} }] } });
    if (!(nestedRead.body.results?.[0]?.message ?? '').includes('page_break')) throw new Error(`Nested read_document was ${JSON.stringify(nestedRead.body.results?.[0]?.message)}`);
  },

  async 'docs-pages'({ page, state, caption }) {
    const pagesOf = raw => {
      const text = Buffer.from(raw).toString('latin1');
      const n = (text.match(/\/Type\s*\/Page[^s]/g) || []).length;
      const streams = [...text.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].map(m => { const buf = Buffer.from(m[1], 'latin1'); return buf[0] === 0x78 ? inflateSync(buf).toString('latin1') : m[1]; });
      const map = new Map();
      for (const cmap of streams.filter(s => s.includes('begincmap'))) {
        for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) for (let i = parseInt(m[1], 16); i <= parseInt(m[2], 16); i++) map.set(i.toString(16).toUpperCase().padStart(m[1].length, '0'), String.fromCharCode(parseInt(m[3], 16) + i - parseInt(m[1], 16)));
        for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(m[1].toUpperCase(), String.fromCharCode(parseInt(m[2], 16)));
      }
      const decode = hex => { const key = hex.toUpperCase(); if (map.has(key)) return map.get(key); const width = [...map.keys()][0]?.length ?? 2; let out = ''; for (let i = 0; i < key.length; i += width) out += map.get(key.slice(i, i + width)) ?? ''; return out; };
      const texts = streams.filter(s => s.includes('-.23999999')).map(s => { const items = []; let y = 0, t = ''; for (const m of s.matchAll(/(?:1 0 0 -1 [\d.\-]+ ([\d.\-]+) Tm)|<([0-9A-Fa-f]+)>\s*Tj/g)) { if (m[1] !== undefined) { if (t) items.push({ y, text: t }); y = Number(m[1]); t = ''; } if (m[2]) t += decode(m[2]); } if (t) items.push({ y, text: t }); return (items.sort((a, b) => a.y - b.y)[0]?.text ?? '').replace(/\s+/g, ' ').trim(); });
      return texts.length === n ? texts : texts.slice(0, n);
    };
    const screenPages = async () => page.evaluate(() => {
      const article = document.querySelector('article.doc');
      const gaps = [...article.querySelectorAll('.pgap')];
      const pages = Array.from({ length: Math.max(1, Number(article.dataset.pages || 1)) }, () => []);
      const place = (top, text) => { let n = 0; for (const gap of gaps) if (gap.getBoundingClientRect().bottom <= top + 1) n++; (pages[n] ??= []).push(text); };
      const firstLine = node => { const text = node.textContent ?? '', range = document.createRange(); range.selectNodeContents(node); const rects = [...range.getClientRects()].filter(r => r.height); if (rects.length <= 1) return text.trim(); let lo = 0, hi = text.length; while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); range.setStart(node, 0); range.setEnd(node, mid); if ((range.getClientRects()[0]?.top ?? 0) <= rects[0].top + 1) lo = mid; else hi = mid - 1; } return text.slice(0, lo).trim(); };
      const walker = document.createTreeWalker(article.querySelector('[aria-label="Document"]'), NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = firstLine(node);
        if (!text || text === 'Page break') continue;
        const range = document.createRange(); range.selectNodeContents(node);
        place(range.getBoundingClientRect().top, text);
      }
      const cs = getComputedStyle(article), maxH = parseFloat(cs.getPropertyValue('--page-ch')) || 864;
      const imgs = [...article.querySelectorAll('img')].map(img => { const r = img.getBoundingClientRect(); return { h: r.height, hit: gaps.some(g => r.bottom > g.getBoundingClientRect().top + 1 && r.top < g.getBoundingClientRect().bottom - 1) }; });
      return { count: Number(article.dataset.pages || 0), gaps: gaps.length, first: pages.map(p => p[0] ?? ''), status: document.querySelector('.wc')?.textContent ?? '', inside: [...article.querySelectorAll('td .pgap, th .pgap')].some(gap => (gap.closest('tr')?.getBoundingClientRect().height ?? 0) <= maxH + 1), imgs, maxH };
    });
    const assertMatch = async label => {
      await page.waitForFunction(() => Number(document.querySelector('article.doc')?.dataset.pages) >= 1);
      await page.waitForTimeout(280); await page.evaluate(() => Promise.all([...document.images].map(img => img.decode?.() ?? 0)));
      const screen = await screenPages();
      const pdf = pagesOf(await page.pdf({ preferCSSPageSize: true }));
      if (screen.inside) throw new Error(`${label} placed a page gap inside a table cell`);
      if (screen.count !== pdf.length) throw new Error(`${label} screen pages ${screen.count} PDF pages ${pdf.length}`);
      if (screen.gaps !== Math.max(0, pdf.length - 1)) throw new Error(`${label} gap count ${screen.gaps}`);
      for (let i = 0; i < pdf.length; i++) {
        const a = (screen.first[i] ?? '').replace(/\s+/g, ' ').trim(), b = (pdf[i] ?? '').replace(/\s+/g, ' ').trim();
        if (a !== b) throw new Error(`${label} page ${i + 1} first text screen ${JSON.stringify(screen.first[i])} PDF ${JSON.stringify(pdf[i] ?? '')}`);
      }
      if (screen.imgs.some(img => img.h > screen.maxH + 1 || img.hit)) throw new Error(`${label} image painted outside the page box`);
      return screen;
    };
    const paras = (n, stem) => Array.from({ length: n }, (_, i) => ({ type: 'paragraph', text: `${stem}${String(i + 1).padStart(2, '0')} Letter page line.` }));
    const tall = n => Array.from({ length: n }, (_, i) => `Tall line ${i + 1}`).join('\n');
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', svg = (w, h) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#8899aa"/></svg>`).toString('base64')}`;
    const cases = [
      { name: 'Letter portrait', parts: paras(40, 'P'), status: 'Page 1 of 2 · 160 words', pages: 2 },
      { name: 'Letter landscape', setup: { size: 'Letter', orientation: 'landscape', margin: 0.75 }, parts: paras(40, 'P') },
      { name: 'A4 portrait', setup: { size: 'A4', orientation: 'portrait', margin: 0.75 }, parts: paras(40, 'P') },
      { name: 'A4 landscape', setup: { size: 'A4', orientation: 'landscape', margin: 0.5 }, parts: paras(40, 'P') },
      { name: 'A4 unequal margins', setup: { size: 'A4', orientation: 'portrait', top: 0.5, right: 1.75, bottom: 1.25, left: 0.35 }, parts: paras(40, 'P') },
      { name: 'Headings', parts: Array.from({ length: 28 }, (_, i) => i % 5 === 0 ? { type: 'heading', level: 2, text: `H${String(i + 1).padStart(2, '0')} Heading` } : { type: 'paragraph', text: `P${String(i + 1).padStart(2, '0')} Body line with extra words so wrap can happen.` }) },
      { name: 'List', parts: [...paras(18, 'P'), { type: 'bullet_list', items: Array.from({ length: 40 }, (_, i) => `L${String(i + 1).padStart(2, '0')} list item`) }] },
      { name: 'Table', parts: [...paras(20, 'P'), { type: 'table', header: false, rows: Array.from({ length: 40 }, (_, i) => [`R${i + 1}A`, `R${i + 1}B`]) }] },
      { name: 'Tall mid', tall: true, parts: [{ type: 'paragraph', text: 'Before tall row' }, { type: 'table', header: false, rows: [[tall(80)]] }, { type: 'paragraph', text: 'After tall row' }] },
      { name: 'Tall top', tall: true, parts: [{ type: 'table', header: false, rows: [[tall(80)]] }, { type: 'paragraph', text: 'After tall row' }] },
      { name: 'Tall after break', tall: true, parts: [{ type: 'paragraph', text: 'BEFORE PAGE' }, { type: 'page_break' }, { type: 'table', header: false, rows: [[tall(80)]] }, { type: 'paragraph', text: 'After tall row' }] },
      { name: 'Image', parts: [...paras(32, 'P'), { type: 'image', url: PNG, alt: 'DotPic', caption: 'IMG1 caption', width: '120px' }, { type: 'paragraph', text: 'After image' }] },
      { name: 'Mid image', parts: [{ type: 'paragraph', text: 'Before mid image' }, { type: 'image', url: svg(200, 1000), alt: 'MidPic', width: '200px' }, { type: 'paragraph', text: 'After mid image' }] },
      { name: 'Tall image', parts: [{ type: 'paragraph', text: 'Before huge image' }, { type: 'image', url: svg(200, 3500), alt: 'HugePic', width: '200px' }, { type: 'paragraph', text: 'After huge image' }] },
      { name: 'Manual break', parts: [{ type: 'paragraph', text: 'BEFORE PAGE' }, { type: 'page_break' }, { type: 'paragraph', text: 'AFTER PAGE' }], status: 'Page 1 of 2 · 4 words', pages: 2, first: ['BEFORE PAGE', 'AFTER PAGE'] },
    ];
    await caption('Generated docs match page.pdf page counts and first text');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    let breakFile;
    for (const doc of cases) {
      const made = await api(state, '/files', { json: { name: doc.name, format: 'doc' } });
      if (made.status !== 201) throw new Error(`${doc.name} create status ${made.status}`);
      const tab = made.body.tabs[0].id;
      const put = await api(state, `/tabs/${tab}/parts`, { json: { parts: doc.parts } });
      if (put.status !== 200) throw new Error(`${doc.name} parts status ${put.status}`);
      if (doc.setup) {
        const set = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_page', input: doc.setup }] } });
        if (set.status !== 200) throw new Error(`${doc.name} set_page status ${set.status}`);
      }
      await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
      await page.getByLabel('Document').waitFor();
      const screen = await assertMatch(doc.name);
      if (doc.pages && screen.count !== doc.pages) throw new Error(`${doc.name} page count was ${screen.count}`);
      if (doc.status && screen.status !== doc.status) throw new Error(`${doc.name} status was ${JSON.stringify(screen.status)}`);
      if (doc.first && (screen.first[0] !== doc.first[0] || screen.first[1] !== doc.first[1])) throw new Error(`${doc.name} first text was ${JSON.stringify(screen.first)}`);
      if (doc.name === 'Letter portrait') {
        const gap = await page.locator('article.doc .pgap').first().boundingBox();
        if (!gap || gap.height < 20) throw new Error(`Letter gap box was ${JSON.stringify(gap)}`);
      }
      if (doc.name === 'A4 landscape' && screen.status !== `Page 1 of ${screen.count} · 160 words`) throw new Error(`A4 landscape status was ${JSON.stringify(screen.status)}`);
      if (doc.name === 'Manual break') breakFile = { id: made.body.id, tab };
    }
    await caption('A manual page break starts the next screen page');
    await page.goto(`${state.url}/f/${breakFile.id}`, { waitUntil: 'networkidle' });
    await page.getByLabel('Document').getByText('AFTER PAGE', { exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.wc')?.textContent === 'Page 2 of 2 · 4 words');
    await caption('Typing updates the page count, and a second editor shows the same count');
    await page.keyboard.press('Control+End');
    await armSaveWatch(page);
    await page.keyboard.type(' MORE');
    await waitSavedAfterEdit(page);
    await page.waitForFunction(() => document.querySelector('.wc')?.textContent === 'Page 2 of 2 · 5 words');
    const stored = (await api(state, `/tabs/${breakFile.tab}/parts`)).body.parts;
    if (stored.map(p => p.type).join() !== 'paragraph,page_break,paragraph') throw new Error(`Stored parts were ${JSON.stringify(stored.map(p => p.type))}`);
    if (stored[2].text !== 'AFTER PAGE MORE') throw new Error(`Stored text was ${JSON.stringify(stored[2].text)}`);
    const other = await page.context().newPage();
    await other.goto(`${state.url}/f/${breakFile.id}`, { waitUntil: 'networkidle' });
    await other.getByLabel('Document').getByText('AFTER PAGE MORE', { exact: true }).waitFor();
    await other.waitForFunction(() => document.querySelector('.wc')?.textContent === 'Page 1 of 2 · 5 words');
    await other.close();
  },

  async password({ page, context, caption }) {
    const secret = 'river stone 42';
    const server = await startIsolated({ password: secret, demo: false });
    try {
      await caption('A browser with no password is refused');
      const bare = await fetch(server.url);
      if (bare.status !== 401) throw new Error(`No password status ${bare.status}`);
      await caption('A wrong password is refused');
      await setBasicAuth(context, 'anyone', 'wrong');
      const wrong = await page.goto(server.url, { waitUntil: 'domcontentloaded' });
      if (!wrong || wrong.status() !== 401) throw new Error(`Wrong-password navigation status ${wrong?.status()}`);
      await caption('The right password opens Home');
      await setBasicAuth(context, 'anyone', secret);
      await page.goto(server.url, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'What should the agent make?' }).waitFor();
    } finally {
      await setBasicAuth(context, '', '');
      await stopIsolated(server);
    }
  },
};
