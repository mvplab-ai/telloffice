import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addSlide, ensureDeck, getSlides } from '../src/deck.ts';
import { drawSlide } from '../src/render.ts';
import { themeOf } from '../src/themes.ts';
import { EMPTY_DOC, slidesFromDoc, type DocBlock } from '../src/from-doc.ts';

const deckOf = (blocks: DocBlock[], title = 'Plan') => {
  const mapped = slidesFromDoc(blocks, title);
  if ('error' in mapped) return mapped;
  const doc = new Y.Doc(); ensureDeck(doc);
  for (const s of mapped.slides) addSlide(doc, s.layout, s.content);
  return getSlides(doc);
};

describe('a deck from a doc', () => {
  it('maps title, headings, nested bullets, a picture and a table, and refuses an empty doc', () => {
    expect(slidesFromDoc([], 'Plan')).toEqual({ error: EMPTY_DOC });
    const slides = deckOf([
      { type: 'heading', level: 1, text: 'Spring plan' }, { type: 'heading', level: 1, text: 'Goals' },
      { type: 'paragraph', text: 'Plant more' }, { type: 'bullet_list', text: '', items: ['Water', '  Daily'] },
      { type: 'image', text: '', url: '/api/assets/pic1', alt: 'Beds', caption: 'North beds' },
      { type: 'table', text: '', rows: [['Item', 'Cost'], ['Tea', '4']], header: true },
    ]);
    if ('error' in slides) throw new Error(slides.error);
    expect(slides.map(s => s.layout)).toEqual(['title', 'content', 'picture', 'table']);
    expect(slides.map(s => s.parts.find(p => p.role === 'title')?.text)).toEqual(['Spring plan', 'Goals', 'Goals', 'Goals']);
    expect(slides[1]!.parts.find(p => p.role === 'body')?.text).toBe('- Plant more\n- Water\n  - Daily');
    expect(slides[2]!.parts.find(p => p.role === 'picture')).toMatchObject({ url: '/api/assets/pic1', alt: 'Beds' });
    expect(slides[3]!.parts.find(p => p.role === 'table')?.rows).toEqual([['Item', 'Cost'], ['Tea', '4']]);
  });
  it('uses Heading 2 when there is no Heading 1, and splits a long section', () => {
    const slides = deckOf([{ type: 'heading', level: 2, text: 'Notes' }, ...Array.from({ length: 40 }, (_, i) => ({ type: 'paragraph', text: `Line ${i + 1} ${'word '.repeat(12)}` }))], 'Garden');
    if ('error' in slides) throw new Error(slides.error);
    expect(slides[0]!.parts.find(p => p.role === 'title')?.text).toBe('Garden');
    expect(slides.length).toBeGreaterThan(2);
    expect(slides.slice(1).every(s => s.parts.find(p => p.role === 'title')?.text === 'Notes')).toBe(true);
  });
  it('splits an 800-word paragraph, a giant sentence and a giant word so no text overflows', () => {
    for (const text of [Array.from({ length: 800 }, (_, i) => `word${i}`).join(' '), `${Array.from({ length: 800 }, (_, i) => `word${i}`).join(' ')}.`, 'x'.repeat(4000)]) {
      const slides = deckOf([{ type: 'heading', level: 1, text: 'Long' }, { type: 'paragraph', text }]);
      if ('error' in slides) throw new Error(slides.error);
      expect(slides.length).toBeGreaterThan(2);
      expect(slides.slice(1).every(s => s.parts.find(p => p.role === 'title')?.text === 'Long')).toBe(true);
      for (const s of slides) for (const p of drawSlide(themeOf('plain'), s).parts) expect(p.over, `${s.layout} ${p.role}`).toBe(false);
    }
  });
});
