// The deck model, the layouts, the tools and the templates, with no server and no browser.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, blank, fromTemplate } from '@telloffice/kernel/kit';
import { FONTS } from '@telloffice/kernel/look';
import { H, LAYOUTS, THEMES, W, addPart, addSlide, applyContent, bindChartReader, bindRangeReader, bindTabCheck, contentOf, drawSlide, findPart, fitText, fromOf, getSlide, getSlides, outline, parseText, plainText, preview, shownParts, slideIds, slidesKit, themeId, themeOf, thumb, updatePart, type Content } from '../src/index.ts';
import { toPptx } from '../src/pptx.ts';
import { strFromU8, unzipSync } from 'fflate';

const run = (doc: Y.Doc, tool: string, input: unknown) => applyTool(slidesKit.tools, doc, tool, input, 'test');
const FULL: Content = { title: 'A title', subtitle: 'A subtitle', body: '- one\n- two', left: 'Left text', right: 'Right text', left_heading: 'Before', right_heading: 'After', picture_alt: 'A team at work', caption: 'A caption', number: '42%', label: 'of people', quote: 'It works.', attribution: 'Ada', items: [{ heading: 'One', text: 'First' }, { heading: 'Two', text: 'Second' }, { heading: 'Three', text: 'Third' }], rows: [['A', 'B'], ['1', '2']] };

describe('text', () => {
  it('reads light Markdown into paragraphs and runs', () => {
    expect(parseText('Plain **bold** and *italic* with `code` and [a link](https://example.com).\n\n- one\n  - inside\n- two\n1. first\n2. second')).toEqual([
      { level: 0, runs: [{ t: 'Plain ' }, { t: 'bold', bold: true }, { t: ' and ' }, { t: 'italic', italic: true }, { t: ' with ' }, { t: 'code', code: true }, { t: ' and ' }, { t: 'a link', href: 'https://example.com' }, { t: '.' }] },
      { level: 0, list: 'bullet', runs: [{ t: 'one' }] }, { level: 1, list: 'bullet', runs: [{ t: 'inside' }] }, { level: 0, list: 'bullet', runs: [{ t: 'two' }] },
      { level: 0, list: 'number', n: 1, runs: [{ t: 'first' }] }, { level: 0, list: 'number', n: 2, runs: [{ t: 'second' }] },
    ]);
    expect(plainText('**Bold** start\n- item')).toBe('Bold start\nitem');
    expect(parseText('')).toEqual([]);
    expect(parseText('2 * 3 * 4 and a_b')[0]!.runs).toEqual([{ t: '2 * 3 * 4 and a_b' }]);
    expect(parseText('[x](javascript:alert(1))')[0]!.runs.some(r => r.href)).toBe(false);
  });
  it('gives long text a smaller size so that it stays in its box, and says when it cannot', () => {
    expect(fitText('Short', 400, 100, 30)).toMatchObject({ size: 30, lines: 1, over: false });
    const long = fitText('word '.repeat(30), 400, 160, 30);
    expect(long.size).toBeLessThan(30);
    expect(long.over).toBe(false);
    expect(fitText('word '.repeat(30), 400, 160, 30, { shrink: false })).toMatchObject({ size: 30, over: true });
    expect(fitText('word '.repeat(60), 400, 160, 30)).toMatchObject({ size: 18, over: true }); // never smaller than 60% of its size
    expect(fitText('word '.repeat(2000), 400, 160, 30).over).toBe(true);
    expect(fitText('word '.repeat(26), 400, 160, 30, { heavy: true }).size).toBeLessThanOrEqual(fitText('word '.repeat(26), 400, 160, 30).size);
  });
});

describe('layouts', () => {
  it('each put their parts on the page, with no two text parts on top of each other', () => {
    for (const layout of LAYOUTS) {
      const placed = layout.place(FULL), texts = placed.filter(p => p.kind === 'text' && p.role !== 'deco');
      for (const p of placed) { expect(p.x, `${layout.id} ${p.role}`).toBeGreaterThanOrEqual(0); expect(p.y).toBeGreaterThanOrEqual(0); expect(p.x + p.w).toBeLessThanOrEqual(W + 0.01); expect(p.y + p.h).toBeLessThanOrEqual(H + 0.01); }
      for (const a of texts) for (const b of texts) if (a !== b) expect(a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01, `${layout.id}: ${a.role} and ${b.role} overlap`).toBe(true);
      expect(new Set(texts.map(t => t.role)).size).toBe(texts.length);
      if (layout.id !== 'blank') expect(placed.length, layout.id).toBeGreaterThan(0);
    }
    expect(LAYOUTS.map(l => l.id)).toEqual(['title', 'section', 'content', 'two-columns', 'comparison', 'picture-right', 'picture-left', 'picture', 'big-number', 'quote', 'cards', 'steps', 'table', 'title-only', 'closing', 'blank']);
  });
  it('leave out a part that has no words', () => {
    const only = LAYOUTS.find(l => l.id === 'content')!.place({ body: 'Just text' });
    expect(only.map(p => p.role)).toEqual(['body']);
    expect(only[0]!.y).toBeLessThan(60); // with no title, the text starts at the top
  });
});

describe('themes', () => {
  it('use fonts that ship with TellOffice, and colours that can be read', () => {
    const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
    for (const t of THEMES) {
      for (const f of [t.heading, t.body]) expect(FONTS.some(x => x.name === f && x.group !== 'computer'), `${t.id}: ${f}`).toBe(true);
      expect(contrast(t.ink, t.background), `${t.id} ink`).toBeGreaterThan(7);
      expect(contrast(t.muted, t.background), `${t.id} muted`).toBeGreaterThan(4.5);
      expect(contrast(t.onAccent, t.accent), `${t.id} on accent`).toBeGreaterThan(4.5);
      expect(contrast(t.ink, t.surface), `${t.id} on surface`).toBeGreaterThan(7);
    }
    expect(new Set(THEMES.map(t => t.id)).size).toBe(8);
    expect(themeOf('nothing').id).toBe('plain');
  });
});

describe('the deck', () => {
  it('keeps slides in order, each with its parts and their jobs', () => {
    const doc = blank(slidesKit);
    expect(slideIds(doc)).toEqual([]);
    expect(themeId(doc)).toBe('plain');
    const a = addSlide(doc, 'title', { title: 'Hello', subtitle: 'World' }), b = addSlide(doc, 'content', { title: 'Why', body: '- one\n- two' }, { notes: 'Say hello.' }), c = addSlide(doc, 'blank', {}, { index: 1 });
    expect(slideIds(doc)).toEqual([a.id, c.id, b.id]);
    expect(getSlide(doc, b.id)).toMatchObject({ layout: 'content', notes: 'Say hello.', background: null });
    expect(getSlide(doc, b.id)!.parts.map(p => p.role)).toEqual(['title', 'body']);
    expect(getSlide(doc, a.id)!.parts.map(p => p.role)).toEqual(['deco', 'title', 'subtitle']);
    expect(contentOf(getSlide(doc, b.id)!)).toEqual({ title: 'Why', body: '- one\n- two' });
    expect(findPart(doc, b.parts[1]!.id)).toMatchObject({ slide: b.id, part: { role: 'body' } });
    expect(getSlide(doc, addSlide(doc, 'section', { title: 'Part 2' }).id)!.background).toBe('accent');
    expect(getSlide(doc, a.id)).toMatchObject({ transition: 'fade', steps: [] });
  });

  it('reads a missing transition as fade, an unknown one as none, and keeps only real step ids', () => {
    const doc = blank(slidesKit), s = addSlide(doc, 'content', { title: 'Plan', body: 'One' }), slide = getSlide(doc, s.id)!;
    const map = doc.getMap('deck').get('slides') as Y.Map<Y.Map<unknown>>, raw = map.get(s.id)!;
    expect(getSlide(doc, s.id)).toMatchObject({ transition: 'fade', steps: [] });
    raw.set('transition', 'slide');
    raw.set('steps', [slide.parts[1]!.id, 'el_gone', 3, slide.parts[0]!.id]);
    expect(getSlide(doc, s.id)).toMatchObject({ transition: 'slide', steps: [slide.parts[1]!.id, slide.parts[0]!.id] });
    raw.set('transition', 'zoom');
    raw.set('steps', 'nope');
    expect(getSlide(doc, s.id)).toMatchObject({ transition: 'none', steps: [] });
    raw.set('transition', '');
    expect(getSlide(doc, s.id)!.transition).toBe('none');
    expect(shownParts(getSlide(doc, s.id)!, 0).map(p => p.id)).toEqual(slide.parts.map(p => p.id));
    raw.set('steps', [slide.parts[1]!.id]);
    expect(shownParts(getSlide(doc, s.id)!, 0).map(p => p.role)).toEqual(['title']);
    expect(shownParts(getSlide(doc, s.id)!, 1).map(p => p.role)).toEqual(['title', 'body']);
  });

  it('changes the words of a slide and keeps what a person changed by hand', () => {
    const doc = blank(slidesKit), s = addSlide(doc, 'content', { title: 'Old title', body: 'Old body' }), [title, body] = getSlide(doc, s.id)!.parts;
    updatePart(doc, body!.id, { x: 100, y: 200, color: '#FF0000' });
    const r = applyContent(doc, s.id, { title: 'New title', body: 'New body' });
    expect(r.changed.sort()).toEqual([title!.id, body!.id].sort());
    const after = getSlide(doc, s.id)!.parts;
    expect(after.map(p => p.id)).toEqual([title!.id, body!.id]);
    expect(after[1]).toMatchObject({ text: 'New body', x: 100, y: 200, color: '#FF0000' });
    expect(after[0]).toMatchObject({ text: 'New title', x: title!.x, y: title!.y });
    // Taking the title away moves the text up, when the person did not move the text.
    const t = addSlide(doc, 'content', { title: 'T', body: 'B' }), before = getSlide(doc, t.id)!.parts[1]!;
    const gone = applyContent(doc, t.id, { title: '' });
    expect(gone.removed).toHaveLength(1);
    expect(getSlide(doc, t.id)!.parts[0]!.y).toBeLessThan(before.y);
  });

  it('gives a slide a new layout and loses no words', () => {
    const doc = blank(slidesKit), s = addSlide(doc, 'content', { title: 'Plan', body: '- one\n- two' }), ids = getSlide(doc, s.id)!.parts.map(p => p.id);
    applyContent(doc, s.id, {}, 'two-columns');
    let now = getSlide(doc, s.id)!;
    expect(now.layout).toBe('two-columns');
    expect(contentOf(now)).toEqual({ title: 'Plan', left: '- one\n- two' });
    expect(now.parts[0]!.id).toBe(ids[0]);
    applyContent(doc, s.id, { right: 'More' }, 'content');
    now = getSlide(doc, s.id)!;
    expect(contentOf(now).body).toBe('- one\n- two\nMore');
    // Words that the new layout has no place for stay on the page as a free part.
    const q = addSlide(doc, 'big-number', { title: 'Growth', number: '42%', label: 'in a year', body: 'Why' });
    applyContent(doc, q.id, {}, 'title-only');
    const kept = getSlide(doc, q.id)!.parts;
    expect(kept.filter(p => !p.role).map(p => p.text).sort()).toEqual(['42%', 'Why', 'in a year']);
    expect(kept.find(p => p.role === 'title')!.text).toBe('Growth');
  });

  it('is drawn with the fonts and colours of its theme', () => {
    const doc = blank(slidesKit), s = addSlide(doc, 'section', { title: 'Part two', subtitle: 'The plan' }), c = addSlide(doc, 'content', { title: 'T', body: 'word '.repeat(300) });
    const midnight = themeOf('midnight'), drawn = drawSlide(midnight, getSlide(doc, s.id)!);
    expect(drawn.background).toBe(midnight.accent.toUpperCase());
    expect(drawn.parts.find(p => p.role === 'title')).toMatchObject({ color: midnight.onAccent.toUpperCase(), fontName: 'Space Grotesk', weight: 600 });
    const body = drawSlide(themeOf('plain'), getSlide(doc, c.id)!).parts.find(p => p.role === 'body')!;
    expect(body).toMatchObject({ fontName: 'Inter', weight: 400, color: '#16181D' });
    expect(body.size).toBeLessThan(22);
    expect(body.paras).toHaveLength(1);
  });
});

describe('the tools', () => {
  it('build a deck, change it, and tell the agent the ids and what does not fit', () => {
    const doc = new Y.Doc();
    const added = run(doc, 'add_slide', { layout: 'title', title: 'Our plan', subtitle: 'Spring 2027' });
    expect(added.ok).toBe(true);
    expect(added.message).toMatch(/^Added slide 1 \[sl_\w{6}\] with the layout title\. Its parts: title \[el_\w{6}\], subtitle \[el_\w{6}\]\.$/);
    expect(added.changed).toEqual([slideIds(doc)[0]]);
    expect(run(doc, 'add_slide', { layout: 'content', title: 'Goals', body: '- one\n- two', notes: 'Say why.' }).ok).toBe(true);
    expect(run(doc, 'add_slide', { layout: 'steps', title: 'First', items: [{ heading: 'a' }, { heading: 'b' }, { heading: 'c' }], after: 1 }).message).toContain('Added slide 2');
    expect(run(doc, 'add_slide', { layout: 'content', title: 'Start', after: 'start' }).message).toContain('Added slide 1');
    expect(getSlides(doc).map(s => s.layout)).toEqual(['content', 'title', 'steps', 'content']);

    const long = run(doc, 'add_slide', { layout: 'content', title: 'Too much', body: 'word '.repeat(700) });
    expect(long.ok).toBe(true);
    expect(long.message).toContain('Too long for its box');

    const set = run(doc, 'set_slide', { slide: 2, title: 'Our new plan', layout: 'closing', notes: 'Thank them.', background: 'surface' });
    expect(set.message).toContain('layout closing');
    expect(getSlides(doc)[1]).toMatchObject({ layout: 'closing', notes: 'Thank them.', background: 'surface' });
    expect(contentOf(getSlides(doc)[1]!)).toEqual({ title: 'Our new plan', subtitle: 'Spring 2027' });
    expect(run(doc, 'set_slide', { slide: 2, background: 'default' }).ok).toBe(true);
    expect(getSlides(doc)[1]!.background).toBeNull();
    const bodyId = getSlides(doc)[1]!.parts.find(p => p.role === 'title')!.id;
    expect(run(doc, 'set_slide', { slide: 2, transition: 'slide', steps: [bodyId] }).ok).toBe(true);
    expect(getSlides(doc)[1]).toMatchObject({ transition: 'slide', steps: [bodyId] });
    expect(run(doc, 'read_slides', { slides: [2] }).message).toContain('transition: slide');
    expect(run(doc, 'read_slides', { slides: [2] }).message).toContain(`steps: ${bodyId}`);
    const copy2 = run(doc, 'duplicate_slide', { slide: 2 });
    expect(copy2.ok).toBe(true);
    const copySlide = getSlides(doc)[2]!, copyTitle = copySlide.parts.find(p => p.role === 'title')!.id;
    expect(copySlide).toMatchObject({ transition: 'slide', steps: [copyTitle] });
    expect(copyTitle).not.toBe(bodyId);
    expect(run(doc, 'delete_slides', { slides: [3] }).ok).toBe(true);

    const text = run(doc, 'add_element', { slide: 3, kind: 'text', x: 600, y: 440, w: 300, h: 50, text: 'A note', color: 'red', size: 14 });
    const id = /\[(el_\w+)\]/.exec(text.message)![1]!;
    expect(findPart(doc, id)!.part).toMatchObject({ kind: 'text', text: 'A note', color: '#B42318', size: 14, x: 600 });
    expect(run(doc, 'add_element', { slide: 3, kind: 'shape', shape: 'arrow', x: 100, y: 100, w: 200, h: 0.5, line: 'accent', line_width: 3 }).ok).toBe(true);
    expect(run(doc, 'add_element', { slide: 3, kind: 'image', x: 0, y: 0, w: 200, h: 200, picture_alt: 'Our logo' }).message).toContain('no picture yet (wanted: Our logo)');
    expect(run(doc, 'update_element', { id, text: 'A longer note', bold: true, x: 620, order: 'back' }).ok).toBe(true);
    expect(findPart(doc, id)!.part).toMatchObject({ text: 'A longer note', bold: true, x: 620 });
    expect(getSlides(doc)[2]!.parts[0]!.id).toBe(id);
    expect(run(doc, 'delete_elements', { ids: [id, 'el_nothing'] }).message).toBe('Removed 1 part. Not found: el_nothing.');

    expect(run(doc, 'move_slide', { slide: 1, position: 3 }).message).toContain('is now number 3 of 5');
    const copy = run(doc, 'duplicate_slide', { slide: 3 });
    expect(copy.message).toContain('The copy is slide 4');
    expect(slideIds(doc)).toHaveLength(6);
    expect(run(doc, 'delete_slides', { slides: [4, 6] }).message).toBe('Removed 2 slides. The deck has 4 now.');
    expect(run(doc, 'set_theme', { theme: 'Midnight' }).changed).toHaveLength(4);
    expect(themeId(doc)).toBe('midnight');

    const read = run(doc, 'read_slides', { slides: [1] });
    expect(read.message).toContain('Theme: midnight.');
    expect(read.message).toContain('1. [sl_');
    expect(read.changed).toEqual([]);
    expect(outline(doc)).toContain('Deck: 4 slides, theme midnight.');
    expect(preview(doc)).toContain('Our new plan');
    expect(thumb(doc)).toMatchObject({ theme: 'midnight', count: 4 });
  });

  it('say what is wrong in words that the agent can act on, and change nothing', () => {
    const doc = new Y.Doc();
    run(doc, 'add_slide', { layout: 'content', title: 'One' });
    const before = Y.encodeStateAsUpdate(doc).length;
    const bad: [string, unknown, string][] = [
      ['add_slide', { layout: 'hero', title: 'x' }, 'There is no layout called "hero". The layouts are:'],
      ['add_slide', { layout: 'picture', picture: 'https://example.com/a.png' }, 'A picture must be one that this server keeps'],
      ['add_slide', { layout: 'content', after: 9 }, 'There is no slide 9. The deck has 1 slide: 1 [sl_'],
      ['set_slide', { slide: 'sl_nothing', title: 'x' }, 'There is no slide "sl_nothing"'],
      ['set_slide', { slide: 1 }, 'Nothing to change'],
      ['set_slide', { slide: 1, background: 'sparkly' }, 'is not a colour I know'],
      ['set_slide', { slide: 1, transition: 'zoom' }, 'The input for set_slide is not valid'],
      ['set_slide', { slide: 1, steps: ['el_nothing'] }, 'There is no part'],
      ['add_element', { slide: 1, kind: 'text', x: 0, y: 0, w: 10, h: 10 }, 'A text box needs "text".'],
      ['add_element', { slide: 1, kind: 'text', x: 0, y: 0, w: 10, h: 10, text: 'x', color: 'sparkly' }, 'is not a colour I know'],
      ['update_element', { id: 'el_nothing', text: 'x' }, 'There is no part with the id "el_nothing"'],
      ['delete_elements', { ids: ['el_nothing'] }, 'None of those parts exist'],
      ['delete_slides', { slides: [7] }, 'There is no slide 7'],
      ['set_theme', { theme: 'neon' }, 'There is no theme called "neon". The themes are: plain, editorial,'],
      ['move_slide', { slide: 1 }, 'The input for move_slide is not valid'],
    ];
    for (const [tool, input, message] of bad) { const r = run(doc, tool, input); expect(r.ok, `${tool} ${JSON.stringify(input)}`).toBe(false); expect(r.message).toContain(message); }
    expect(Y.encodeStateAsUpdate(doc).length).toBe(before);
    expect(run(new Y.Doc(), 'read_slides', {}).message).toBe('The deck has no slides.');
  });
});

describe('the templates', () => {
  it('all build, with text that fits and a different theme each', () => {
    expect(slidesKit.templates).toHaveLength(8);
    const themes = new Set<string>();
    for (const t of slidesKit.templates) {
      const doc = fromTemplate(slidesKit, t), slides = getSlides(doc), theme = themeOf(themeId(doc));
      themes.add(theme.id);
      expect(slides.length, t.name).toBeGreaterThanOrEqual(6);
      for (const s of slides) for (const p of drawSlide(theme, s).parts) expect(p.over, `${t.name}: ${s.layout} ${p.role}`).toBe(false);
      expect(slides[0]!.layout).toBe('title');
      expect(new Set(slides.map(s => s.layout)).size, t.name).toBeGreaterThanOrEqual(4);
    }
    expect(themes.size).toBe(8);
  });
});

describe('a table that follows a sheet', () => {
  const tab = 't_sheet0001';
  beforeEach(() => {
    bindTabCheck(id => id === tab);
    bindRangeReader(from => {
      if (from.tab !== tab) return [['SECRET']];
      if (from.range === 'A1:B2') return [['Item', 'Cost'], ['Tea', '$4.00']];
      if (from.range === 'A1:B3') return [['Item', 'Cost'], ['Cake', '$9.00'], ['Pie', '$3.00']];
      if (from.range === 'Z1:Z1') return [['This range is empty.']];
      if (from.range === 'A1:Z20') return [['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], ['A table shows 12 rows and 8 columns at most.']];
      return [['This range is not valid.']];
    });
  });
  afterEach(() => { bindRangeReader(null); bindTabCheck(null); });

  it('stores the link, shows the cells as the sheet shows them, and keeps older decks working', async () => {
    const doc = blank(slidesKit), slide = addSlide(doc, 'blank');
    const trial = new Y.Doc(); Y.applyUpdate(trial, Y.encodeStateAsUpdate(doc));
    const added = run(trial, 'add_element', { slide: slide.id, kind: 'table', x: 80, y: 80, w: 400, h: 160, from_tab: tab, from_range: 'A1:B2' });
    expect(added.ok, added.message).toBe(true); Y.applyUpdate(doc, Y.encodeStateAsUpdate(trial)); trial.destroy();
    const id = /\[(el_\w+)\]/.exec(added.message)![1]!;
    expect(findPart(doc, id)!.part.from).toEqual({ tab, sheet: '', range: 'A1:B2' });
    expect(getSlide(doc, slide.id)!.parts.find(p => p.id === id)!.rows).toEqual([['Item', 'Cost'], ['Tea', '$4.00']]);
    expect(run(doc, 'read_slides', {}).message).toContain(`from tab ${tab} sheet first A1:B2`);
    expect(run(doc, 'read_slides', {}).message).toContain('Tea | $4.00');
    const again = new Y.Doc(); Y.applyUpdate(again, Y.encodeStateAsUpdate(doc));
    expect(run(again, 'update_element', { id, from_range: 'A1:B3' }).ok).toBe(true); Y.applyUpdate(doc, Y.encodeStateAsUpdate(again)); again.destroy();
    expect(getSlide(doc, slide.id)!.parts.find(p => p.id === id)!.rows).toEqual([['Item', 'Cost'], ['Cake', '$9.00'], ['Pie', '$3.00']]);
    const pptx = strFromU8(unzipSync(await toPptx(doc, { asset: async () => null, saveAsset: async () => '' }))['ppt/slides/slide1.xml']!);
    expect(pptx).toContain('Cake');
    expect(pptx).toContain('$9.00');
    expect(run(doc, 'update_element', { id, unlink: true }).ok).toBe(true);
    expect(findPart(doc, id)!.part.from).toBeUndefined();
    expect(findPart(doc, id)!.part.rows).toEqual([['Item', 'Cost'], ['Cake', '$9.00'], ['Pie', '$3.00']]);
    const raw = (doc.getMap('deck').get('slides') as Y.Map<Y.Map<unknown>>).get(slide.id)!.get('parts') as Y.Map<Record<string, unknown>>;
    raw.set('el_oldxx', { id: 'el_oldxx', kind: 'table', x: 10, y: 10, w: 100, h: 40, rows: [['Keep']], from: { tab: 1, range: 'nope' } });
    ((doc.getMap('deck').get('slides') as Y.Map<Y.Map<unknown>>).get(slide.id)!.get('z') as Y.Array<string>).push(['el_oldxx']);
    expect(getSlide(doc, slide.id)!.parts.find(p => p.id === 'el_oldxx')).toMatchObject({ rows: [['Keep']] });
    expect(fromOf({ tab: 1, range: 'A1' })).toBeUndefined();
    expect(run(doc, 'add_element', { slide: slide.id, kind: 'table', x: 1, y: 1, w: 10, h: 10, from_tab: 'bad', from_range: 'A1' }).ok).toBe(false);
    expect(run(doc, 'add_element', { slide: slide.id, kind: 'table', x: 1, y: 1, w: 10, h: 10, from_tab: 't_otherfile1', from_range: 'A1:B2' }).message).toContain('sheet tab of this file');
    addPart(doc, slide.id, { kind: 'table', x: 20, y: 200, w: 200, h: 40, rows: [['Gone']], from: { tab: 't_otherfile1', sheet: '', range: 'A1:B2' } });
    expect(getSlide(doc, slide.id)!.parts.some(p => p.rows?.[0]?.[0] === 'This sheet tab is missing.')).toBe(true);
    expect(getSlides(doc).some(s => s.parts.some(p => p.rows?.[0]?.[0] === 'SECRET'))).toBe(false);
    expect(getSlide(doc, slide.id)!.parts.some(p => p.kind === 'table' && p.rows?.[0]?.[0] === 'Keep')).toBe(true);
  });
});

describe('a chart that follows a sheet', () => {
  const tab = 't_sheet0001';
  beforeEach(() => {
    bindTabCheck(id => id === tab);
    bindChartReader((from, type) => {
      if (from.tab !== tab) return { svg: '<svg></svg>', summary: 'SECRET' };
      if (from.range === 'A1:B3') return { svg: `<svg><text>Tea</text><text>4</text><text>${type}</text></svg>`, summary: `It draws 1 series over 2 points: Tea 4, Cake 9. ${type}` };
      if (from.range === 'A1:B4') return { svg: '<svg><text>Pie</text><text>12</text></svg>', summary: 'It draws 1 series over 3 points: Tea 4, Cake 9, Pie 12.' };
      if (from.range === 'Z1:Z1') return { svg: '<svg><text>Nothing to draw yet: Z1:Z1 is empty.</text></svg>', summary: 'Nothing to draw yet: Z1:Z1 is empty.' };
      if (from.range === 'A1:B2') return { svg: '<svg><text>A1:B2 has no numbers to draw.</text></svg>', summary: 'A1:B2 has no numbers to draw.' };
      if (from.range === 'A1:Z80') return { svg: '<svg><text>only the first 5000 of 8000 points are drawn</text></svg>', summary: 'Note: only the first 5000 of 8000 points are drawn.' };
      return { svg: '<svg><text>This range is not valid.</text></svg>', summary: 'This range is not valid.' };
    });
  });
  afterEach(() => { bindChartReader(null); bindTabCheck(null); });

  it('stores the link and type, shows the current values, and keeps older decks working', async () => {
    const doc = blank(slidesKit), slide = addSlide(doc, 'blank');
    const trial = new Y.Doc(); Y.applyUpdate(trial, Y.encodeStateAsUpdate(doc));
    const added = run(trial, 'add_element', { slide: slide.id, kind: 'chart', x: 80, y: 80, w: 400, h: 240, from_tab: tab, from_range: 'A1:B3', chart: 'bar' });
    expect(added.ok, added.message).toBe(true); Y.applyUpdate(doc, Y.encodeStateAsUpdate(trial)); trial.destroy();
    const id = /\[(el_\w+)\]/.exec(added.message)![1]!;
    expect(findPart(doc, id)!.part.from).toEqual({ tab, sheet: '', range: 'A1:B3' });
    expect(findPart(doc, id)!.part.chart).toBe('bar');
    expect(getSlide(doc, slide.id)!.parts.find(p => p.id === id)!.alt).toContain('Tea 4, Cake 9');
    expect(run(doc, 'read_slides', {}).message).toContain(`from tab ${tab} sheet first A1:B3`);
    expect(run(doc, 'read_slides', {}).message).toContain('bar');
    expect(run(doc, 'read_slides', {}).message).toContain('Tea 4, Cake 9');
    const again = new Y.Doc(); Y.applyUpdate(again, Y.encodeStateAsUpdate(doc));
    expect(run(again, 'update_element', { id, from_range: 'A1:B4', chart: 'line' }).ok).toBe(true); Y.applyUpdate(doc, Y.encodeStateAsUpdate(again)); again.destroy();
    expect(findPart(doc, id)!.part.chart).toBe('line');
    expect(getSlide(doc, slide.id)!.parts.find(p => p.id === id)!.alt).toContain('Pie 12');
    const pptx = unzipSync(await toPptx(doc, { asset: async () => null, saveAsset: async () => '' }));
    expect(strFromU8(pptx['ppt/slides/slide1.xml']!)).toContain('Pie 12');
    expect(strFromU8(pptx['ppt/media/chart1.svg']!)).toContain('Pie');
    expect(pptx['ppt/media/chart1.png']!.subarray(0, 8)).toEqual(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10));
    expect(run(doc, 'update_element', { id, unlink: true }).ok).toBe(true);
    expect(findPart(doc, id)!.part.from).toBeUndefined();
    expect(findPart(doc, id)!.part.url).toContain('Pie');
    expect(run(doc, 'add_element', { slide: slide.id, kind: 'chart', x: 1, y: 1, w: 10, h: 10, from_tab: 't_otherfile1', from_range: 'A1:B3' }).message).toContain('sheet tab of this file');
    addPart(doc, slide.id, { kind: 'chart', x: 20, y: 200, w: 200, h: 80, chart: 'column', from: { tab: 't_otherfile1', sheet: '', range: 'A1:B3' } });
    expect(getSlide(doc, slide.id)!.parts.some(p => p.alt === 'This sheet tab is missing.')).toBe(true);
    expect(getSlides(doc).some(s => s.parts.some(p => (p.alt ?? '').includes('SECRET') || (p.url ?? '').includes('SECRET')))).toBe(false);
    expect(run(doc, 'add_element', { slide: slide.id, kind: 'chart', x: 40, y: 40, w: 200, h: 120, from_tab: tab, from_range: 'Z1:Z1' }).ok).toBe(true);
    expect(run(doc, 'read_slides', {}).message).toContain('Z1:Z1 is empty');
    expect(run(doc, 'add_element', { slide: slide.id, kind: 'chart', x: 40, y: 180, w: 200, h: 120, from_tab: tab, from_range: 'A1:B2' }).ok).toBe(true);
    expect(run(doc, 'read_slides', {}).message).toContain('no numbers to draw');
    expect(run(doc, 'add_element', { slide: slide.id, kind: 'chart', x: 40, y: 320, w: 200, h: 120, from_tab: tab, from_range: 'A1:Z80' }).ok).toBe(true);
    expect(run(doc, 'read_slides', {}).message).toContain('only the first 5000 of 8000 points are drawn');
    const raw = (doc.getMap('deck').get('slides') as Y.Map<Y.Map<unknown>>).get(slide.id)!.get('parts') as Y.Map<Record<string, unknown>>;
    raw.set('el_oldch', { id: 'el_oldch', kind: 'chart', x: 10, y: 10, w: 100, h: 40, chart: 'nope', from: { tab: 1, range: 'nope' } });
    ((doc.getMap('deck').get('slides') as Y.Map<Y.Map<unknown>>).get(slide.id)!.get('z') as Y.Array<string>).push(['el_oldch']);
    expect(getSlide(doc, slide.id)!.parts.find(p => p.id === 'el_oldch')!.alt).toBe('This chart type is not known.');
    expect(getSlide(doc, slide.id)!.parts.some(p => p.kind === 'table' || p.role === 'title' || p.kind === 'chart')).toBe(true);
  });
});
