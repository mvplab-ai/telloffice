// Runs real instructions through a real model and checks what happened to the document.
// Usage:  pnpm check:model                       (Ollama on this machine, model from MODEL_NAME)
//         MODEL_KIND=anthropic MODEL_NAME=... MODEL_KEY=... pnpm check:model
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { listBlocks, lookOf, outline, plain, textNodes, topLevel, type BlockInfo } from '@telloffice/format-doc';
import type { Effort, ProviderKind } from '@telloffice/kernel';
import { startServer } from '../src/server.ts';

const kind = (process.env.MODEL_KIND ?? 'openai-compatible') as ProviderKind;
const baseUrl = process.env.MODEL_BASE_URL ?? (kind === 'openai-compatible' ? 'http://localhost:11434/v1' : null);
const model = process.env.MODEL_NAME;
if (!model) { console.error('Set MODEL_NAME to the model to check.'); process.exit(2); }

const dir = mkdtempSync(join(tmpdir(), 'telloffice-check-'));
const server = await startServer({ dataDir: dir, port: 0 });
const provider = server.store.createProvider({ kind, label: 'Check', baseUrl, model, apiKey: process.env.MODEL_KEY ?? null, effort: (process.env.MODEL_EFFORT ?? 'default') as Effort });
const file = server.store.createFile('Model check', 'doc');
const tabId = file.tabs[0]!.id;
const doc = new Y.Doc();
const client = await new Promise<HocuspocusProvider>(done => { const p = new HocuspocusProvider({ url: `${server.url.replace('http', 'ws')}/sync`, name: tabId, document: doc, onSynced: () => done(p) }); });
const settle = () => new Promise(r => setTimeout(r, 500));
const arrivals: number[] = [];
doc.on('update', () => arrivals.push(Date.now()));

let failed = 0;
async function step(name: string, instruction: string, scope: string[] | null, check: (after: BlockInfo[], before: BlockInfo[], changed: string[]) => string | true) {
  const before = listBlocks(doc), started = Date.now();
  arrivals.length = 0;
  const run = server.runs.start(tabId, instruction, scope ? { label: 'Selection', blockIds: scope } : null, provider);
  await server.runs.wait(run.id); await settle();
  const done = server.store.getRun(run.id, false)!;
  const after = listBlocks(doc);
  const verdict = done.status !== 'done' ? `the run ended as ${done.status}: ${done.error ?? ''}` : check(after, before, done.changed);
  if (verdict !== true) failed++;
  console.log(`\n${verdict === true ? 'PASS' : 'FAIL'}  ${name}  (${((Date.now() - started) / 1000).toFixed(1)} s, ${done.changed.length} blocks changed)`);
  const bursts = arrivals.filter((t, i) => i === 0 || t - arrivals[i - 1]! > 800);
  if (bursts.length) console.log(`      first change on screen after ${((bursts[0]! - started) / 1000).toFixed(1)} s, arriving in ${bursts.length} part(s)`);
  console.log(`      asked: ${instruction}`);
  console.log(`      model said: ${done.summary ?? '(nothing)'}`);
  if (verdict !== true) console.log(`      problem: ${verdict}`);
  return run.id;
}
const same = (a: BlockInfo[], b: BlockInfo[], except: string[] = []) => a.filter(x => !except.includes(x.id)).every(x => { const y = b.find(z => z.id === x.id); return y && y.text === x.text && y.type === x.type; });

await step('Writes a structured draft', 'Write a short launch plan for a spring product catalogue. Give it a title, two sections with headings and a paragraph each, and a section called Risks with a bulleted list of three risks.', null,
  after => after.filter(b => b.type === 'heading').length < 3 ? 'expected a title and at least two section headings' : !after.some(b => b.type === 'bullet_list' && (b.items?.length ?? 0) >= 3) ? 'expected a bulleted list with three items' : after.some(b => /^#+\s/.test(b.text)) ? 'a heading still has Markdown # marks in its text' : true);
console.log('\n' + outline(doc).split('\n').map(l => '      ' + l).join('\n'));

await step('Makes one small edit and leaves the rest', 'Change the title to exactly: Spring catalogue launch', null,
  (after, before) => after[0]?.text !== 'Spring catalogue launch' ? `the title is now "${after[0]?.text}"` : after.length !== before.length ? 'the number of blocks changed' : !same(before.slice(1), after) ? 'other blocks were changed too' : true);

if (process.env.LONG) await step('Shows a long draft growing, not all at once', 'Add a detailed week-by-week timeline section and a budget section with line items and amounts, plus a section on how success will be measured.', null,
  after => after.length < 12 ? 'expected a longer document' : (arrivals.filter((t, i) => i === 0 || t - arrivals[i - 1]! > 800).length < 3 ? 'the new content arrived in fewer than three parts' : true));

{
  const words = (nodes = topLevel(doc)) => nodes.map(n => textNodes(n).map(plain).join('|')).join('\n');
  const before = words();
  await step('Changes the look without changing the words', 'Set the whole document in Georgia, centre the title, and make the title blue.', null, () => {
    const nodes = topLevel(doc), title = nodes.find(n => n.nodeName === 'heading' && Number(n.getAttribute('level')) === 1) ?? nodes[0]!;
    if (words() !== before) return 'the words changed';
    const fonts = nodes.filter(n => textNodes(n).some(t => t.length)).map(n => lookOf(n).font);
    if (!fonts.every(f => f === 'Georgia, serif')) return `not every block is in Georgia: ${fonts.join(' | ')}`;
    if (lookOf(title).align !== 'center') return 'the title is not centred';
    if (!/^#[0-9A-F]{6}$/.test(lookOf(title).color ?? '')) return 'the title has no colour';
    return true;
  });
}

const para = listBlocks(doc).find(b => b.type === 'paragraph' && b.text.length > 60);
if (para) await step('Stays inside the selection', 'Rewrite this in one short sentence.', [para.id],
  (after, before, changed) => changed.some(id => id !== para.id) ? `it changed blocks outside the selection: ${changed.join(', ')}` : (after.find(b => b.id === para.id)?.text.length ?? 1e9) >= para.text.length ? 'the paragraph did not get shorter' : !same(before, after, [para.id]) ? 'other blocks were changed too' : true);

{
  const before = listBlocks(doc);
  await step('Adds a table', 'At the end of the document add a heading "Owners" and under it a table with the columns Task, Owner and Due, and three rows of plausible entries.', null, after => {
    const t = after.find(b => b.type === 'table');
    if (!t) return 'there is no table';
    if (t.rows?.[0]?.join('|').toLowerCase() !== 'task|owner|due') return `the first row is ${t.rows?.[0]?.join(' | ')}`;
    if ((t.rows?.length ?? 0) !== 4) return `the table has ${t.rows?.length} rows, expected a header and three`;
    if (!t.header) return 'the first row is not a header row';
    return same(before, after) ? true : 'blocks that were already there changed';
  });
  const table = listBlocks(doc).find(b => b.type === 'table');
  if (table) await step('Changes a table without rewriting it', 'Add a Status column to the Owners table and fill it with "Not started" for every row.', null, after => {
    const t = after.find(b => b.id === table.id);
    if (!t) return 'the table was replaced instead of edited';
    if (t.rows?.[0]?.at(-1)?.toLowerCase() !== 'status') return `the last column is headed ${t.rows?.[0]?.at(-1)}`;
    if (!t.rows!.slice(1).every(r => r.at(-1)?.toLowerCase() === 'not started')) return 'not every row says Not started';
    if (JSON.stringify(t.rows!.map(r => r.slice(0, 3))) !== JSON.stringify(table.rows)) return 'the cells that were already there changed';
    return true;
  });
}

const beforeDelete = listBlocks(doc);
const risksAt = beforeDelete.findIndex(b => b.type === 'heading' && /risk/i.test(b.text));
const risksList = beforeDelete[risksAt + 1];
const last = await step('Deletes what it is asked to', 'Delete the bulleted list of risks, and keep the Risks heading.', null,
  after => risksList && after.some(b => b.id === risksList.id) ? 'the list is still there' : !after.some(b => b.type === 'heading' && /risk/i.test(b.text)) ? 'the Risks heading is gone too' : true);
await server.runs.undo(last).catch(() => null); await settle();
const undone = JSON.stringify(listBlocks(doc)) === JSON.stringify(beforeDelete);
if (!undone) failed++;
console.log(`\n${undone ? 'PASS' : 'FAIL'}  Undo puts the deleted list back exactly`);

console.log(`\n${failed ? `${failed} check(s) failed` : 'All checks passed'} with ${model}.`);
client.destroy(); await server.close(); rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
