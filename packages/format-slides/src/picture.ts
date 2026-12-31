// A deck as a PDF, and as one PNG for each slide. Both draw from the same resolved parts as the editor.
import { deflateSync, inflateSync } from 'node:zlib';
import { zipSync } from 'fflate';
import type * as Y from 'yjs';
import type { FileContext } from '@telloffice/kernel/kit';
import { H, W } from './types.ts';
import { getSlides, themeId } from './deck.ts';
import { themeOf } from './themes.ts';
import { drawSlide, type Drawn, type DrawnSlide } from './render.ts';
import { INDENT, LINE, PAD } from './text.ts';
import { INTER_400, INTER_700 } from './fonts.ts';
const u16 = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!, i16 = (b: Uint8Array, i: number) => { const v = u16(b, i); return v > 32767 ? v - 65536 : v; };
const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const hex = (c: string) => { const n = parseInt(c.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as [number, number, number]; };
const pdfc = (c: string) => hex(c).map(v => (v / 255).toFixed(3)).join(' ');
type Pt = { x: number; y: number; on: boolean };
interface Font { units: number; ascent: number; descent: number; map: Map<number, number>; adv: (gid: number) => number; contours: (gid: number, dx?: number, dy?: number, sx?: number, sy?: number) => Pt[][]; bytes: Uint8Array; bbox: number[] }
function parseTtf(bytes: Uint8Array): Font {
  const tables: Record<string, { off: number; len: number }> = {};
  for (let i = 0, n = u16(bytes, 4); i < n; i++) { const o = 12 + i * 16; tables[String.fromCharCode(bytes[o]!, bytes[o + 1]!, bytes[o + 2]!, bytes[o + 3]!)] = { off: u32(bytes, o + 8), len: u32(bytes, o + 12) }; }
  const t = (tag: string) => bytes.subarray(tables[tag]!.off, tables[tag]!.off + tables[tag]!.len);
  const head = t('head'), hhea = t('hhea'), hmtx = t('hmtx'), loca = t('loca'), glyf = t('glyf'), cmap = t('cmap');
  const locFmt = i16(head, 50), nMetrics = u16(hhea, 34), loc = (i: number) => locFmt ? u32(loca, i * 4) : u16(loca, i * 2) * 2, map = new Map<number, number>();
  let cmapOff = 0; for (let i = 0, n = u16(cmap, 2); i < n; i++) { const plat = u16(cmap, 4 + i * 8), enc = u16(cmap, 6 + i * 8); if ((plat === 3 && (enc === 1 || enc === 10)) || plat === 0) cmapOff = u32(cmap, 8 + i * 8); }
  const segCount = u16(cmap, cmapOff + 6) / 2, endOff = cmapOff + 14, startOff = endOff + 2 + segCount * 2, deltaOff = startOff + segCount * 2, rangeOff = deltaOff + segCount * 2;
  for (let s = 0; s < segCount; s++) { const end = u16(cmap, endOff + s * 2), start = u16(cmap, startOff + s * 2), delta = i16(cmap, deltaOff + s * 2), range = u16(cmap, rangeOff + s * 2); for (let c = start; c <= end && c !== 0xffff; c++) { let gid = range ? u16(cmap, rangeOff + s * 2 + range + (c - start) * 2) : (c + delta) & 0xffff; if (range && gid) gid = (gid + delta) & 0xffff; map.set(c, gid); } }
  const contours: Font['contours'] = (gid, dx = 0, dy = 0, sx = 1, sy = 1) => {
    const a = loc(gid), b = loc(gid + 1); if (a === b) return [];
    const g = glyf.subarray(a, b), nc = i16(g, 0);
    if (nc < 0) {
      const out: Pt[][] = []; let p = 10, flags = 0;
      do {
        flags = u16(g, p); const sub = u16(g, p + 2); p += 4;
        let x: number, y: number; if (flags & 1) { x = i16(g, p); y = i16(g, p + 2); p += 4; } else { x = (g[p]! << 24) >> 24; y = (g[p + 1]! << 24) >> 24; p += 2; }
        if (!(flags & 2)) { x = 0; y = 0; }
        let csx = 1, csy = 1; if (flags & 8) { csx = csy = i16(g, p) / 16384; p += 2; } else if (flags & 64) { csx = i16(g, p) / 16384; csy = i16(g, p + 2) / 16384; p += 4; } else if (flags & 128) { csx = i16(g, p) / 16384; csy = i16(g, p + 6) / 16384; p += 8; }
        out.push(...contours(sub, dx + x * sx, dy + y * sy, sx * csx, sy * csy));
      } while (flags & 32);
      return out;
    }
    const ends = Array.from({ length: nc }, (_, i) => u16(g, 10 + i * 2)), ptsN = (ends[nc - 1] ?? -1) + 1;
    let p = 10 + nc * 2; p += 2 + u16(g, p);
    const flags: number[] = []; while (flags.length < ptsN) { const f = g[p++]!; flags.push(f); if (f & 8) { let r = g[p++]!; while (r--) flags.push(f); } }
    const xs: number[] = [], ys: number[] = []; let x = 0, y = 0;
    for (let i = 0; i < ptsN; i++) { const f = flags[i]!; if (f & 2) { const v = g[p++]!; x += (f & 16) ? v : -v; } else if (!(f & 16)) { x += i16(g, p); p += 2; } xs.push(x); }
    for (let i = 0; i < ptsN; i++) { const f = flags[i]!; if (f & 4) { const v = g[p++]!; y += (f & 32) ? v : -v; } else if (!(f & 32)) { y += i16(g, p); p += 2; } ys.push(y); }
    const out: Pt[][] = []; let s0 = 0;
    for (const e of ends) { const c: Pt[] = []; for (let i = s0; i <= e; i++) c.push({ x: dx + xs[i]! * sx, y: dy + ys[i]! * sy, on: !!(flags[i]! & 1) }); out.push(c); s0 = e + 1; }
    return out;
  };
  return { units: u16(head, 18), ascent: i16(hhea, 4), descent: i16(hhea, 6), map, adv: gid => u16(hmtx, Math.min(gid, nMetrics - 1) * 4), contours, bytes, bbox: [i16(head, 36), i16(head, 38), i16(head, 40), i16(head, 42)] };
}
const FONT = { 400: parseTtf(Buffer.from(INTER_400, 'base64')), 700: parseTtf(Buffer.from(INTER_700, 'base64')) };
const face = (weight: number) => weight >= 600 ? FONT[700] : FONT[400];
const gidOf = (font: Font, ch: string) => font.map.get(ch.codePointAt(0)!) ?? font.map.get(63) ?? 0;
const widthOf = (font: Font, text: string, size: number) => [...text].reduce((n, ch) => n + font.adv(gidOf(font, ch)) * size / font.units, 0);
function flatten(contours: Pt[][], scale: number) {
  const lines: { x: number; y: number }[][] = [];
  for (const c of contours) {
    if (!c.length) continue;
    const n = c.length, at = (i: number) => c[(i + n) % n]!, pts: { x: number; y: number }[] = [];
    let start = 0; while (start < n && !c[start]!.on) start++; if (start === n) start = 0;
    pts.push({ x: at(start).x * scale, y: at(start).y * scale });
    for (let i = start; ;) {
      const next = at(i + 1);
      if (next.on) { pts.push({ x: next.x * scale, y: next.y * scale }); i++; }
      else { const next2 = at(i + 2), end = next2.on ? next2 : { x: (next.x + next2.x) / 2, y: (next.y + next2.y) / 2 }, x0 = pts[pts.length - 1]!.x, y0 = pts[pts.length - 1]!.y, x1 = next.x * scale, y1 = next.y * scale, x2 = end.x * scale, y2 = end.y * scale; for (let s = 1; s <= 6; s++) { const t = s / 6, u = 1 - t; pts.push({ x: u * u * x0 + 2 * u * t * x1 + t * t * x2, y: u * u * y0 + 2 * u * t * y1 + t * t * y2 }); } i += next2.on ? 2 : 1; }
      if ((i % n) === start || i >= start + n + 2) break;
    }
    lines.push(pts);
  }
  return lines;
}
type Rgba = { w: number; h: number; px: Uint8Array };
const blank = (w: number, h: number, c: string): Rgba => { const px = new Uint8Array(w * h * 4), [r, g, b] = hex(c); for (let i = 0; i < w * h; i++) { px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = 255; } return { w, h, px }; };
const put = (img: Rgba, x: number, y: number, c: string) => { if (x < 0 || y < 0 || x >= img.w || y >= img.h) return; const [r, g, b] = hex(c), o = (y * img.w + x) * 4; img.px[o] = r; img.px[o + 1] = g; img.px[o + 2] = b; img.px[o + 3] = 255; };
function fillPoly(img: Rgba, contours: { x: number; y: number }[][], ox: number, oy: number, color: string) {
  if (!contours.length) return;
  const ysAll = contours.flat().map(p => oy - p.y), minY = Math.max(0, Math.floor(Math.min(...ysAll)) - 1), maxY = Math.min(img.h - 1, Math.ceil(Math.max(...ysAll)) + 1);
  for (let y = minY; y <= maxY; y++) {
    const ys = oy - (y + 0.5), hits: { x: number; dir: number }[] = [];
    for (const c of contours) for (let i = 0; i < c.length; i++) { const a = c[i]!, d = c[(i + 1) % c.length]!; if ((a.y <= ys && d.y > ys) || (d.y <= ys && a.y > ys)) hits.push({ x: ox + a.x + (ys - a.y) / (d.y - a.y) * (d.x - a.x), dir: d.y > a.y ? 1 : -1 }); }
    hits.sort((a, d) => a.x - d.x);
    for (let i = 0, wind = 0; i < hits.length - 1; i++) { wind += hits[i]!.dir; if (!wind) continue; for (let x = Math.max(0, Math.ceil(hits[i]!.x - 0.5)), x1 = Math.min(img.w - 1, Math.floor(hits[i + 1]!.x - 0.5)); x <= x1; x++) put(img, x, y, color); }
  }
}
function fillRect(img: Rgba, x: number, y: number, w: number, h: number, color: string, radius = 0) {
  for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(img.h, Math.ceil(y + h)); yy++) for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(img.w, Math.ceil(x + w)); xx++) {
    if (radius) { const dx = xx + 0.5 < x + radius ? x + radius - (xx + 0.5) : xx + 0.5 > x + w - radius ? xx + 0.5 - (x + w - radius) : 0, dy = yy + 0.5 < y + radius ? y + radius - (yy + 0.5) : yy + 0.5 > y + h - radius ? yy + 0.5 - (y + h - radius) : 0; if (dx && dy && dx * dx + dy * dy > radius * radius) continue; } put(img, xx, yy, color);
  }
}
function fillEllipse(img: Rgba, x: number, y: number, w: number, h: number, color: string) {
  const cx = x + w / 2, cy = y + h / 2, rx = Math.max(0.5, w / 2), ry = Math.max(0.5, h / 2);
  for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(img.h, Math.ceil(y + h)); yy++) for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(img.w, Math.ceil(x + w)); xx++) if (((xx + 0.5 - cx) / rx) ** 2 + ((yy + 0.5 - cy) / ry) ** 2 <= 1) put(img, xx, yy, color);
}
function strokeLine(img: Rgba, x0: number, y0: number, x1: number, y1: number, width: number, color: string) {
  const steps = Math.max(1, Math.hypot(x1 - x0, y1 - y0)), rad = Math.max(0.5, width / 2);
  for (let i = 0; i <= steps; i++) fillEllipse(img, x0 + (x1 - x0) * i / steps - rad, y0 + (y1 - y0) * i / steps - rad, rad * 2, rad * 2, color);
}
function blit(img: Rgba, src: Rgba, x: number, y: number, w: number, h: number, fit: 'cover' | 'contain') {
  const boxR = w / h, picR = src.w / src.h; let dw = w, dh = h, dx = x, dy = y, sx = 0, sy = 0, sw = src.w, sh = src.h;
  if (fit === 'cover') { if (picR > boxR) { sw = src.h * boxR; sx = (src.w - sw) / 2; } else { sh = src.w / boxR; sy = (src.h - sh) / 2; } }
  else if (picR > boxR) { dh = w / picR; dy = y + (h - dh) / 2; } else { dw = h * picR; dx = x + (w - dw) / 2; }
  for (let yy = 0; yy < dh; yy++) for (let xx = 0; xx < dw; xx++) {
    const px = Math.min(src.w - 1, Math.max(0, Math.floor(sx + (xx + 0.5) * sw / dw))), py = Math.min(src.h - 1, Math.max(0, Math.floor(sy + (yy + 0.5) * sh / dh))), tx = Math.floor(dx + xx), ty = Math.floor(dy + yy); if (tx < 0 || ty < 0 || tx >= img.w || ty >= img.h) continue;
    const si = (py * src.w + px) * 4, di = (ty * img.w + tx) * 4, a = src.px[si + 3]! / 255; img.px[di] = Math.round(src.px[si]! * a + img.px[di]! * (1 - a)); img.px[di + 1] = Math.round(src.px[si + 1]! * a + img.px[di + 1]! * (1 - a)); img.px[di + 2] = Math.round(src.px[si + 2]! * a + img.px[di + 2]! * (1 - a));
  }
}
const paeth = (a: number, b: number, c: number) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
function decodePng(bytes: Uint8Array): Rgba | null {
  if (bytes.length < 24 || u32(bytes, 0) !== 0x89504e47) return null;
  let w = 0, h = 0, depth = 8, type = 6, interlace = 0, idat = new Uint8Array();
  for (let i = 8; i + 12 <= bytes.length;) {
    const n = u32(bytes, i), tag = String.fromCharCode(bytes[i + 4]!, bytes[i + 5]!, bytes[i + 6]!, bytes[i + 7]!), data = bytes.subarray(i + 8, i + 8 + n);
    if (tag === 'IHDR') { w = u32(data, 0); h = u32(data, 4); depth = data[8]!; type = data[9]!; interlace = data[12]!; }
    else if (tag === 'IDAT') { const next = new Uint8Array(idat.length + data.length); next.set(idat); next.set(data, idat.length); idat = next; }
    else if (tag === 'IEND') break;
    i += 12 + n;
  }
  if (!w || !h || depth !== 8 || interlace || (type !== 2 && type !== 6)) return null;
  let raw: Buffer; try { raw = inflateSync(idat); } catch { return null; }
  const bpp = type === 6 ? 4 : 3, stride = w * bpp, px = new Uint8Array(w * h * 4), prev = new Uint8Array(stride), row = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)]!, src = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    for (let x = 0; x < stride; x++) { const a = x >= bpp ? row[x - bpp]! : 0, b = prev[x]!, c = x >= bpp ? prev[x - bpp]! : 0, v = src[x]!; row[x] = filter === 1 ? (v + a) & 255 : filter === 2 ? (v + b) & 255 : filter === 3 ? (v + ((a + b) >> 1)) & 255 : filter === 4 ? (v + paeth(a, b, c)) & 255 : v; }
    for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (type === 6) px.set(row.subarray(x * 4, x * 4 + 4), o); else { px[o] = row[x * 3]!; px[o + 1] = row[x * 3 + 1]!; px[o + 2] = row[x * 3 + 2]!; px[o + 3] = 255; } }
    prev.set(row);
  }
  return { w, h, px };
}
function encodePng(img: Rgba): Uint8Array {
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) { raw[y * (img.w * 4 + 1)] = 0; raw.set(img.px.subarray(y * img.w * 4, (y + 1) * img.w * 4), y * (img.w * 4 + 1) + 1); }
  const chunk = (tag: string, data: Buffer) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(tag, 4); data.copy(out, 8); let crc = 0xffffffff; for (const v of out.subarray(4, 8 + data.length)) { crc ^= v; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); } out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length); return out; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(img.w, 0); ihdr.writeUInt32BE(img.h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function wrap(text: string, font: Font, size: number, width: number): string[] {
  const lines: string[] = []; let line = '';
  for (const word of text.split(/(\s+)/)) { const next = line + word; if (line && widthOf(font, next, size) > width) { lines.push(line.trimEnd()); line = word.trimStart(); } else line = next; }
  if (line) lines.push(line.trimEnd());
  return lines.length ? lines : [''];
}
function linesOf(d: Drawn, font: Font, pad: number) {
  const width = Math.max(8, d.w - pad * 2), out: { text: string; bullet?: string }[] = [];
  for (const p of d.paras.length ? d.paras : [{ runs: [], level: 0 }]) {
    const text = p.runs.map(r => r.t).join(''), indent = p.list ? (p.level + 1) * INDENT * d.size : 0;
    wrap(text, font, d.size, width - indent).forEach((line, i) => out.push({ text: line, bullet: p.list && i === 0 ? (p.list === 'bullet' ? (p.level ? '–' : '•') : `${p.n}.`) : undefined }));
  }
  return out;
}
const pdfEsc = (s: string) => s.replace(/[\\()]/g, c => `\\${c}`).replace(/[^\x20-\x7e]/g, ch => `\\${(ch.charCodeAt(0) & 255).toString(8).padStart(3, '0')}`);
function paintGlyphs(img: Rgba | null, pdf: string[] | null, font: Font, text: string, x: number, baseline: number, size: number, color: string, scale: number) {
  if (pdf && text) pdf.push(`BT /F${font === FONT[700] ? 2 : 1} ${size / scale} Tf ${pdfc(color)} rg ${x / scale} ${H - baseline / scale} Td (${pdfEsc(text)}) Tj ET`);
  if (!img) return;
  let at = x;
  for (const ch of text) { const gid = gidOf(font, ch); fillPoly(img, flatten(font.contours(gid), size / font.units), at, baseline, color); at += font.adv(gid) * size / font.units; }
}
function drawText(img: Rgba | null, pdf: string[] | null, d: Drawn, box: { x: number; y: number; w: number; h: number }, scale: number, pad: number) {
  const font = face(d.weight), lines = linesOf(d, font, pad), lh = d.size * LINE, textH = lines.length * lh;
  let y = box.y + pad + (d.valign === 'middle' ? Math.max(0, (box.h - pad * 2 - textH) / 2) : d.valign === 'bottom' ? Math.max(0, box.h - pad * 2 - textH) : 0);
  for (const line of lines) {
    const tw = widthOf(font, line.text, d.size), x = d.align === 'center' ? box.x + (box.w - tw) / 2 : d.align === 'right' ? box.x + box.w - pad - tw : box.x + pad + (line.bullet ? INDENT * d.size : 0), baseline = y + d.size;
    if (line.bullet) paintGlyphs(img, pdf, font, line.bullet, (x - INDENT * d.size * 0.75) * scale, baseline * scale, d.size * scale, d.color, scale);
    paintGlyphs(img, pdf, font, line.text, x * scale, baseline * scale, d.size * scale, d.color, scale);
    y += lh;
  }
}
async function pictureOf(d: Drawn, ctx: FileContext): Promise<Rgba | null> {
  if (!d.url || !d.url.startsWith('/api/assets/')) return null;
  const got = await ctx.asset(d.url); return got ? decodePng(got.bytes) : null;
}
async function paintSlide(slide: DrawnSlide, ctx: FileContext, scale: number, pdf: string[] | null, surface: string, line: string): Promise<Rgba> {
  const img = blank(W * scale, H * scale, slide.background);
  if (pdf) pdf.push(`${pdfc(slide.background)} rg 0 0 ${W} ${H} re f`);
  for (const d of slide.parts) {
    const x = d.x * scale, y = d.y * scale, w = d.w * scale, h = d.h * scale;
    if (d.kind === 'image') { const pic = await pictureOf(d, ctx); if (pic) blit(img, pic, x, y, w, h, d.fit); else fillRect(img, x, y, w, h, surface); continue; }
    if (d.kind === 'table') {
      const cols = Math.max(1, ...d.rows.map(r => r.length)), rowH = d.h / Math.max(1, d.rows.length);
      d.rows.forEach((r, ri) => { for (let ci = 0; ci < cols; ci++) {
        const cx = d.x + ci * (d.w / cols), cy = d.y + ri * rowH;
        if (d.header && ri === 0) { fillRect(img, cx * scale, cy * scale, (d.w / cols) * scale, rowH * scale, surface); if (pdf) pdf.push(`${pdfc(surface)} rg ${cx} ${H - cy - rowH} ${d.w / cols} ${rowH} re f`); }
        if (pdf) pdf.push(`${pdfc(line)} RG 1 w ${cx} ${H - cy - rowH} m ${cx + d.w / cols} ${H - cy - rowH} l S`);
        fillRect(img, cx * scale, (cy + rowH) * scale - 1, (d.w / cols) * scale, 1, line);
        drawText(img, pdf, { ...d, paras: [{ runs: [{ t: r[ci] ?? '' }], level: 0 }], align: 'left', valign: 'middle', weight: d.header && ri === 0 ? 700 : 400, size: d.size }, { x: cx, y: cy, w: d.w / cols, h: rowH }, scale, 10);
      } });
      continue;
    }
    if (d.kind === 'shape' && (d.shape === 'line' || d.shape === 'arrow')) { strokeLine(img, x, y, x + w, y + h, (d.lineWidth || 2) * scale, d.line ?? d.color); if (pdf) pdf.push(`${pdfc(d.line ?? d.color)} RG ${d.lineWidth || 2} w ${d.x} ${H - d.y} m ${d.x + d.w} ${H - d.y - d.h} l S`); continue; }
    if (d.fill) { if (d.shape === 'ellipse') fillEllipse(img, x, y, w, h, d.fill); else fillRect(img, x, y, w, h, d.fill, d.shape === 'rounded' ? 10 * scale : 0); if (pdf) pdf.push(`${pdfc(d.fill)} rg ${d.x} ${H - d.y - d.h} ${d.w} ${d.h} re f`); }
    if (d.line && d.lineWidth && pdf) pdf.push(`${pdfc(d.line)} RG ${d.lineWidth} w ${d.x} ${H - d.y - d.h} ${d.w} ${d.h} re S`);
    if (d.paras.length) drawText(img, pdf, d, { x: d.x, y: d.y, w: d.w, h: d.h }, scale, d.kind === 'text' ? PAD : 4);
  }
  return img;
}
const slidesOf = (doc: Y.Doc) => { const theme = themeOf(themeId(doc)); return { theme, slides: getSlides(doc).map(s => drawSlide(theme, s)) }; };
export async function slidePngs(doc: Y.Doc, ctx: FileContext): Promise<Uint8Array[]> {
  const out: Uint8Array[] = [], { theme, slides } = slidesOf(doc);
  for (const slide of slides) out.push(encodePng(await paintSlide(slide, ctx, 2, null, theme.surface, theme.line)));
  return out;
}
export async function toPictures(doc: Y.Doc, ctx: FileContext): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {}; (await slidePngs(doc, ctx)).forEach((png, i) => { files[`${String(i + 1).padStart(2, '0')}.png`] = png; });
  return zipSync(files, { level: 6 });
}
function stream(data: Uint8Array, extra = '') { const body = Buffer.from(data); return Buffer.concat([Buffer.from(`<< ${extra} /Length ${body.length} >>\nstream\n`), body, Buffer.from('\nendstream')]); }
function pdfFile(pages: { content: string; images: { name: string; w: number; h: number; rgb: Uint8Array }[] }[]): Uint8Array {
  const objs: (string | Uint8Array)[] = [], add = (body: string | Uint8Array) => { objs.push(body); return objs.length; };
  const fontObj = (font: Font, name: string) => {
    const file = add(stream(font.bytes)), desc = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${font.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${font.ascent} /Descent ${font.descent} /CapHeight ${font.ascent} /StemV 80 /FontFile2 ${file} 0 R >>`);
    const widths = Array.from({ length: 224 }, (_, i) => Math.round(font.adv(gidOf(font, String.fromCharCode(i + 32))) * 1000 / font.units));
    return add(`<< /Type /Font /Subtype /TrueType /BaseFont /${name} /FirstChar 32 /LastChar 255 /Widths [${widths.join(' ')}] /FontDescriptor ${desc} 0 R /Encoding /WinAnsiEncoding >>`);
  };
  const f1 = fontObj(FONT[400], 'Inter'), f2 = fontObj(FONT[700], 'Inter-Bold'), pageIds: number[] = [];
  for (const page of pages) {
    const xobjs: string[] = [];
    for (const im of page.images) xobjs.push(`/Im${im.name} ${add(stream(deflateSync(im.rgb), `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`))} 0 R`);
    pageIds.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /XObject << ${xobjs.join(' ')} >> >> /Contents ${add(stream(Buffer.from(page.content, 'latin1')))} 0 R >>`));
  }
  objs[1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n')], offsets = [0];
  const write = (id: number, body: string | Uint8Array) => { offsets[id] = chunks.reduce((n, c) => n + c.length, 0); chunks.push(Buffer.from(`${id} 0 obj\n`), typeof body === 'string' ? Buffer.from(body + '\n') : Buffer.from(body), Buffer.from('endobj\n')); };
  write(1, `<< /Type /Catalog /Pages 2 0 R >>`); write(2, objs[1]!); for (let i = 3; i <= objs.length; i++) write(i, objs[i - 1]!);
  const xref = chunks.reduce((n, c) => n + c.length, 0); let table = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) table += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  chunks.push(Buffer.from(`${table}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return Buffer.concat(chunks);
}
/** The deck as a PDF with one page per slide, 960 by 540 points, and real text. */
export async function toPdf(doc: Y.Doc, ctx: FileContext): Promise<Uint8Array> {
  const pages = [], { theme, slides } = slidesOf(doc);
  for (const slide of slides) {
    const ops: string[] = [], images: { name: string; w: number; h: number; rgb: Uint8Array }[] = [];
    await paintSlide(slide, ctx, 1, ops, theme.surface, theme.line);
    for (const d of slide.parts) {
      if (d.kind !== 'image') continue; const pic = await pictureOf(d, ctx); if (!pic) continue;
      const rgb = new Uint8Array(pic.w * pic.h * 3); for (let i = 0, j = 0; i < pic.px.length; i += 4, j += 3) { rgb[j] = pic.px[i]!; rgb[j + 1] = pic.px[i + 1]!; rgb[j + 2] = pic.px[i + 2]!; }
      const name = String(images.length + 1); images.push({ name, w: pic.w, h: pic.h, rgb }); ops.push(`q ${d.w} 0 0 ${d.h} ${d.x} ${H - d.y - d.h} cm /Im${name} Do Q`);
    }
    pages.push({ content: ops.join('\n'), images });
  }
  if (!pages.length) pages.push({ content: `1 1 1 rg 0 0 ${W} ${H} re f`, images: [] });
  return pdfFile(pages);
}
