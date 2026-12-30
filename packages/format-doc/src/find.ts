// Literal find and replace for docs. The editor and edit_text share this matching.
import * as Y from 'yjs';
import { attrsAt } from './format.ts';
import { plain } from './nodes.ts';

export interface FindOpts { matchCase?: boolean; wholeWord?: boolean }
export interface Span { from: number; to: number }

const WORD = /[\p{L}\p{N}_]/u;
const wordAt = (s: string, i: number) => i >= 0 && i < s.length && WORD.test(s[i]!);

/** Non-overlapping matches of `needle` in `hay`. `.`, `*` and `$` are ordinary characters. */
export function findIn(hay: string, needle: string, opts: FindOpts = {}): Span[] {
  if (!needle) return [];
  const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opts.matchCase ? 'gu' : 'giu');
  const out: Span[] = [];
  for (const m of hay.matchAll(re)) {
    const from = m.index ?? 0, to = from + m[0].length;
    if (opts.wholeWord && (wordAt(hay, from - 1) || wordAt(hay, to))) continue;
    out.push({ from, to });
  }
  return out;
}

/** Adjacent runs of text under one parent, in reading order. A match may span formatted runs. */
function groups(node: Y.XmlElement, out: Y.XmlText[][] = []): Y.XmlText[][] {
  let cur: Y.XmlText[] = [];
  for (const c of node.toArray()) {
    if (c instanceof Y.XmlText) { if (c.length) cur.push(c); }
    else { if (cur.length) { out.push(cur); cur = []; } if (c instanceof Y.XmlElement) groups(c, out); }
  }
  if (cur.length) out.push(cur);
  return out;
}

function locate(group: Y.XmlText[], index: number, end: boolean): { t: Y.XmlText; i: number; g: number } {
  let left = index;
  for (let g = 0; g < group.length; g++) {
    const n = group[g]!.length;
    if ((!end && left < n) || (end && left <= n) || g === group.length - 1) return { t: group[g]!, i: Math.min(left, n), g };
    left -= n;
  }
  const t = group[0]!;
  return { t, i: 0, g: 0 };
}

function paint(group: Y.XmlText[], from: number, to: number, replace: string): void {
  const a = locate(group, from, false), b = locate(group, to, true);
  const keep = attrsAt(a.t, a.i);
  if (a.g === b.g) a.t.delete(a.i, b.i - a.i);
  else {
    a.t.delete(a.i, a.t.length - a.i);
    for (let g = a.g + 1; g < b.g; g++) group[g]!.delete(0, group[g]!.length);
    b.t.delete(0, b.i);
  }
  if (replace) a.t.insert(a.i, replace, keep);
}

/** Replace matches in one block. Returns how many places changed. */
export function replaceInBlock(node: Y.XmlElement, find: string, replace: string, opts: FindOpts & { all?: boolean } = {}): number {
  let count = 0;
  for (const group of groups(node)) {
    const hay = group.map(plain).join('');
    const hits = findIn(hay, find, opts);
    const use = opts.all ? hits : hits.slice(0, 1);
    for (const h of [...use].reverse()) paint(group, h.from, h.to, replace);
    count += use.length;
    if (count && !opts.all) break;
  }
  return count;
}
