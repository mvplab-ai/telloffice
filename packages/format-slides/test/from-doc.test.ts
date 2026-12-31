import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addSlide, ensureDeck, getSlide, getSlides } from '../src/deck.ts';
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
  it('splits spaceless CJK, keeps checklist items, and ends a long table cell with an ellipsis', () => {
    const text = '漢字'.repeat(800), raw = new Y.Doc(); ensureDeck(raw);
    expect(drawSlide(themeOf('plain'), getSlide(raw, addSlide(raw, 'content', { title: '漢字', body: `- ${text}` }).id)!).parts.some(p => p.role === 'body' && p.over)).toBe(true);
    const slides = deckOf([{ type: 'heading', level: 1, text: '漢字' }, { type: 'paragraph', text }, { type: 'checklist', text: '', items: ['[ ] Buy milk', '[x] Call Sam'] }, { type: 'note', text: 'Keep me' }, { type: 'table', text: '', rows: [['Item', Array.from({ length: 800 }, (_, i) => `word${i}`).join(' ')], ['Tea', '4']], header: true }]);
    if ('error' in slides) throw new Error(slides.error);
    const bodies = slides.filter(s => s.layout === 'content').map(s => s.parts.find(p => p.role === 'body')?.text ?? '');
    expect(slides.length).toBeGreaterThan(3);
    expect(bodies.flatMap(b => b.split('\n')).map(l => l.replace(/^- /, '')).join('')).toBe(`${text}[ ] Buy milk[x] Call SamKeep me`);
    expect(slides.find(s => s.layout === 'table')!.parts.find(p => p.role === 'table')!.rows![0]![1]).toMatch(/…$/);
    expect(slides.find(s => s.layout === 'table')!.parts.find(p => p.role === 'table')!.rows![1]).toEqual(['Tea', '4']);
    for (const s of slides) for (const p of drawSlide(themeOf('plain'), s).parts) expect(p.over, `${s.layout} ${p.role}`).toBe(false);
  });
});
