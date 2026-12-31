// The Doc format as the server sees it.
import type * as Y from 'yjs';
import type { FormatKit } from '@telloffice/kernel/kit';
import { describe, ensureIds, outline, plainText, toMarkdown, topLevel } from './model.ts';
import { lookOf } from './format.ts';
import { pageIsDefault, readPage } from './page.ts';
import { readStyles, type StyleName } from './styles.ts';
import { DOC_SYSTEM_PROMPT, DOC_TOOLS } from './tools.ts';
import { DOC_TEMPLATES } from './templates.ts';

/** One line of a doc's miniature picture. */
export interface DocThumbLine { t: string; level?: number; text: string; align?: string; font?: string; color?: string; size?: number; bold?: boolean; italic?: boolean; /** A table's first few cells. */ rows?: string[][] }
const styleOf = (node: Y.XmlElement): StyleName | null => {
  if (node.nodeName === 'heading') { const level = Number(node.getAttribute('level') ?? 1); return level === 1 ? 'title' : level === 3 ? 'subheading' : 'heading'; }
  if (node.nodeName === 'blockquote') return 'quote';
  if (node.nodeName === 'codeBlock' || node.nodeName === 'horizontalRule' || node.nodeName === 'image') return null;
  return 'normal';
};
export interface DocThumbPage { lines: DocThumbLine[]; page: { size: string; orientation: string; top: number; right: number; bottom: number; left: number } }
export function docThumb(doc: Y.Doc, max = 16): DocThumbLine[] | DocThumbPage {
  const sheet = readStyles(doc);
  const lines = topLevel(doc).slice(0, max).map(node => {
    const b = describe(node), look = lookOf(node), name = styleOf(node), named = name ? sheet[name] : undefined;
    const bare = (t: string) => t.replace(/[*_`~]|<\/?u>/g, '');
    const line: DocThumbLine = { t: b.type, text: bare(b.rows ? '' : b.items ? b.items.slice(0, 4).join('\n') : b.text).slice(0, 160) };
    if (b.rows) line.rows = b.rows.slice(0, 4).map(r => r.slice(0, 4).map(c => bare(c).slice(0, 16)));
    if (b.level) line.level = b.level;
    if (look.align) line.align = look.align;
    if (look.font) line.font = look.font; else if (named?.font) line.font = named.font;
    if (look.color) line.color = look.color; else if (named?.color) line.color = named.color;
    if (look.size) line.size = parseFloat(look.size); else if (named?.size) line.size = named.size;
    if (named?.bold !== undefined) line.bold = named.bold;
    if (named?.italic !== undefined) line.italic = named.italic;
    return line;
  });
  const page = readPage(doc);
  return pageIsDefault(page) ? lines : { lines, page };
}

export const docKit: FormatKit = {
  format: 'doc',
  roots: [{ name: 'default', kind: 'xml' }, { name: 'styles', kind: 'map' }, { name: 'page', kind: 'map' }],
  tools: DOC_TOOLS,
  system: DOC_SYSTEM_PROMPT,
  outline,
  prepare: doc => { ensureIds(doc); },
  scopeNote: scope => `Change only these blocks, and leave every other block exactly as it is: ${scope.blockIds.join(', ')}.${scope.text ? `\nInside ${scope.blockIds.length === 1 ? 'that block' : 'those blocks'} the person has selected exactly these words: ${JSON.stringify(scope.text)}. "This", "it" or "the selection" in the instruction means those words, not the whole block.` : ''}`,
  preview: doc => plainText(doc),
  thumb: doc => docThumb(doc),
  templates: DOC_TEMPLATES,
  // The Word code and its libraries are loaded only when a file is made or read, so the browser, which also imports this package, never carries them.
  exports: [
    { ext: 'docx', label: 'Word (.docx)', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', make: async (doc, ctx) => (await import('./docx.ts')).toDocx(doc, ctx) },
    { ext: 'md', label: 'Markdown (.md)', mime: 'text/markdown; charset=utf-8', make: doc => new TextEncoder().encode(toMarkdown(doc)) },
    { ext: 'txt', label: 'Plain text (.txt)', mime: 'text/plain; charset=utf-8', make: doc => new TextEncoder().encode(`${plainText(doc, Infinity)}\n`) },
  ],
  imports: [
    { ext: 'docx', label: 'Word (.docx)', read: async (bytes, doc, ctx) => (await import('./docx.ts')).fromDocx(bytes, doc, ctx) },
    { ext: 'md', label: 'Markdown (.md)', read: async (bytes, doc, ctx) => (await import('./text.ts')).readMarkdown(bytes, doc, ctx) },
    { ext: 'txt', label: 'Plain text (.txt)', read: async (bytes, doc) => (await import('./text.ts')).readPlain(bytes, doc) },
  ],
};
