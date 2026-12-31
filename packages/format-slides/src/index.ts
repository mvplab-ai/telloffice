// The Slides format as the server sees it.
import type { FormatKit } from '@telloffice/kernel/kit';
import { ensureDeck } from './deck.ts';
import { outline, preview, thumb } from './outline.ts';
import { SLIDES_SYSTEM_PROMPT, SLIDES_TOOLS } from './tools.ts';
import { SLIDES_TEMPLATES } from './templates.ts';

export * from './model.ts';
export * from './tools.ts';
export * from './templates.ts';

export const slidesKit: FormatKit = {
  format: 'slides',
  roots: [{ name: 'deck', kind: 'map' }],
  tools: SLIDES_TOOLS,
  system: SLIDES_SYSTEM_PROMPT,
  outline,
  init: ensureDeck,
  prepare: ensureDeck,
  scopeNote: scope => `The person has selected ${scope.label}. In the instruction, "this", "these" and "the selection" mean that (${scope.blockIds.join(', ')}). Change that, and other slides or parts only where the instruction needs it.`,
  preview,
  thumb,
  templates: SLIDES_TEMPLATES,
  // The PowerPoint code is loaded only when a file is made or opened, so the browser, which also imports this package, never carries it.
  exports: [
    { ext: 'pptx', label: 'PowerPoint (.pptx)', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', make: async (doc, ctx) => (await import('./pptx.ts')).toPptx(doc, ctx) },
  ],
  imports: [
    { ext: 'pptx', label: 'PowerPoint (.pptx)', read: async (bytes, doc, ctx) => (await import('./from-pptx.ts')).fromPptx(bytes, doc, ctx) },
  ],
};
