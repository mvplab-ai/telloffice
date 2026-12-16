// Fill a template with data: each {{field}} in a doc or a sheet becomes the value of that field.
import * as Y from 'yjs';
import type { Format } from '@telloffice/kernel';
import { fragment } from '@telloffice/format-doc';
import { attrsAt } from '@telloffice/format-doc/format';
import { cellsOf, putCell, parseCell, sheetIds, type CellData } from '@telloffice/format-sheet';
import { getSlides, setNotes, updatePart } from '@telloffice/format-slides';

type XmlNode = Y.XmlElement | Y.XmlFragment;
const FIELD = /\{\{\s*([\w$-]+(?:\.[\w$-]+)*)\s*\}\}/g;
const WHOLE = /^\s*\{\{\s*([\w$-]+(?:\.[\w$-]+)*)\s*\}\}\s*$/;

/** The value at a path such as `customer.name` or `lines.0.price`. Undefined when the data does not have it. */
export function lookup(data: unknown, path: string): unknown {
  let at: unknown = data;
  for (const k of path.split('.')) { if (at === null || typeof at !== 'object') return undefined; at = (at as Record<string, unknown>)[k]; }
  return at;
}
/** A value as the words to put in a text. Null when there is nothing to put. */
const words = (v: unknown): string | null => (v === undefined || v === null ? null : typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : Array.isArray(v) && v.every(x => typeof x !== 'object' || x === null) ? v.join(', ') : null);

/** Fill the fields of a text and name the ones the data does not have. */
export function fillText(text: string, data: unknown, missing: Set<string>): string {
  return text.replace(FIELD, (all, path: string) => { const w = words(lookup(data, path)); if (w === null) { missing.add(path); return all; } return w; });
}

function texts(node: XmlNode, out: Y.XmlText[] = []): Y.XmlText[] {
  for (const c of node.toArray()) { if (c instanceof Y.XmlText) out.push(c); else if (c instanceof Y.XmlElement) texts(c, out); }
  return out;
}
/** The characters of a run of text, one for each place in it, so that a position found here is a position in the stored text. */
const flat = (t: Y.XmlText) => (t.toDelta() as { insert?: unknown }[]).map(op => (typeof op.insert === 'string' ? op.insert : '￼')).join('');

function fillDoc(doc: Y.Doc, data: unknown, missing: Set<string>) {
  for (const t of texts(fragment(doc))) {
    // From the end to the start, so that a place found earlier in the text is still right after a later one changed.
    for (const m of [...flat(t).matchAll(FIELD)].reverse()) {
      const w = words(lookup(data, m[1]!));
      if (w === null) { missing.add(m[1]!); continue; }
      const keep = attrsAt(t, m.index); // the value takes the formatting of the field it replaces
      t.delete(m.index, m[0].length);
      if (w) t.insert(m.index, w, keep);
    }
  }
}

function fillSheet(doc: Y.Doc, data: unknown, missing: Set<string>) {
  for (const id of sheetIds(doc)) {
    const found: [string, CellData][] = [];
    cellsOf(doc, id).forEach((d, k) => { if ((typeof d.v === 'string' && d.v.includes('{{')) || d.f?.includes('{{')) found.push([k, d]); });
    for (const [k, d] of found) {
      const at = parseCell(k);
      if (!at) continue;
      if (d.f) {
        // Inside a formula only a number or true and false can stand, so that data is never read as part of the formula.
        const f = d.f.replace(FIELD, (all, path: string) => { const v = lookup(data, path); if (typeof v === 'number' && Number.isFinite(v)) return String(v); if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; missing.add(path); return all; });
        if (f !== d.f) putCell(doc, id, at.c, at.r, { ...d, f });
        continue;
      }
      const whole = WHOLE.exec(d.v as string), v = whole ? lookup(data, whole[1]!) : undefined;
      // A cell that is one field alone takes the value with its type: a number stays a number that formulas can add.
      if (whole && (typeof v === 'number' || typeof v === 'boolean')) { putCell(doc, id, at.c, at.r, { ...d, v }); continue; }
      const next = fillText(d.v as string, data, missing);
      if (next !== d.v) putCell(doc, id, at.c, at.r, { ...d, v: next });
    }
  }
}

function fillSlides(doc: Y.Doc, data: unknown, missing: Set<string>) {
  for (const s of getSlides(doc)) {
    for (const p of s.parts) {
      const patch: Record<string, unknown> = {};
      if (p.text?.includes('{{')) patch.text = fillText(p.text, data, missing);
      if (p.rows?.some(r => r.some(c => c.includes('{{')))) patch.rows = p.rows.map(r => r.map(c => fillText(c, data, missing)));
      if (Object.keys(patch).length) updatePart(doc, p.id, patch);
    }
    if (s.notes.includes('{{')) setNotes(doc, s.id, fillText(s.notes, data, missing));
  }
}

/** Fill every field of one tab's document. Returns nothing; the fields with no value are added to `missing` and stay as they are. */
export function fill(format: Format, doc: Y.Doc, data: unknown, missing: Set<string>): void {
  doc.transact(() => { if (format === 'doc') fillDoc(doc, data, missing); else if (format === 'sheet') fillSheet(doc, data, missing); else if (format === 'slides') fillSlides(doc, data, missing); }, 'telloffice-system');
}
