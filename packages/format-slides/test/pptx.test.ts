// The PowerPoint file: its parts are all there, each is well-formed XML, and it holds what the deck holds.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { blank, fromTemplate } from '@telloffice/kernel/kit';
import { addPart, addSlide, setNotes, setTheme, slidesKit } from '../src/index.ts';
import { pictureSize, toPptx } from '../src/pptx.ts';

// A real 3x2 PNG, a 4x2 WebP, an SVG, and the first bytes of a JPEG and a GIF with sizes in them.
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAFUHM0zAAAAEklEQVR4nGP4z8DAAMIgCsQCAB3UA/3OeSJ5AAAAAElFTkSuQmCC', 'base64'));
const WEBP = Uint8Array.from(Buffer.from('UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoEAAIAAgA0JaACdLoB+AADsAD+8Oj3/yC5YXXI1/8gP+MqfGVP+PIAAAA=', 'base64'));
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#c0392b"/></svg>');
const ctx = { asset: async (url: string) => (url === '/api/assets/a_pic' ? { bytes: PNG, mime: 'image/png' } : url === '/api/assets/a_webp' ? { bytes: WEBP, mime: 'image/webp' } : url === '/api/assets/a_svg' ? { bytes: SVG, mime: 'image/svg+xml' } : null), saveAsset: async () => '' };

/** Throws when a text is not well-formed XML: each tag that opens is closed, in order. */
function wellFormed(xml: string, name: string) {
  const open: string[] = [];
  for (const m of xml.replace(/<\?xml[^?]*\?>/, '').matchAll(/<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>/g)) {
    if (m[4]) continue;
    if (m[1]) { const was = open.pop(); if (was !== m[2]) throw new Error(`${name}: </${m[2]}> closes <${was}>`); } else open.push(m[2]!);
  }
  if (open.length) throw new Error(`${name}: <${open.at(-1)}> is not closed`);
  if (/<[^>]*</.test(xml.replace(/<a:t>[^<]*<\/a:t>/g, ''))) throw new Error(`${name}: a tag is broken`);
  if (/&(?!(amp|lt|gt|quot|apos);)/.test(xml)) throw new Error(`${name}: an & is not escaped`);
}

async function deck() {
  const doc = blank(slidesKit);
  doc.transact(() => {
    setTheme(doc, 'editorial');
    addSlide(doc, 'title', { title: 'Plan & <budget>', subtitle: 'For "Acme"' }, { notes: 'Welcome them.\nSay why we are here.' });
    const s = addSlide(doc, 'picture-right', { title: 'The team', body: '- One **bold** point\n  - A point inside\n1. First\n2. Second\nSee [the site](https://example.com/a?b=1&c=2) and `code`.', picture: '/api/assets/a_pic', picture_alt: 'The team at work' });
    addPart(doc, s.id, { kind: 'shape', shape: 'arrow', x: 100, y: 400, w: 200, h: 30, line: 'accent', lineWidth: 3 });
    addPart(doc, s.id, { kind: 'shape', shape: 'rounded', x: 320, y: 400, w: 120, h: 60, fill: 'accent', text: 'Go', color: 'on-accent' });
    addPart(doc, s.id, { kind: 'image', x: 0, y: 0, w: 100, h: 100, alt: 'Our logo' });
    addPart(doc, s.id, { kind: 'image', x: 0, y: 110, w: 100, h: 100, url: '/api/assets/a_webp', alt: 'A webp' });
    addPart(doc, s.id, { kind: 'image', x: 0, y: 220, w: 200, h: 50, url: '/api/assets/a_pic', fit: 'contain' });
    addPart(doc, s.id, { kind: 'image', x: 220, y: 220, w: 80, h: 40, url: '/api/assets/a_svg', alt: 'A svg' });
    addSlide(doc, 'table', { title: 'Prices', rows: [['Item', 'Price'], ['Tea', '$4'], ['Cake']] });
    setNotes(doc, addSlide(doc, 'section', { title: 'Part two' }).id, '');
  });
  const files = unzipSync(await toPptx(doc, ctx));
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, k.startsWith('ppt/media/') ? v : strFromU8(v)])) as Record<string, string>;
}

describe('a deck as a PowerPoint file', () => {
  it('has each part that PowerPoint needs, as well-formed XML', async () => {
    const f = await deck();
    for (const need of ['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'docProps/app.xml', 'ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels', 'ppt/theme/theme1.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideMasters/_rels/slideMaster1.xml.rels', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', 'ppt/notesMasters/notesMaster1.xml', 'ppt/theme/theme2.xml', 'ppt/notesSlides/notesSlide1.xml', 'ppt/media/image1.png']) expect(Object.keys(f), need).toContain(need);
    for (const [name, xml] of Object.entries(f)) if (!name.startsWith('ppt/media/')) wellFormed(xml, name);
    expect(Object.keys(f).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))).toHaveLength(4);
    expect(Object.keys(f).filter(k => k.startsWith('ppt/notesSlides/') && k.endsWith('.xml'))).toEqual(['ppt/notesSlides/notesSlide1.xml']);
    // Each part that a relation or the list of types names is in the file.
    for (const [name, xml] of Object.entries(f)) if (name.endsWith('.rels')) for (const m of xml.matchAll(/Target="([^"]+)"(?! TargetMode)/g)) { const base = name.replace(/_rels\/[^/]+$/, ''), parts = (base + m[1]!).split('/'), path: string[] = []; for (const p of parts) { if (p === '..') path.pop(); else path.push(p); } expect(Object.keys(f), `${name} -> ${m[1]}`).toContain(path.join('/')); }
    for (const m of f['[Content_Types].xml']!.matchAll(/PartName="\/([^"]+)"/g)) expect(Object.keys(f), m[1]).toContain(m[1]);
    for (const k of Object.keys(f)) if (k.endsWith('.xml') && !k.startsWith('[')) expect(f['[Content_Types].xml'], k).toContain(`PartName="/${k}"`);
    expect(f['ppt/presentation.xml']).toContain('<p:sldSz cx="12192000" cy="6858000"/>');
    expect(f['ppt/presentation.xml']!.match(/<p:sldId /g)).toHaveLength(4);
  });

  it('holds the words, the look, the pictures, the table and the notes of the deck', async () => {
    const f = await deck(), s1 = f['ppt/slides/slide1.xml']!, s2 = f['ppt/slides/slide2.xml']!, s3 = f['ppt/slides/slide3.xml']!;
    expect(s1).toContain('<a:t>Plan &amp; &lt;budget&gt;</a:t>');
    expect(s1).toContain('<a:t>For &quot;Acme&quot;</a:t>');
    expect(s1).toContain('<a:latin typeface="Fraunces"/>');
    expect(s1).toContain('<a:srgbClr val="FBF8F2"/>'); // the background of the theme
    expect(s1).toMatch(/<a:off x="711200" y="2489200"\/><a:ext cx="9753600" cy="1905000"\/>/); // the title, at its place in points times 12700
    expect(f['ppt/notesSlides/notesSlide1.xml']).toContain('<a:t>Welcome them.</a:t>');
    expect(f['ppt/notesSlides/notesSlide1.xml']).toContain('<a:t>Say why we are here.</a:t>');
    expect(f['ppt/slides/_rels/slide1.xml.rels']).toContain('notesSlides/notesSlide1.xml');
    expect(f['ppt/slides/_rels/slide2.xml.rels']).not.toContain('notesSlide');

    expect(s2).toContain('<a:buChar char="•"/>');
    expect(s2).toContain('lvl="1"');
    expect(s2).toContain('<a:buAutoNum type="arabicPeriod"/>');
    expect(s2).toMatch(/<a:rPr lang="en-US" sz="\d+" b="1" dirty="0">.*?<a:t>bold<\/a:t>/);
    expect(s2).toMatch(/u="sng"[^>]*>.*?<a:hlinkClick r:id="(rId\d+)"\/><\/a:rPr><a:t>the site<\/a:t>/);
    expect(f['ppt/slides/_rels/slide2.xml.rels']).toContain('Target="https://example.com/a?b=1&amp;c=2" TargetMode="External"');
    expect(s2).toContain('<a:latin typeface="Courier New"/>');
    expect(s2.match(/<p:pic>/g)).toHaveLength(4);
    expect(s2).toContain('descr="The team at work"');
    expect(s2).toMatch(/<a:srcRect [lt]="\d+" [rb]="\d+"\/>/); // the picture is cut to fill its box, not pulled out of shape
    expect(s2).toContain('<a:t>Picture: Our logo</a:t>'); // a place for a picture
    expect(s2).toContain('descr="A webp"');
    expect(s2).toContain('descr="A svg"');
    expect(s2).toContain('asvg:svgBlip');
    expect(s2).not.toContain('<a:t>Picture: A webp</a:t>');
    expect(s2).toContain('<a:tailEnd type="triangle"');
    expect(s2).toContain('prst="roundRect"');
    expect(s2).toContain('<a:t>Go</a:t>');
    expect(Object.keys(f).filter(k => k.startsWith('ppt/media/')).sort()).toEqual(['ppt/media/image1.png', 'ppt/media/image2.webp', 'ppt/media/image3.png', 'ppt/media/image4.svg', 'ppt/media/image5.png']);

    expect(s3.match(/<a:tr /g)).toHaveLength(3);
    expect(s3.match(/<a:tc>/g)).toHaveLength(6); // the short row gets its empty cell
    expect(s3).toContain('<a:tblPr firstRow="1"/>');
    expect(f['ppt/slides/slide4.xml']).toContain('<a:srgbClr val="A3261F"/>'); // a section slide is on the accent colour
  });

  it('makes a file from each template, and from an empty deck', async () => {
    for (const t of slidesKit.templates) { const files = unzipSync(await toPptx(fromTemplate(slidesKit, t), ctx)); for (const [name, bytes] of Object.entries(files)) wellFormed(strFromU8(bytes), `${t.name} ${name}`); }
    const empty = unzipSync(await toPptx(blank(slidesKit), ctx));
    expect(strFromU8(empty['ppt/presentation.xml']!)).not.toContain('sldIdLst');
    expect(Object.keys(empty).some(k => k.startsWith('ppt/notes'))).toBe(false);
  });

  it('reads the size of a picture from its first bytes', () => {
    expect(pictureSize(PNG)).toEqual({ ext: 'png', w: 3, h: 2 });
    expect(pictureSize(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x10, 0x00, 0x08, 0x00, 0, 0]))).toEqual({ ext: 'gif', w: 16, h: 8 });
    expect(pictureSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x40, 0, 0, 0]))).toEqual({ ext: 'jpeg', w: 64, h: 32 });
    expect(pictureSize(WEBP)).toEqual({ ext: 'webp', w: 4, h: 2 });
    expect(pictureSize(SVG)).toEqual({ ext: 'svg', w: 80, h: 40 });
    expect(pictureSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('writes the same bytes for a deck with no WebP, SVG or chart, apart from the clock', async () => {
    const doc = blank(slidesKit);
    doc.transact(() => {
      addSlide(doc, 'title', { title: 'Plan', subtitle: 'Acme' }, { notes: 'Hello' });
      const s = addSlide(doc, 'blank');
      addPart(doc, s.id, { kind: 'image', x: 10, y: 10, w: 100, h: 80, url: '/api/assets/a_pic', alt: 'Dot', fit: 'contain' });
      addPart(doc, s.id, { kind: 'table', x: 10, y: 100, w: 300, h: 80, rows: [['Item', 'Price'], ['Tea', '4']], header: true });
    });
    const files = unzipSync(await toPptx(doc, ctx)), names = Object.keys(files).sort(), h = createHash('sha256');
    for (const n of names) { h.update(`${n}\0`); const text = n.endsWith('.xml') || n.endsWith('.rels') ? strFromU8(files[n]!) : null; h.update(n === 'docProps/core.xml' && text ? text.replace(/<dcterms:(created|modified)[^>]*>[^<]+<\/dcterms:\1>/g, '') : text ?? files[n]!); }
    expect(h.digest('hex')).toBe('0d7e0d0acbc8f551894205c337458a631ab80213a406ed867fa58959a771fd36');
  });
});
