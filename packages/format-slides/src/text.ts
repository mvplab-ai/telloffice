// The text of a part: light Markdown as stored, the same text as paragraphs and runs for a renderer,
// and a size for it that fits a box. The size comes from a calculation and not from the screen, so the
// browser, the miniature and a PowerPoint file all get the same answer.

export interface Run { t: string; bold?: boolean; italic?: boolean; code?: boolean; href?: string }
/** One paragraph. `list` is set for an item of a list; `level` is how far the item is set in (0 or 1). */
export interface Para { runs: Run[]; list?: 'bullet' | 'number'; level: number; n?: number }

const INLINE = /(\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\))/g;
function runs(line: string): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const m of line.matchAll(INLINE)) {
    if (m.index > at) out.push({ t: line.slice(at, m.index) });
    if (m[2] !== undefined) out.push({ t: m[2], bold: true, italic: true });
    else if (m[3] !== undefined) out.push({ t: m[3], bold: true });
    else if (m[4] !== undefined) out.push({ t: m[4], italic: true });
    else if (m[5] !== undefined) out.push({ t: m[5], code: true });
    else out.push({ t: m[6]!, href: m[7]! });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ t: line.slice(at) });
  return out;
}

/** Text as paragraphs. An empty line only separates paragraphs. */
export function parseText(text: string | undefined | null): Para[] {
  const out: Para[] = [];
  let n = [0, 0];
  for (const raw of (text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (!raw.trim()) { n = [0, 0]; continue; }
    const bullet = /^(\s*)[-*•]\s+(.*)$/.exec(raw), number = bullet ? null : /^(\s*)\d+[.)]\s+(.*)$/.exec(raw);
    const m = bullet ?? number;
    if (!m) { n = [0, 0]; out.push({ runs: runs(raw.trim()), level: 0 }); continue; }
    const level = m[1]!.replace(/\t/g, '  ').length >= 2 ? 1 : 0;
    if (number) { n[level] = (n[level] ?? 0) + 1; if (level === 0) n[1] = 0; }
    out.push({ runs: runs(m[2]!.trim()), list: bullet ? 'bullet' : 'number', level, ...(number ? { n: n[level] } : {}) });
  }
  return out;
}
/** Text with its marks taken off, for a preview and for a count. */
export const plainText = (text: string | undefined | null): string => parseText(text).map(p => p.runs.map(r => r.t).join('')).join('\n');

/** How the lines of a text are set: the space between lines and between paragraphs, as parts of the size. */
export const LINE = 1.25, GAP = 0.45, INDENT = 1.2;
/** The room between the edge of a text box and its text, in points. */
export const PAD = 8;

/** The lines that paragraphs need at one size in a box of one width. The width of a letter is an average, so the count is an estimate that errs on the side of more lines. */
function linesAt(paras: Para[], width: number, size: number, wide: number): number[] {
  return paras.map(p => {
    const room = width - (p.list ? (p.level + 1) * INDENT * size : 0), perLine = Math.max(4, Math.floor(room / (size * wide)));
    let lines = 1, used = 0;
    const span = (word: string) => { let n = 0; for (const ch of word) n += ch.charCodeAt(0) > 255 ? 2 : 1; return n; };
    for (const word of p.runs.map(r => r.t).join('').split(/\s+/).filter(Boolean)) {
      const need = span(word) + (used ? 1 : 0);
      if (used + need <= perLine) { used += need; continue; }
      lines += Math.max(1, Math.ceil(span(word) / perLine)) - (used ? 0 : 1);
      used = span(word) % perLine || perLine;
    }
    return lines;
  });
}
const heightOf = (lines: number[], size: number) => lines.reduce((sum, n) => sum + n * size * LINE, 0) + Math.max(0, lines.length - 1) * size * GAP;

export interface Fit { size: number; lines: number; /** True when the text does not fit even at the smallest size. */ over: boolean }
/** The largest size, from `max` down to `min`, at which the text fits a box. `heavy` is for a bold face, whose letters are wider. */
export function fitText(text: string | undefined | null, w: number, h: number, max: number, o: { min?: number; shrink?: boolean; heavy?: boolean } = {}): Fit {
  const paras = parseText(text), width = Math.max(20, w - PAD * 2), room = Math.max(10, h - PAD * 2), wide = o.heavy ? 0.57 : 0.53;
  // Text on a slide is read from far away, so it gets at most 40% smaller, and never smaller than 12 points.
  const min = Math.min(max, o.min ?? Math.max(12, Math.round(max * 0.6)));
  const at = (size: number) => { const lines = linesAt(paras, width, size, wide); return { size, lines: lines.reduce((a, b) => a + b, 0), over: heightOf(lines, size) > room + 0.5 }; };
  let best = at(max);
  if (!best.over || o.shrink === false || !paras.length) return best;
  for (let size = max - 1; size >= min; size--) { best = at(size); if (!best.over) return best; }
  return best;
}
