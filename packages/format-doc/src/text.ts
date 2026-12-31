// Reading Markdown and plain text files into doc blocks.
import type * as Y from 'yjs';
import type { FileContext } from '@telloffice/kernel/kit';
import { buildBlock, ensureIds, fragment, type BlockInput } from './model.ts';
import { blockId, el, textNode } from './nodes.ts';
import { pipeRows } from './table.ts';

const decode = (bytes: Uint8Array) => new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
const LIST = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const IMAGE = /^\s*!\[([^\]]*)\]\(\s*(\S+?)(?:\s+"([^"]*)")?\s*\)\s*$/;

/** The blocks a Markdown file describes. Anything it does not recognise stays as a paragraph. */
export function markdownBlocks(src: string): BlockInput[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n'), out: BlockInput[] = [];
  let i = 0;
  const starts = (l: string) => !l.trim() || /^(```|~~~|#{1,6}\s|\s*>)/.test(l) || /^\s*<!--\s*page-break\s*-->\s*$/.test(l) || RULE.test(l) || LIST.test(l) || IMAGE.test(l);
  while (i < lines.length) {
    const line = lines[i]!;
    let m: RegExpExecArray | null;
    if (!line.trim()) { i++; continue; }
    if ((m = /^(```|~~~)/.exec(line))) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i]!.startsWith(m[1]!); i++) body.push(lines[i]!);
      i++; out.push({ type: 'code', text: body.join('\n') }); continue;
    }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line))) { out.push({ type: 'heading', level: Math.min(3, m[1]!.length), text: m[2]! }); i++; continue; }
    if (/^\s*<!--\s*page-break\s*-->\s*$/.test(line)) { out.push({ type: 'page_break' }); i++; continue; }
    if (RULE.test(line)) { out.push({ type: 'divider' }); i++; continue; }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]!); i++) body.push(lines[i]!.replace(/^\s*>\s?/, ''));
      out.push({ type: 'quote', text: body.join('\n').trim() }); continue;
    }
    if ((m = LIST.exec(line))) {
      const task = (s: string) => { const mm = LIST.exec(s); if (!mm || /\d/.test(mm[2]!)) return null; const body = mm[3]!; if (body[0] !== '[' || body[2] !== ']' || (body[1] !== ' ' && body[1] !== 'x' && body[1] !== 'X') || (body[3] !== ' ' && body[3] !== '\t')) return null; let i = 3; while (body[i] === ' ' || body[i] === '\t') i++; return { lead: mm[1]!, checked: body[1]!.toLowerCase() === 'x', text: body.slice(i) }; };
      if (task(line)) {
        const items: string[] = [];
        for (; i < lines.length && task(lines[i]!); i++) { const t = task(lines[i]!)!; items.push(`${'  '.repeat(Math.floor(t.lead.replace(/\t/g, '  ').length / 2))}${t.checked ? '[x] ' : '[ ] '}${t.text}`); }
        out.push({ type: 'checklist', items }); continue;
      }
      const numbered = /\d/.test(m[2]!), items: string[] = [];
      for (; i < lines.length && (m = LIST.exec(lines[i]!)) && !task(lines[i]!); i++) items.push(`${'  '.repeat(Math.floor(m[1]!.replace(/\t/g, '  ').length / 2))}${m[3]}`);
      out.push({ type: numbered ? 'numbered_list' : 'bullet_list', items }); continue;
    }
    if (line.includes('|') && TABLE_RULE.test(lines[i + 1] ?? '') && (lines[i + 1] ?? '').includes('-')) {
      const body: string[] = [];
      for (; i < lines.length && lines[i]!.includes('|'); i++) body.push(lines[i]!);
      const rows = pipeRows(body.join('\n'));
      if (rows) { out.push({ type: 'table', rows, header: true }); continue; }
    }
    if ((m = IMAGE.exec(line))) { out.push({ type: 'image', url: m[2]!, alt: m[1] || undefined, caption: m[3] || undefined }); i++; continue; }
    const body = [line.trim()];
    for (i++; i < lines.length && !starts(lines[i]!); i++) body.push(lines[i]!.trim());
    out.push({ type: 'paragraph', text: body.join(' ') });
  }
  return out;
}

const MIME = /^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,(.*)$/;
export async function readMarkdown(bytes: Uint8Array, doc: Y.Doc, ctx: FileContext): Promise<void> {
  const blocks = markdownBlocks(decode(bytes));
  for (const b of blocks) {
    if (b.type !== 'image' || !b.url) continue;
    const m = MIME.exec(b.url);
    if (m) { try { b.url = await ctx.saveAsset(Uint8Array.from(atob(m[2]!), c => c.charCodeAt(0)), m[1]!); } catch { /* the picture stays in the file as written */ } }
  }
  // A picture whose address cannot be shown becomes a line of text, so nothing in the file is lost.
  const nodes = blocks.map(b => (b.type === 'image' && !/^(\/api\/assets\/|https?:\/\/|data:image\/)/.test(b.url ?? '') ? buildBlock({ type: 'paragraph', text: `[Picture: ${b.alt || b.url}]` }) : buildBlock(b)));
  doc.transact(() => { if (nodes.length) fragment(doc).insert(fragment(doc).length, nodes); ensureIds(doc); });
}

/** Plain text: a blank line starts a new paragraph, and the characters are kept exactly as they are. */
export function readPlain(bytes: Uint8Array, doc: Y.Doc): void {
  const paras = decode(bytes).split(/\n[ \t]*\n+/).map(p => p.replace(/^\n+|\s+$/g, '')).filter(Boolean);
  doc.transact(() => { if (paras.length) fragment(doc).insert(fragment(doc).length, paras.map(p => el('paragraph', { id: blockId() }, [textNode(p, true)]))); });
}
