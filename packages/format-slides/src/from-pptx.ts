// A PowerPoint file as a deck: text boxes, pictures, tables and notes. Other parts are counted and left out. External links are never fetched.
import * as Y from 'yjs';
import { strFromU8, unzipSync } from 'fflate';
import type { FileContext } from '@telloffice/kernel/kit';
import { LINK_COLS, LINK_ROWS, MAX_PARTS, MAX_SLIDES, addPart, addSlide, ensureDeck, setBackground } from './deck.ts';
import { H, W } from './types.ts';
import { cropPng, pictureSize } from './pptx.ts';

const EMU = 12700, MAX_UNPACKED = 80 * 1024 * 1024, MAX_ENTRIES = 2000, MAX_IMAGE = 10 * 1024 * 1024;
const NOT = 'This file is not a PowerPoint file (.pptx), or it is damaged. Open it in PowerPoint, save it again as .pptx and try once more.';
const OLD = 'This is an old PowerPoint file (.ppt) or a file locked with a password. Save it as .pptx without a password and try again.';
const MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
interface X { name: string; attrs: Record<string, string>; kids: X[]; text: string }
interface Box { x: number; y: number; w: number; h: number }
interface Group { box: Box; ch: Box }
interface Pack { files: Record<string, Uint8Array>; ctx: FileContext; skipped: number; kinds: Record<string, number>; theme: Record<string, string>; kx: number; ky: number }
interface Style { layout?: X; master?: X }
const skip = (pack: Pack, kind: string) => { pack.skipped++; pack.kinds[kind] = (pack.kinds[kind] ?? 0) + 1; };
type Item = { kind: 'text' | 'image' | 'table'; box: Box; text?: string; size?: number; color?: string; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right'; url?: string; alt?: string; fit?: 'cover' | 'contain'; rows?: string[][]; header?: boolean };
type Bits = { size?: number; color?: string; bold?: boolean; italic?: boolean };

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e] ?? all));
const local = (n: string) => { const at = n.indexOf(':'); return at < 0 ? n : n.slice(at + 1); };
function tree(src: string): X {
  const root: X = { name: '#root', attrs: {}, kids: [], text: '' }, stack = [root];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s>/]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  const attr = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (let m: RegExpExecArray | null; (m = token.exec(src));) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const node: X = { name: local(m[3]), attrs: {}, kids: [], text: '' };
      attr.lastIndex = 0;
      for (let a: RegExpExecArray | null; (a = attr.exec(m[4] ?? ''));) { const v = unescape(a[2] ?? a[3] ?? ''); node.attrs[a[1]!] = v; const p = local(a[1]!); if (!(p in node.attrs)) node.attrs[p] = v; }
      top.kids.push(node); if (!m[5]) stack.push(node);
    } else if (m[6]) top.text += unescape(m[6]);
  }
  return root;
}
const kid = (x: X | undefined, name: string) => x?.kids.find(k => k.name === name);
const kids = (x: X | undefined, name: string) => x?.kids.filter(k => k.name === name) ?? [];
function deep(x: X | undefined, name: string): X | undefined { if (!x) return; for (const k of x.kids) { if (k.name === name) return k; const hit = deep(k, name); if (hit) return hit; } }
const xml = (pack: Pack, name: string) => (pack.files[name] ? tree(strFromU8(pack.files[name]!)) : undefined);
const pt = (n: string | undefined) => (Number(n) || 0) / EMU;
const hex = (v: string | undefined) => (v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toUpperCase()}` : undefined);

function unpack(bytes: Uint8Array): Record<string, Uint8Array> {
  if (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Error(OLD);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error(NOT);
  let total = 0, entries = 0, files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: f => {
      if (++entries > MAX_ENTRIES) throw new Error(`This PowerPoint file has more than ${MAX_ENTRIES} parts, which is more than TellOffice opens.`);
      total += f.originalSize;
      if (total > MAX_UNPACKED) throw new Error('This PowerPoint file unpacks to more than 80 MB, which is more than TellOffice opens.');
      if (f.originalSize > MAX_IMAGE && /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name)) throw new Error('A picture in this PowerPoint file is larger than 10 MB.');
      return true;
    } });
  } catch (e) { if (e instanceof Error && /more than|larger than/.test(e.message)) throw e; throw new Error(NOT); }
  if (!files['ppt/presentation.xml']) throw new Error(NOT);
  return files;
}
function relsOf(pack: Pack, part: string) {
  const dir = part.includes('/') ? part.slice(0, part.lastIndexOf('/') + 1) : '', file = part.slice(dir.length);
  const id = new Map<string, string>(), kinds: [string, string][] = [];
  for (const r of kids(kid(xml(pack, `${dir}_rels/${file}.rels`), 'Relationships'), 'Relationship')) {
    if (!r.attrs.Id || !r.attrs.Target || r.attrs.TargetMode === 'External' || /^[a-z]+:/i.test(r.attrs.Target)) continue;
    const t = r.attrs.Target, path = (t.startsWith('/') ? t.slice(1) : dir + t).split('/').reduce<string[]>((p, seg) => { if (seg === '..') p.pop(); else if (seg && seg !== '.') p.push(seg); return p; }, []).join('/');
    id.set(r.attrs.Id, path); kinds.push([(r.attrs.Type ?? '').toLowerCase(), path]);
  }
  return { id, kind: (name: string) => kinds.find(([t]) => t.endsWith(`/${name.toLowerCase()}`))?.[1] };
}
function themeOf(pack: Pack, path: string | undefined) {
  const scheme = deep(xml(pack, path ?? 'ppt/theme/theme1.xml'), 'clrScheme'), out: Record<string, string> = {};
  for (const c of scheme?.kids ?? []) { const v = hex(kid(c, 'srgbClr')?.attrs.val) ?? hex(kid(c, 'sysClr')?.attrs.lastClr); if (v) out[c.name] = v; }
  if (out.lt1) out.bg1 = out.lt1; if (out.dk1) out.tx1 = out.dk1; if (out.lt2) out.bg2 = out.lt2; if (out.dk2) out.tx2 = out.dk2;
  return out;
}
const PMAX = 1e5, gma = (n: number, g: number) => Math.trunc((n / PMAX) ** g * PMAX + 0.5);
function paint(base: string | undefined, node: X | undefined) {
  if (!base || !node) return base;
  let m = 0, a = parseInt(base.slice(1, 3), 16), b = parseInt(base.slice(3, 5), 16), c = parseInt(base.slice(5, 7), 16);
  const rgb = () => { if (m === 1) { a = Math.trunc(gma(a, 1 / 2.3) * 255 / PMAX); b = Math.trunc(gma(b, 1 / 2.3) * 255 / PMAX); c = Math.trunc(gma(c, 1 / 2.3) * 255 / PMAX); } else if (m === 2) { if (!b || c === PMAX) a = b = Math.trunc(c / PMAX * 255 + 0.5); else if (c > 0) { const h = a / 216e5 * 6; let r = 0, g = 0, u = 0; if (h <= 1) { r = 1; g = h; } else if (h <= 2) { r = 2 - h; g = 1; } else if (h <= 3) { g = 1; u = h - 2; } else if (h <= 4) { g = 4 - h; u = 1; } else if (h <= 5) { r = h - 4; u = 1; } else { r = 1; u = 6 - h; } const s = b / PMAX; r = (r - 0.5) * s + 0.5; g = (g - 0.5) * s + 0.5; u = (u - 0.5) * s + 0.5; const L = 2 * c / PMAX - 1; if (L < 0) { r *= L + 1; g *= L + 1; u *= L + 1; } else if (L > 0) { r = 1 - (1 - r) * (1 - L); g = 1 - (1 - g) * (1 - L); u = 1 - (1 - u) * (1 - L); } a = Math.trunc(r * 255 + 0.5); b = Math.trunc(g * 255 + 0.5); c = Math.trunc(u * 255 + 0.5); } else a = b = c = 0; } m = 0; };
  const crgb = () => { if (m) rgb(); m = 1; a = gma(Math.trunc(a * PMAX / 255), 2.3); b = gma(Math.trunc(b * PMAX / 255), 2.3); c = gma(Math.trunc(c * PMAX / 255), 2.3); };
  const hsl = () => { if (m) rgb(); const R = a / 255, G = b / 255, B = c / 255, mn = Math.min(R, G, B), mx = Math.max(R, G, B), d = mx - mn; a = !d ? 0 : mx === R ? Math.trunc(((G - B) / d * 60 + 360) * 6e4 + 0.5) % 216e5 : mx === G ? Math.trunc(((B - R) / d * 60 + 120) * 6e4 + 0.5) : Math.trunc(((R - G) / d * 60 + 240) * 6e4 + 0.5); const L = Math.trunc((mn + mx) / 2 * PMAX + 0.5); b = !L || L === PMAX ? 0 : L <= 5e4 ? Math.trunc(d / (mn + mx) * PMAX + 0.5) : Math.trunc(d / (2 - mx - mn) * PMAX + 0.5); c = L; m = 2; };
  for (const k of node.kids) { const v = Number(k.attrs.val); if (!Number.isFinite(v)) continue; if (k.name === 'lumMod' || k.name === 'lumOff') { hsl(); c = Math.max(0, Math.min(PMAX, k.name === 'lumMod' ? Math.trunc(c * v / PMAX) : c + v)); if (!c || c === PMAX) b = 0; } else if (k.name === 'shade' || k.name === 'tint') { crgb(); const f = v / PMAX, one = (n: number) => Math.trunc(k.name === 'shade' ? n * f : PMAX - (PMAX - n) * f); a = one(a); b = one(b); c = one(c); } }
  rgb(); const h = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${h(a)}${h(b)}${h(c)}`.toUpperCase();
}
const colour = (pack: Pack, fill: X | undefined) => { const srgb = kid(fill, 'srgbClr'), scheme = kid(fill, 'schemeClr'); return paint(hex(srgb?.attrs.val), srgb) ?? paint(scheme?.attrs.val ? pack.theme[scheme.attrs.val] : undefined, scheme); };
function boxOf(xfrm: X | undefined): Box | null {
  const off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext');
  return off && ext ? { x: pt(off.attrs.x), y: pt(off.attrs.y), w: pt(ext.attrs.cx), h: pt(ext.attrs.cy) } : null;
}
function groupOf(sp: X): Group | null {
  const xfrm = kid(kid(sp, 'grpSpPr'), 'xfrm'), box = boxOf(xfrm), chOff = kid(xfrm, 'chOff'), chExt = kid(xfrm, 'chExt');
  return box && chOff && chExt ? { box, ch: { x: pt(chOff.attrs.x), y: pt(chOff.attrs.y), w: pt(chExt.attrs.cx), h: pt(chExt.attrs.cy) } } : null;
}
function mapBox(b: Box, g: Group | null): Box {
  if (!g) return b;
  const sx = g.ch.w ? g.box.w / g.ch.w : 1, sy = g.ch.h ? g.box.h / g.ch.h : 1;
  return { x: g.box.x + (b.x - g.ch.x) * sx, y: g.box.y + (b.y - g.ch.y) * sy, w: b.w * sx, h: b.h * sy };
}
const scale = (pack: Pack, b: Box): Box => ({ x: b.x * pack.kx, y: b.y * pack.ky, w: b.w * pack.kx, h: b.h * pack.ky });
function placeholders(root: X | undefined) {
  const out = new Map<string, Box>();
  const walk = (n: X | undefined) => { if (!n) return; if (n.name === 'sp') { const ph = deep(kid(n, 'nvSpPr'), 'ph'), box = boxOf(deep(kid(n, 'spPr'), 'xfrm')); if (ph && box) out.set(`${ph.attrs.type ?? 'body'}:${ph.attrs.idx ?? '0'}`, box); } for (const k of n.kids) walk(k); };
  walk(root); return out;
}
const phKey = (ph: X) => `${ph.attrs.type ?? 'body'}:${ph.attrs.idx ?? '0'}`;
function phShape(root: X | undefined, key: string): X | undefined {
  if (!root) return; for (const n of root.kids) { if (n.name === 'sp') { const ph = deep(kid(n, 'nvSpPr'), 'ph'); if (ph && (phKey(ph) === key || `${ph.attrs.type ?? 'body'}:0` === key)) return n; } const hit = phShape(n, key); if (hit) return hit; }
}
const mark = (t: string, bold: boolean, italic: boolean) => { const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t)!; return !m[2] ? t : m[1] + (bold && italic ? `***${m[2]}***` : bold ? `**${m[2]}**` : italic ? `*${m[2]}*` : m[2]) + m[3]; };
const flag = (v: string | undefined) => v === undefined ? undefined : v === '1' || v === 'true';
function bitsOf(pack: Pack, rp: X | undefined): Bits {
  if (!rp) return {};
  const sz = Number(rp.attrs.sz), color = colour(pack, kid(rp, 'solidFill'));
  return { ...(sz > 0 ? { size: sz / 100 } : {}), ...(color ? { color } : {}), ...(flag(rp.attrs.b) !== undefined ? { bold: flag(rp.attrs.b) } : {}), ...(flag(rp.attrs.i) !== undefined ? { italic: flag(rp.attrs.i) } : {}) };
}
const take = (dst: Bits, src: Bits) => { for (const k of ['size', 'color', 'bold', 'italic'] as const) if (dst[k] === undefined && src[k] !== undefined) (dst as Record<string, unknown>)[k] = src[k]; };
function lvlOf(style: X | undefined, lvl: number) { return kid(style, `lvl${Math.max(1, Math.min(9, lvl + 1))}pPr`); }
function styleChain(sp: X, style: Style): (X | undefined)[] {
  const ph = deep(kid(sp, 'nvSpPr'), 'ph'), key = ph ? phKey(ph) : '', type = ph ? (ph.attrs.type ?? 'body') : '';
  const lay = ph ? phShape(style.layout, key) : undefined, mas = ph ? phShape(style.master, key) ?? phShape(style.master, `${type}:0`) : undefined;
  const tx = deep(style.master, 'txStyles'), named = !ph ? undefined : type === 'title' || type === 'ctrTitle' ? kid(tx, 'titleStyle') : type === 'body' || type === 'subTitle' || type === 'obj' ? kid(tx, 'bodyStyle') : kid(tx, 'otherStyle');
  return [kid(sp, 'lstStyle') ?? kid(kid(sp, 'txBody'), 'lstStyle'), kid(lay, 'lstStyle') ?? kid(kid(lay, 'txBody'), 'lstStyle'), kid(mas, 'lstStyle') ?? kid(kid(mas, 'txBody'), 'lstStyle'), named];
}
function inherit(pack: Pack, sp: X, p: X, style: Style): Bits {
  const out: Bits = {}, lvl = Number(kid(p, 'pPr')?.attrs.lvl) || 0;
  take(out, bitsOf(pack, kid(kid(p, 'pPr'), 'defRPr')));
  for (const s of styleChain(sp, style)) take(out, bitsOf(pack, kid(lvlOf(s, lvl), 'defRPr')));
  return out;
}
function bulletOf(p: X, sp: X, style: Style): 'bullet' | 'number' | null {
  const pr = kid(p, 'pPr'), lvl = Number(pr?.attrs.lvl) || 0;
  const of = (n: X | undefined) => !n ? undefined : kid(n, 'buNone') ? null : kid(n, 'buAutoNum') ? 'number' as const : kid(n, 'buChar') ? 'bullet' as const : undefined;
  const own = of(pr); if (own !== undefined) return own;
  for (const s of styleChain(sp, style)) { const hit = of(lvlOf(s, lvl)); if (hit !== undefined) return hit; }
  return null;
}
function textOf(pack: Pack, sp: X, style: Style = {}) {
  const body = kid(sp, 'txBody'), lines: string[] = [];
  let size: number | undefined, color: string | undefined, boldAll = true, italicAll = true, any = false, align: Item['align'];
  for (const p of kids(body, 'p')) {
    const pr = kid(p, 'pPr'), al = pr?.attrs.algn, bits: string[] = [], base = inherit(pack, sp, p, style);
    if (!align && (al === 'ctr' || al === 'r' || al === 'l')) align = al === 'ctr' ? 'center' : al === 'r' ? 'right' : 'left';
    for (const r of kids(p, 'r')) {
      const t = kids(r, 't').map(n => n.text).join('') || r.text, look = bitsOf(pack, kid(r, 'rPr')); take(look, base);
      if (!t) continue;
      any = true; if (size === undefined && look.size) size = look.size; if (color === undefined && look.color) color = look.color;
      const bold = !!look.bold, italic = !!look.italic;
      if (!bold) boldAll = false; if (!italic) italicAll = false; bits.push(mark(t, bold, italic));
    }
    const line = bits.join(''), bullet = bulletOf(p, sp, style), lvl = Number(pr?.attrs.lvl) || 0;
    if (!line && !bullet) { if (lines.length) lines.push(''); continue; }
    lines.push(bullet ? `${lvl ? '  ' : ''}${bullet === 'number' ? '1. ' : '- '}${line}` : line);
  }
  let text = lines.join('\n').replace(/\n+$/, '');
  if (any && boldAll && italicAll) text = text.replace(/\*\*\*([^*]+)\*\*\*/g, '$1');
  else if (any && boldAll) text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  else if (any && italicAll) text = text.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1$2');
  return { text, size, color, bold: any && boldAll, italic: any && italicAll, align };
}
function notesOf(pack: Pack, path: string | undefined) {
  if (!path) return '';
  const lines: string[] = [];
  const walk = (n: X | undefined) => { if (!n) return; if (n.name === 'sp') { if (deep(kid(n, 'nvSpPr'), 'ph')?.attrs.type === 'sldImg') return; const t = textOf(pack, n).text.trim(); if (t) lines.push(t.replace(/\*+/g, '')); return; } for (const k of n.kids) walk(k); };
  walk(xml(pack, path)); return lines.join('\n').slice(0, 10_000);
}
async function picture(pack: Pack, rels: ReturnType<typeof relsOf>, pic: X) {
  const blip = deep(pic, 'blip'), svgId = deep(blip, 'svgBlip')?.attrs.embed, id = svgId || blip?.attrs.embed, path = id ? rels.id.get(id) : undefined, bytes = path ? pack.files[path] : undefined;
  if (!bytes) { skip(pack, 'picture'); return null; }
  if (bytes.byteLength > MAX_IMAGE) throw new Error('A picture in this PowerPoint file is larger than 10 MB.');
  const size = pictureSize(bytes); if (!size) { skip(pack, 'picture'); return null; }
  const src = deep(pic, 'srcRect'), cut = src && (Number(src.attrs.l) || Number(src.attrs.t) || Number(src.attrs.r) || Number(src.attrs.b));
  let out = bytes, fit: 'cover' | 'contain' = 'cover';
  if (cut) {
    const cropped = size.ext === 'png' ? cropPng(bytes, Number(src!.attrs.l) || 0, Number(src!.attrs.t) || 0, Number(src!.attrs.r) || 0, Number(src!.attrs.b) || 0) : null;
    if (cropped) { out = cropped; fit = 'contain'; } else skip(pack, 'crop');
  }
  return { url: await pack.ctx.saveAsset(out, MIME[size.ext]!), alt: deep(pic, 'cNvPr')?.attrs.descr || deep(pic, 'cNvPr')?.attrs.name || '', fit };
}
function tableOf(pack: Pack, frame: X): { rows: string[][]; header: boolean } | null {
  const tbl = deep(frame, 'tbl'); if (!tbl) return null;
  const cols = Math.max(kids(kid(tbl, 'tblGrid'), 'gridCol').length, ...kids(tbl, 'tr').map(tr => kids(tr, 'tc').length), 1), rows: string[][] = [];
  const text = (tc: X) => kids(kid(tc, 'txBody'), 'p').map(p => kids(p, 'r').map(r => kids(r, 't').map(n => n.text).join('') || r.text).join('')).join('\n');
  const cont = (tc: X | undefined) => !!tc && (tc.attrs.hMerge === '1' || tc.attrs.vMerge === '1');
  for (const tr of kids(tbl, 'tr')) {
    const row: string[] = [], tcs = kids(tr, 'tc');
    for (let i = 0; i < tcs.length && row.length < cols;) {
      const tc = tcs[i]!, gs = Math.max(1, Number(tc.attrs.gridSpan) || 1); row.push(cont(tc) ? '' : text(tc)); i++;
      for (let n = 1; n < gs && row.length < cols; n++) { if (cont(tcs[i])) { row.push(''); i++; } else if (!tcs[i] || tcs.length - i < cols - row.length) row.push(''); else break; }
    }
    while (row.length < cols) row.push('');
    rows.push(row);
  }
  if (!rows.length) return null;
  const header = kid(tbl, 'tblPr')?.attrs.firstRow === '1' || kid(tbl, 'tblPr')?.attrs.firstRow === 'true';
  if (rows.length > LINK_ROWS || cols > LINK_COLS) skip(pack, 'table');
  return { rows: rows.slice(0, LINK_ROWS).map(r => r.slice(0, LINK_COLS)), header };
}
async function walkSp(pack: Pack, node: X, rels: ReturnType<typeof relsOf>, ph: Map<string, Box>, group: Group | null, parts: Item[], style: Style): Promise<void> {
  if (node.name === 'grpSp') { const next = groupOf(node), mapped = next && group ? { box: mapBox(next.box, group), ch: next.ch } : next; for (const k of node.kids) await walkSp(pack, k, rels, ph, mapped ?? group, parts, style); return; }
  if (node.name === 'pic') { const box = boxOf(deep(kid(node, 'spPr'), 'xfrm')), pic = await picture(pack, rels, node); if (pic && box) parts.push({ kind: 'image', box: scale(pack, mapBox(box, group)), ...pic }); else if (pic) skip(pack, 'picture'); return; }
  if (node.name === 'sp') {
    const p = deep(kid(node, 'nvSpPr'), 'ph');
    let box = boxOf(deep(kid(node, 'spPr'), 'xfrm'));
    if (!box && p) box = ph.get(`${p.attrs.type ?? 'body'}:${p.attrs.idx ?? '0'}`) ?? ph.get(`${p.attrs.type ?? 'body'}:0`) ?? null;
    const look = textOf(pack, node, style);
    if (!look.text.trim()) { if (!(kid(node, 'txBody') || p)) skip(pack, 'shape'); return; }
    if (!box) { skip(pack, 'text'); return; }
    parts.push({ kind: 'text', box: scale(pack, mapBox(box, group)), ...look }); return;
  }
  if (node.name === 'graphicFrame') {
    const table = tableOf(pack, node), box = boxOf(kid(node, 'xfrm'));
    if (table && box) { parts.push({ kind: 'table', box: scale(pack, mapBox(box, group)), rows: table.rows, header: table.header }); return; }
    skip(pack, deep(node, 'tbl') ? 'table' : 'chart'); return;
  }
  if (node.name === 'cxnSp' || node.name === 'contentPart' || node.name === 'AlternateContent') { skip(pack, node.name === 'AlternateContent' ? 'other' : 'shape'); return; }
  if (node.name === 'spTree' || node.name === 'cSld' || node.name === 'sld' || node.name === '#root') for (const k of node.kids) await walkSp(pack, k, rels, ph, group, parts, style);
}

/** Read a PowerPoint file into an empty deck. Throws a sentence a person can act on when the file cannot be opened. */
export async function fromPptx(bytes: Uint8Array, doc: Y.Doc, ctx: FileContext): Promise<{ skipped: number; kinds: Record<string, number> }> {
  const pack: Pack = { files: unpack(bytes), ctx, skipped: 0, kinds: {}, theme: {}, kx: 1, ky: 1 };
  const root = kid(xml(pack, 'ppt/presentation.xml'), 'presentation'); if (!root) throw new Error(NOT);
  const links = relsOf(pack, 'ppt/presentation.xml'); pack.theme = themeOf(pack, links.kind('theme'));
  const sz = kid(root, 'sldSz'); pack.kx = W / (pt(sz?.attrs.cx) || W); pack.ky = H / (pt(sz?.attrs.cy) || H);
  const listed = kids(kid(root, 'sldIdLst'), 'sldId'), slides = listed.map(s => links.id.get(s.attrs['r:id'] ?? '') ?? '').filter(Boolean);
  if (!slides.length) throw new Error(listed.length ? NOT : 'This PowerPoint file has no slides.');
  if (slides.length > MAX_SLIDES) throw new Error(`This PowerPoint file has more than ${MAX_SLIDES} slides, which is more than TellOffice opens.`);
  const built: { notes: string; background: string | null; parts: Item[] }[] = [];
  for (const path of slides) {
    const slide = xml(pack, path); if (!slide) throw new Error(NOT);
    const rels = relsOf(pack, path), layoutPath = rels.kind('slideLayout'), layout = layoutPath ? xml(pack, layoutPath) : undefined, ph = placeholders(layout);
    const masterPath = layoutPath ? relsOf(pack, layoutPath).kind('slideMaster') : undefined, master = masterPath ? xml(pack, masterPath) : undefined;
    if (master) for (const [k, v] of placeholders(master)) if (!ph.has(k)) ph.set(k, v);
    const parts: Item[] = []; await walkSp(pack, slide, rels, ph, null, parts, { layout, master });
    if (parts.length > MAX_PARTS) { for (let i = MAX_PARTS; i < parts.length; i++) skip(pack, 'other'); parts.length = MAX_PARTS; }
    built.push({ notes: notesOf(pack, rels.kind('notesSlide')), background: colour(pack, deep(kid(kid(slide, 'sld') ?? slide, 'bg'), 'solidFill')) ?? null, parts });
  }
  doc.transact(() => {
    ensureDeck(doc);
    for (const s of built) {
      const made = addSlide(doc, 'blank', {}, { notes: s.notes });
      if (s.background) setBackground(doc, made.id, s.background);
      for (const p of s.parts) addPart(doc, made.id, p.kind === 'image' ? { kind: 'image', ...p.box, url: p.url, alt: p.alt, fit: p.fit ?? 'cover' } : p.kind === 'table' ? { kind: 'table', ...p.box, rows: p.rows, header: p.header } : { kind: 'text', ...p.box, text: p.text, size: p.size, color: p.color, bold: p.bold || undefined, italic: p.italic || undefined, align: p.align });
    }
  }, 'import');
  return { skipped: pack.skipped, kinds: pack.kinds };
}
