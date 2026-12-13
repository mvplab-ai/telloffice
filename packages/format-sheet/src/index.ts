// The Sheet format as the server sees it.
import type { FormatKit } from '@telloffice/kernel/kit';
import { ensureBook, findSheet, sheetCsv } from './book.ts';
import { outline, preview, thumb } from './outline.ts';
import { SHEET_SYSTEM_PROMPT, SHEET_TOOLS } from './tools.ts';
import { SHEET_TEMPLATES } from './templates.ts';

export * from './model.ts';
export * from './tools.ts';
export * from './chart-tools.ts';
export * from './templates.ts';

export const sheetKit: FormatKit = {
  format: 'sheet',
  roots: [{ name: 'book', kind: 'map' }],
  tools: SHEET_TOOLS,
  system: SHEET_SYSTEM_PROMPT,
  outline,
  init: ensureBook,
  prepare: ensureBook,
  scopeNote: scope => `The person has selected ${scope.label}. In the instruction, "this", "these" and "the selection" mean those cells (${scope.blockIds.join(', ')}). Change those cells, and other cells only where the instruction needs it, such as a total placed beside them.`,
  preview,
  thumb,
  templates: SHEET_TEMPLATES,
  // The Excel and CSV code is loaded only when a file is made or read, so the browser, which also imports this package, never carries it.
  exports: [
    { ext: 'xlsx', label: 'Excel (.xlsx)', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', make: async doc => (await import('./xlsx.ts')).toXlsx(doc) },
    // CSV holds one sheet: the one that `part` names, or the first.
    { ext: 'csv', label: 'CSV (.csv)', mime: 'text/csv; charset=utf-8', make: (doc, _ctx, part) => { const id = findSheet(doc, part); if (!id) throw new Error(`There is no sheet called ${JSON.stringify(part)}.`); return new TextEncoder().encode(sheetCsv(doc, id)); } },
  ],
  imports: [
    { ext: 'xlsx', label: 'Excel (.xlsx)', read: async (bytes, doc) => (await import('./xlsx.ts')).fromXlsx(bytes, doc) },
    { ext: 'csv', label: 'CSV (.csv)', read: async (bytes, doc) => (await import('./xlsx.ts')).fromCsv(bytes, doc) },
  ],
};
