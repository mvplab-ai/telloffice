// The text of a part as the editor holds it while a person types, and back to the light Markdown that the deck stores.
import type { JSONContent } from '@tiptap/core';
import { parseText, type Para, type Run } from '@telloffice/format-slides/model';

const inline = (runs: Run[]): JSONContent[] => runs.filter(r => r.t).map(r => ({ type: 'text', text: r.t, marks: [...(r.bold ? [{ type: 'bold' }] : []), ...(r.italic ? [{ type: 'italic' }] : []), ...(r.code ? [{ type: 'code' }] : []), ...(r.href ? [{ type: 'link', attrs: { href: r.href } }] : [])] }));
const para = (p: Para): JSONContent => ({ type: 'paragraph', content: inline(p.runs) });
/** Stored text as a document for the editor. Items one level in go inside the item above them. */
export function toDoc(text: string | undefined): JSONContent {
  // An item that is one level in with no item above it is an item of the first level.
  const out: JSONContent[] = [], paras = parseText(text).map((p, i, all) => (p.list && p.level > 0 && !all[i - 1]?.list ? { ...p, level: 0 } : p));
  for (let i = 0; i < paras.length;) {
    const p = paras[i]!;
    if (!p.list) { out.push(para(p)); i++; continue; }
    const list: JSONContent = { type: p.list === 'bullet' ? 'bulletList' : 'orderedList', content: [] };
    for (; i < paras.length && paras[i]!.list === p.list && paras[i]!.level === 0; ) {
      const item: JSONContent = { type: 'listItem', content: [para(paras[i]!)] };
      i++;
      const inner: Para[] = [];
      while (i < paras.length && paras[i]!.list && paras[i]!.level > 0) inner.push(paras[i++]!);
      if (inner.length) item.content!.push({ type: inner[0]!.list === 'bullet' ? 'bulletList' : 'orderedList', content: inner.map(x => ({ type: 'listItem', content: [para(x)] })) });
      list.content!.push(item);
    }
    out.push(list);
  }
  return { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] };
}
function words(nodes: JSONContent[] | undefined): string {
  return (nodes ?? []).map(n => {
    if (n.type !== 'text' || !n.text) return '';
    const has = (m: string) => n.marks?.some(x => x.type === m), link = n.marks?.find(x => x.type === 'link')?.attrs?.href as string | undefined;
    if (link && /^(https?:|mailto:)/i.test(link)) return `[${n.text}](${link})`;
    if (has('code')) return `\`${n.text}\``;
    const lead = /^\s*/.exec(n.text)![0], tail = /\s*$/.exec(n.text.slice(lead.length))![0], core = n.text.slice(lead.length, n.text.length - tail.length);
    const mark = has('bold') && has('italic') ? '***' : has('bold') ? '**' : has('italic') ? '*' : '';
    return core && mark ? `${lead}${mark}${core}${mark}${tail}` : n.text;
  }).join('');
}
/** The document of the editor as stored text. */
export function fromDoc(doc: JSONContent): string {
  const lines: string[] = [];
  const walk = (nodes: JSONContent[] | undefined, depth: number) => {
    for (const n of nodes ?? []) {
      if (n.type === 'paragraph') { const t = words(n.content); if (t.trim()) lines.push(t); }
      else if (n.type === 'bulletList' || n.type === 'orderedList') {
        (n.content ?? []).forEach((item, k) => {
          const [first, ...rest] = item.content ?? [];
          lines.push(`${depth ? '  ' : ''}${n.type === 'bulletList' ? '-' : `${k + 1}.`} ${words(first?.content)}`);
          walk(rest, 1);
        });
      }
    }
  };
  walk(doc.content, 0);
  return lines.join('\n');
}
