// The Doc format's data shape: a Yjs XML fragment in the structure the editor (Tiptap/ProseMirror) uses.
// Every top-level node is a "block" with a stable id. Agent tools address blocks by that id.
import * as Y from 'yjs';
import { blockId, el, kids, md, para, plain, textNode, texts } from './nodes.ts';
import { lookNote } from './format.ts';
import { buildTable, pipeRows, tableInfo, tableLines } from './table.ts';

export { blockId, plain };
export const FIELD = 'default';
export const BLOCK_TYPES = ['paragraph', 'heading', 'bullet_list', 'numbered_list', 'checklist', 'quote', 'code', 'divider', 'page_break', 'table', 'image'] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export interface BlockInput {
  type: BlockType; text?: string; level?: number; items?: string[]; align?: string; font?: string; size?: number; color?: string;
  /** Tables: rows of cell text, and whether the first row is a header row (it is unless this is false). */
  rows?: string[][]; header?: boolean;
  /** Images: where the picture is, what it shows, a line under it, and how wide it is ("60%" of the page, or "320px"). */
  url?: string; alt?: string; caption?: string; width?: number | string;
}
export interface BlockInfo { id: string; type: BlockType | 'other'; level?: number; text: string; items?: string[]; rows?: string[][]; header?: boolean; url?: string; alt?: string; caption?: string; width?: string; align?: string }

const NODE: Record<Exclude<BlockType, 'page_break' | 'checklist'>, string> = { paragraph: 'paragraph', heading: 'heading', bullet_list: 'bulletList', numbered_list: 'orderedList', quote: 'blockquote', code: 'codeBlock', divider: 'horizontalRule', table: 'table', image: 'image' };
const TYPE = Object.fromEntries(Object.entries(NODE).map(([k, v]) => [v, k])) as Record<string, BlockType>;
/** Node types that carry an id attribute. Must match the editor's UniqueID configuration. */
export const ID_NODES = Object.values(NODE);
/** A page break is a divider node with the known attribute `break="page"`. Older editors show it as a divider and keep every other block. */
export const isPageBreak = (node: Y.XmlElement) => node.nodeName === 'horizontalRule' && node.getAttribute('break') === 'page';
/** A checklist is a bullet list with the known attribute `check="list"`. Each item stores `checked` as `true` or `false`. Older editors show bullets and keep every item's text. */
export const CHECK_LIST = 'list';
export const isChecklist = (node: Y.XmlElement) => node.nodeName === 'bulletList' && node.getAttribute('check') === CHECK_LIST;
export const itemChecked = (node: Y.XmlElement) => node.getAttribute('checked') === 'true';
const tickMark = (raw: string) => { if (raw[0] !== '[' || raw[2] !== ']' || (raw[1] !== ' ' && raw[1] !== 'x' && raw[1] !== 'X') || (raw[3] !== ' ' && raw[3] !== '\t')) return { checked: false, text: raw }; let i = 3; while (raw[i] === ' ' || raw[i] === '\t') i++; return { checked: raw[1]!.toLowerCase() === 'x', text: raw.slice(i) }; };

export const fragment = (doc: Y.Doc): Y.XmlFragment => doc.getXmlFragment(FIELD);

/** A picture's width as stored: "60%" of the page width or "320px". null is its own size, no wider than the page; undefined is not a width. */
export function imageWidth(v: number | string | null | undefined): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(%|px)?\s*$/.exec(String(v));
  if (!m) return /^\s*(auto|none|default|natural|original)\s*$/i.test(String(v)) ? null : undefined;
  const n = Number(m[1]), unit = m[2] ?? (n <= 100 ? '%' : 'px');
  if (!(n > 0)) return undefined;
  return unit === '%' ? `${Math.min(100, Math.max(5, Math.round(n)))}%` : `${Math.min(2000, Math.max(16, Math.round(n)))}px`;
}
export const IMAGE_ALIGN = ['left', 'center', 'right'] as const;
/** Where a picture may come from: a file stored with the document, a web address, or a picture written out as data. */
export const imageUrlOk = (url: string) => /^(\/api\/assets\/[\w.-]+|https?:\/\/\S+|data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+)$/.test(url.trim());
export function buildImage(a: { url: string; alt?: string | null; caption?: string | null; width?: number | string | null; align?: string | null }, id: string = blockId()): Y.XmlElement {
  return el('image', { id, src: a.url.trim(), alt: a.alt?.trim() || null, caption: a.caption?.trim() || null, width: imageWidth(a.width) ?? null, align: (IMAGE_ALIGN as readonly string[]).includes(a.align ?? '') ? a.align : 'center' }, []);
}

interface Item { text: string; kids: Item[]; checked?: boolean }
/** List items as a tree: two spaces (or a tab) at the start of an item put it one level under the item before it. */
function itemTree(items: string[], ticks = false): Item[] {
  const root: Item = { text: '', kids: [] }, path: Item[] = [root];
  for (const raw of items) {
    const lead = /^[ \t]*/.exec(raw)![0];
    const level = Math.min(path.length - 1, Math.floor([...lead].reduce((n, ch) => n + (ch === '\t' ? 2 : 1), 0) / 2), path.length > 1 ? 8 : 0);
    const body = raw.slice(lead.length).replace(/^(?:[-*•]|\d+[.)])\s+/, ''), tick = ticks ? tickMark(body) : { checked: false, text: body };
    const item: Item = { text: tick.text, kids: [], ...(ticks ? { checked: tick.checked } : {}) };
    path.length = level + 1;
    path[level]!.kids.push(item);
    path.push(item);
  }
  return root.kids;
}
const listEl = (name: string, items: Item[], id: string, check = false): Y.XmlElement => el(name, { id, ...(check ? { check: CHECK_LIST } : {}) }, items.map(i => el('listItem', check ? { checked: i.checked ? 'true' : 'false' } : {}, [para(i.text), ...(i.kids.length ? [listEl(name, i.kids, blockId(), check)] : [])])));
const isList = (n: Y.XmlElement) => n.nodeName === 'bulletList' || n.nodeName === 'orderedList';
function listItems(list: Y.XmlElement, depth = 0, out: string[] = [], ticks = isChecklist(list)): string[] {
  for (const li of kids(list)) {
    const own: Y.XmlText[] = [], inner: Y.XmlElement[] = [];
    for (const c of li.toArray()) { if (c instanceof Y.XmlText) own.push(c); else if (c instanceof Y.XmlElement) { if (isList(c)) inner.push(c); else texts(c, own); } }
    out.push('  '.repeat(depth) + (ticks ? (itemChecked(li) ? '[x] ' : '[ ] ') : '') + own.map(md).join(' '));
    for (const n of inner) listItems(n, depth + 1, out, ticks);
  }
  return out;
}

/** Build the stored node for one block. `id` keeps an existing block's identity when it is replaced. */
export function buildBlock(input: BlockInput, id: string = blockId()): Y.XmlElement {
  const text = input.text ?? '';
  switch (input.type) {
    case 'heading': return el('heading', { id, level: Math.min(3, Math.max(1, Math.round(input.level ?? 2))) }, text ? [textNode(text)] : []);
    case 'bullet_list':
    case 'numbered_list': return listEl(NODE[input.type], itemTree(input.items?.length ? input.items : text ? text.split('\n') : ['']), id);
    case 'checklist': return listEl('bulletList', itemTree(input.items?.length ? input.items : text ? text.split('\n') : ['[ ] '], true), id, true);
    case 'quote': return el('blockquote', { id }, [para(text)]);
    case 'code': return el('codeBlock', { id }, text ? [textNode(text, true)] : []);
    case 'divider': return el('horizontalRule', { id }, []);
    case 'page_break': return el('horizontalRule', { id, break: 'page' }, []);
    case 'table': return buildTable(input.rows?.length ? input.rows : pipeRows(text) ?? [[text]], input.header !== false, id);
    case 'image': return buildImage({ url: input.url ?? '', alt: input.alt, caption: input.caption, width: input.width, align: input.align }, id);
    default: return el('paragraph', { id }, text ? [textNode(text)] : []);
  }
}

export const textNodes = (node: Y.XmlElement): Y.XmlText[] => texts(node);

export function describe(node: Y.XmlElement): BlockInfo {
  const id = String(node.getAttribute('id') ?? '');
  if (node.nodeName === 'horizontalRule') return { id, type: isPageBreak(node) ? 'page_break' : 'divider', text: '' };
  const type = isChecklist(node) ? 'checklist' : TYPE[node.nodeName] ?? 'other';
  if (type === 'bullet_list' || type === 'numbered_list' || type === 'checklist') {
    const items = listItems(node);
    return { id, type, text: items.join('\n'), items };
  }
  if (type === 'table') {
    const t = tableInfo(node);
    return { id, type, text: t.rows.map(r => r.join(' | ')).join('\n'), rows: t.rows, header: t.header };
  }
  if (type === 'image') {
    const get = (k: string) => { const v = node.getAttribute(k) as unknown; return typeof v === 'string' && v ? v : undefined; };
    return { id, type, text: get('caption') ?? get('alt') ?? '', url: get('src') ?? '', alt: get('alt'), caption: get('caption'), width: get('width'), align: get('align') ?? 'center' };
  }
  const text = texts(node).map(type === 'code' ? plain : md).join('\n');
  return type === 'heading' ? { id, type, level: Number(node.getAttribute('level') ?? 1), text } : { id, type, text };
}

export function topLevel(doc: Y.Doc): Y.XmlElement[] {
  return fragment(doc).toArray().filter((c): c is Y.XmlElement => c instanceof Y.XmlElement);
}
export const listBlocks = (doc: Y.Doc): BlockInfo[] => topLevel(doc).map(describe);

export function findBlock(doc: Y.Doc, id: string): { node: Y.XmlElement; index: number } | null {
  const all = fragment(doc).toArray();
  for (let i = 0; i < all.length; i++) { const n = all[i]; if (n instanceof Y.XmlElement && n.getAttribute('id') === id) return { node: n, index: i }; }
  return null;
}

/** Give an id to any top-level block that lacks one, and fix duplicates. Returns how many were changed. */
export function ensureIds(doc: Y.Doc): number {
  let fixed = 0;
  const seen = new Set<string>();
  for (const n of topLevel(doc)) {
    const id = n.getAttribute('id') as string | undefined;
    if (!id || seen.has(id)) { const fresh = blockId(); n.setAttribute('id', fresh); seen.add(fresh); fixed++; } else seen.add(id);
  }
  return fixed;
}

const shortUrl = (u: string) => (u.startsWith('data:') ? `${u.slice(0, 30)}…` : u);
/** One list item as a line: its indent, a marker, then its words. */
const itemLine = (item: string, mark: string, pad: string) => { const lead = /^ */.exec(item)![0]; return `${pad}${lead}${mark} ${item.slice(lead.length)}`; };

/** A compact text view of the document for the model: one line per block, with its id. */
export function outline(doc: Y.Doc): string {
  const lines = topLevel(doc).map(node => {
    const cols = node.getAttribute('cols'), col = cols === '2' || cols === '3' ? `${cols} columns${node.getAttribute('colLine') === 'on' ? ', line between' : ''}` : '';
    const b = describe(node), note = [lookNote(node), col].filter(Boolean).join(', '), look = note ? ` {${note}}` : '';
    if (b.type === 'heading') return `[${b.id}] h${b.level}${look}: ${b.text}`;
    if (b.type === 'bullet_list' || b.type === 'numbered_list' || b.type === 'checklist') return `[${b.id}] ${b.type}${look}:\n${(b.items ?? []).map((i, n) => itemLine(i, b.type === 'numbered_list' ? `${n + 1}.` : '-', '    ')).join('\n')}`;
    if (b.type === 'divider') return `[${b.id}] divider${look}`;
    if (b.type === 'page_break') return `[${b.id}] page_break${look}`;
    if (b.type === 'table') { const rows = b.rows ?? []; return `[${b.id}] table, ${rows.length} row${rows.length === 1 ? '' : 's'} by ${rows[0]?.length ?? 0} column${rows[0]?.length === 1 ? '' : 's'}, ${b.header ? 'row 1 is the header row' : 'no header row'}${look}:\n${tableLines(node).map(l => `    ${l}`).join('\n')}`; }
    if (b.type === 'image') return `[${b.id}] image {${[b.align, b.width ?? 'its own size'].join(', ')}}: ${b.alt ? `alt text ${JSON.stringify(b.alt)}` : 'no alt text'}, ${b.caption ? `caption ${JSON.stringify(b.caption)}` : 'no caption'}, url ${shortUrl(b.url ?? '')}${look}`;
    return `[${b.id}] ${b.type}${look}: ${b.text}`;
  });
  return lines.length ? lines.join('\n') : '(the document is empty)';
}

const pipeCell = (c: string) => c.replace(/\|/g, '\\|').replace(/\n/g, '<br>');
/** The whole document as Markdown, for downloading. Fonts, sizes and colours are not part of Markdown and are left out. */
export function toMarkdown(doc: Y.Doc): string {
  return listBlocks(doc).map(b => {
    if (b.type === 'heading') return `${'#'.repeat(b.level ?? 1)} ${b.text}`;
    if (b.type === 'bullet_list') return (b.items ?? []).map(i => itemLine(i, '-', /^ */.exec(i)![0])).join('\n');
    if (b.type === 'checklist') return (b.items ?? []).map(i => { const lead = /^ */.exec(i)![0], tick = tickMark(i.slice(lead.length)); return `${lead}${lead}- [${tick.checked ? 'x' : ' '}] ${tick.text}`; }).join('\n');
    if (b.type === 'numbered_list') { const n: number[] = []; return (b.items ?? []).map(i => { const d = /^ */.exec(i)![0].length / 2; n.length = d + 1; n[d] = (n[d] ?? 0) + 1; return itemLine(i, `${n[d]}.`, /^ */.exec(i)![0]); }).join('\n'); }
    if (b.type === 'quote') return b.text.split('\n').map(l => `> ${l}`).join('\n');
    if (b.type === 'code') return `\`\`\`\n${b.text}\n\`\`\``;
    if (b.type === 'table') { const rows = b.rows ?? []; return rows.flatMap((r, i) => [`| ${r.map(pipeCell).join(' | ')} |`, ...(i === 0 ? [`| ${r.map(() => '---').join(' | ')} |`] : [])]).join('\n'); }
    if (b.type === 'image') return `![${(b.alt ?? '').replace(/[\[\]]/g, '')}](${b.url ?? ''})${b.caption ? `\n\n*${b.caption}*` : ''}`;
    if (b.type === 'page_break') return '<!-- page-break -->';
    return b.type === 'divider' ? '---' : b.text;
  }).join('\n\n') + '\n';
}

/** Plain text of the whole document, for search and previews. */
export function plainText(doc: Y.Doc, max = 600): string {
  let out = '';
  for (const n of topLevel(doc)) {
    const words = n.nodeName === 'image' ? [n.getAttribute('caption'), n.getAttribute('alt')].filter(Boolean).join(' ') : isPageBreak(n) ? '[page break]' : isChecklist(n) ? listItems(n).map(i => { const lead = /^ */.exec(i)![0], tick = tickMark(i.slice(lead.length)); return `${lead}[${tick.checked ? 'x' : ' '}] ${tick.text}`; }).join('\n') : texts(n).map(plain).join(' ');
    out += words + '\n';
    if (out.length > max) break;
  }
  return out.slice(0, max).trim();
}
