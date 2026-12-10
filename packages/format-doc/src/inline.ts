// Inline text with light Markdown: **bold**, *italic*, ~~struck~~, <u>underlined</u>, `code`, [label](url).
// The agent writes and reads text in this form; the document stores real formatting.

export type Marks = Record<string, Record<string, unknown>>;
export interface Segment { text: string; marks: Marks }

const TOKEN = /(\*\*([^*]+)\*\*)|(\*([^*\n]+)\*)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))|(~~([^~]+)~~)|(<u>([^<]+)<\/u>)/;

export function parseInline(src: string, marks: Marks = {}): Segment[] {
  const out: Segment[] = [];
  let rest = src;
  while (rest.length) {
    const m = TOKEN.exec(rest);
    if (!m) { out.push({ text: rest, marks }); break; }
    if (m.index > 0) out.push({ text: rest.slice(0, m.index), marks });
    if (m[1]) out.push(...parseInline(m[2]!, { ...marks, bold: {} }));
    else if (m[3]) out.push(...parseInline(m[4]!, { ...marks, italic: {} }));
    else if (m[5]) out.push({ text: m[6]!, marks: { ...marks, code: {} } });
    else if (m[7]) out.push(...parseInline(m[8]!, { ...marks, link: { href: m[9]! } }));
    else if (m[10]) out.push(...parseInline(m[11]!, { ...marks, strike: {} }));
    else if (m[12]) out.push(...parseInline(m[13]!, { ...marks, underline: {} }));
    rest = rest.slice(m.index + m[0].length);
  }
  return out.filter(s => s.text.length > 0);
}

export interface DeltaOp { insert?: unknown; attributes?: Record<string, unknown> }

/** Turn stored formatting back into the same light Markdown. */
export function deltaToMarkdown(delta: DeltaOp[]): string {
  let out = '';
  for (const op of delta) {
    if (typeof op.insert !== 'string') continue;
    let t = op.insert;
    const a = op.attributes ?? {};
    if (a.code) t = '`' + t + '`';
    if (a.underline) t = '<u>' + t + '</u>';
    if (a.strike) t = '~~' + t + '~~';
    if (a.italic) t = '*' + t + '*';
    if (a.bold) t = '**' + t + '**';
    const link = a.link as { href?: string } | undefined;
    if (link?.href) t = `[${t}](${link.href})`;
    out += t;
  }
  return out;
}

export function deltaToPlain(delta: DeltaOp[]): string {
  return delta.map(op => (typeof op.insert === 'string' ? op.insert : '')).join('');
}
