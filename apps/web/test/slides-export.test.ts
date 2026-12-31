// Picture names, the zip of those pictures, and the PDF page size.
import { describe, expect, it } from 'vitest';
import { pdfFromPages, picName, zipStore } from '../src/slides/export.ts';

describe('slide picture export', () => {
  it('numbers pictures with enough digits for the deck', () => {
    expect(picName(0, 2)).toBe('01.png');
    expect(picName(1, 2)).toBe('02.png');
    expect(picName(0, 100)).toBe('001.png');
    expect(picName(99, 100)).toBe('100.png');
  });
  it('stores named files in a zip', () => {
    const zip = zipStore([{ name: '01.png', data: Uint8Array.of(1, 2, 3) }, { name: '02.png', data: Uint8Array.of(4) }]);
    const text = new TextDecoder().decode(zip);
    expect(text.includes('01.png') && text.includes('02.png')).toBe(true);
    expect(zip[0]).toBe(0x50); expect(zip[1]).toBe(0x4b);
  });
  it('writes one 960 by 540 PDF page with the slide words', async () => {
    const pdf = await pdfFromPages([{ rgb: new Uint8Array(2 * 2 * 3), width: 2, height: 2, words: [{ t: 'Export one', x: 40, y: 80, s: 24 }] }]);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.includes('/MediaBox [0 0 960 540]')).toBe(true);
    expect(text.includes('(Export one)')).toBe(true);
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });
});
