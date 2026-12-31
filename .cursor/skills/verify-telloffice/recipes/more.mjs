import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync, inflateSync } from 'node:zlib';
import {
  PNG, api, armSaveWatch, assertGridValue, assertWorkbook, blankFile, downloadNamed, mcpCall, openHome, putCell,
  root, setBasicAuth, startIsolated, statusOf, stopIsolated, stubPrint, unzipText, waitSaved, waitSavedAfterEdit,
} from './lib.mjs';

const { zipSync, strToU8, unzipSync } = createRequire(join(root, 'packages/format-slides/package.json'))('fflate');
const PPTX_WEBP = Buffer.from('UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoEAAIAAgA0JaACdLoB+AADsAD+8Oj3/yC5YXXI1/8gP+MqfGVP+PIAAAA=', 'base64');
const PPTX_SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#c0392b"/></svg>');
const PPTX_CROP = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAACXBIWXMAAAABAAAAAQBPJcTWAAAAEElEQVR4nGP4y8AARwzIHABuygfpbgaHdgAAAABJRU5ErkJggg==', 'base64');
const PPTX_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
function pptxFixture() {
  const e = n => Math.round(n * 12700), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const rel = items => `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  const R = (id, type, target, ext) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"${ext ? ' TargetMode="External"' : ''}/>`;
  return Buffer.from(zipSync({
    'ppt/presentation.xml': strToU8(`${H}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`),
    'ppt/_rels/presentation.xml.rels': strToU8(rel(R('rId1', 'slide', 'slides/slide1.xml') + R('rId2', 'slide', 'slides/slide2.xml'))),
    'ppt/slides/slide1.xml': strToU8(`${H}<p:sld ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(56)}" y="${e(44)}"/><a:ext cx="${e(400)}" cy="${e(80)}"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:rPr sz="2800" b="1"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:rPr><a:t>Hello</a:t></a:r><a:r><a:rPr sz="2800" i="1"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:rPr><a:t> world</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:nvPicPr><p:cNvPr id="3" name="Pic" descr="A dot"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/></p:blipFill><p:spPr><a:xfrm><a:off x="${e(500)}" y="${e(44)}"/><a:ext cx="${e(120)}" cy="${e(80)}"/></a:xfrm></p:spPr></p:pic><p:pic><p:nvPicPr><p:cNvPr id="4" name="Remote"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId3"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></a:xfrm></p:spPr></p:pic><p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="Chart"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr></p:graphicFrame></p:spTree></p:cSld></p:sld>`),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(rel(R('rId1', 'notesSlide', '../notesSlides/notesSlide1.xml') + R('rId2', 'image', '../media/image1.png') + R('rId3', 'image', 'https://example.com/x.png', true))),
    'ppt/slides/slide2.xml': strToU8(`${H}<p:sld ${NS}><p:cSld><p:spTree><p:grpSp><p:grpSpPr><a:xfrm><a:off x="${e(100)}" y="${e(200)}"/><a:ext cx="${e(300)}" cy="${e(100)}"/><a:chOff x="0" y="0"/><a:chExt cx="${e(300)}" cy="${e(100)}"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="3" name="In"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(10)}" y="${e(20)}"/><a:ext cx="${e(200)}" cy="${e(40)}"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:rPr sz="1800"/><a:t>Inside group</a:t></a:r></a:p></p:txBody></p:sp></p:grpSp></p:spTree></p:cSld></p:sld>`),
    'ppt/notesSlides/notesSlide1.xml': strToU8(`${H}<p:notes ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Img"/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Say hello</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>`),
    'ppt/media/image1.png': PPTX_PNG,
  }));
}
function assertImportedDeck(deck, label) {
  const near = (a, b) => Math.abs(a - b) <= 1;
  if (deck.slides?.length !== 2) throw new Error(`${label} slide count ${deck.slides?.length}`);
  const t = deck.slides[0].parts.find(p => p.kind === 'text'), pic = deck.slides[0].parts.filter(p => p.kind === 'image');
  if (t?.text !== '**Hello** *world*' || t.size !== 28 || t.color !== '#C00000') throw new Error(`${label} title ${JSON.stringify(t)}`);
  if (!near(t.x, 56) || !near(t.y, 44) || !near(t.w, 400) || !near(t.h, 80)) throw new Error(`${label} title box ${JSON.stringify(t)}`);
  if (pic.length !== 1 || !near(pic[0].x, 500) || pic[0].alt !== 'A dot') throw new Error(`${label} picture ${JSON.stringify(pic)}`);
  if (deck.slides[0].notes !== 'Say hello') throw new Error(`${label} notes ${deck.slides[0].notes}`);
  const g = deck.slides[1].parts.find(p => p.kind === 'text');
  if (g?.text !== 'Inside group' || !near(g.x, 110) || !near(g.y, 220)) throw new Error(`${label} group ${JSON.stringify(g)}`);
}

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
    await caption('Open a PowerPoint fixture through the API, MCP and Home');
    const fixture = pptxFixture();
    if (fixture.length >= 50 * 1024) throw new Error(`Fixture is ${fixture.length} bytes`);
    const before = (await api(state, '/files')).body.length;
    const imported = await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'deck.pptx', 'content-type': 'application/octet-stream' }, body: fixture });
    if (imported.status !== 201 || imported.body.skipped !== 2 || imported.body.tabs?.[0]?.format !== 'slides') throw new Error(`PPTX import ${imported.status} ${JSON.stringify(imported.body)}`);
    const deck = (await api(state, `/tabs/${imported.body.tabs[0].id}/slides`)).body;
    assertImportedDeck(deck, 'API');
    await mcpCall(state.url, 'initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'verify-pptx', version: '1.0.0' } });
    const mcp = await mcpCall(state.url, 'tools/call', { name: 'import_file', arguments: { file_name: 'mcp-deck.pptx', base64: fixture.toString('base64') } }, 2);
    const mcpFile = JSON.parse(mcp.body.result.content[0].text);
    if (mcpFile.skipped !== 2) throw new Error(`MCP skipped ${JSON.stringify(mcpFile)}`);
    assertImportedDeck((await api(state, `/tabs/${mcpFile.tabs[0].id}/slides`)).body, 'MCP');
    const bad = await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'bad.pptx', 'content-type': 'application/octet-stream' }, body: Buffer.from('not a zip') });
    const old = await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'old.pptx', 'content-type': 'application/octet-stream' }, body: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) });
    const empty = await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'empty.pptx', 'content-type': 'application/octet-stream' }, body: Buffer.from(zipSync({ 'ppt/presentation.xml': strToU8('<p:presentation/>'), 'ppt/_rels/presentation.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>') })) });
    if (bad.status !== 400 || old.status !== 400 || empty.status !== 400) throw new Error(`Refusal status ${bad.status} ${old.status} ${empty.status}`);
    if ((await api(state, '/files')).body.length !== before + 2) throw new Error('A refused PowerPoint file left a file behind');
    const path = join(dir, 'deck.pptx');
    writeFileSync(path, fixture);
    await openHome(page, state, caption, 'Open the PowerPoint fixture from Home');
    await page.locator('input[type=file]').setInputFiles(path);
    await page.getByRole('status').filter({ hasText: '2 items were not imported: 1 picture, 1 chart' }).waitFor();
    await page.getByRole('button', { name: 'Open the deck' }).click();
    await page.locator('.sl-stage').getByText('Hello', { exact: false }).waitFor();
    if ((await page.locator('.sl-stage').innerText()).includes('*') || await page.locator('.sl-stage img').evaluate(img => img.naturalWidth) !== 1) throw new Error('Home import missed formatted text or the picture');
    if ((await page.locator('#sl-notes').inputValue()) !== 'Say hello') throw new Error('Home import missed the notes');
    const homeId = page.url().split('/f/')[1];
    const home = (await api(state, '/files')).body.find(f => f.id === homeId);
    if (!home) throw new Error('Home import made no file');
    assertImportedDeck((await api(state, `/tabs/${home.tabs[0].id}/slides`)).body, 'Home');
    writeFileSync(join(dir, 'clean.pptx'), Buffer.from(zipSync({ 'ppt/presentation.xml': strToU8('<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>'), 'ppt/_rels/presentation.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>'), 'ppt/slides/slide1.xml': strToU8('<?xml version="1.0"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1000000" cy="400000"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>Clean deck</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>') })));
    await openHome(page, state, caption, 'Open a clean PowerPoint file from Home'); await page.locator('input[type=file]').setInputFiles(join(dir, 'clean.pptx'));
    await page.locator('.sl-stage').getByText('Clean deck').waitFor(); if (await page.getByRole('status').filter({ hasText: 'not imported' }).count()) throw new Error('Clean pptx showed a skip notice');
    const exported = await api(state, `/tabs/${imported.body.tabs[0].id}/export/pptx`);
    if (exported.status !== 200) throw new Error(`Export imported deck ${exported.status}`);
    const again = await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'round.pptx', 'content-type': 'application/octet-stream' }, body: exported.bytes });
    if (again.status !== 201) throw new Error(`Round trip import ${again.status} ${JSON.stringify(again.body)}`);
    const back = (await api(state, `/tabs/${again.body.tabs[0].id}/slides`)).body;
    if (back.slides.length !== 2) throw new Error(`Round trip slides ${back.slides.length}`);
    const plain = s => s.parts.filter(p => p.kind === 'text').map(p => (p.text ?? '').replace(/\*/g, '')).join('|');
    if (plain(back.slides[0]) !== plain(deck.slides[0]) || plain(back.slides[1]) !== plain(deck.slides[1])) throw new Error('Round trip text changed');
    if (back.slides[0].parts.filter(p => p.kind === 'image').length !== 1) throw new Error('Round trip picture count');
    for (let i = 0; i < 2; i++) for (let j = 0; j < deck.slides[i].parts.length; j++) { const p = deck.slides[i].parts[j], q = back.slides[i].parts[j]; if (!q || Math.abs(p.x - q.x) > 1 || Math.abs(p.y - q.y) > 1 || Math.abs(p.w - q.w) > 1 || Math.abs(p.h - q.h) > 1) throw new Error(`Round trip place ${JSON.stringify({ p, q })}`); }
    await caption('Import inherited styles, a crop, a table, WebP and SVG');
    const e = n => Math.round(n * 12700), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
    const rel = items => `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
    const R = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
    const rich = Buffer.from(zipSync({
      'ppt/presentation.xml': strToU8(`${H}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`),
      'ppt/_rels/presentation.xml.rels': strToU8(rel(R('rId1', 'slide', 'slides/slide1.xml'))),
      'ppt/slides/slide1.xml': strToU8(`${H}<p:sld ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:p><a:r><a:t>Inherit me</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:p><a:r><a:t>First point</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:nvPicPr><p:cNvPr id="4" name="Crop" descr="Cut"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="50000"/></p:blipFill><p:spPr><a:xfrm><a:off x="${e(40)}" y="${e(300)}"/><a:ext cx="${e(80)}" cy="${e(40)}"/></a:xfrm></p:spPr></p:pic><p:pic><p:nvPicPr><p:cNvPr id="6" name="W" descr="Webp"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId3"/></p:blipFill><p:spPr><a:xfrm><a:off x="${e(140)}" y="${e(300)}"/><a:ext cx="${e(40)}" cy="${e(20)}"/></a:xfrm></p:spPr></p:pic><p:pic><p:nvPicPr><p:cNvPr id="7" name="S" descr="Svg"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId4"/></p:blipFill><p:spPr><a:xfrm><a:off x="${e(200)}" y="${e(300)}"/><a:ext cx="${e(80)}" cy="${e(40)}"/></a:xfrm></p:spPr></p:pic><p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${e(300)}" y="${e(300)}"/><a:ext cx="${e(240)}" cy="${e(80)}"/></a:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tr h="20"><a:tc><a:txBody><a:p><a:r><a:t>Item</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Price</a:t></a:r></a:p></a:txBody></a:tc></a:tr><a:tr h="20"><a:tc><a:txBody><a:p><a:r><a:t>Tea</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>4</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame></p:spTree></p:cSld></p:sld>`),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(rel(R('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml') + R('rId2', 'image', '../media/crop.png') + R('rId3', 'image', '../media/dot.webp') + R('rId4', 'image', '../media/mark.svg'))),
      'ppt/slideLayouts/slideLayout1.xml': strToU8(`${H}<p:sldLayout ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(56)}" y="${e(44)}"/><a:ext cx="${e(400)}" cy="${e(80)}"/></a:xfrm></p:spPr><p:txBody><a:lstStyle><a:lvl1pPr><a:defRPr sz="4400" b="1"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:defRPr></a:lvl1pPr></a:lstStyle></p:txBody></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(56)}" y="${e(140)}"/><a:ext cx="${e(400)}" cy="${e(120)}"/></a:xfrm></p:spPr><p:txBody><a:lstStyle><a:lvl1pPr><a:buChar char="•"/><a:defRPr sz="2000"/></a:lvl1pPr></a:lstStyle></p:txBody></p:sp></p:spTree></p:cSld></p:sldLayout>`),
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels': strToU8(rel(R('rId1', 'slideMaster', '../slideMasters/slideMaster1.xml'))),
      'ppt/slideMasters/slideMaster1.xml': strToU8(`${H}<p:sldMaster ${NS}><p:cSld><p:spTree></p:spTree></p:cSld></p:sldMaster>`),
      'ppt/media/crop.png': PPTX_CROP, 'ppt/media/dot.webp': PPTX_WEBP, 'ppt/media/mark.svg': PPTX_SVG,
    }));
    const richImp = await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'rich.pptx', 'content-type': 'application/octet-stream' }, body: rich });
    if (richImp.status !== 201 || richImp.body.skipped) throw new Error(`Rich pptx import ${richImp.status} ${JSON.stringify(richImp.body)}`);
    const richDeck = (await api(state, `/tabs/${richImp.body.tabs[0].id}/slides`)).body, title = richDeck.slides[0].parts.find(p => p.text === 'Inherit me'), bodyPart = richDeck.slides[0].parts.find(p => p.text === '- First point'), table = richDeck.slides[0].parts.find(p => p.kind === 'table'), pics = richDeck.slides[0].parts.filter(p => p.kind === 'image');
    if (title?.size !== 44 || title.bold !== true || title.color !== '#C00000' || bodyPart?.size !== 20) throw new Error(`Inherited look ${JSON.stringify({ title, bodyPart })}`);
    if (JSON.stringify(table?.rows) !== JSON.stringify([['Item', 'Price'], ['Tea', '4']]) || table.header !== true || Math.abs(table.x - 300) > 1) throw new Error(`Table ${JSON.stringify(table)}`);
    if (pics.length !== 3 || pics.find(p => p.alt === 'Cut')?.fit !== 'contain') throw new Error(`Pictures ${JSON.stringify(pics)}`);
    const cut = pics.find(p => p.alt === 'Cut'), cutBytes = (await api(state, cut.url.replace('/api', ''))).bytes;
    if (cutBytes.readUInt32BE(16) !== 2 || cutBytes.readUInt32BE(20) !== 2) throw new Error(`Crop size ${cutBytes.readUInt32BE(16)}x${cutBytes.readUInt32BE(20)}`);
    const richMcpFile = JSON.parse((await mcpCall(state.url, 'tools/call', { name: 'import_file', arguments: { file_name: 'mcp-rich.pptx', base64: rich.toString('base64') } }, 3)).body.result.content[0].text), richMcpDeck = (await api(state, `/tabs/${richMcpFile.tabs[0].id}/slides`)).body;
    if (richMcpFile.skipped || richMcpDeck.slides[0].parts.find(p => p.text === 'Inherit me')?.size !== 44 || JSON.stringify(richMcpDeck.slides[0].parts.find(p => p.kind === 'table')?.rows) !== JSON.stringify([['Item', 'Price'], ['Tea', '4']])) throw new Error('MCP rich deck mismatch');
    writeFileSync(join(dir, 'rich.pptx'), rich); await openHome(page, state, caption, 'Open the rich PowerPoint file from Home'); await page.locator('input[type=file]').setInputFiles(join(dir, 'rich.pptx'));
    await page.locator('.sl-stage').getByText('Inherit me').waitFor(); await page.locator('.sl-stage').getByText('Tea').waitFor();
    if (await page.getByRole('status').filter({ hasText: 'not imported' }).count()) throw new Error('Rich pptx showed a skip notice');
    const richOut = await api(state, `/tabs/${richImp.body.tabs[0].id}/export/pptx`), packed = unzipSync(richOut.bytes), names = Object.keys(packed), slideXml = Buffer.from(packed['ppt/slides/slide1.xml'] ?? []).toString('utf8');
    if (!names.some(n => n.endsWith('.webp')) || !names.some(n => n.endsWith('.svg')) || !slideXml.includes('<p:pic>') || slideXml.includes('Picture: Webp') || slideXml.includes('Picture: Svg') || ![...slideXml.matchAll(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/g)].some(m => Math.abs(m[1] / 12700 - 140) <= 1 && Math.abs(m[3] / 12700 - 40) <= 1)) throw new Error(`Export pictures ${names.join(',')}`);
    const richBack = (await api(state, `/tabs/${(await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'rich-round.pptx', 'content-type': 'application/octet-stream' }, body: richOut.bytes })).body.tabs[0].id}/slides`)).body;
    if (richBack.slides[0].parts.filter(p => p.kind === 'image').length !== 3 || JSON.stringify(richBack.slides[0].parts.find(p => p.kind === 'table')?.rows) !== JSON.stringify([['Item', 'Price'], ['Tea', '4']])) throw new Error('Rich round trip lost pictures or the table');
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

  async 'slides-pdf'({ page, state, caption }) {
    const unzip = buf => { const files = {}; for (let i = 0; i < buf.length - 30;) { if (buf[i] !== 0x50 || buf[i + 1] !== 0x4b || buf[i + 2] !== 0x03 || buf[i + 3] !== 0x04) { i++; continue; } const method = buf.readUInt16LE(i + 8), comp = buf.readUInt32LE(i + 18), nameLen = buf.readUInt16LE(i + 26), extra = buf.readUInt16LE(i + 28), name = buf.subarray(i + 30, i + 30 + nameLen).toString('utf8'), start = i + 30 + nameLen + extra, slice = buf.subarray(start, start + comp); files[name] = method === 8 ? inflateRawSync(slice) : slice; i = start + comp; } return files; };
    const pngSize = bytes => `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
    const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAABAgMEBQYHCAkKC//aAAgBAQABPxD/AP/Z', 'base64');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#c0392b"/><circle cx="40" cy="40" r="22" fill="#f1c40f"/></svg>');
    const differ = async (shot, png) => page.evaluate(async ({ shot, png }) => {
      const load = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
      const draw = async b64 => { const img = await load('data:image/png;base64,' + b64), c = document.createElement('canvas'); c.width = 960; c.height = 540; c.getContext('2d').drawImage(img, 0, 0, 960, 540); return c.getContext('2d').getImageData(0, 0, 960, 540).data; };
      const a = await draw(shot), b = await draw(png); let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 12) n++;
      return 100 * n / (960 * 540);
    }, { shot: shot.toString('base64'), png: png.toString('base64') });
    await blankFile(page, state, caption, 'Slides');
    await caption('Make a slide with pictures, shapes, a non-Inter theme, and non-Latin text');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await editSlideText(page, 'Title', 'Export one');
    await page.getByRole('button', { name: 'Theme of the deck' }).click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Editorial: Off-white, with serif titles and a deep red accent' }).click();
    await waitSavedAfterEdit(page);
    for (const [i, file] of [{ name: 'dot.jpg', mimeType: 'image/jpeg', buffer: jpeg }, { name: 'mark.svg', mimeType: 'image/svg+xml', buffer: svg }].entries()) {
      await page.keyboard.press('Escape');
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Picture', exact: true }).click();
      await (await chooser).setFiles(file);
      await page.locator('.sl-stage img').nth(i).waitFor();
      await waitSaved(page);
    }
    await page.getByRole('button', { name: 'Shape' }).click();
    await page.getByRole('button', { name: 'Ellipse', exact: true }).click();
    await page.getByRole('button', { name: 'Shape' }).click();
    await page.getByRole('button', { name: 'Rounded rectangle', exact: true }).click();
    await page.getByRole('button', { name: 'Shape' }).click();
    await page.getByRole('button', { name: 'Arrow', exact: true }).click();
    await page.getByRole('button', { name: 'Text box', exact: true }).click();
    const box = page.getByLabel('Text of this part');
    await box.waitFor(); await box.click(); await page.keyboard.press('Control+A');
    await armSaveWatch(page); await page.keyboard.type('你好 😀'); await page.keyboard.press('Escape'); await waitSavedAfterEdit(page);
    await page.keyboard.press('Escape');
    await caption('Compare the first slide picture with the editor');
    const firstShot = await page.locator('.sl-stage .sl-page').screenshot();
    await page.getByRole('button', { name: 'New slide' }).first().click();
    await armSaveWatch(page);
    await page.getByRole('button', { name: 'Title and content: A title, and text or a list below it' }).click();
    await waitSavedAfterEdit(page);
    await editSlideText(page, 'Title', 'Export two');
    const fileName = await page.getByLabel('File name').inputValue();
    await caption('Download the deck as a PDF and as pictures');
    const pdf = await downloadNamed(page, 'File', 'Download as PDF (.pdf)'), pdfText = pdf.bytes.toString('latin1');
    if (pdf.name !== `${fileName}.pdf` || (pdfText.match(/\/Type \/Page\b/g) ?? []).length !== 2 || (pdfText.match(/\/MediaBox \[0 0 960 540\]/g) ?? []).length !== 2 || !pdfText.includes('(Export one)') || !pdfText.includes('(Export two)')) throw new Error(`PDF download failed: ${pdf.name}`);
    const zip = await downloadNamed(page, 'File', 'Download pictures (.zip)'), pics = unzip(zip.bytes);
    if (zip.name !== `${fileName}.zip` || JSON.stringify(Object.keys(pics)) !== JSON.stringify(['01.png', '02.png']) || pngSize(pics['01.png']) !== '1920x1080' || pngSize(pics['02.png']) !== '1920x1080') throw new Error(`Zip download failed: ${zip.name} ${Object.keys(pics)}`);
    await page.getByRole('option', { name: 'Slide 1: Export one' }).click();
    const again = await page.locator('.sl-stage .sl-page').screenshot();
    const pct = await differ(again, pics['01.png']);
    if (pct > 5) throw new Error(`Slide picture differed from the editor by ${pct.toFixed(2)}% (limit 5% of pixels by more than 12)`);
    if ((await differ(firstShot, pics['01.png'])) > 5) throw new Error('The first slide picture did not match the earlier editor screenshot');
    await caption('Reload and confirm the titles are unchanged');
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('option', { name: 'Slide 1: Export one' }).waitFor();
    await page.getByRole('option', { name: 'Slide 2: Export two' }).waitFor();
  },

  async 'slides-sheet'({ page, state, caption }) {
    const unzip = buf => { const files = {}; for (let i = 0; i < buf.length - 30;) { if (buf[i] !== 0x50 || buf[i + 1] !== 0x4b || buf[i + 2] !== 0x03 || buf[i + 3] !== 0x04) { i++; continue; } const method = buf.readUInt16LE(i + 8), comp = buf.readUInt32LE(i + 18), nameLen = buf.readUInt16LE(i + 26), extra = buf.readUInt16LE(i + 28), name = buf.subarray(i + 30, i + 30 + nameLen).toString('utf8'), start = i + 30 + nameLen + extra, slice = buf.subarray(start, start + comp); files[name] = method === 8 ? inflateRawSync(slice) : slice; i = start + comp; } return files; };
    const differ = async (shot, png) => page.evaluate(async ({ shot, png }) => {
      const load = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
      const draw = async b64 => { const img = await load('data:image/png;base64,' + b64), c = document.createElement('canvas'); c.width = 960; c.height = 540; c.getContext('2d').drawImage(img, 0, 0, 960, 540); return c.getContext('2d').getImageData(0, 0, 960, 540).data; };
      const a = await draw(shot), b = await draw(png); let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 12) n++;
      return 100 * n / (960 * 540);
    }, { shot: shot.toString('base64'), png: png.toString('base64') });
    const cell = (text) => page.locator('.sl-stage').getByRole('cell').getByText(text, { exact: true });
    await blankFile(page, state, caption, 'Slides');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await caption('Add a sheet tab with Item, Tea and a currency cost');
    await page.getByRole('button', { name: 'Add a tab to this file' }).click();
    await page.getByRole('button', { name: 'Sheet' }).click();
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await putCell(page, 'A1', 'Item');
    await putCell(page, 'B1', 'Cost');
    await putCell(page, 'A2', 'Tea');
    await putCell(page, 'B2', '4');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('B2');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Format as currency' }).click();
    await assertGridValue(page, '$4.00');
    await waitSaved(page);
    await page.getByRole('button', { name: 'Rename or delete the Sheet tab' }).click();
    await page.getByLabel('Tab name').fill('Budget');
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByText('Budget').waitFor();
    await caption('Link a table on the slide to Budget A1:B2');
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByRole('link', { name: 'Slides' }).click();
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Table from a sheet' }).click();
    await page.getByRole('dialog', { name: 'Table from a sheet' }).waitFor();
    await page.getByLabel('Sheet tab').selectOption({ label: 'Budget' });
    await page.getByLabel('Sheet range').fill('A1:B2');
    await page.getByRole('button', { name: 'Insert the table' }).click();
    await cell('Tea').waitFor();
    await cell('$4.00').waitFor();
    await cell('Item').waitFor();
    await cell('Cost').waitFor();
    await caption('Change the sheet from a second editor and confirm the slide follows');
    const other = await page.context().newPage();
    const fileId = page.url().split('/f/')[1].split('/')[0];
    const budget = (await api(state, `/files/${fileId}`)).body.tabs.find(t => t.title === 'Budget');
    if (!budget) throw new Error('The Budget tab was missing');
    await other.goto(`${state.url}/f/${fileId}/${budget.id}`, { waitUntil: 'networkidle' });
    await other.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await putCell(other, 'A2', 'Cake');
    await putCell(other, 'B2', '9');
    await assertGridValue(other, 'Cake');
    await assertGridValue(other, '$9.00');
    await cell('Cake').waitFor();
    await cell('$9.00').waitFor();
    if (await cell('Tea').count()) throw new Error('The slide still showed Tea after the sheet changed');
    if (await cell('$4.00').count()) throw new Error('The slide still showed $4.00 after the sheet changed');
    await other.close();
    await caption('Change the link to A1:A2 and confirm Cost leaves the table');
    await page.locator('.sl-stage').getByRole('table').click();
    await page.getByRole('button', { name: 'Change the sheet link' }).click();
    await page.getByLabel('Sheet range').fill('A1:A2');
    await page.getByRole('button', { name: 'Insert the table' }).click();
    await cell('Cake').waitFor();
    if (await cell('$9.00').count()) throw new Error('The table still showed $9.00 after the range became A1:A2');
    await page.getByRole('button', { name: 'Change the sheet link' }).click();
    await page.getByLabel('Sheet range').fill('A1:B2');
    await page.getByRole('button', { name: 'Insert the table' }).click();
    await cell('$9.00').waitFor();
    await caption('Present, then download the PDF and PNG and assert the new values');
    await page.getByRole('button', { name: 'Present', exact: true }).click();
    await page.getByRole('dialog', { name: /Slide 1 of 1/ }).getByRole('cell').getByText('Cake', { exact: true }).waitFor();
    await page.getByRole('dialog', { name: /Slide 1 of 1/ }).getByRole('cell').getByText('$9.00', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    const shot = await page.locator('.sl-stage .sl-page').screenshot();
    const pdf = await downloadNamed(page, 'File', 'Download as PDF (.pdf)'), pdfText = pdf.bytes.toString('latin1');
    if (!pdfText.includes('(Cake)') || !pdfText.includes('($9.00)') || pdfText.includes('(Tea)') || pdfText.includes('($4.00)')) throw new Error(`PDF missed the live values: ${pdfText.slice(0, 400)}`);
    const zip = await downloadNamed(page, 'File', 'Download pictures (.zip)'), pics = unzip(zip.bytes);
    if (!pics['01.png']) throw new Error(`PNG zip missed 01.png: ${Object.keys(pics)}`);
    const pct = await differ(shot, pics['01.png']);
    if (pct > 5) throw new Error(`Slide picture differed from the editor by ${pct.toFixed(2)}%`);
    await caption('Reload and confirm Cake and $9.00 remain');
    await page.reload({ waitUntil: 'networkidle' });
    await cell('Cake').waitFor();
    await cell('$9.00').waitFor();
    await page.locator('.sl-stage').getByRole('table').click();
    await page.getByRole('button', { name: 'Keep this table without the sheet' }).click();
    await waitSaved(page);
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByRole('link', { name: 'Budget' }).click();
    await putCell(page, 'A2', 'Pie');
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByRole('link', { name: 'Slides' }).click();
    await cell('Cake').waitFor();
    if (await cell('Pie').count()) throw new Error('The unlinked table followed the sheet');
    await api(state, `/tabs/${budget.id}/cells`, { method: 'PUT', json: { start: 'D1', rows: Array.from({ length: 14 }, (_, i) => [`R${i + 1}`]) } });
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Table from a sheet' }).click();
    await page.getByLabel('Sheet range').fill('D1:D14');
    await page.getByRole('button', { name: 'Insert the table' }).click();
    const notice = page.locator('.sl-stage').getByRole('cell').getByText('A table shows 12 rows and 8 columns at most.', { exact: true });
    await notice.waitFor();
    if (!(await notice.isVisible())) throw new Error('The cap notice was not visible');
    const secretFile = await api(state, '/files', { json: { name: 'Secret sheet', format: 'sheet' } });
    const secretTab = secretFile.body.tabs[0].id;
    await api(state, `/tabs/${secretTab}/cells`, { method: 'PUT', json: { start: 'A1', rows: [['TOP-SECRET-CELL']] } });
    const slidesTab = (await api(state, `/files/${fileId}`)).body.tabs.find(t => t.format === 'slides').id;
    const made = await api(state, '/keys', { json: { name: 'File A writer', access: 'write', files: [fileId] } });
    const key = { authorization: `Bearer ${made.body.key}` };
    if ((await api(state, `/tabs/${secretTab}/cells`, { headers: key })).status !== 403) throw new Error('The scoped key could open the other sheet');
    const sneak = await api(state, `/tabs/${slidesTab}/changes`, { headers: key, json: { changes: [{ tool: 'add_element', input: { slide: 1, kind: 'table', x: 80, y: 80, w: 200, h: 80, from_tab: secretTab, from_range: 'A1' } }] } });
    if (sneak.status === 200 || JSON.stringify(sneak.body).includes('TOP-SECRET-CELL')) throw new Error(`Cross-file link was allowed: ${sneak.status} ${JSON.stringify(sneak.body)}`);
    const listed = await api(state, `/tabs/${slidesTab}/slides`, { headers: key });
    if (JSON.stringify(listed.body).includes('TOP-SECRET-CELL')) throw new Error('GET slides leaked the other file');
    const added = await api(state, `/tabs/${slidesTab}/changes`, { json: { changes: [{ tool: 'add_element', input: { slide: 1, kind: 'table', x: 80, y: 40, w: 240, h: 80, from_tab: budget.id, from_range: 'A1:B2' } }] } });
    const part = /\[(el_\w+)\]/.exec(added.body.results?.[0]?.message ?? '')?.[1];
    const moved = part && await api(state, `/tabs/${slidesTab}/changes`, { json: { changes: [{ tool: 'update_element', input: { id: part, from_range: 'A1' } }] } });
    if (added.status !== 200 || !moved || moved.status !== 200) throw new Error(`Same-file /changes failed: ${added.status} ${moved && moved.status}`);
  },

  async 'slides-chart'({ page, state, caption }) {
    const unzip = buf => { const files = {}; for (let i = 0; i < buf.length - 30;) { if (buf[i] !== 0x50 || buf[i + 1] !== 0x4b || buf[i + 2] !== 0x03 || buf[i + 3] !== 0x04) { i++; continue; } const method = buf.readUInt16LE(i + 8), comp = buf.readUInt32LE(i + 18), nameLen = buf.readUInt16LE(i + 26), extra = buf.readUInt16LE(i + 28), name = buf.subarray(i + 30, i + 30 + nameLen).toString('utf8'), start = i + 30 + nameLen + extra, slice = buf.subarray(start, start + comp); files[name] = method === 8 ? inflateRawSync(slice) : slice; i = start + comp; } return files; };
    const differ = async (shot, png) => page.evaluate(async ({ shot, png }) => {
      const load = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
      const draw = async b64 => { const img = await load('data:image/png;base64,' + b64), c = document.createElement('canvas'); c.width = 960; c.height = 540; c.getContext('2d').drawImage(img, 0, 0, 960, 540); return c.getContext('2d').getImageData(0, 0, 960, 540).data; };
      const a = await draw(shot), b = await draw(png); let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 12) n++;
      return 100 * n / (960 * 540);
    }, { shot: shot.toString('base64'), png: png.toString('base64') });
    const chartBox = () => page.locator('.sl-stage .sl-chart').first();
    const chartHas = async (...need) => { await chartBox().waitFor(); const text = await chartBox().evaluate(el => el.textContent ?? ''); for (const n of need) if (!text.includes(n)) throw new Error(`The chart missed ${JSON.stringify(n)}: ${text.slice(0, 400)}`); return text; };
    const chartLacks = async (...gone) => { const text = await chartBox().evaluate(el => el.textContent ?? ''); for (const n of gone) if (text.includes(n)) throw new Error(`The chart still held ${JSON.stringify(n)}`); };
    await blankFile(page, state, caption, 'Slides');
    await page.getByRole('button', { name: 'Add a title slide' }).click();
    await caption('Add a sheet tab with Tea 4 and Cake 9');
    await page.getByRole('button', { name: 'Add a tab to this file' }).click();
    await page.getByRole('button', { name: 'Sheet' }).click();
    await page.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await putCell(page, 'A1', 'Item');
    await putCell(page, 'B1', 'Cost');
    await putCell(page, 'A2', 'Tea');
    await putCell(page, 'B2', '4');
    await putCell(page, 'A3', 'Cake');
    await putCell(page, 'B3', '9');
    await waitSaved(page);
    await page.getByRole('button', { name: 'Rename or delete the Sheet tab' }).click();
    await page.getByLabel('Tab name').fill('Budget');
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByText('Budget').waitFor();
    await caption('Link a column chart on the slide to Budget A1:B3');
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByRole('link', { name: 'Slides' }).click();
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Chart from a sheet' }).click();
    await page.getByRole('dialog', { name: 'Chart from a sheet' }).waitFor();
    await page.getByLabel('Sheet tab').selectOption({ label: 'Budget' });
    await page.getByLabel('Sheet range').fill('A1:B3');
    await page.getByLabel('Chart type').selectOption('column');
    await page.getByRole('button', { name: 'Insert the chart' }).click();
    await chartHas('Tea', 'Cake', 'Tea · Cost: 4', 'Cake · Cost: 9');
    await caption('Change the sheet from a second editor and confirm the slide follows');
    const other = await page.context().newPage();
    const fileId = page.url().split('/f/')[1].split('/')[0];
    const budget = (await api(state, `/files/${fileId}`)).body.tabs.find(t => t.title === 'Budget');
    if (!budget) throw new Error('The Budget tab was missing');
    await other.goto(`${state.url}/f/${fileId}/${budget.id}`, { waitUntil: 'networkidle' });
    await other.getByRole('grid', { name: 'Sheet cells' }).waitFor();
    await putCell(other, 'A2', 'Pie');
    await putCell(other, 'B2', '12');
    await assertGridValue(other, 'Pie');
    await other.getByRole('grid', { name: 'Sheet cells' }).locator('span').getByText('12', { exact: true }).waitFor();
    await page.waitForFunction(() => (document.querySelector('.sl-stage .sl-chart')?.textContent ?? '').includes('Pie · Cost: 12'));
    await chartHas('Pie', 'Pie · Cost: 12', 'Cake · Cost: 9');
    await chartLacks('Tea · Cost: 4');
    await other.close();
    await caption('Change the chart type to Bar and the range to A1:B2');
    await chartBox().click();
    await page.getByRole('button', { name: 'Change the sheet link' }).click();
    await page.getByLabel('Chart type').selectOption('bar');
    await page.getByLabel('Sheet range').fill('A1:B2');
    await page.getByRole('button', { name: 'Insert the chart' }).click();
    await chartHas('Pie', 'Pie · Cost: 12');
    await chartLacks('Cake · Cost: 9');
    await page.getByRole('button', { name: 'Change the sheet link' }).click();
    await page.getByLabel('Sheet range').fill('A1:B3');
    await page.getByRole('button', { name: 'Insert the chart' }).click();
    await chartHas('Cake', 'Cake · Cost: 9');
    await caption('Present, then download the PDF, PNG and PowerPoint and assert the new values');
    await page.getByRole('button', { name: 'Present', exact: true }).click();
    const shown = await page.getByRole('dialog', { name: /Slide 1 of 1/ }).locator('.sl-chart').evaluate(el => el.textContent ?? '');
    if (!shown.includes('Pie · Cost: 12') || !shown.includes('Cake · Cost: 9') || shown.includes('Tea=4')) throw new Error(`Present missed the live values: ${shown.slice(0, 400)}`);
    await page.keyboard.press('Escape');
    const shot = await page.locator('.sl-stage .sl-page').screenshot();
    const pdf = await downloadNamed(page, 'File', 'Download as PDF (.pdf)'), pdfText = pdf.bytes.toString('latin1');
    if (!pdfText.includes('(Pie)') || !pdfText.includes('(Pie  Cost: 12)') || !pdfText.includes('(Cake  Cost: 9)') || pdfText.includes('(Tea)')) throw new Error(`PDF missed the live values: ${pdfText.slice(0, 400)}`);
    const zip = await downloadNamed(page, 'File', 'Download pictures (.zip)'), pics = unzip(zip.bytes);
    if (!pics['01.png']) throw new Error(`PNG zip missed 01.png: ${Object.keys(pics)}`);
    const pct = await differ(shot, pics['01.png']);
    if (pct > 5) throw new Error(`Slide picture differed from the editor by ${pct.toFixed(2)}%`);
    const pptx = await downloadNamed(page, 'File', 'Download as PowerPoint (.pptx)'), packed = unzip(pptx.bytes);
    const slideXml = packed['ppt/slides/slide1.xml']?.toString('utf8') ?? '', svg = Object.entries(packed).filter(([n]) => n.endsWith('.svg')).map(([, b]) => b.toString('utf8')).join('\n');
    if (!slideXml.includes('Pie=12') || !slideXml.includes('Cake=9') || !slideXml.includes('<p:pic>') || !slideXml.includes('asvg:svgBlip') || !Object.keys(packed).some(n => n.endsWith('.png')) || !svg.includes('Pie · Cost: 12') || !svg.includes('Cake · Cost: 9') || svg.includes('Tea=4')) throw new Error('The PowerPoint file missed the live chart values');
    await caption('Reload and confirm Pie and 12 remain');
    await page.reload({ waitUntil: 'networkidle' });
    await chartHas('Pie', 'Pie · Cost: 12');
    await chartBox().click();
    await page.getByRole('button', { name: 'Keep this chart without the sheet' }).click();
    await waitSaved(page);
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByRole('link', { name: 'Budget' }).click();
    await putCell(page, 'A2', 'Jam');
    await page.getByRole('navigation', { name: 'Tabs in this file' }).getByRole('link', { name: 'Slides' }).click();
    await chartHas('Pie', 'Pie · Cost: 12');
    await chartLacks('Jam');
    const heads = ['Item', ...Array.from({ length: 25 }, (_, i) => `S${i + 1}`)];
    const body = Array.from({ length: 25 }, (_, r) => [`R${r + 1}`, ...Array.from({ length: 25 }, (_, c) => String(r + c + 1))]);
    await api(state, `/tabs/${budget.id}/cells`, { method: 'PUT', json: { start: 'A1', rows: [heads, ...body] } });
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Chart from a sheet' }).click();
    await page.getByLabel('Sheet range').fill('A1:Z26');
    await page.getByRole('button', { name: 'Insert the chart' }).click();
    const notice = page.locator('.sl-stage .sl-chart').getByText('only the first 24 of 25 series are drawn', { exact: true });
    await notice.waitFor();
    if (!(await notice.isVisible())) throw new Error('The cap notice was not visible');
    const secretFile = await api(state, '/files', { json: { name: 'Secret sheet', format: 'sheet' } });
    const secretTab = secretFile.body.tabs[0].id;
    await api(state, `/tabs/${secretTab}/cells`, { method: 'PUT', json: { start: 'A1', rows: [['TOP-SECRET-CELL']] } });
    const slidesTab = (await api(state, `/files/${fileId}`)).body.tabs.find(t => t.format === 'slides').id;
    const made = await api(state, '/keys', { json: { name: 'File A writer', access: 'write', files: [fileId] } });
    const key = { authorization: `Bearer ${made.body.key}` };
    if ((await api(state, `/tabs/${secretTab}/cells`, { headers: key })).status !== 403) throw new Error('The scoped key could open the other sheet');
    const sneak = await api(state, `/tabs/${slidesTab}/changes`, { headers: key, json: { changes: [{ tool: 'add_element', input: { slide: 1, kind: 'chart', x: 80, y: 80, w: 200, h: 80, from_tab: secretTab, from_range: 'A1:B2', chart: 'column' } }] } });
    if (sneak.status === 200 || JSON.stringify(sneak.body).includes('TOP-SECRET-CELL')) throw new Error(`Cross-file link was allowed: ${sneak.status} ${JSON.stringify(sneak.body)}`);
    const listed = await api(state, `/tabs/${slidesTab}/slides`, { headers: key });
    if (JSON.stringify(listed.body).includes('TOP-SECRET-CELL')) throw new Error('GET slides leaked the other file');
    const added = await api(state, `/tabs/${slidesTab}/changes`, { json: { changes: [{ tool: 'add_element', input: { slide: 1, kind: 'chart', x: 80, y: 40, w: 240, h: 160, from_tab: budget.id, from_range: 'A1:B3', chart: 'line' } }] } });
    const part = /\[(el_\w+)\]/.exec(added.body.results?.[0]?.message ?? '')?.[1];
    const moved = part && await api(state, `/tabs/${slidesTab}/changes`, { json: { changes: [{ tool: 'update_element', input: { id: part, from_range: 'A1:B2', chart: 'pie' } }] } });
    if (added.status !== 200 || !moved || moved.status !== 200) throw new Error(`Same-file /changes failed: ${added.status} ${moved && moved.status}`);
    const read = await api(state, `/tabs/${slidesTab}/slides`);
    const linked = JSON.stringify(read.body);
    if (!linked.includes(budget.id) || !linked.includes('"chart":"pie"') || !linked.includes('R1=1')) throw new Error(`GET slides missed the link or values: ${linked.slice(0, 400)}`);
  },

  async 'sheets-filter-header'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Sheet');
    await caption('Enter aligned headers and a header outside the table');
    await putCell(page, 'A1', 'Amount due');
    await putCell(page, 'B1', '123456789');
    await putCell(page, 'C1', 'Centered heading');
    await putCell(page, 'D1', 'Left heading text');
    await putCell(page, 'E1', 'Wrap heading text');
    await putCell(page, 'A2', 'Tea');
    await putCell(page, 'B2', '4');
    await putCell(page, 'C2', 'Cake');
    await putCell(page, 'D2', 'Pie');
    await putCell(page, 'E2', 'Jam');
    await putCell(page, 'G1', 'Outside head');
    const jump = page.getByLabel('Cell or range. Type one and press Enter to go there');
    const pick = async cell => { await jump.fill(cell); await jump.press('Enter'); };
    await pick('A1');
    await page.getByRole('button', { name: 'Align right' }).click();
    await page.getByRole('button', { name: /^Bold/ }).click();
    await pick('C1');
    await page.getByRole('button', { name: 'Align centre' }).click();
    await page.getByLabel('Font size').selectOption('14');
    await pick('E1');
    await page.getByRole('button', { name: 'Wrap text', exact: true }).click();
    await page.getByRole('button', { name: 'Align right' }).click();
    await waitSaved(page);
    const outsideBefore = await page.evaluate(() => {
      const cell = [...document.querySelectorAll('.sh-c')].find(c => c.textContent === 'Outside head');
      const span = cell?.querySelector('span');
      if (!span) throw new Error('Outside head was not on the grid');
      return span.getBoundingClientRect().left;
    });
    const printHeaders = async () => page.evaluate(() => {
      const names = ['Amount due', '123456789', 'Centered heading', 'Left heading text', 'Wrap heading text'];
      return names.map(name => {
        const cell = [...document.querySelectorAll('.sh-c')].find(c => c.querySelector('span')?.textContent === name);
        const span = cell?.querySelector('span');
        if (!cell || !span) throw new Error(`Print header ${name} was missing`);
        const box = span.getBoundingClientRect();
        return {
          text: span.textContent,
          padR: getComputedStyle(cell).paddingRight,
          left: +box.left.toFixed(2),
          right: +box.right.toFixed(2),
          width: +box.width.toFixed(2),
        };
      });
    });
    await page.emulateMedia({ media: 'screen' });
    await pick('A1:E2');
    await page.getByRole('button', { name: 'Create a filter' }).click();
    await page.locator('[data-fc="0"]').waitFor();
    await waitSaved(page);
    const outsideAfter = await page.evaluate(() => {
      const cell = [...document.querySelectorAll('.sh-c')].find(c => c.textContent === 'Outside head');
      return cell?.querySelector('span')?.getBoundingClientRect().left ?? NaN;
    });
    if (outsideAfter !== outsideBefore) throw new Error(`Outside head moved from ${outsideBefore} to ${outsideAfter}`);
    if (await page.locator('[data-fc="6"]').count()) throw new Error('Column G got a filter button');

    const assertClear = async (when) => {
      const report = await page.evaluate(() => {
        const overlap = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
        return [...document.querySelectorAll('[data-fc]')].map(knob => {
          const kb = knob.getBoundingClientRect();
          const ks = getComputedStyle(knob);
          const cx = (kb.left + kb.right) / 2, cy = (kb.top + kb.bottom) / 2;
          const cell = [...document.querySelectorAll('.sh-c')].find(c => {
            const r = c.getBoundingClientRect();
            return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
          });
          const span = cell?.querySelector('span');
          const sb = span?.getBoundingClientRect();
          knob.style.visibility = 'hidden';
          const under = document.elementFromPoint(cx, cy);
          knob.style.visibility = '';
          return {
            col: knob.getAttribute('data-fc'),
            text: span?.textContent ?? '',
            visible: parseFloat(ks.width) === 18 && parseFloat(ks.height) === 18 && kb.width > 0 && kb.height > 0,
            span: sb ? { left: sb.left, right: sb.right, top: sb.top, bottom: sb.bottom } : null,
            knob: { left: kb.left, right: kb.right, top: kb.top, bottom: kb.bottom },
            overlap: !!(sb && overlap(sb, kb)),
            underText: !!(span && under && (under === span || span.contains(under))),
          };
        });
      });
      if (report.length !== 5) throw new Error(`${when}: expected 5 filter buttons, got ${report.length}`);
      for (const row of report) {
        if (!row.visible) throw new Error(`${when}: filter button ${row.col} was not 18x18`);
        if (!row.span) throw new Error(`${when}: header ${row.col} had no text span`);
        if (row.overlap) throw new Error(`${when}: header ${row.col} text ${JSON.stringify(row.span)} overlaps button ${JSON.stringify(row.knob)}`);
        if (row.span.right > row.knob.left) throw new Error(`${when}: header ${row.col} text right ${row.span.right} is past button left ${row.knob.left}`);
        if (row.underText) throw new Error(`${when}: header ${row.col} text sits under the filter button`);
      }
      const right = report.find(r => r.col === '0'), numeric = report.find(r => r.col === '1'), centre = report.find(r => r.col === '2');
      if (right?.text !== 'Amount due') throw new Error(`${when}: right header was ${right?.text}`);
      if (when === 'wide' && numeric?.text !== '123456789') throw new Error(`${when}: numeric header was ${numeric?.text}`);
      if (numeric?.text !== '123456789' && !/^#+$/.test(numeric?.text ?? '')) throw new Error(`${when}: numeric header was ${numeric?.text}`);
      if (centre?.text !== 'Centered heading') throw new Error(`${when}: centre header was ${centre?.text}`);
    };

    await caption('Narrow the header columns and compare text boxes with the filter buttons');
    const narrow = async (col, widthPx) => {
      const header = page.locator('.sh-ch').filter({ hasText: new RegExp(`^${col}$`) });
      const box = await header.boundingBox();
      if (!box) throw new Error(`Column ${col} header was missing`);
      await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + widthPx, box.y + box.height / 2);
      await page.mouse.up();
    };
    await assertClear('wide');
    await caption('Print hides the buttons and matches the unfiltered header text and boxes');
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => ({
      buttons: getComputedStyle(document.querySelector('.sh-fb')).display,
    }));
    if (printed.buttons !== 'none') throw new Error(`Print still showed filter buttons: ${printed.buttons}`);
    const printedAfter = await printHeaders();
    const mainPrint = [
      { text: 'Amount due', padR: '21px', left: 49, right: 125, width: 76 },
      { text: '123456789', padR: '21px', left: 153, right: 225, width: 72 },
      { text: 'Centered heading', padR: '21px', left: 214, right: 362, width: 148 },
      { text: 'Left heading text', padR: '21px', left: 351, right: 451, width: 100 },
      { text: 'Wrap heading text', padR: '21px', left: 451, right: 525, width: 74 },
    ];
    for (let i = 0; i < mainPrint.length; i++) {
      const want = mainPrint[i], after = printedAfter[i];
      if (after.text !== want.text) throw new Error(`Print header ${want.text} became ${after.text}`);
      if (after.padR !== want.padR) throw new Error(`Print header ${after.text} pad ${after.padR} differed from main ${want.padR}`);
      if (after.left !== want.left || after.right !== want.right || after.width !== want.width) {
        throw new Error(`Print header ${after.text} box ${JSON.stringify(after)} differed from main ${JSON.stringify(want)}`);
      }
    }
    await page.emulateMedia({ media: 'screen' });
    await narrow('A', 48);
    await narrow('B', 48);
    await narrow('C', 56);
    await narrow('D', 56);
    await narrow('E', 56);
    await waitSaved(page);
    await assertClear('narrow');
    await page.locator('[data-fc="0"]').click();
    await page.getByRole('dialog', { name: 'Filter and sort by column A' }).waitFor();
    await page.keyboard.press('Escape');

    await caption('Freeze, scroll and zoom, then check the same boxes');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Freeze 1 row' }).click();
    await waitSaved(page);
    await assertClear('frozen');
    await page.locator('.sh-grid').evaluate(el => { el.scrollLeft = 40; el.scrollTop = 40; });
    await assertClear('scrolled');
    await page.locator('.sh-grid').evaluate(el => { el.scrollLeft = 0; el.scrollTop = 0; });
    await page.evaluate(() => { document.body.style.zoom = '1.25'; });
    await assertClear('zoom-125');
    await page.evaluate(() => { document.body.style.zoom = '1'; });

    const csv = await downloadNamed(page, 'File', 'Download as CSV');
    const csvText = csv.bytes.toString('utf8');
    if (!csvText.includes('Amount due') || !csvText.includes('123456789') || !csvText.includes('Centered heading')) {
      throw new Error(`CSV lost header values: ${csvText}`);
    }

    await caption('Reload and confirm the headers and filter buttons remain');
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-fc="0"]').waitFor();
    await pick('A1');
    const kept = await page.getByLabel('Content of cell A1').inputValue();
    if (kept !== 'Amount due') throw new Error(`A1 after reload was ${kept}`);
    await assertClear('reload');
  },

  async 'sheets-chart-grid'({ page, state, caption }) {
    await blankFile(page, state, caption, 'Sheet');
    const boxOf = async loc => {
      const box = await loc.boundingBox();
      const grid = await page.locator('.sh-grid').boundingBox();
      if (!box || !grid) throw new Error('A needed box was missing');
      return { x: Math.round(box.x - grid.x), y: Math.round(box.y - grid.y), w: Math.round(box.width), h: Math.round(box.height) };
    };
    const chartBox = () => boxOf(page.locator('.sh-ch-box'));
    const colBox = letter => boxOf(page.locator('.sh-ch').filter({ hasText: new RegExp(`^${letter}$`) }));
    const rowBox = n => boxOf(page.locator('.sh-rh').filter({ hasText: new RegExp(`^${n}$`) }));
    const dragBy = async (loc, dx, dy) => {
      const box = await loc.boundingBox();
      if (!box) throw new Error('The drag handle was missing');
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 8 });
      return { x, y };
    };
    await caption('Enter a table, insert a chart, and move the chart below the first rows');
    await putCell(page, 'A1', 'Item');
    await putCell(page, 'B1', 'Cost');
    await putCell(page, 'A2', 'Tea');
    await putCell(page, 'B2', '4');
    await putCell(page, 'A3', 'Cake');
    await putCell(page, 'B3', '9');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A1:B3');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Insert a chart of the selected cells' }).click();
    await page.getByRole('dialog', { name: 'Edit chart' }).waitFor();
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Grid sales');
    await page.getByRole('textbox', { name: 'Title', exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Done' }).click();
    await waitSaved(page);
    await page.getByRole('img', { name: 'Column chart: Grid sales' }).waitFor();
    await dragBy(page.locator('.sh-ch-box'), 0, 120);
    await page.mouse.up();
    await waitSaved(page);
    const placed = await chartBox();
    const anchorOf = async chart => {
      const cols = page.locator('.sh-ch'), rows = page.locator('.sh-rh');
      let col = null, row = null;
      for (let i = 0; i < await cols.count(); i++) {
        const b = await boxOf(cols.nth(i));
        if (b.x <= chart.x) col = b;
      }
      for (let i = 0; i < await rows.count(); i++) {
        const b = await boxOf(rows.nth(i));
        if (b.y <= chart.y) row = b;
      }
      if (!col || !row) throw new Error('The chart anchor headers were missing');
      return { col, row, dx: chart.x - col.x, dy: chart.y - row.y };
    };
    const placedOn = await anchorOf(placed);
    const row1 = await rowBox(1);
    if (placed.y < row1.y + row1.h) throw new Error(`Chart top ${placed.y} is still on row 1`);

    await caption('Drag row 1 taller and confirm the chart follows during and after the drag');
    await dragBy(page.locator('[data-rr="0"]'), 0, 24);
    const liveRow = await chartBox(), liveOn = await anchorOf(liveRow);
    if (liveRow.y !== placed.y + 24) throw new Error(`Chart y during row drag was ${liveRow.y}, expected ${placed.y + 24}`);
    if (liveOn.dy !== placedOn.dy || liveOn.row.y !== placedOn.row.y + 24) throw new Error(`Chart left its anchor row during the drag`);
    await page.mouse.up();
    await waitSaved(page);
    const afterRow = await chartBox(), afterRowOn = await anchorOf(afterRow);
    if (afterRow.y !== placed.y + 24) throw new Error(`Chart y after row resize was ${afterRow.y}, expected ${placed.y + 24}`);
    if (afterRowOn.dx !== placedOn.dx || afterRowOn.dy !== placedOn.dy) throw new Error(`Chart offset on its anchor changed after the row resize`);
    if (afterRow.w !== placed.w || afterRow.h !== placed.h) throw new Error(`Chart size changed on row resize: ${afterRow.w}x${afterRow.h}`);

    await caption('Drag column A wider and confirm the chart follows');
    await page.waitForTimeout(500);
    await dragBy(page.locator('[data-rc="0"]'), 40, 0);
    const liveCol = await chartBox(), liveColOn = await anchorOf(liveCol);
    if (liveCol.x !== afterRow.x + 40) throw new Error(`Chart x during column drag was ${liveCol.x}, expected ${afterRow.x + 40}`);
    if (liveColOn.dx !== placedOn.dx) throw new Error(`Chart left its anchor column during the drag`);
    await page.mouse.up();
    await waitSaved(page);
    const afterCol = await chartBox(), afterColOn = await anchorOf(afterCol);
    if (afterCol.x !== afterRow.x + 40) throw new Error(`Chart x after column resize was ${afterCol.x}, expected ${afterRow.x + 40}`);
    if (afterColOn.dx !== placedOn.dx || afterColOn.dy !== placedOn.dy) throw new Error(`Chart offset on its anchor changed after the column resize`);

    await caption('Widen column B as well and confirm the chart moves by both column changes');
    await page.waitForTimeout(500);
    await dragBy(page.locator('[data-rc="1"]'), 40, 0);
    await page.mouse.up();
    await waitSaved(page);
    const afterBoth = await chartBox(), afterBothOn = await anchorOf(afterBoth);
    if (afterBoth.x !== afterCol.x + 40) throw new Error(`Chart x after widening A and B was ${afterBoth.x}, expected ${afterCol.x + 40}`);
    if (afterBothOn.dx !== placedOn.dx) throw new Error(`Chart left its anchor column after both column resizes`);

    await caption('Undo the column resize and confirm the chart returns');
    await page.waitForTimeout(500);
    await page.keyboard.press('Control+Z');
    await waitSaved(page);
    const undone = await chartBox();
    if (undone.x !== afterCol.x || undone.y !== afterCol.y) throw new Error(`Undo left chart at ${undone.x},${undone.y}, expected ${afterCol.x},${afterCol.y}`);

    await caption('Resize a column right of the chart and confirm the chart stays put');
    await page.waitForTimeout(500);
    const beforeBelow = await chartBox();
    await dragBy(page.locator('[data-rc="8"]'), 30, 0);
    await page.mouse.up();
    await waitSaved(page);
    const afterBelow = await chartBox();
    if (afterBelow.x !== beforeBelow.x || afterBelow.y !== beforeBelow.y || afterBelow.w !== beforeBelow.w || afterBelow.h !== beforeBelow.h) {
      throw new Error(`Chart moved after a resize to its right: ${JSON.stringify(afterBelow)} from ${JSON.stringify(beforeBelow)}`);
    }

    await caption('Hide a row above the chart with a filter and confirm the chart moves up');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').fill('A1');
    await page.getByLabel('Cell or range. Type one and press Enter to go there').press('Enter');
    await page.getByRole('button', { name: 'Create a filter' }).click();
    await page.locator('[data-fc="0"]').waitFor();
    await waitSaved(page);
    const beforeFilter = await chartBox();
    await page.locator('[data-fc="0"]').click();
    await page.getByRole('dialog', { name: 'Filter and sort by column A' }).waitFor();
    await page.getByRole('group', { name: 'Values to show' }).getByText('Cake', { exact: true }).click();
    await waitSaved(page);
    await page.keyboard.press('Escape');
    await page.getByRole('status').filter({ hasText: /1 of 2 rows/ }).waitFor();
    const afterFilter = await chartBox();
    if (afterFilter.y !== beforeFilter.y - 24) throw new Error(`Chart y after hiding Cake was ${afterFilter.y}, expected ${beforeFilter.y - 24}`);
    if (afterFilter.x !== beforeFilter.x) throw new Error(`Chart x changed when a row was hidden: ${afterFilter.x}`);

    await caption('Print the sheet and confirm the chart stays on its anchor, then reload');
    await page.emulateMedia({ media: 'print' });
    const printed = await chartBox(), printedOn = await anchorOf(printed);
    if (printedOn.dx !== afterColOn.dx || printed.w !== placed.w) throw new Error(`Print layout moved the chart off its anchor`);
    await page.emulateMedia({ media: 'screen' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('img', { name: 'Column chart: Grid sales' }).waitFor();
    const reloaded = await chartBox();
    if (reloaded.y !== afterFilter.y || reloaded.x !== afterFilter.x) throw new Error(`Chart moved after reload: ${reloaded.x},${reloaded.y}`);
    if (reloaded.w !== placed.w || reloaded.h !== placed.h) throw new Error(`Chart size after reload was ${reloaded.w}x${reloaded.h}`);
  },

  async 'docs-check'({ page, state, caption }) {
    const boxes = () => page.locator('[aria-label="Document"] ul[data-check="list"] input[type="checkbox"]');
    const states = async () => boxes().evaluateAll(els => els.map(el => el.checked));
    await caption('Make a checklist by hand and tick Buy milk');
    const made = await api(state, '/files', { json: { name: 'Checklist', format: 'doc' } });
    if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id;
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    const editor = page.getByLabel('Document'); await editor.click();
    await armSaveWatch(page); await page.keyboard.type('Buy milk'); await waitSavedAfterEdit(page);
    await page.getByRole('button', { name: /^Checklist/ }).click(); await boxes().first().waitFor();
    if (await boxes().count() !== 1) throw new Error(`Hand checklist box count was ${await boxes().count()}`);
    await page.waitForTimeout(600); await armSaveWatch(page); await boxes().first().click(); await waitSavedAfterEdit(page);
    await page.keyboard.press('Enter'); await armSaveWatch(page); await page.keyboard.type('Call Sam'); await waitSavedAfterEdit(page);
    const hand = await states();
    if (hand.join() !== 'true,false') throw new Error(`Hand ticks were ${JSON.stringify(hand)}`);
    await caption('Insert a checklist through the agent and tick Pack bag');
    const inserted = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'insert_blocks', input: { after: 'end', blocks: [{ type: 'checklist', items: ['[ ] Pack bag', '[x] Book train'] }] } }] } });
    if (inserted.status !== 200) throw new Error(`insert_blocks status ${inserted.status}`);
    const listed = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'read_document', input: {} }] } });
    const listing = listed.body.results?.[0]?.message ?? '';
    if (!listing.includes('checklist:') || !listing.includes('[ ] Pack bag') || !listing.includes('[x] Book train')) throw new Error(`read_document was ${JSON.stringify(listing)}`);
    const parts = (await api(state, `/tabs/${tab}/parts`)).body.parts;
    const check = parts.find(p => p.type === 'checklist' && (p.items ?? []).includes('[ ] Pack bag'));
    if (!check) throw new Error(`Agent checklist missing: ${JSON.stringify(parts)}`);
    const ticked = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'replace_block', input: { id: check.id, block: { type: 'checklist', items: ['[x] Pack bag', '[x] Book train'] } } }] } });
    if (ticked.status !== 200) throw new Error(`replace_block status ${ticked.status}`);
    await page.getByText('Pack bag', { exact: true }).waitFor();
    await caption('Reload and confirm every box, then check Markdown and HTML');
    await page.reload({ waitUntil: 'networkidle' });
    await editor.waitFor();
    const after = await states();
    if (after.join() !== 'true,false,true,true') throw new Error(`Reload ticks were ${JSON.stringify(after)}`);
    const md = (await downloadNamed(page, 'File', 'Download as Markdown (.md)')).bytes.toString('utf8');
    if (md !== '- [x] Buy milk\n- [ ] Call Sam\n\n- [x] Pack bag\n- [x] Book train\n') throw new Error(`Markdown was ${JSON.stringify(md)}`);
    const html = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8');
    const marks = [...html.matchAll(/data-checked="(true|false)"/g)].map(m => m[1]);
    if (!html.includes('data-check="list"') || marks.join() !== 'true,false,true,true') throw new Error(`HTML ticks were ${JSON.stringify(marks)}`);
    const txt = (await downloadNamed(page, 'File', 'Download as plain text (.txt)')).bytes.toString('utf8');
    if (txt !== '[x] Buy milk\n[ ] Call Sam\n\n[x] Pack bag\n[x] Book train') throw new Error(`Plain text was ${JSON.stringify(txt)}`);
    const plain = await api(state, '/files', { json: { name: 'Rule bounds', format: 'doc' } });
    await page.goto(`${state.url}/f/${plain.body.id}`, { waitUntil: 'networkidle' });
    const ed = page.getByLabel('Document'); await ed.click();
    await page.locator('#tstyle').selectOption('1'); await page.keyboard.type('[ ] Plan');
    if (await ed.locator('h1').getByText('[ ] Plan', { exact: true }).count() !== 1 || await boxes().count()) throw new Error('Heading changed');
    await page.keyboard.press('Enter'); await page.locator('#tstyle').selectOption('p');
    await page.getByRole('button', { name: 'Numbered list' }).click();
    await page.keyboard.type('First'); await page.keyboard.press('Enter'); await page.keyboard.type('[ ] Second');
    if (await ed.locator('ol li').count() !== 2 || await ed.locator('ol').getByText('[ ] Second', { exact: true }).count() !== 1 || await boxes().count()) throw new Error('Numbered list changed');
  },

  async 'docs-indent'({ page, state, caption }) {
    const wrap = 'The quarterly plan is ready for the board and this longer sentence must wrap so a hanging indent can be measured on the first line and on the lines that follow it.';
    const boxOf = text => page.evaluate(want => {
      const el = [...document.querySelectorAll('[aria-label="Document"] p, [aria-label="Document"] h2')].find(n => n.textContent === want);
      if (!el) return null;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      return { ml: parseFloat(s.marginLeft), mr: parseFloat(s.marginRight), ti: parseFloat(s.textIndent), mt: parseFloat(s.marginTop), mb: parseFloat(s.marginBottom), left: r.left, width: r.width };
    }, text);
    const near = (got, want, label) => { if (got == null || Math.abs(got - want) > 0.6) throw new Error(`${label} was ${got}, expected ${want}`); };
    const assertBox = async (text, want) => {
      const got = await boxOf(text); if (!got) throw new Error(`Missing block ${text}`);
      for (const k of Object.keys(want)) near(got[k], want[k], `${text} ${k}`);
    };
    const fillPara = async fields => {
      await page.getByRole('button', { name: 'Format', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Paragraph', exact: true }).click();
      await page.getByRole('heading', { name: 'Paragraph', exact: true }).waitFor();
      for (const [id, v] of Object.entries(fields)) await page.locator(id).fill(v);
      await armSaveWatch(page); await page.getByRole('button', { name: 'Apply', exact: true }).click(); await waitSavedAfterEdit(page);
    };
    await caption('Create a doc with a wrapping paragraph and a heading');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    const made = await api(state, '/files', { json: { name: 'Indents', format: 'doc' } });
    if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id;
    const wrote = await api(state, `/tabs/${tab}/parts`, { json: { parts: [{ type: 'paragraph', text: wrap }, { type: 'heading', level: 2, text: 'Head' }, { type: 'bullet_list', items: ['Milk', '  Oat'] }] } });
    if (wrote.status !== 200) throw new Error(`Write parts status ${wrote.status}`);
    const parts = (await api(state, `/tabs/${tab}/parts`)).body.parts;
    const body = parts.find(p => p.text === wrap), head = parts.find(p => p.text === 'Head'), list = parts.find(p => p.type === 'bullet_list');
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    const editor = page.getByLabel('Document'); await editor.getByText(wrap, { exact: true }).waitFor();
    const before = await boxOf(wrap); if (!before) throw new Error('Body missing');
    near(before.ml, 0, 'Default left'); near(before.ti, 0, 'Default first line');
    const listPad = await page.locator('[aria-label="Document"] > ul').evaluate(el => getComputedStyle(el).paddingLeft);
    await caption('Set each indent and spacing value by hand');
    await editor.getByText(wrap, { exact: true }).click();
    await fillPara({ '#para-left': '0.5', '#para-right': '0.25', '#para-first': '0.5', '#para-before': '0.2', '#para-after': '0' });
    await assertBox(wrap, { ml: 48, mr: 24, ti: 48, mt: 19.2, mb: 0 });
    await page.waitForTimeout(600);
    await editor.getByText(wrap, { exact: true }).click();
    await fillPara({ '#para-hang': '0.5', '#para-first': '' });
    await assertBox(wrap, { ml: 48, mr: 24, ti: -48, mt: 19.2, mb: 0 });
    const hang = await page.evaluate(() => {
      const p = [...document.querySelectorAll('[aria-label="Document"] p')].find(n => n.textContent?.startsWith('The quarterly'));
      const text = p?.firstChild; if (!p || !text || text.nodeType !== Node.TEXT_NODE) return null;
      const r = document.createRange(); r.setStart(text, 0); r.setEnd(text, 1); const first = r.getBoundingClientRect().left;
      let wrapAt = 1; for (let i = 2; i <= (p.textContent ?? '').length; i++) { r.setEnd(text, i); if (r.getClientRects().length > 1) { wrapAt = i; break; } }
      r.setStart(text, wrapAt); r.setEnd(text, wrapAt + 1); return { first, rest: r.getBoundingClientRect().left };
    });
    if (!hang || Math.abs((hang.rest - hang.first) - 48) > 1) throw new Error(`Hanging first line shift was ${JSON.stringify(hang)}`);
    await page.waitForTimeout(600); await page.getByRole('button', { name: /Undo your last edit/ }).click();
    await page.waitForFunction(() => { const el = [...document.querySelectorAll('[aria-label="Document"] p')].find(n => n.textContent?.startsWith('The quarterly')); return el ? getComputedStyle(el).textIndent === '48px' : false; });
    await assertBox(wrap, { ml: 48, ti: 48 });
    await page.waitForTimeout(600); await page.getByRole('button', { name: /^Redo \(/ }).click();
    await assertBox(wrap, { ml: 48, ti: -48 });
    await caption('Set heading values through the agent and confirm a second editor');
    const agent = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'format', input: { ids: [head.id], left_indent: 0.5, first_line: 0.25, space_before: 0.1 } }] } });
    if (agent.status !== 200) throw new Error(`Agent format status ${agent.status} ${JSON.stringify(agent.body)}`);
    const listed = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'read_document', input: {} }] } });
    const listing = listed.body.results?.[0]?.message ?? '';
    if (!listing.includes('left indent 0.5 in') || !listing.includes('hanging indent 0.5 in') || !listing.includes('first-line indent 0.25 in')) throw new Error(`read_document was ${JSON.stringify(listing)}`);
    await assertBox('Head', { ml: 48, ti: 24, mt: 9.6 });
    const other = await page.context().newPage(); await other.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    const live = await other.evaluate(() => { const el = [...document.querySelectorAll('[aria-label="Document"] p')].find(n => n.textContent?.startsWith('The quarterly')); return el ? parseFloat(getComputedStyle(el).marginLeft) : -1; });
    if (Math.abs(live - 48) > 0.6) throw new Error(`Second editor left indent was ${live}`);
    await other.close();
    await caption('Reload and export');
    await page.reload({ waitUntil: 'networkidle' }); await editor.getByText(wrap, { exact: true }).waitFor();
    await assertBox(wrap, { ml: 48, mr: 24, ti: -48, mt: 19.2, mb: 0 });
    await assertBox('Head', { ml: 48, ti: 24, mt: 9.6 });
    await page.emulateMedia({ media: 'print' });
    await assertBox(wrap, { ml: 48, mr: 24, ti: -48, mt: 19.2, mb: 0 });
    await page.emulateMedia({ media: 'screen' });
    const html = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8');
    if (!html.includes('data-indent-left="0.5"') || !html.includes('data-indent-right="0.25"') || !html.includes('data-indent-hang="0.5"') || !html.includes('data-space-before="0.2"') || !html.includes('data-space-after="0"') || !html.includes('margin: 0.2in 0.25in 0in 0.5in') || !html.includes('text-indent: -0.5in') || !html.includes('data-indent-first="0.25"') || !html.includes('margin-left: 0.5in') || !html.includes('text-indent: 0.25in') || !html.includes('margin-top: 0.1in')) throw new Error(`HTML indent markup missing: ${html.slice(html.indexOf('<body'), html.indexOf('<body') + 700)}`);
    const xml = unzipText((await downloadNamed(page, 'File', 'Download as Word (.docx)')).bytes);
    if (!xml.includes('w:left="720"') || !xml.includes('w:right="360"') || !xml.includes('w:hanging="720"') || !xml.includes('w:before="288"') || !xml.includes('w:after="0"') || !xml.includes('w:firstLine="360"') || !xml.includes('w:before="144"')) throw new Error('Word indent properties missing');
    const md = (await downloadNamed(page, 'File', 'Download as Markdown (.md)')).bytes.toString('utf8');
    if (md !== `${wrap}\n\n## Head\n\n- Milk\n    - Oat\n`) throw new Error(`Markdown was ${JSON.stringify(md)}`);
    const listAfter = await page.locator('[aria-label="Document"] > ul').evaluate(el => getComputedStyle(el).paddingLeft);
    if (listAfter !== listPad) throw new Error(`List padding changed from ${listPad} to ${listAfter}`);
    const skip = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'format', input: { ids: [list.id], left_indent: 1 } }] } });
    if (skip.status !== 200) throw new Error(`List format status ${skip.status}`);
    await caption('Clear the paragraph values back to the default');
    await editor.getByText(wrap, { exact: true }).click();
    await page.getByRole('button', { name: 'Format', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Paragraph', exact: true }).click();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await armSaveWatch(page); await page.getByRole('button', { name: 'Apply', exact: true }).click(); await waitSavedAfterEdit(page);
    await assertBox(wrap, { ml: 0, mr: 0, ti: 0 });
    const bad = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'format', input: { ids: [body.id], space_before: -1 } }] } });
    if (bad.status !== 400 || !String(bad.body.error ?? '').includes('Spacing before and after cannot be negative.')) throw new Error(`Negative spacing refusal was ${bad.status} ${JSON.stringify(bad.body)}`);
    await caption('Set a landscape max left indent and check the box and Word indent');
    const land = await api(state, '/files', { json: { name: 'Landscape indent', format: 'doc' } });
    const ltab = land.body.tabs[0].id;
    if ((await api(state, `/tabs/${ltab}/changes`, { json: { changes: [{ tool: 'set_page', input: { orientation: 'landscape', margin: 0.25 } }, { tool: 'insert_blocks', input: { after: 'end', blocks: [{ type: 'paragraph', text: 'Wide line' }] } }] } })).status !== 200) throw new Error('Landscape setup failed');
    const lid = (await api(state, `/tabs/${ltab}/parts`)).body.parts.find(p => p.text === 'Wide line')?.id;
    if ((await api(state, `/tabs/${ltab}/changes`, { json: { changes: [{ tool: 'format', input: { ids: [lid], left_indent: 10 } }] } })).status !== 200) throw new Error('Landscape indent failed');
    await page.goto(`${state.url}/f/${land.body.id}`, { waitUntil: 'networkidle' });
    await page.getByText('Wide line', { exact: true }).waitFor();
    near(await page.evaluate(() => parseFloat(getComputedStyle([...document.querySelectorAll('[aria-label="Document"] p')].find(n => n.textContent === 'Wide line')).marginLeft)), 960, 'Landscape left');
    if (!unzipText((await downloadNamed(page, 'File', 'Download as Word (.docx)')).bytes).includes('w:left="14400"')) throw new Error('Landscape Word indent missing');
  },

  async 'docs-columns'({ page, state, caption }) {
    const flow = 'COLSTART the quarterly plan needs two columns so this sentence wraps and continues across the stretch of the document until the words reach the second column and then the third. COLEND';
    const boxes = () => page.evaluate(() => { const root = document.querySelector('[aria-label="Document"]'); if (!root) return null; const stretch = [...root.querySelectorAll(':scope > [data-cols]')]; if (stretch.length < 2) return { wrap: false }; const s = getComputedStyle(root), first = stretch[0].getBoundingClientRect(), last = stretch[stretch.length - 1].getBoundingClientRect(); return { wrap: true, count: s.columnCount, gap: parseFloat(s.columnGap), fill: s.columnFill, firstLeft: first.left, lastLeft: last.left, firstWidth: first.width, wrapWidth: root.getBoundingClientRect().width, text: stretch.map(n => n.textContent ?? '').join(''), kids: [...root.children].every(n => n.parentNode === root) }; });
    const assertCols = async (want, label) => { const got = await boxes(); if (!got?.wrap || got.count !== String(want) || Math.abs(got.gap - 48) > 1 || got.fill !== 'balance' || !(got.lastLeft - got.firstLeft > 40) || !(got.firstWidth < got.wrapWidth - 20) || !got.kids || !got.text.includes('COLSTART') || !got.text.includes('Milk') || !got.text.includes('Tea')) throw new Error(`${label} column boxes were ${JSON.stringify(got)}`); };
    const stored = async () => (await api(state, `/tabs/${tab}/parts`)).body.parts;
    const typeIn = async (text, add) => { const box = await editor.getByText(text, { exact: false }).boundingBox(); if (!box) throw new Error(`Missing ${text}`); await page.mouse.click(box.x + 2, box.y + 2); await page.keyboard.press('Home'); await armSaveWatch(page); await page.keyboard.type(add); await waitSavedAfterEdit(page); };
    const menu = async name => { await page.getByRole('button', { name: 'Format', exact: true }).click(); await armSaveWatch(page); await page.getByRole('menuitem', { name, exact: true }).click(); await waitSavedAfterEdit(page); };
    await caption('Create a doc with a heading, a long paragraph, a list, a checklist, a table and a picture');
    await page.goto(state.url, { waitUntil: 'domcontentloaded' });
    const made = await api(state, '/files', { json: { name: 'Columns', format: 'doc' } }); if (made.status !== 201) throw new Error(`Create file status ${made.status}`);
    const tab = made.body.tabs[0].id, png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const wrote = await api(state, `/tabs/${tab}/parts`, { json: { parts: [{ type: 'paragraph', text: 'BEFORE COLS' }, { type: 'heading', level: 2, text: 'Inside head' }, { type: 'paragraph', text: flow }, { type: 'bullet_list', items: ['Milk'] }, { type: 'checklist', items: ['[ ] Pack'] }, { type: 'table', rows: [['Item', 'Cost'], ['Tea', '2']] }, { type: 'image', url: png, alt: 'Dot' }, { type: 'paragraph', text: 'AFTER COLS' }] } });
    if (wrote.status !== 200) throw new Error(`Write parts status ${wrote.status}`);
    const stretch = (await api(state, `/tabs/${tab}/parts`)).body.parts.filter(p => p.text !== 'BEFORE COLS' && p.text !== 'AFTER COLS').map(p => p.id);
    await page.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' });
    const editor = page.getByLabel('Document'); await editor.getByText('COLSTART', { exact: false }).waitFor();
    if (await page.locator('[aria-label="Document"][data-run-cols]').count()) throw new Error('A new doc already showed columns');
    await caption('Set two columns with a line by hand on the stretch');
    await editor.getByText('Inside head', { exact: true }).click(); await page.keyboard.down('Shift'); await editor.getByAltText('Dot').click(); await page.keyboard.up('Shift'); await menu('Two columns with a line'); await assertCols(2, 'Hand two columns');
    if (await page.locator('[aria-label="Document"]').evaluate(el => getComputedStyle(el).columnRuleStyle) !== 'solid') throw new Error('Hand line style was not solid');
    await editor.getByText('Milk', { exact: true }).waitFor(); await editor.getByText('Pack', { exact: true }).waitFor(); await editor.getByText('Tea', { exact: true }).waitFor(); await editor.getByAltText('Dot').waitFor();
    await caption('Click and type in each block kind inside two columns');
    await typeIn('Inside head', 'H2'); await typeIn('COLSTART', 'P2'); await typeIn('Milk', 'L2'); await typeIn('Pack', 'C2'); await typeIn('Tea', 'T2');
    let got = await stored(); if (got[1].text !== 'H2Inside head' || !got[2].text.startsWith('P2COLSTART') || got[3].items[0] !== 'L2Milk' || got[4].items[0] !== '[ ] C2Pack' || got[5].rows[1][0] !== 'T2Tea' || got[7].text !== 'AFTER COLS') throw new Error(`Two-column typing stored ${JSON.stringify(got)}`);
    await editor.getByText('H2Inside head', { exact: true }).click(); await page.keyboard.press('End'); await page.keyboard.press('ArrowDown'); await armSaveWatch(page); await page.keyboard.type('AR2'); await waitSavedAfterEdit(page);
    got = await stored(); if (!got[2].text.includes('AR2') || got[7].text !== 'AFTER COLS') throw new Error(`Arrow across columns stored ${JSON.stringify(got)}`);
    const endBox = await page.evaluate(() => { const p = [...document.querySelectorAll('[aria-label="Document"] p')].find(n => (n.textContent ?? '').includes('COLEND')); if (!p) return null; const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.textContent.indexOf('COLEND'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 6); r.collapse(true); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, height: b.height }; } } return null; });
    if (!endBox) throw new Error('Missing COLEND'); await page.mouse.click(endBox.x + 1, endBox.y + Math.max(endBox.height, 8) / 2); await armSaveWatch(page); await page.keyboard.press('Enter'); await page.keyboard.type('NEW2'); await waitSavedAfterEdit(page);
    got = await stored(); const neuCols = await editor.getByText('NEW2', { exact: true }).evaluate(el => el.closest('[data-cols]')?.getAttribute('data-cols') ?? null); if (!got.some(p => p.text === 'NEW2') || neuCols !== '2' || got.find(p => p.text === 'AFTER COLS')?.text !== 'AFTER COLS') throw new Error(`Enter in columns stored ${JSON.stringify({ got, neuCols })}`);
    await page.waitForTimeout(600);
    await caption('Undo the typed edits and the column change, then set three columns');
    for (let n = 0; n < 8; n++) { await armSaveWatch(page); await page.getByRole('button', { name: /Undo your last edit/ }).click(); await waitSavedAfterEdit(page); if (!(await stored()).some(p => /H2|P2|L2|C2|T2|AR2|NEW2/.test(JSON.stringify(p))) && !(await page.locator('[aria-label="Document"][data-run-cols]').count())) break; }
    if ((await stored()).some(p => /H2|P2|L2|C2|T2|AR2|NEW2/.test(JSON.stringify(p))) || await page.locator('[aria-label="Document"][data-run-cols]').count()) throw new Error('Undo left a typed edit or the column layout');
    await editor.getByText('Inside head', { exact: true }).click(); await page.keyboard.down('Shift'); await editor.getByAltText('Dot').click(); await page.keyboard.up('Shift'); await menu('Three columns'); await assertCols(3, 'Hand three columns');
    await typeIn('Inside head', 'H3'); await typeIn('COLSTART', 'P3'); await typeIn('Milk', 'L3'); await typeIn('Pack', 'C3'); await typeIn('Tea', 'T3');
    got = await stored(); if (got[1].text !== 'H3Inside head' || !got[2].text.startsWith('P3COLSTART') || got[3].items[0] !== 'L3Milk' || got[4].items[0] !== '[ ] C3Pack' || got[5].rows[1][0] !== 'T3Tea' || got[7].text !== 'AFTER COLS') throw new Error(`Three-column typing stored ${JSON.stringify(got)}`);
    const headBox = await editor.getByText('H3Inside head', { exact: true }).boundingBox(), milkBox = await editor.getByText('L3Milk', { exact: true }).boundingBox(); if (!headBox || !milkBox) throw new Error('Drag targets missing');
    await page.mouse.move(headBox.x + 4, headBox.y + headBox.height / 2); await page.mouse.down(); await page.mouse.move(milkBox.x + milkBox.width - 2, milkBox.y + milkBox.height / 2, { steps: 30 }); await page.mouse.up();
    const picked = await page.evaluate(() => window.getSelection()?.toString() ?? ''); if (!picked.includes('H3Inside head') || !picked.includes('COLSTART') || !picked.includes('L3Milk')) throw new Error(`Drag across columns selected ${JSON.stringify(picked)}`);
    await editor.getByText('H3Inside head', { exact: true }).click(); await page.keyboard.press('Home'); await armSaveWatch(page); await page.keyboard.press('Backspace'); await waitSavedAfterEdit(page);
    got = await stored(); if (got[0].text !== 'BEFORE COLSH3Inside head' || got[got.length - 1].text !== 'AFTER COLS' || got.some(p => p.text === 'H3Inside head')) throw new Error(`Backspace at stretch start stored ${JSON.stringify(got)}`);
    await caption('Set two columns through POST /changes and read them back');
    const agent = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_columns', input: { ids: stretch, count: 2, line: true } }] } }); if (agent.status !== 200) throw new Error(`set_columns status ${agent.status} ${JSON.stringify(agent.body)}`);
    const listed = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'read_columns', input: {} }, { tool: 'read_document', input: {} }] } });
    const read = listed.body.results?.[0]?.message ?? '', outline = listed.body.results?.[1]?.message ?? ''; if (!read.includes('2 columns, line between') || !outline.includes('2 columns, line between')) throw new Error(`Agent read was ${JSON.stringify(listed.body.results)}`);
    await assertCols(2, 'Agent two columns');
    const other = await page.context().newPage(); await other.goto(`${state.url}/f/${made.body.id}`, { waitUntil: 'networkidle' }); if (await other.locator('[aria-label="Document"]').getAttribute('data-run-cols') !== '2') throw new Error('Second editor missed two columns'); await other.close();
    await caption('Print, PDF, HTML and Word keep the column boxes'); await page.emulateMedia({ media: 'print' }); await assertCols(2, 'Print two columns');
    const raw = Buffer.from(await page.pdf({ preferCSSPageSize: true })).toString('latin1'), streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)endstream/g)].map(m => { try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return m[1]; } });
    const map = new Map(); for (const cmap of streams.filter(s => s.includes('begincmap'))) { for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(m[1].toUpperCase(), String.fromCharCode(parseInt(m[2], 16))); for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) for (let i = parseInt(m[1], 16); i <= parseInt(m[2], 16); i++) map.set(i.toString(16).toUpperCase().padStart(m[1].length, '0'), String.fromCharCode(parseInt(m[3], 16) + i - parseInt(m[1], 16))); }
    const decode = hex => { const key = hex.toUpperCase(); if (map.has(key)) return map.get(key); const width = [...map.keys()][0]?.length ?? 2; let out = ''; for (let i = 0; i < key.length; i += width) out += map.get(key.slice(i, i + width)) ?? ''; return out; };
    let decoded = ''; const xs = []; for (const s of streams) { for (const m of s.matchAll(/1 0 0 -1 ([\d.\-]+) [\d.\-]+ Tm/g)) xs.push(Number(m[1])); for (const m of s.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) decoded += decode(m[1]); }
    if (!decoded.includes('COLSTART') || !decoded.includes('Milk') || !decoded.includes('Tea') || !(Math.max(...xs.filter(x => x > 10)) - Math.min(...xs.filter(x => x > 10)) > 80)) throw new Error(`PDF column text was ${JSON.stringify({ decoded: decoded.slice(0, 120), xs })}`);
    await page.emulateMedia({ media: 'screen' });
    const html = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8'); if (!html.includes('class="colset"') || !html.includes('data-cols="2"') || !html.includes('column-count:2') || !html.includes('COLSTART')) throw new Error('HTML download missed the column wrap');
    const dir = mkdtempSync(join(tmpdir(), 'telloffice-cols-html-')), file = join(dir, 'cols.html'); writeFileSync(file, html);
    const tabPage = await page.context().newPage(); await tabPage.goto(`file://${file}`, { waitUntil: 'load' });
    const htmlBoxes = await tabPage.evaluate(() => { const wrap = document.querySelector('.colset'); if (!wrap || wrap.children.length < 2) return null; const s = getComputedStyle(wrap), first = wrap.firstElementChild.getBoundingClientRect(), last = wrap.lastElementChild.getBoundingClientRect(); return { count: s.columnCount, gap: parseFloat(s.columnGap), fill: s.columnFill, firstLeft: first.left, lastLeft: last.left, firstWidth: first.width, wrapWidth: wrap.getBoundingClientRect().width }; }); await tabPage.close();
    if (!htmlBoxes || htmlBoxes.count !== '2' || Math.abs(htmlBoxes.gap - 48) > 1 || htmlBoxes.fill !== 'balance' || !(htmlBoxes.lastLeft - htmlBoxes.firstLeft > 40) || !(htmlBoxes.firstWidth < htmlBoxes.wrapWidth - 20)) throw new Error(`HTML column boxes were ${JSON.stringify(htmlBoxes)}`);
    const xml = unzipText((await downloadNamed(page, 'File', 'Download as Word (.docx)')).bytes); if (!xml.includes('w:num="2"') || !xml.includes('w:val="continuous"') || !xml.includes('COLSTART')) throw new Error('Word export missed w:cols or the stretch');
    await caption('Reload keeps columns, paste stays one column, then clear');
    await page.reload({ waitUntil: 'networkidle' }); await editor.getByText('COLSTART', { exact: false }).waitFor(); await assertCols(2, 'Reload two columns');
    await editor.getByText('AFTER COLS', { exact: true }).click(); await page.keyboard.press('End'); await page.keyboard.press('Enter');
    await editor.evaluate(el => { const dt = new DataTransfer(); dt.setData('text/html', '<p style="column-count:2">PASTED COL</p>'); dt.setData('text/plain', 'PASTED COL'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    await editor.getByText('PASTED COL', { exact: true }).waitFor();
    if (await page.evaluate(() => [...document.querySelectorAll('[aria-label="Document"] p')].find(n => n.textContent === 'PASTED COL')?.closest('[data-cols]')?.getAttribute('data-cols') ?? null)) throw new Error('Pasted ordinary content became columns');
    const cleared = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_columns', input: { ids: stretch, count: 1 } }] } }); if (cleared.status !== 200) throw new Error(`clear columns status ${cleared.status}`);
    await page.waitForFunction(() => !document.querySelector('[aria-label="Document"][data-run-cols]')); await editor.getByText('COLSTART', { exact: false }).waitFor(); await editor.getByText('Milk', { exact: false }).waitFor();
    if ((await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_columns', input: { ids: stretch, count: 4 } }] } })).status !== 400) throw new Error('Four columns was not refused');
    await caption('Refuse a second column count, then import a mixed Word file');
    await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_columns', input: { ids: stretch, count: 2, line: true } }] } });
    await editor.getByText('AFTER COLS', { exact: true }).click(); await page.getByRole('button', { name: 'Format', exact: true }).click(); await page.getByRole('menuitem', { name: 'Three columns', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'already uses 2 columns' }).waitFor();
    const clash = await api(state, `/tabs/${tab}/changes`, { json: { changes: [{ tool: 'set_columns', input: { ids: [(await stored()).find(p => (p.text ?? '').includes('COLSTART')).id], count: 3 } }] } });
    if (clash.status !== 400 || !String(clash.body.error ?? '').includes('already uses 2 columns')) throw new Error(`Mixed count status ${clash.status} ${JSON.stringify(clash.body)}`);
    const mixed = Buffer.from(zipSync({ '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'), '_rels/.rels': strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'), 'word/document.xml': strToU8('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Keep two</w:t></w:r><w:pPr><w:sectPr><w:type w:val="continuous"/><w:cols w:num="2"/></w:sectPr></w:pPr></w:p><w:p><w:r><w:t>Keep three</w:t></w:r></w:p><w:sectPr><w:cols w:num="3"/></w:sectPr></w:body></w:document>') }));
    const imported = await api(state, '/import', { method: 'POST', headers: { 'x-file-name': 'mixed-cols.docx', 'content-type': 'application/octet-stream' }, body: mixed });
    if (imported.status !== 201) throw new Error(`Mixed Word import ${imported.status}`);
    const mixTab = imported.body.tabs[0].id, mixParts = (await api(state, `/tabs/${mixTab}/parts`)).body.parts, mixRead = await api(state, `/tabs/${mixTab}/changes`, { json: { changes: [{ tool: 'read_columns', input: {} }] } });
    if (mixParts.map(p => p.text).join('|') !== 'Keep two|Keep three' || !String(mixRead.body.results?.[0]?.message ?? '').includes('2 columns') || String(mixRead.body.results?.[0]?.message ?? '').includes('3 columns')) throw new Error(`Mixed Word stored ${JSON.stringify({ mixParts, mixRead: mixRead.body })}`);
    await page.goto(`${state.url}/f/${imported.body.id}`, { waitUntil: 'networkidle' });
    if (await page.locator('[aria-label="Document"]').getAttribute('data-run-cols') !== '2') throw new Error('Mixed Word editor missed the first count');
    await page.emulateMedia({ media: 'print' }); if (await page.locator('[aria-label="Document"]').evaluate(el => getComputedStyle(el).columnCount) !== '2') throw new Error('Mixed Word print missed two columns'); await page.emulateMedia({ media: 'screen' });
    const mixHtml = (await downloadNamed(page, 'File', 'Download as web page (.html)')).bytes.toString('utf8'), mixXml = unzipText((await downloadNamed(page, 'File', 'Download as Word (.docx)')).bytes);
    const mixBody = mixHtml.slice(mixHtml.indexOf('<body')); if (!mixBody.includes('data-cols="2"') || mixBody.includes('data-cols="3"') || !mixBody.includes('Keep two') || !mixBody.includes('Keep three') || !mixXml.includes('w:num="2"') || mixXml.includes('w:num="3"') || !mixXml.includes('Keep two') || !mixXml.includes('Keep three')) throw new Error('Mixed Word HTML or export missed the first count');
  },
};
