// Every format the server knows, each as a kit with the same shape.
import * as Y from 'yjs';
import type { Format, TemplateCard } from '@telloffice/kernel';
import { blank, fromTemplate, type FormatKit, type Template } from '@telloffice/kernel/kit';
import { docKit } from '@telloffice/format-doc';
import { sheetKit } from '@telloffice/format-sheet';
import { slidesKit } from '@telloffice/format-slides';

export const KITS: Partial<Record<Format, FormatKit>> = { doc: docKit, sheet: sheetKit, slides: slidesKit };
export const kitFor = (format: Format): FormatKit | null => KITS[format] ?? null;
export const TEMPLATES: Template[] = Object.values(KITS).flatMap(k => k.templates);

/** What gets saved for a tab: its state, a line of text, and its miniature. */
export function saved(kit: FormatKit, doc: Y.Doc): { state: Uint8Array; preview: string; thumb: string } {
  let thumb = 'null';
  try { thumb = JSON.stringify(kit.thumb(doc) ?? null); } catch { /* a miniature is never worth failing a save for */ }
  return { state: Y.encodeStateAsUpdate(doc), preview: kit.preview(doc).slice(0, 600), thumb };
}
/** The first content of a new tab: a template, or the format's blank start. */
export const seed = (kit: FormatKit, template: Template | null) => saved(kit, template ? fromTemplate(kit, template) : blank(kit));

let cards: TemplateCard[] | null = null;
export function templateCards(): TemplateCard[] {
  cards ??= TEMPLATES.map(t => {
    const kit = kitFor(t.format)!;
    return { id: t.id, format: t.format, name: t.name, description: t.description, category: t.category, thumb: kit.thumb(fromTemplate(kit, t)) };
  });
  return cards;
}
