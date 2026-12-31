import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { blank } from '@telloffice/kernel/kit';
import { addPart, addSlide, setTheme, slidesKit } from '../src/index.ts';
import { slidePngs, toPdf, toPictures } from '../src/picture.ts';

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGO4o6EBRwzEcQDzAxLBI9OCRQAAAABJRU5ErkJggg==', 'base64'));
const ctx = { asset: async (url: string) => (url === '/api/assets/a_pic' ? { bytes: PNG, mime: 'image/png' } : null), saveAsset: async () => '' };
const pdfText = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const pngSize = (bytes: Uint8Array) => ({ w: (bytes[16]! << 24) | (bytes[17]! << 16) | (bytes[18]! << 8) | bytes[19]!, h: (bytes[20]! << 24) | (bytes[21]! << 16) | (bytes[22]! << 8) | bytes[23]! });

async function deck() {
  const doc = blank(slidesKit);
  doc.transact(() => {
    setTheme(doc, 'midnight'); addSlide(doc, 'title', { title: 'Export deck', subtitle: 'Pictures too' });
    const s = addSlide(doc, 'blank');
    addPart(doc, s.id, { kind: 'text', x: 56, y: 40, w: 800, h: 80, text: 'Second slide' });
    addPart(doc, s.id, { kind: 'shape', shape: 'rounded', x: 56, y: 140, w: 200, h: 80, fill: 'accent', text: 'Go', color: 'on-accent' });
    addPart(doc, s.id, { kind: 'image', x: 300, y: 140, w: 180, h: 120, url: '/api/assets/a_pic', alt: 'Red square' });
    addPart(doc, s.id, { kind: 'image', x: 500, y: 140, w: 80, h: 80, url: 'https://example.com/remote.png', alt: 'Remote' });
    addPart(doc, s.id, { kind: 'table', x: 56, y: 300, w: 500, h: 160, rows: [['Item', 'Price'], ['Tea', '4']] });
  });
  return doc;
}

describe('a deck as a PDF and as pictures', () => {
  it('makes one PDF page per slide, 960 by 540, with the words as text', async () => {
    const text = pdfText(await toPdf(await deck(), ctx));
    expect(text.startsWith('%PDF-1.4') && text.match(/\/Type \/Page\b/g)?.length === 2 && text.match(/\/MediaBox \[0 0 960 540\]/g)?.length === 2).toBe(true);
    for (const word of ['Export deck', 'Pictures too', 'Second slide', 'Go', 'Item', 'Price', 'Tea']) expect(text).toContain(`(${word})`);
    expect(text).not.toContain('example.com');
  });
  it('makes one 1920 by 1080 PNG per slide, in a zip numbered in order', async () => {
    const doc = await deck();
    expect((await slidePngs(doc, ctx)).map(pngSize)).toEqual([{ w: 1920, h: 1080 }, { w: 1920, h: 1080 }]);
    expect(Object.keys(unzipSync(await toPictures(doc, ctx)))).toEqual(['01.png', '02.png']);
  });
  it('exports 50 slides without changing the deck', async () => {
    const doc = blank(slidesKit);
    doc.transact(() => { for (let i = 1; i <= 50; i++) addSlide(doc, 'title', { title: `Slide ${i}` }); });
    const before = doc.getMap('deck').toJSON(), t0 = Date.now(), pdf = await toPdf(doc, ctx), zip = unzipSync(await toPictures(doc, ctx));
    expect(Date.now() - t0).toBeLessThan(30000);
    expect(pdfText(pdf).match(/\/Type \/Page\b/g)).toHaveLength(50);
    expect(Object.keys(zip)).toHaveLength(50);
    expect(doc.getMap('deck').toJSON()).toEqual(before);
  });
});
