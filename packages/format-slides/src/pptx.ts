// A deck as a PowerPoint file. Each slide is drawn from the same resolved parts as on screen, at the same places
// and sizes, as real text boxes, shapes, pictures and tables that a person can edit in PowerPoint.
import type * as Y from 'yjs';
import { deflateSync, inflateSync } from 'node:zlib';
import { strFromU8, strToU8, zipSync } from 'fflate';
import type { FileContext } from '@telloffice/kernel/kit';
import { H, W } from './types.ts';
import { getSlides, themeId } from './deck.ts';
import { themeOf, type Theme } from './themes.ts';
import { drawSlide, type Drawn, type DrawnSlide } from './render.ts';
import { GAP, INDENT, LINE, PAD, type Para } from './text.ts';

const EMU = 12700; // one point
const e = (n: number) => Math.round(n * EMU);
const x = (s: string) => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const hex = (c: string) => c.replace('#', '').toUpperCase();
const fill = (c: string | null) => (c ? `<a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill>` : '<a:noFill/>');
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = (items: { id: string; type: string; target: string; external?: boolean }[]) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(r => `<Relationship Id="${r.id}" Type="${r.type.startsWith('http') ? r.type : `${REL}/${r.type}`}" Target="${x(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const GROUP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const xfrm = (p: { x: number; y: number; w: number; h: number }, tag = 'a:xfrm', flip = '') => `<${tag}${flip}><a:off x="${e(p.x)}" y="${e(p.y)}"/><a:ext cx="${e(Math.max(0, p.w))}" cy="${e(Math.max(0, p.h))}"/></${tag}>`;

/** The size of a picture, read from the start of its bytes. Null for a kind that PowerPoint cannot show. */
export function pictureSize(b: Uint8Array): { ext: 'png' | 'jpeg' | 'gif' | 'webp' | 'svg'; w: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && v.getUint32(0) === 0x89504e47) return { ext: 'png', w: v.getUint32(16), h: v.getUint32(20) };
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { ext: 'gif', w: v.getUint16(6, true), h: v.getUint16(8, true) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1]!, size = v.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { ext: 'jpeg', w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
      i += 2 + size;
    }
  }
  if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const tag = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!);
    if (tag === 'VP8X' && b.length > 29) return { ext: 'webp', w: 1 + b[24]! + (b[25]! << 8) + (b[26]! << 16), h: 1 + b[27]! + (b[28]! << 8) + (b[29]! << 16) };
    if (tag === 'VP8L' && b.length > 24 && b[20] === 0x2f) { const n = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24); return { ext: 'webp', w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
    if (tag === 'VP8 ' && b.length > 29) return { ext: 'webp', w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
  }
  const head = strFromU8(b.subarray(0, Math.min(b.length, 400))).trim();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    const svg = strFromU8(b), num = (n: string) => { const m = new RegExp(`\\b${n}="([\\d.]+)`).exec(svg); return m ? Number(m[1]) : 0; };
    const box = /viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"/.exec(svg);
    return { ext: 'svg', w: num('width') || Number(box?.[1]) || 1, h: num('height') || Number(box?.[2]) || 1 };
  }
  return null;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function pngChunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); out[4] = type.charCodeAt(0); out[5] = type.charCodeAt(1); out[6] = type.charCodeAt(2); out[7] = type.charCodeAt(3); out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length))); return out;
}
function pngJoin(parts: Uint8Array[]) { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
/** A PNG of one colour, used as the fallback picture beside an SVG. */
export function pngSolid(w: number, h: number, rgb: [number, number, number] = [255, 255, 255]): Uint8Array {
  w = Math.max(1, Math.min(2048, Math.round(w) || 1)); h = Math.max(1, Math.min(2048, Math.round(h) || 1));
  const raw = new Uint8Array((w * 3 + 1) * h); for (let y = 0; y < h; y++) { const o = y * (w * 3 + 1); for (let x = 0; x < w; x++) raw.set(rgb, o + 1 + x * 3); }
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer); v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 2;
  return pngJoin([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', new Uint8Array())]);
}
const paeth = (a: number, b: number, c: number) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
const MAX_CROP_SIDE = 4096, MAX_CROP_PIXELS = 16_000_000;
/** Cut a PNG to the region that remains after `a:srcRect` (values in thousandths of a percent). Null when the PNG cannot be read. */
export function cropPng(b: Uint8Array, l: number, t: number, r: number, btm: number): Uint8Array | null {
  try {
    if (b.length < 33 || b[0] !== 0x89 || b[1] !== 0x50) return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (v.getUint32(8) !== 13 || String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!) !== 'IHDR') return null;
    if (crc32(b.subarray(12, 29)) !== v.getUint32(29)) return null;
    const w = v.getUint32(16), h = v.getUint32(20), depth = b[24], ctype = b[25];
    if (depth !== 8 || (ctype !== 2 && ctype !== 6) || !w || !h || w > MAX_CROP_SIDE || h > MAX_CROP_SIDE || w * h > MAX_CROP_PIXELS) return null;
    const bpp = ctype === 6 ? 4 : 3, parts: Uint8Array[] = [];
    for (let i = 8; i + 12 <= b.length;) {
      const n = v.getUint32(i); if (i + 12 + n > b.length) return null;
      const typ = String.fromCharCode(b[i + 4]!, b[i + 5]!, b[i + 6]!, b[i + 7]!);
      if (crc32(b.subarray(i + 4, i + 8 + n)) !== v.getUint32(i + 8 + n)) return null;
      if (typ === 'IDAT') parts.push(b.subarray(i + 8, i + 8 + n));
      if (typ === 'IEND') break;
      i += 12 + n;
    }
    const need = h * (w * bpp + 1);
    let raw: Uint8Array; try { raw = inflateSync(pngJoin(parts), { maxOutputLength: need }); } catch { return null; }
    if (raw.length < need) return null;
    const stride = w * bpp, px = new Uint8Array(h * stride);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)]!, src = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride), dst = px.subarray(y * stride, y * stride + stride), prev = y ? px.subarray((y - 1) * stride, y * stride) : null;
      for (let x = 0; x < stride; x++) { const a = x >= bpp ? dst[x - bpp]! : 0, up = prev ? prev[x]! : 0, ul = prev && x >= bpp ? prev[x - bpp]! : 0, s = src[x]!; dst[x] = f === 0 ? s : f === 1 ? (s + a) & 255 : f === 2 ? (s + up) & 255 : f === 3 ? (s + ((a + up) >> 1)) & 255 : f === 4 ? (s + paeth(a, up, ul)) & 255 : s; }
    }
    const x0 = Math.min(w - 1, Math.round(w * l / 100000)), y0 = Math.min(h - 1, Math.round(h * t / 100000)), x1 = Math.max(x0 + 1, w - Math.round(w * r / 100000)), y1 = Math.max(y0 + 1, h - Math.round(h * btm / 100000));
    const cw = x1 - x0, ch = y1 - y0, out = new Uint8Array((cw * bpp + 1) * ch);
    for (let y = 0; y < ch; y++) { out[y * (cw * bpp + 1)] = 0; out.set(px.subarray((y0 + y) * stride + x0 * bpp, (y0 + y) * stride + x1 * bpp), y * (cw * bpp + 1) + 1); }
    const ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer); hv.setUint32(0, cw); hv.setUint32(4, ch); ihdr[8] = 8; ihdr[9] = ctype;
    return pngJoin([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(out)), pngChunk('IEND', new Uint8Array())]);
  } catch { return null; }
}
const SVG_BLIP = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main';
const svgBlip = (pngId: string, svgId: string) => `<a:blip r:embed="${pngId}"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="${SVG_BLIP}" r:embed="${svgId}"/></a:ext></a:extLst></a:blip>`;

interface Made { xml: string; rels: { id: string; type: string; target: string; external?: boolean }[] }
interface Media { name: string; bytes: Uint8Array }

/** The paragraphs of a part as PowerPoint text. */
function paragraphs(d: Drawn, paras: Para[], link: (href: string) => string, o: { size?: number; bold?: boolean; color?: string; align?: string } = {}): string {
  const size = o.size ?? d.size, sz = Math.round(size * 100), algn = { left: 'l', center: 'ctr', right: 'r' }[o.align ?? d.align];
  const face = (name: string) => `<a:latin typeface="${x(name)}"/><a:ea typeface="${x(name)}"/><a:cs typeface="${x(name)}"/>`;
  const rPr = (r: { bold?: boolean; italic?: boolean; code?: boolean; href?: string } = {}) => `<a:rPr lang="en-US" sz="${sz}"${d.weight >= 600 || o.bold || r.bold ? ' b="1"' : ''}${d.italic || r.italic ? ' i="1"' : ''}${r.href ? ' u="sng"' : ''} dirty="0">${fill(o.color ?? d.color)}${face(r.code ? 'Courier New' : d.fontName)}${r.href ? `<a:hlinkClick r:id="${link(r.href)}"/>` : ''}</a:rPr>`;
  const list = paras.length ? paras : [{ runs: [], level: 0 } as Para];
  return list.map((p, i) => {
    const margin = p.list ? ` marL="${e((p.level + 1) * INDENT * size)}" indent="${-e(INDENT * size * 0.75)}"` : ' marL="0" indent="0"';
    const bullet = p.list === 'bullet' ? `<a:buFont typeface="Arial"/><a:buChar char="${p.level ? '–' : '•'}"/>` : p.list === 'number' ? `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"${p.n && p.n > 1 && (i === 0 || list[i - 1]!.list !== 'number') ? ` startAt="${p.n}"` : ''}/>` : '<a:buNone/>';
    return `<a:p><a:pPr algn="${algn}"${margin}${p.list && p.level ? ` lvl="${p.level}"` : ''}><a:lnSpc><a:spcPts val="${Math.round(size * LINE * 100)}"/></a:lnSpc><a:spcBef><a:spcPts val="${i ? Math.round(size * GAP * 100) : 0}"/></a:spcBef>${bullet}</a:pPr>${p.runs.map(r => `<a:r>${rPr(r)}<a:t>${x(r.t)}</a:t></a:r>`).join('')}<a:endParaRPr lang="en-US" sz="${sz}" dirty="0"/></a:p>`;
  }).join('');
}
const body = (d: Drawn, inner: string, pad = PAD) => `<p:txBody><a:bodyPr wrap="square" lIns="${e(pad)}" tIns="${e(pad)}" rIns="${e(pad)}" bIns="${e(pad)}" anchor="${{ top: 't', middle: 'ctr', bottom: 'b' }[d.valign]}" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>${inner}</p:txBody>`;
const outline = (d: Drawn, extra = '') => (d.line && d.lineWidth > 0 ? `<a:ln w="${e(d.lineWidth)}">${fill(d.line)}${extra}</a:ln>` : '<a:ln><a:noFill/></a:ln>');

async function slideXml(s: DrawnSlide, theme: Theme, ctx: FileContext, media: Media[], notes: boolean): Promise<Made> {
  const out: Made = { xml: '', rels: [{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }] };
  if (notes) out.rels.push({ id: 'rId2', type: 'notesSlide', target: `../notesSlides/notesSlide${s.id}.xml` });
  const rel = (type: string, target: string, external = false) => { const id = `rId${out.rels.length + 1}`; out.rels.push({ id, type, target, external }); return id; };
  const links = new Map<string, string>(), link = (href: string) => links.get(href) ?? (links.set(href, rel('hyperlink', href, true)), links.get(href)!);
  const shapes: string[] = [];
  let n = 1;
  for (const d of s.parts) {
    const id = ++n, name = x(`${d.role && d.role !== 'deco' ? d.role : d.kind} ${id}`);
    if (d.kind === 'chart') {
      const svg = d.url ?? '', bytes = strToU8(svg);
      if (!svg.startsWith('<svg')) {
        const hint: Drawn = { ...d, color: theme.muted, size: 14, align: 'center', valign: 'middle', weight: 400, italic: false, fontName: theme.body };
        shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(d)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill(theme.surface)}${outline(d)}</p:spPr>${body(hint, paragraphs(hint, [{ level: 0, runs: [{ t: d.alt || 'Chart' }] }], link))}</p:sp>`);
        continue;
      }
      const png = `chart${media.length + 1}.png`, file = `chart${media.length + 1}.svg`;
      media.push({ name: png, bytes: pngSolid(d.w, d.h) }, { name: file, bytes });
      const rid = svgBlip(rel('image', `../media/${png}`), rel('image', `../media/${file}`));
      shapes.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${name}" descr="${x(d.alt)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill>${rid}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(d)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
    } else if (d.kind === 'image') {
      const got = d.url ? await ctx.asset(d.url) : null, size = got ? pictureSize(got.bytes) : null;
      if (!got || !size) { // a place for a picture, or a kind of picture that PowerPoint cannot show
        const hint: Drawn = { ...d, color: theme.muted, size: 14, align: 'center', valign: 'middle', weight: 400, italic: false, fontName: theme.body };
        shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(d)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill(theme.surface)}<a:ln w="${e(1)}">${fill(theme.line)}<a:prstDash val="dash"/></a:ln></p:spPr>${body(hint, paragraphs(hint, [{ level: 0, runs: [{ t: d.alt ? `Picture: ${d.alt}` : 'Picture' }] }], link))}</p:sp>`);
        continue;
      }
      const file = `image${media.length + 1}.${size.ext}`;
      media.push({ name: file, bytes: got.bytes });
      let rid = `<a:blip r:embed="${rel('image', `../media/${file}`)}"/>`;
      if (size.ext === 'svg') { const png = `image${media.length + 1}.png`; media.push({ name: png, bytes: pngSolid(size.w, size.h) }); rid = svgBlip(rel('image', `../media/${png}`), rel('image', `../media/${file}`)); }
      const boxR = d.w / d.h, picR = size.w / size.h;
      let crop = '', box = { x: d.x, y: d.y, w: d.w, h: d.h };
      if (d.fit === 'cover') { const cut = Math.round((1 - (picR > boxR ? boxR / picR : picR / boxR)) / 2 * 100000); if (cut > 0) crop = picR > boxR ? `<a:srcRect l="${cut}" r="${cut}"/>` : `<a:srcRect t="${cut}" b="${cut}"/>`; }
      else if (picR > boxR) { const h = d.w / picR; box = { x: d.x, y: d.y + (d.h - h) / 2, w: d.w, h }; } else { const w = d.h * picR; box = { x: d.x + (d.w - w) / 2, y: d.y, w, h: d.h }; }
      shapes.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${name}" descr="${x(d.alt)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill>${rid}${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
    } else if (d.kind === 'table') {
      const cols = Math.max(1, ...d.rows.map(r => r.length)), rowH = d.h / Math.max(1, d.rows.length), edge = (side: string, on: boolean) => `<a:${side} w="${e(on ? 1 : 0)}">${on ? fill(theme.line) : '<a:noFill/>'}</a:${side}>`;
      const rows = d.rows.map((r, ri) => `<a:tr h="${e(rowH)}">${Array.from({ length: cols }, (_, ci) => { const head = d.header && ri === 0; return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paragraphs(d, [{ level: 0, runs: [{ t: r[ci] ?? '' }] }], link, { bold: head, align: 'left' })}</a:txBody><a:tcPr marL="${e(10)}" marR="${e(10)}" marT="${e(4)}" marB="${e(4)}" anchor="ctr">${edge('lnL', false)}${edge('lnR', false)}${edge('lnT', false)}${edge('lnB', true)}${head ? fill(theme.surface) : '<a:noFill/>'}</a:tcPr></a:tc>`; }).join('')}</a:tr>`).join('');
      shapes.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="${name}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(d, 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${d.header ? ' firstRow="1"' : ''}/><a:tblGrid>${Array.from({ length: cols }, () => `<a:gridCol w="${e(d.w / cols)}"/>`).join('')}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
    } else if (d.kind === 'shape' && (d.shape === 'line' || d.shape === 'arrow')) {
      shapes.push(`<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(d)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${outline({ ...d, line: d.line ?? theme.ink, lineWidth: d.lineWidth || 2 }, d.shape === 'arrow' ? '<a:tailEnd type="triangle" w="med" len="med"/>' : '')}</p:spPr></p:cxnSp>`);
    } else {
      const geom = d.kind === 'text' ? 'rect' : d.shape === 'ellipse' ? 'ellipse' : d.shape === 'rounded' ? 'roundRect' : 'rect';
      const adjust = geom === 'roundRect' ? `<a:gd name="adj" fmla="val ${Math.min(50000, Math.round(10 / Math.max(1, Math.min(d.w, d.h)) * 100000))}"/>` : '';
      shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr${d.kind === 'text' ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(d)}<a:prstGeom prst="${geom}"><a:avLst>${adjust}</a:avLst></a:prstGeom>${fill(d.fill)}${outline(d)}</p:spPr>${d.kind === 'text' || d.paras.length ? body(d, paragraphs(d, d.paras, link), d.kind === 'text' ? PAD : 4) : ''}</p:sp>`);
    }
  }
  out.xml = `${HEAD}<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${fill(s.background)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GROUP}${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  return out;
}

const themeXml = (t: Theme, name: string) => {
  const c = (tag: string, v: string) => `<a:${tag}><a:srgbClr val="${hex(v)}"/></a:${tag}>`, f = (v: string) => `<a:latin typeface="${x(v)}"/><a:ea typeface=""/><a:cs typeface=""/>`;
  const three = (s: string) => s.repeat(3), solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${x(name)}"><a:themeElements><a:clrScheme name="${x(t.name)}">${c('dk1', t.ink)}${c('lt1', t.background)}${c('dk2', t.muted)}${c('lt2', t.surface)}${c('accent1', t.accent)}${c('accent2', t.accent2)}${c('accent3', t.muted)}${c('accent4', t.line)}${c('accent5', t.accent)}${c('accent6', t.accent2)}${c('hlink', t.accent)}${c('folHlink', t.muted)}</a:clrScheme><a:fontScheme name="${x(t.name)}"><a:majorFont>${f(t.heading)}</a:majorFont><a:minorFont>${f(t.body)}</a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${three(solid)}</a:fillStyleLst><a:lnStyleLst>${[6350, 12700, 19050].map(w => `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr">${solid}<a:prstDash val="solid"/></a:ln>`).join('')}</a:lnStyleLst><a:effectStyleLst>${three('<a:effectStyle><a:effectLst/></a:effectStyle>')}</a:effectStyleLst><a:bgFillStyleLst>${three(solid)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
};
const CLR_MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
const levels = (size: number) => `<a:lvl1pPr marL="0" indent="0" algn="l"><a:buNone/><a:defRPr sz="${size}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr>`;

/** The deck as the bytes of a .pptx file. */
export async function toPptx(doc: Y.Doc, ctx: FileContext): Promise<Uint8Array> {
  const theme = themeOf(themeId(doc)), slides = getSlides(doc), files: Record<string, Uint8Array> = {}, media: Media[] = [];
  const put = (name: string, text: string) => { files[name] = strToU8(text); };
  const anyNotes = slides.some(s => s.notes.trim()), n = slides.length;
  const types = [`<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`, `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`, `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`, `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`, `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`, `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>`];

  for (const [i, slide] of slides.entries()) {
    const k = i + 1, drawn = drawSlide(theme, slide), has = !!slide.notes.trim();
    const made = await slideXml({ ...drawn, id: String(k) }, theme, ctx, media, has);
    put(`ppt/slides/slide${k}.xml`, made.xml);
    put(`ppt/slides/_rels/slide${k}.xml.rels`, rels(made.rels));
    types.push(`<Override PartName="/ppt/slides/slide${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    if (!has) continue;
    const lines = slide.notes.trim().split(/\n/).map(l => `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${x(l)}</a:t></a:r></a:p>`).join('');
    put(`ppt/notesSlides/notesSlide${k}.xml`, `${HEAD}<p:notes ${NS}><p:cSld><p:spTree>${GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${lines}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`);
    put(`ppt/notesSlides/_rels/notesSlide${k}.xml.rels`, rels([{ id: 'rId1', type: 'notesMaster', target: '../notesMasters/notesMaster1.xml' }, { id: 'rId2', type: 'slide', target: `../slides/slide${k}.xml` }]));
    types.push(`<Override PartName="/ppt/notesSlides/notesSlide${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`);
  }
  for (const m of media) files[`ppt/media/${m.name}`] = m.bytes;

  const master = n + 1, themeRel = n + 2, notesRel = n + 3;
  put('ppt/presentation.xml', `${HEAD}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId${master}"/></p:sldMasterIdLst>${anyNotes ? `<p:notesMasterIdLst><p:notesMasterId r:id="rId${notesRel}"/></p:notesMasterIdLst>` : ''}${n ? `<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst>` : ''}<p:sldSz cx="${e(W)}" cy="${e(H)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  put('ppt/_rels/presentation.xml.rels', rels([...slides.map((_, i) => ({ id: `rId${i + 1}`, type: 'slide', target: `slides/slide${i + 1}.xml` })), { id: `rId${master}`, type: 'slideMaster', target: 'slideMasters/slideMaster1.xml' }, { id: `rId${themeRel}`, type: 'theme', target: 'theme/theme1.xml' }, ...(anyNotes ? [{ id: `rId${notesRel}`, type: 'notesMaster', target: 'notesMasters/notesMaster1.xml' }] : [])]));
  put('ppt/theme/theme1.xml', themeXml(theme, 'TellOffice'));
  put('ppt/slideMasters/slideMaster1.xml', `${HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr>${fill(theme.background)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GROUP}</p:spTree></p:cSld>${CLR_MAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle>${levels(3400)}</p:titleStyle><p:bodyStyle>${levels(2000)}</p:bodyStyle><p:otherStyle>${levels(1800)}</p:otherStyle></p:txStyles></p:sldMaster>`);
  put('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }, { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' }]));
  put('ppt/slideLayouts/slideLayout1.xml', `${HEAD}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GROUP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  put('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]));
  if (anyNotes) {
    const light: Theme = { ...theme, background: '#FFFFFF', ink: '#1A1A1A', muted: '#666666', surface: '#F2F2F2' };
    put('ppt/theme/theme2.xml', themeXml(light, 'TellOffice notes'));
    put('ppt/notesMasters/notesMaster1.xml', `${HEAD}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:srgbClr val="999999"/></a:solidFill></a:ln></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="en-US"/><a:t>Notes</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>${CLR_MAP}<p:notesStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`);
    put('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([{ id: 'rId1', type: 'theme', target: '../theme/theme2.xml' }]));
    types.push(`<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>`, `<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`);
  }
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  put('docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>TellOffice</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
  put('docProps/app.xml', `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>TellOffice</Application><Slides>${n}</Slides></Properties>`);
  put('_rels/.rels', rels([{ id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' }, { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' }, { id: 'rId3', type: 'extended-properties', target: 'docProps/app.xml' }]));
  put('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>${media.some(m => m.name.endsWith('.webp')) ? '<Default Extension="webp" ContentType="image/webp"/>' : ''}<Default Extension="svg" ContentType="image/svg+xml"/>${types.join('')}</Types>`);
  return zipSync(files, { level: 6 });
}
