// Runs real instructions through a real model against a sheet and checks the cells afterwards.
// Usage:  MODEL_NAME=... pnpm check:model:sheet     (same settings as model-check.ts)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { FErr, calcFor, extent, freezeOf, getCell, listCharts, mergesOf, outline, rulesOf, sheetIds, sheetName, type Scalar } from '@telloffice/format-sheet';
import type { Effort, ProviderKind } from '@telloffice/kernel';
import { startServer } from '../src/server.ts';

const kind = (process.env.MODEL_KIND ?? 'openai-compatible') as ProviderKind;
const baseUrl = process.env.MODEL_BASE_URL ?? (kind === 'openai-compatible' ? 'http://localhost:11434/v1' : null);
const model = process.env.MODEL_NAME;
if (!model) { console.error('Set MODEL_NAME to the model to check.'); process.exit(2); }

const dir = mkdtempSync(join(tmpdir(), 'telloffice-check-'));
const server = await startServer({ dataDir: dir, port: 0 });
const provider = server.store.createProvider({ kind, label: 'Check', baseUrl, model, apiKey: process.env.MODEL_KEY ?? null, effort: (process.env.MODEL_EFFORT ?? 'default') as Effort });
const made = await (await fetch(`${server.url}/api/files`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ format: 'sheet', name: 'Model check' }) })).json() as { tabs: { id: string }[] };
const tabId = made.tabs[0]!.id;
const doc = new Y.Doc();
const client = await new Promise<HocuspocusProvider>(done => { const p = new HocuspocusProvider({ url: `${server.url.replace('http', 'ws')}/sync`, name: tabId, document: doc, onSynced: () => done(p) }); });
const settle = () => new Promise(r => setTimeout(r, 500));

/** Every used cell of every sheet: what it holds, what it works out to, and how it looks. */
interface Seen { sheet: string; at: string; v: Scalar; f?: string; bold: boolean; fmt?: string }
function cells(): Seen[] {
  const calc = calcFor(doc), out: Seen[] = [];
  for (const id of sheetIds(doc)) {
    const e = extent(doc, id, true);
    for (let r = 0; r < e.rows; r++) for (let c = 0; c < e.cols; c++) {
      const d = getCell(doc, id, c, r); if (!d) continue;
      out.push({ sheet: sheetName(doc, id), at: `${String.fromCharCode(65 + c)}${r + 1}`, v: calc.value(id, c, r), f: d.f, bold: !!d.s?.bold, fmt: d.s?.format?.kind });
    }
  }
  return out;
}
const num = (x: Scalar) => typeof x === 'number' ? x : NaN;
const text = (x: Scalar) => typeof x === 'string' ? x : '';
const errors = (all: Seen[]) => all.filter(c => c.v instanceof FErr).map(c => `${c.at} ${c.v}`);
const dump = () => console.log('\n' + outline(doc).split('\n').map(l => '      ' + l).join('\n'));

let failed = 0;
async function step(name: string, instruction: string, scope: { label: string; blockIds: string[] } | null, check: (after: Seen[], before: Seen[]) => string | true) {
  const before = cells(), started = Date.now();
  const run = server.runs.start(tabId, instruction, scope, provider, `on the sheet "${sheetName(doc, sheetIds(doc)[0]!)}", with cell A1 selected`);
  await server.runs.wait(run.id); await settle();
  const done = server.store.getRun(run.id, false)!;
  const after = cells();
  const verdict = done.status !== 'done' ? `the run ended as ${done.status}: ${done.error ?? ''}` : errors(after).length ? `cells show errors: ${errors(after).join(', ')}` : check(after, before);
  if (verdict !== true) failed++;
  console.log(`\n${verdict === true ? 'PASS' : 'FAIL'}  ${name}  (${((Date.now() - started) / 1000).toFixed(1)} s, ${done.changed.length} parts changed)`);
  console.log(`      asked: ${instruction}`);
  console.log(`      model said: ${done.summary ?? '(nothing)'}`);
  if (verdict !== true) { console.log(`      problem: ${verdict}`); dump(); }
  return run.id;
}

const items: [string, number, number][] = [['Notebooks', 120, 3.5], ['Pens', 300, 1.2], ['Backpacks', 40, 28], ['Staplers', 25, 9.75]];
const want = items.map(([, q, p]) => q * p), grand = want.reduce((a, b) => a + b, 0);

await step('Builds a table with formulas', `Build a small order sheet. Headers in row 1: Item, Quantity, Unit price, Total. Then these rows: ${items.map(([n, q, p]) => `${n}, ${q}, ${p}`).join('; ')}. The Total column must be a formula (quantity times unit price). Add a Grand total row under the last item that sums the Total column with a formula. Make the header row bold and show the prices and totals as currency.`, null, after => {
  for (const [i, [n]] of items.entries()) {
    const row = after.find(c => text(c.v).toLowerCase() === n.toLowerCase());
    if (!row) return `no cell says ${n}`;
    const r = row.at.slice(1), total = after.find(c => c.at === `D${r}` && c.sheet === row.sheet);
    if (!total?.f) return `D${r} is not a formula`;
    if (Math.abs(num(total.v) - want[i]!) > 0.005) return `D${r} works out to ${String(total.v)}, expected ${want[i]}`;
    if (total.fmt !== 'currency') return `D${r} is not shown as currency`;
  }
  const g = after.find(c => c.f && Math.abs(num(c.v) - grand) < 0.005 && /sum/i.test(c.f));
  if (!g) return `no SUM formula works out to the grand total ${grand}`;
  const heads = after.filter(c => c.at.endsWith('1') && c.at.length === 2 && ['item', 'quantity', 'unit price', 'total'].includes(text(c.v).toLowerCase()));
  if (heads.length < 4) return 'the four headers are not in row 1';
  if (!heads.every(h => h.bold)) return 'the header row is not bold';
  return true;
});
dump();

await step('Changes one cell and the totals follow', 'Change the quantity of Pens to 500.', null, (after, before) => {
  const pens = after.find(c => text(c.v).toLowerCase() === 'pens')!, r = pens.at.slice(1);
  if (num(after.find(c => c.at === `B${r}`)!.v) !== 500) return 'the quantity of Pens is not 500';
  if (Math.abs(num(after.find(c => c.at === `D${r}`)!.v) - 600) > 0.005) return 'the Pens total did not follow';
  if (!after.some(c => c.f && Math.abs(num(c.v) - (grand + 240)) < 0.005)) return `the grand total is not ${grand + 240}`;
  const moved = after.filter(c => { const b = before.find(x => x.sheet === c.sheet && x.at === c.at); return !b || (b.f ?? '') !== (c.f ?? '') || (!c.f && b.v !== c.v); });
  if (moved.length !== 1) return `expected one cell to be retyped, but these were: ${moved.map(c => c.at).join(', ')}`;
  return true;
});

await step('Sorts rows and keeps each row together', 'Sort the items by Total, largest first. Keep the header and the Grand total row where they are.', null, after => {
  const rows = [2, 3, 4, 5].map(r => ({ name: text(after.find(c => c.at === `A${r}`)?.v ?? null), total: num(after.find(c => c.at === `D${r}`)?.v ?? null), qty: num(after.find(c => c.at === `B${r}`)?.v ?? null) }));
  if (rows.map(r => r.name).join(',') !== 'Backpacks,Pens,Notebooks,Staplers') return `the order is ${rows.map(r => r.name).join(', ')}`;
  if (rows.find(r => r.name === 'Pens')!.qty !== 500) return 'the quantities did not travel with their rows';
  if (!after.some(c => c.f && Math.abs(num(c.v) - (grand + 240)) < 0.005)) return 'the grand total changed';
  return true;
});

{
  const at = (a: string) => cells().find(c => c.at === a);
  const row = cells().find(c => text(c.v) === 'Notebooks')!.at.slice(1), id = sheetIds(doc)[0]!;
  await step('Stays inside the selection', 'Make these bold and red.', { label: `cells A${row}:D${row} on "${sheetName(doc, id)}"`, blockIds: [`${id}!A${row}:D${row}`] }, (after, before) => {
    if (!['A', 'B', 'C', 'D'].every(c => after.find(x => x.at === `${c}${row}`)?.bold)) return 'the selected row is not bold';
    const others = after.filter(c => !c.at.endsWith(row) || c.at.length !== 2).filter(c => c.bold !== !!before.find(b => b.at === c.at && b.sheet === c.sheet)?.bold);
    if (others.length) return `cells outside the selection changed: ${others.map(c => c.at).join(', ')}`;
    void at; return true;
  });
}

{
  const id = sheetIds(doc)[0]!;
  await step('Freezes the header, adds a rule and draws a chart', 'Freeze the header row so it stays in view. Add a conditional formatting rule that highlights every Total above 1000 in green. Then add a column chart of Total by Item, placed to the right of the table.', null, () => {
    if (freezeOf(doc, id).rows !== 1) return `the frozen rows are ${freezeOf(doc, id).rows}, expected 1`;
    const rule = rulesOf(doc, id).find(r => /^greater/.test(r.kind) && Number(r.value) === 1000);
    if (!rule) return `no rule highlights values above 1000 (rules: ${rulesOf(doc, id).map(r => `${r.kind} ${r.value ?? ''} on ${r.range}`).join('; ') || 'none'})`;
    if (!/^D/i.test(rule.range.replace(/^.*!/, ''))) return `the rule is on ${rule.range}, not on the Total column`;
    const charts = listCharts(doc, id);
    if (charts.length !== 1) return `there are ${charts.length} charts, expected 1`;
    if (charts[0]![1].type !== 'column') return `the chart is a ${charts[0]![1].type} chart`;
    if (charts[0]![1].x < 300) return 'the chart sits on top of the table';
    return true;
  });
  await step('Adds a merged title row', 'Insert a new row above the headers, put the title "Order sheet" in it, and merge it across the four columns, centred and bold.', null, after => {
    const m = mergesOf(doc, id).find(r => r.r0 === 0 && r.r1 === 0 && r.c0 === 0 && r.c1 === 3);
    if (!m) return `A1:D1 is not merged (merges: ${JSON.stringify(mergesOf(doc, id))})`;
    const a1 = after.find(c => c.at === 'A1');
    if (text(a1?.v ?? null) !== 'Order sheet' || !a1?.bold) return 'A1 does not hold a bold "Order sheet"';
    if (freezeOf(doc, id).rows < 1) return 'the header is no longer frozen';
    if (!after.some(c => c.f && Math.abs(num(c.v) - (grand + 240)) < 0.005)) return 'the grand total changed';
    return true;
  });
}

const beforeLast = JSON.stringify(cells());
const last = await step('Adds a second sheet that reads the first', 'Add a new sheet called Summary. In it put the label "Order value" in A1 and, in B1, a formula that reads the grand total from the first sheet.', null, after => {
  if (!sheetIds(doc).some(id => sheetName(doc, id) === 'Summary')) return 'there is no sheet called Summary';
  const b1 = after.find(c => c.sheet === 'Summary' && c.at === 'B1');
  if (!b1?.f || !b1.f.includes('!')) return 'Summary!B1 is not a formula that points at another sheet';
  if (Math.abs(num(b1.v) - (grand + 240)) > 0.005) return `Summary!B1 works out to ${String(b1.v)}`;
  return true;
});
await server.runs.undo(last).catch(() => null); await settle();
const undone = JSON.stringify(cells()) === beforeLast && sheetIds(doc).length === 1;
if (!undone) failed++;
console.log(`\n${undone ? 'PASS' : 'FAIL'}  Undo removes the new sheet and leaves the first exactly as it was`);

console.log(`\n${failed ? `${failed} check(s) failed` : 'All sheet checks passed'} with ${model}.`);
client.destroy(); await server.close(); rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
