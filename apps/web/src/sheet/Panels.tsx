// Two small panels of the sheet editor: the dropdown of a filtered table's header cell, and the list of
// conditional formatting rules beside the grid. Both only describe what the person wants; every change goes
// through the same workbook operations the agent's tools use, as one hand edit that can be undone.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type * as Y from 'yjs';
import {
  DEFAULT_LOOK, DEFAULT_SCALE, addRule, colName, display, filterOf, filterValues, formulaProblem, getCell, moveRule, parseRange, rangeName, removeRule, ruleWords, rulesOf, setFilter, updateRule,
  type Calc, type FilterCol, type FilterOp, type Rule, type RuleKind, type RuleLook,
} from '@telloffice/format-sheet/model';
import { I } from '../icons.tsx';
import { B, ColourPick, SOFT_COLOURS } from '../ui.tsx';

const low = (s: string) => s.trim().toLowerCase();
/** What was typed, as a number when it is one, so "80" compares as eighty and not as text. */
const typed = (text: string): string | number => { const t = text.trim(); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- the filter dropdown

const OPS: [FilterOp, string][] = [
  ['contains', 'Text contains'], ['not_contains', 'Text does not contain'], ['equals', 'Is equal to'], ['not_equals', 'Is not equal to'],
  ['greater', 'Greater than'], ['greater_equal', 'Greater than or equal to'], ['less', 'Less than'], ['less_equal', 'Less than or equal to'], ['empty', 'Is empty'], ['not_empty', 'Is not empty'],
];
const bare = (op: FilterOp | '') => op === '' || op === 'empty' || op === 'not_empty';

/** Opened from the button in a header cell of the filtered table: sort by the column, or choose which of its rows show. */
export function FilterPanel({ doc, id, calc, c, at, hand, sort, close }: {
  doc: Y.Doc; id: string; calc: Calc; c: number; at: { left: number; bottom: number };
  hand(fn: () => void): void; sort(desc: boolean): void; close(): void;
}) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    // A press on another header button is left to the grid, which moves this panel there.
    const away = (e: MouseEvent) => { const t = e.target as Element; if (!box.current?.contains(t) && !t.closest?.('[data-fc]')) shut.current(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') shut.current(); };
    const gone = () => shut.current();
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc); addEventListener('resize', gone);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); removeEventListener('resize', gone); };
  }, []);
  const f = filterOf(doc, id), col = f?.cols.find(k => k.c === c);
  const values = useMemo(() => filterValues(doc, id, calc, c), [doc, id, calc, c]);
  const [q, setQ] = useState('');
  const [op, setOp] = useState<FilterOp | ''>(col?.op ?? '');
  const [val, setVal] = useState(col?.value === undefined ? '' : String(col.value));
  if (!f) return null;

  const head = display(calc.value(id, c, f.range.r0), getCell(doc, id, c, f.range.r0)?.s?.format).trim();
  // The values that are ticked off, whichever way the filter was written: as a list to show or as a list to hide.
  const off = new Set<string>();
  if (col?.show) { const keep = new Set(col.show.map(low)); for (const v of values) if (!keep.has(low(v.text))) off.add(low(v.text)); }
  else for (const h of col?.hide ?? []) off.add(low(h));
  const change = (next: Partial<FilterCol>) => hand(() => {
    const now = filterOf(doc, id);
    if (!now) return;
    setFilter(doc, id, { range: now.range, cols: [...now.cols.filter(k => k.c !== c), { ...now.cols.find(k => k.c === c), ...next, c }] });
  });
  const hide = (set: Set<string>) => change({ show: undefined, hide: values.filter(v => set.has(low(v.text))).map(v => v.text) });
  const listed = values.filter(v => !q.trim() || v.text.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (text: string) => { const next = new Set(off), k = low(text); if (next.has(k)) next.delete(k); else next.add(k); hide(next); };
  const all = (show: boolean) => { const next = new Set(off); for (const v of listed) { if (show) next.delete(low(v.text)); else next.add(low(v.text)); } hide(next); };
  const applyCond = (nextOp: FilterOp | '', text: string) => {
    if (nextOp === '') change({ op: undefined, value: undefined });
    else if (bare(nextOp)) change({ op: nextOp, value: undefined });
    else if (text.trim()) change({ op: nextOp, value: typed(text) });
  };
  const showing = values.filter(v => !off.has(low(v.text))).length;
  const width = 268, left = Math.max(8, Math.min(at.left - 6, innerWidth - width - 8)), top = Math.max(8, Math.min(at.bottom + 4, innerHeight - 400));

  return (
    <div ref={box} className="menu sh-fp" role="dialog" aria-label={`Filter and sort by column ${colName(c)}`} style={{ width, left, top, maxHeight: innerHeight - top - 10 }}>
      <h4>Column {colName(c)}{head ? ` · ${head}` : ''}</h4>
      <div className="col">
        <button type="button" className="mi row" onClick={() => { sort(false); close(); }}><span className="ck"><I n="sh-az" s={14} /></span><span className="grow">Sort A to Z</span></button>
        <button type="button" className="mi row" onClick={() => { sort(true); close(); }}><span className="ck"><I n="sh-za" s={14} /></span><span className="grow">Sort Z to A</span></button>
      </div>
      <hr />
      <label className="sh-lab" htmlFor="sh-fop">Show rows where this column</label>
      <select id="sh-fop" className="sh-in" value={op} onChange={e => { const v = e.target.value as FilterOp | ''; setOp(v); applyCond(v, val); }}>
        <option value="">Has any value</option>
        {OPS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
      {!bare(op) && <input className="sh-in" aria-label="Value to compare with" placeholder="Value, then Enter" spellCheck={false} autoComplete="off" value={val}
        onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') applyCond(op, val); }} onBlur={() => applyCond(op, val)} />}
      <hr />
      <input className="find" type="search" aria-label="Search the values of this column" placeholder="Search values" value={q} onChange={e => setQ(e.target.value)} />
      <div className="sh-flinks">
        <button type="button" onClick={() => all(true)}>Select all</button>
        <button type="button" onClick={() => all(false)}>Clear</button>
        <span>{showing} of {values.length} ticked</span>
      </div>
      <div className="sh-fvals" role="group" aria-label="Values to show">
        {listed.map(v => (
          <label key={v.text}>
            <input type="checkbox" checked={!off.has(low(v.text))} onChange={() => toggle(v.text)} />
            <span>{v.text || '(Blanks)'}</span><small>{v.n}</small>
          </label>))}
        {!listed.length && <p>No values match.</p>}
      </div>
      <hr />
      <div className="col">
        <button type="button" className="mi" disabled={!col} onClick={() => { setOp(''); setVal(''); change({ show: undefined, hide: undefined, op: undefined, value: undefined }); }}>Clear this column's filter</button>
        <button type="button" className="mi" onClick={() => { hand(() => setFilter(doc, id, null)); close(); }}>Remove filter</button>
      </div>
    </div>
  );
}

// ---------- conditional formatting

const KINDS: [RuleKind, string][] = [
  ['greater', 'Greater than'], ['greater_equal', 'Greater than or equal to'], ['less', 'Less than'], ['less_equal', 'Less than or equal to'], ['between', 'Between'], ['not_between', 'Not between'],
  ['equal', 'Equal to'], ['not_equal', 'Not equal to'], ['contains', 'Text contains'], ['not_contains', 'Text does not contain'], ['empty', 'Is empty'], ['not_empty', 'Is not empty'],
  ['duplicate', 'Duplicate values'], ['top', 'Top values'], ['bottom', 'Bottom values'], ['above_average', 'Above average'], ['below_average', 'Below average'],
  ['formula', 'Custom formula'], ['scale', 'Colour scale'],
];
const ONE = new Set<RuleKind>(['greater', 'greater_equal', 'less', 'less_equal', 'equal', 'not_equal', 'contains', 'not_contains']);
const TWO = new Set<RuleKind>(['between', 'not_between']);
const COUNTED = new Set<RuleKind>(['top', 'bottom']);
const RULE_FILLS: [string, string][] = [['Rose', '#FDE2E2'], ['Mint', '#DDEEE4'], ...SOFT_COLOURS];

/** A rule while it is being written: everything as the text in its boxes. */
interface Draft { id: string | null; range: string; kind: RuleKind; value: string; value2: string; formula: string; look: RuleLook; scale: string[] }
const text = (v: string | number | undefined) => (v === undefined ? '' : String(v));
const blank = (range: string): Draft => ({ id: null, range, kind: 'greater', value: '', value2: '', formula: '', look: { ...DEFAULT_LOOK }, scale: [...DEFAULT_SCALE] });
const fromRule = (r: Rule): Draft => ({ id: r.id, range: r.range, kind: r.kind, value: text(r.value), value2: text(r.value2), formula: r.formula ?? '', look: { ...(r.look ?? DEFAULT_LOOK) }, scale: [...(r.scale ?? DEFAULT_SCALE)] });
const readable = (t: string) => !t.trim().startsWith('=') || !formulaProblem(t.trim());
const BROKEN = 'That formula cannot be read. Check the brackets, quotes and function names.';
/** The rule a draft describes, or a sentence saying what is still missing. */
function build(d: Draft): Omit<Rule, 'id'> | string {
  const rect = parseRange(d.range);
  if (!rect) return 'Give the cells as a range, such as D2:D40.';
  const out: Omit<Rule, 'id'> = { range: rangeName(rect), kind: d.kind };
  if (ONE.has(d.kind) || TWO.has(d.kind)) {
    if (!d.value.trim()) return 'Give a value to compare with.';
    if (!readable(d.value)) return BROKEN;
    out.value = typed(d.value);
  }
  if (TWO.has(d.kind)) {
    if (!d.value2.trim()) return 'Give both ends of the range of values.';
    if (!readable(d.value2)) return BROKEN;
    out.value2 = typed(d.value2);
  }
  if (COUNTED.has(d.kind)) {
    const n = d.value.trim() ? Number(d.value) : 10;
    if (!(n >= 1)) return 'Say how many cells to mark, such as 3.';
    out.value = Math.floor(n);
  }
  if (d.kind === 'formula') {
    const f = d.formula.trim();
    if (f.length < 2 || !f.startsWith('=')) return 'Write a formula that starts with = for the first cell of the range, such as =$D2="Late".';
    if (formulaProblem(f)) return BROKEN;
    out.formula = f;
  }
  if (d.kind === 'scale') out.scale = d.scale;
  else {
    if (!d.look.fill && !d.look.color && !d.look.bold && !d.look.italic) return 'Pick a fill, a text colour, bold or italic.';
    out.look = d.look;
  }
  return out;
}
const sample = (look: RuleLook | undefined, scale?: string[]): CSSProperties => (scale
  ? { background: `linear-gradient(90deg, ${scale.join(', ')})` }
  : { background: look?.fill ?? 'var(--surface)', color: look?.color ?? 'var(--ink)', fontWeight: look?.bold ? 600 : 400, fontStyle: look?.italic ? 'italic' : 'normal' });

/** The rules of one sheet, beside the grid: add, change, reorder and remove them. */
export function RulesPanel({ doc, id, name, selection, hand, close }: { doc: Y.Doc; id: string; name: string; selection: string; hand(fn: () => void): void; close(): void }) {
  const rules = rulesOf(doc, id);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => { setError(null); setDraft(d => (d ? { ...d, ...patch } : d)); };
  const setLook = (patch: Partial<RuleLook>) => { if (draft) set({ look: { ...draft.look, ...patch } }); };
  const open = (d: Draft) => { setError(null); setDraft(d); };
  function save() {
    if (!draft) return;
    const made = build(draft);
    if (typeof made === 'string') { setError(made); return; }
    hand(() => { if (draft.id) updateRule(doc, id, draft.id, made); else addRule(doc, id, made); });
    setDraft(null);
  }
  const k = draft?.kind;

  return (
    <aside className="sh-side" aria-label="Conditional formatting">
      <header>
        <h3>Conditional formatting</h3>
        <button type="button" className="ib" aria-label="Close" title="Close" onClick={close}><I n="x" s={15} /></button>
      </header>
      {draft && k ? (
        <form className="sh-form" onSubmit={e => { e.preventDefault(); save(); }}>
          <label className="sh-lab" htmlFor="sh-rr">Apply to cells</label>
          <div className="sh-pair">
            <input id="sh-rr" className="sh-in" spellCheck={false} autoComplete="off" placeholder="D2:D40" value={draft.range} onChange={e => set({ range: e.target.value })} />
            <button type="button" className="btn sm" title="Use the cells selected on the sheet" onClick={() => set({ range: selection })}>Use selection</button>
          </div>
          <label className="sh-lab" htmlFor="sh-rk">Format cells if</label>
          <select id="sh-rk" className="sh-in" value={k} onChange={e => set({ kind: e.target.value as RuleKind })}>
            {KINDS.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select>
          {(ONE.has(k) || TWO.has(k)) && (
            <div className="sh-pair">
              <input className="sh-in" aria-label="Value" spellCheck={false} autoComplete="off" placeholder={k === 'contains' || k === 'not_contains' ? 'Text' : 'Value or =formula'} value={draft.value} onChange={e => set({ value: e.target.value })} />
              {TWO.has(k) && <><span>and</span><input className="sh-in" aria-label="Second value" spellCheck={false} autoComplete="off" placeholder="Value" value={draft.value2} onChange={e => set({ value2: e.target.value })} /></>}
            </div>)}
          {COUNTED.has(k) && <input className="sh-in" type="number" min={1} step={1} aria-label="How many cells to mark" placeholder="10" value={draft.value} onChange={e => set({ value: e.target.value })} />}
          {k === 'formula' && <>
            <input className="sh-in" aria-label="Formula" spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder={'=$D2="Late"'} value={draft.formula} onChange={e => set({ formula: e.target.value })} />
            <p className="sh-hint">Written for the first cell of the range. Put $ before a column letter or row number to keep it fixed, as in =$D2="Late" to colour whole rows.</p>
          </>}
          {k === 'scale' ? <>
            <label className="sh-lab" htmlFor="sh-rn">Colours, from the lowest value to the highest</label>
            <div className="sh-pair">
              <select id="sh-rn" className="sh-in" value={draft.scale.length} onChange={e => set({ scale: e.target.value === '2' ? [draft.scale[0]!, draft.scale.at(-1)!] : [draft.scale[0]!, DEFAULT_SCALE[1]!, draft.scale.at(-1)!] })}>
                <option value={2}>Two colours</option><option value={3}>Three colours</option>
              </select>
              {draft.scale.map((c, i) => <input key={i} className="sh-colour" type="color" aria-label={i === 0 ? 'Colour of the lowest value' : i === draft.scale.length - 1 ? 'Colour of the highest value' : 'Colour of the middle value'} value={c}
                onChange={e => set({ scale: draft.scale.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)) })} />)}
            </div>
            <span className="sh-rsw wide" style={sample(undefined, draft.scale)} />
          </> : <>
            <span className="sh-lab">Format them with</span>
            <div className="sh-look">
              <span className="sh-rsw wide" style={sample(draft.look)}>Aa 123</span>
              <B n="bold" label="Bold" on={!!draft.look.bold} run={() => setLook({ bold: !draft.look.bold })} />
              <B n="italic" label="Italic" on={!!draft.look.italic} run={() => setLook({ italic: !draft.look.italic })} />
              <ColourPick icon="color" label="Text colour" value={draft.look.color ?? null} onPick={c => setLook({ color: c ?? undefined })} />
              <ColourPick icon="sh-fill" label="Fill colour" value={draft.look.fill ?? null} colours={RULE_FILLS} none="No fill" onPick={c => setLook({ fill: c ?? undefined })} />
            </div>
          </>}
          {error && <p className="sh-err" role="alert">{error}</p>}
          <div className="sh-pair end">
            <button type="button" className="btn sm" onClick={() => { setDraft(null); setError(null); }}>Cancel</button>
            <button type="submit" className="btn sm pri">{draft.id ? 'Save rule' : 'Add rule'}</button>
          </div>
        </form>
      ) : (
        <div className="sh-form">
          <p className="sh-hint">Rules colour the cells of “{name}” by what they hold. Where two rules colour the same cell, the one lower in this list wins.</p>
          {rules.length > 0 && (
            <ol className="sh-rules">
              {rules.map((r, i) => (
                <li key={r.id}>
                  <span className="sh-rsw" style={sample(r.look, r.kind === 'scale' ? r.scale ?? DEFAULT_SCALE : undefined)}>{r.kind === 'scale' ? '' : 'Aa'}</span>
                  <div className="sh-rtext"><b>{cap(ruleWords(r))}</b><span>{r.range}</span></div>
                  <div className="sh-ract">
                    <button type="button" className="ib" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => hand(() => { moveRule(doc, id, r.id, i - 1); })}><I n="up" s={13} /></button>
                    <button type="button" className="ib" aria-label="Move down" title="Move down" disabled={i === rules.length - 1} onClick={() => hand(() => { moveRule(doc, id, r.id, i + 1); })}><I n="sh-down" s={13} /></button>
                    <button type="button" className="ib" aria-label="Change this rule" title="Change" onClick={() => open(fromRule(r))}><I n="marker" s={13} /></button>
                    <button type="button" className="ib" aria-label="Delete this rule" title="Delete" onClick={() => hand(() => { removeRule(doc, id, r.id); })}><I n="trash" s={13} /></button>
                  </div>
                </li>))}
            </ol>)}
          {!rules.length && <p className="sh-none">No rules on this sheet yet.</p>}
          <button type="button" className="btn" onClick={() => open(blank(selection))}><I n="plus" s={14} />Add a rule</button>
        </div>
      )}
    </aside>
  );
}
