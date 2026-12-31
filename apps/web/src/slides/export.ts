// PDF and PNG pictures of a deck, drawn in the browser from the same SlideFrame the editor uses.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { H, W, drawSlide, themeOf, type Slide } from '@telloffice/format-slides/model';
import { SlideFrame, themeVars } from './Slide.tsx';

const SCALE = 2;
export const picName = (i: number, n: number) => `${String(i + 1).padStart(Math.max(2, String(n).length), '0')}.png`;

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const u16 = (n: number) => Uint8Array.of(n & 255, n >> 8 & 255);
const u32 = (n: number) => Uint8Array.of(n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24);
const cat = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

/** A zip of stored files, in the order given. */
export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const locals: Uint8Array[] = [], centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), crc = crc32(f.data), size = u32(f.data.length);
    const local = cat([u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), size, size, u16(name.length), u16(0), name, f.data]);
    centrals.push(cat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), size, size, u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]));
    locals.push(local); offset += local.length;
  }
  const central = cat(centrals);
  return cat([...locals, central, u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(central.length), u32(offset), u16(0)]);
}

const blobOf = (data: Uint8Array, type = '') => { const copy = new Uint8Array(data.byteLength); copy.set(data); return new Blob([copy], { type }); };
async function flate(data: Uint8Array): Promise<Uint8Array> {
  const stream = blobOf(data).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const pdfEsc = (s: string) => s.replace(/[\\()]/g, c => `\\${c}`).replace(/[^\x20-\x7e]/g, '');

/** One 960 by 540 page per slide. The page is a picture of the slide, with a hidden Latin text layer. */
export async function pdfFromPages(pages: { rgb: Uint8Array; width: number; height: number; words: { t: string; x: number; y: number; s: number }[] }[]): Promise<Uint8Array> {
  const objs: (string | Uint8Array)[] = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const add = (body: string | Uint8Array) => { objs.push(body); return objs.length; };
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids: number[] = [];
  for (const p of pages) {
    const raw = await flate(p.rgb);
    const img = add(cat([new TextEncoder().encode(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${raw.length} >>\nstream\n`), raw, new TextEncoder().encode('\nendstream')]));
    let content = `q ${W} 0 0 ${H} 0 0 cm /Im Do Q\n`;
    for (const w of p.words) {
      const t = pdfEsc(w.t); if (!t) continue;
      content += `BT /F1 ${w.s.toFixed(2)} Tf 3 Tr ${w.x.toFixed(2)} ${(H - w.y).toFixed(2)} Td (${t}) Tj ET\n`;
    }
    const stream = add(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im ${img} 0 R >> /Font << /F1 ${font} 0 R >> >> /Contents ${stream} 0 R >>`));
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map(n => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  const chunks: Uint8Array[] = [new TextEncoder().encode('%PDF-1.4\n')];
  const offsets = [0];
  let pos = chunks[0]!.length;
  objs.forEach((body, i) => {
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    const head = new TextEncoder().encode(`${i + 1} 0 obj\n`), tail = new TextEncoder().encode('\nendobj\n');
    offsets.push(pos); chunks.push(head, bytes, tail); pos += head.length + bytes.length + tail.length;
  });
  const xref = pos;
  let table = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  table += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  chunks.push(new TextEncoder().encode(table));
  return cat(chunks);
}

function paint(from: Element, to: Element) {
  const cs = getComputedStyle(from);
  for (let i = 0; i < cs.length; i++) (to as HTMLElement).style.setProperty(cs[i]!, cs.getPropertyValue(cs[i]!));
  for (let i = 0; i < from.children.length; i++) paint(from.children[i]!, to.children[i]!);
}

async function faces(root: Element): Promise<string> {
  const used = new Set<string>();
  const walk = (el: Element) => { getComputedStyle(el).fontFamily.split(',').forEach(f => used.add(f.replace(/['"]/g, '').trim().toLowerCase())); [...el.children].forEach(walk); };
  walk(root);
  const out: string[] = [];
  for (const sheet of [...document.styleSheets]) {
    let rules: CSSRuleList; try { rules = sheet.cssRules; } catch { continue; }
    for (const rule of [...rules]) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue('font-family').replace(/['"]/g, '').trim().toLowerCase();
      if (family && !used.has(family)) continue;
      let css = rule.cssText;
      for (const m of css.matchAll(/url\((['"]?)(.*?)\1\)/g)) {
        const href = m[2]!; if (href.startsWith('data:')) continue;
        const abs = new URL(href, sheet.href ?? location.href);
        if (abs.origin !== location.origin) continue;
        const buf = new Uint8Array(await (await fetch(abs)).arrayBuffer());
        let bin = ''; for (const b of buf) bin += String.fromCharCode(b);
        css = css.replace(m[0], `url(data:font/woff2;base64,${btoa(bin)})`);
      }
      out.push(css);
    }
  }
  return out.join('');
}

async function inlineImages(from: Element, to: Element) {
  const a = [...from.querySelectorAll('img')], b = [...to.querySelectorAll('img')];
  for (let i = 0; i < a.length; i++) {
    const img = a[i]!; try { await img.decode(); } catch { /* empty or broken */ }
    if (!img.naturalWidth) continue;
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    try { c.getContext('2d')!.drawImage(img, 0, 0); b[i]!.src = c.toDataURL('image/png'); } catch { /* not same origin */ }
  }
}

function wordsOf(page: HTMLElement) {
  const origin = page.getBoundingClientRect(), scale = origin.width / W || 1, words: { t: string; x: number; y: number; s: number }[] = [];
  const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.textContent ?? ''; if (!t.trim()) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const box = range.getBoundingClientRect();
    words.push({ t, x: (box.left - origin.left) / scale, y: (box.bottom - origin.top) / scale, s: parseFloat(getComputedStyle(n.parentElement!).fontSize) || 16 });
  }
  return words;
}

async function raster(page: HTMLElement, css: string) {
  const clone = page.cloneNode(true) as HTMLElement;
  paint(page, clone);
  await inlineImages(page, clone);
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const xml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}"><foreignObject width="${W}" height="${H}" transform="scale(${SCALE})"><div xmlns="http://www.w3.org/1999/xhtml"><style>${css}</style>${xml}</div></foreignObject></svg>`;
  const img = new Image();
  await new Promise<void>((ok, fail) => { img.onload = () => ok(); img.onerror = () => fail(new Error('The slide picture could not be drawn.')); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; });
  const canvas = document.createElement('canvas'); canvas.width = W * SCALE; canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d')!; ctx.drawImage(img, 0, 0);
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error('The slide picture could not be drawn.')), 'image/png'));
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data, rgb = new Uint8Array(canvas.width * canvas.height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]!; rgb[j++] = rgba[i + 1]!; rgb[j++] = rgba[i + 2]!; }
  return { png: new Uint8Array(await blob.arrayBuffer()), rgb, width: canvas.width, height: canvas.height, words: wordsOf(page) };
}

async function drawPages(slides: Slide[], theme: string) {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-12000px;top:0;pointer-events:none';
  document.body.appendChild(host);
  const root = createRoot(host), T = themeOf(theme);
  root.render(createElement('div', { style: themeVars(theme) }, slides.map(s => createElement(SlideFrame, { key: s.id, slide: drawSlide(T, s), scale: 1 }))));
  await document.fonts.ready;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    const pages = [...host.querySelectorAll('.sl-page')] as HTMLElement[];
    const css = await faces(host);
    const drawn = [];
    for (const page of pages) drawn.push(await raster(page, css));
    return drawn;
  } finally { root.unmount(); host.remove(); }
}

function save(name: string, bytes: Uint8Array, type: string) {
  const url = URL.createObjectURL(blobOf(bytes, type)), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Download the deck as a PDF or as a zip of PNG pictures. Does not change the deck. */
export async function downloadDeck(slides: Slide[], theme: string, base: string, kind: 'pdf' | 'zip') {
  if (!slides.length) throw new Error('This deck has no slides.');
  const pages = await drawPages(slides, theme);
  if (kind === 'zip') save(`${base}.zip`, zipStore(pages.map((p, i) => ({ name: picName(i, pages.length), data: p.png }))), 'application/zip');
  else save(`${base}.pdf`, await pdfFromPages(pages), 'application/pdf');
}
