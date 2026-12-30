// The Doc format as the server sees it.
import type * as Y from 'yjs';
import type { FormatKit } from '@telloffice/kernel/kit';
import { describe, ensureIds, outline, plainText, toMarkdown, topLevel } from './model.ts';
import { lookOf } from './format.ts';
import { DOC_SYSTEM_PROMPT, DOC_TOOLS } from './tools.ts';
import { DOC_TEMPLATES } from './templates.ts';

/** One line of a doc's miniature picture. */
export interface DocThumbLine { t: string; level?: number; text: string; align?: string; font?: string; color?: string; size?: number; /** A table's first few cells. */ rows?: string[][] }
export function docThumb(doc: Y.Doc, max = 16): DocThumbLine[] {
  return topLevel(doc).slice(0, max).map(node => {
    const b = describe(node), look = lookOf(node);
    const bare = (t: string) => t.replace(/[*_`~]|<\/?u>/g, '');
    const line: DocThumbLine = { t: b.type, text: bare(b.rows ? '' : b.items ? b.items.slice(0, 4).join('\n') : b.text).slice(0, 160) };
    if (b.rows) line.rows = b.rows.slice(0, 4).map(r => r.slice(0, 4).map(c => bare(c).slice(0, 16)));
    if (b.level) line.level = b.level;
    if (look.align) line.align = look.align;
    if (look.font) line.font = look.font;
    if (look.color) line.color = look.color;
    if (look.size) line.size = parseFloat(look.size);
    return line;
  });
}

export const docKit: FormatKit = {
  format: 'doc',
  roots: [{ name: 'default', kind: 'xml' }, { name: 'styles', kind: 'map' }],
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
