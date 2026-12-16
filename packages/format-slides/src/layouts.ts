// The layouts of a slide. The agent or the person names a layout and gives the content; this code puts each part in its
// place. So a title is at the same place on every slide, the margins are equal, and text gets a box that it fits.
import { H, W, type Look, type Part } from './types.ts';

/** What a slide says, by the job of each piece. A layout uses the pieces it has a place for. */
export interface Content {
  title?: string; subtitle?: string; body?: string;
  left?: string; right?: string; left_heading?: string; right_heading?: string;
  /** A picture that the server keeps, and words for it. With only the words, the slide gets a place for a picture. */
  picture?: string; picture_alt?: string; caption?: string;
  number?: string; label?: string; quote?: string; attribution?: string;
  items?: { heading?: string; text?: string }[];
  rows?: string[][]; header?: boolean;
}
export const CONTENT_KEYS = ['title', 'subtitle', 'body', 'left', 'right', 'left_heading', 'right_heading', 'picture', 'picture_alt', 'caption', 'number', 'label', 'quote', 'attribution', 'items', 'rows', 'header'] as const;

/** A part as a layout places it: no id yet. */
export type Placed = Omit<Part, 'id'> & { role: string };
export interface Layout { id: string; name: string; description: string; /** The pieces of content that the layout shows. */ uses: (keyof Content)[]; background?: string; place(c: Content): Placed[] }

const M = 56, TOP = 44, GUTTER = 32, INNER = W - M * 2;
const text = (role: string, x: number, y: number, w: number, h: number, value: string | undefined, look: Look): Placed[] => (value?.trim() ? [{ kind: 'text', role, x, y, w, h, text: value.trim(), shrink: true, ...look }] : []);
const title = (c: Content, look: Look = {}): Placed[] => text('title', M, TOP, INNER, 76, c.title, { size: 34, valign: 'middle', ...look });
/** Where the content starts below a title, and how tall it is. With no title the content takes the full page. */
const below = (c: Content) => { const y = c.title?.trim() ? TOP + 76 + 16 : TOP; return { y, h: H - y - 44 }; };
const picture = (c: Content, x: number, y: number, w: number, h: number): Placed[] => [{ kind: 'image', role: 'picture', x, y, w, h, fit: 'cover', ...(c.picture ? { url: c.picture } : {}), alt: c.picture_alt ?? '' }];
const bar = (x: number, y: number, w = 56, h = 5): Placed => ({ kind: 'shape', role: 'deco', shape: 'rectangle', x, y, w, h, fill: 'accent' });
const columns = (n: number, gap = GUTTER) => { const w = (INNER - gap * (n - 1)) / n; return Array.from({ length: n }, (_, i) => ({ x: M + i * (w + gap), w })); };

export const LAYOUTS: Layout[] = [
  { id: 'title', name: 'Title', description: 'The first slide: a large title and a line below it', uses: ['title', 'subtitle'],
    place: c => [bar(M, 176), ...text('title', M, 196, INNER - 80, 150, c.title, { size: 54, valign: 'top' }), ...text('subtitle', M, 356, INNER - 160, 70, c.subtitle, { size: 22, valign: 'top' })] },
  { id: 'section', name: 'Section', description: 'A break between parts of the deck: a title on the accent colour', uses: ['title', 'subtitle'], background: 'accent',
    place: c => [...text('title', M, 170, INNER - 120, 130, c.title, { size: 46, valign: 'bottom' }), ...text('subtitle', M, 312, INNER - 200, 70, c.subtitle, { size: 21, valign: 'top' })] },
  { id: 'content', name: 'Title and content', description: 'A title, and text or a list below it', uses: ['title', 'body'],
    place: c => { const b = below(c); return [...title(c), ...text('body', M, b.y, INNER, b.h, c.body, { size: 22, valign: 'top' })]; } },
  { id: 'two-columns', name: 'Two columns', description: 'A title and two blocks of text side by side', uses: ['title', 'left', 'right'],
    place: c => { const b = below(c), [l, r] = columns(2); return [...title(c), ...text('left', l!.x, b.y, l!.w, b.h, c.left, { size: 20, valign: 'top' }), ...text('right', r!.x, b.y, r!.w, b.h, c.right, { size: 20, valign: 'top' })]; } },
  { id: 'comparison', name: 'Comparison', description: 'Two columns, each with its own heading, to set two things side by side', uses: ['title', 'left_heading', 'left', 'right_heading', 'right'],
    place: c => { const b = below(c), [l, r] = columns(2); return [...title(c),
      { kind: 'shape', role: 'deco', shape: 'rounded', x: l!.x, y: b.y, w: l!.w, h: b.h, fill: 'surface' }, { kind: 'shape', role: 'deco', shape: 'rounded', x: r!.x, y: b.y, w: r!.w, h: b.h, fill: 'surface' },
      ...text('left_heading', l!.x + 16, b.y + 12, l!.w - 32, 44, c.left_heading, { size: 21, bold: true, color: 'accent', valign: 'middle' }), ...text('left', l!.x + 16, b.y + 60, l!.w - 32, b.h - 72, c.left, { size: 18, valign: 'top' }),
      ...text('right_heading', r!.x + 16, b.y + 12, r!.w - 32, 44, c.right_heading, { size: 21, bold: true, color: 'accent', valign: 'middle' }), ...text('right', r!.x + 16, b.y + 60, r!.w - 32, b.h - 72, c.right, { size: 18, valign: 'top' })]; } },
  { id: 'picture-right', name: 'Picture on the right', description: 'A title and text on the left, a picture that fills the right half', uses: ['title', 'body', 'picture', 'picture_alt'],
    place: c => [...picture(c, W / 2 + 16, 0, W / 2 - 16, H), ...text('title', M, TOP + 20, W / 2 - M - 24, 110, c.title, { size: 32, valign: 'bottom' }), ...text('body', M, TOP + 146, W / 2 - M - 24, H - TOP - 146 - 44, c.body, { size: 19, valign: 'top' })] },
  { id: 'picture-left', name: 'Picture on the left', description: 'A picture that fills the left half, a title and text on the right', uses: ['title', 'body', 'picture', 'picture_alt'],
    place: c => [...picture(c, 0, 0, W / 2 - 16, H), ...text('title', W / 2 + 24, TOP + 20, W / 2 - M - 24, 110, c.title, { size: 32, valign: 'bottom' }), ...text('body', W / 2 + 24, TOP + 146, W / 2 - M - 24, H - TOP - 146 - 44, c.body, { size: 19, valign: 'top' })] },
  { id: 'picture', name: 'Picture', description: 'One large picture with a title above and a caption below', uses: ['title', 'picture', 'picture_alt', 'caption'],
    place: c => { const b = below(c), cap = c.caption?.trim() ? 40 : 0; return [...title(c), ...picture(c, M, b.y, INNER, b.h - cap), ...text('caption', M, b.y + b.h - cap + 6, INNER, 34, c.caption, { size: 15, color: 'muted', valign: 'top' })]; } },
  { id: 'big-number', name: 'Big number', description: 'One number that matters, with a label and a short explanation', uses: ['title', 'number', 'label', 'body'],
    place: c => { const b = below(c); return [...title(c), ...text('number', M, b.y + 6, 400, 190, c.number, { size: 120, color: 'accent', bold: true, valign: 'middle', font: 'heading' }), ...text('label', M, b.y + 204, 400, 60, c.label, { size: 20, color: 'muted', valign: 'top' }), ...text('body', M + 440, b.y + 20, INNER - 440, b.h - 40, c.body, { size: 21, valign: 'middle' })]; } },
  { id: 'quote', name: 'Quote', description: 'A sentence that somebody said, and who said it', uses: ['quote', 'attribution'],
    place: c => [bar(M + 40, 132, 6, 220), ...text('quote', M + 72, 120, INNER - 152, 244, c.quote, { size: 34, italic: true, valign: 'middle', font: 'heading' }), ...text('attribution', M + 72, 380, INNER - 152, 46, c.attribution, { size: 18, color: 'muted', valign: 'top' })] },
  { id: 'cards', name: 'Cards', description: 'A title and two to four cards, each with a heading and a few words', uses: ['title', 'items'],
    place: c => { const b = below(c), items = (c.items ?? []).slice(0, 4), cols = columns(Math.max(2, items.length), 20); return [...title(c), ...items.flatMap((it, i): Placed[] => { const k = cols[i]!; return [
      { kind: 'shape', role: `deco`, shape: 'rounded', x: k.x, y: b.y, w: k.w, h: b.h, fill: 'surface' }, bar(k.x + 18, b.y + 20, 32, 4),
      ...text(`item${i + 1}_heading`, k.x + 18, b.y + 34, k.w - 36, 70, it.heading, { size: 21, bold: true, valign: 'top' }), ...text(`item${i + 1}_text`, k.x + 18, b.y + 108, k.w - 36, b.h - 126, it.text, { size: 16.5, color: 'muted', valign: 'top' })]; })]; } },
  { id: 'steps', name: 'Steps', description: 'A title and three to five steps in order, each with a number', uses: ['title', 'items'],
    place: c => { const b = below(c), items = (c.items ?? []).slice(0, 5), cols = columns(Math.max(3, items.length), 20); return [...title(c),
      ...(items.length > 1 ? [{ kind: 'shape', role: 'deco', shape: 'rectangle', x: cols[0]!.x + 22, y: b.y + 40, w: cols[items.length - 1]!.x - cols[0]!.x, h: 2, fill: 'line' } as Placed] : []),
      ...items.flatMap((it, i): Placed[] => { const k = cols[i]!; return [
        { kind: 'shape', role: 'deco', shape: 'ellipse', x: k.x, y: b.y + 18, w: 46, h: 46, fill: 'accent', text: String(i + 1), size: 20, bold: true, color: 'on-accent', shrink: false },
        ...text(`item${i + 1}_heading`, k.x, b.y + 84, k.w, 64, it.heading, { size: 20, bold: true, valign: 'top' }), ...text(`item${i + 1}_text`, k.x, b.y + 152, k.w, b.h - 160, it.text, { size: 16, color: 'muted', valign: 'top' })]; })]; } },
  { id: 'table', name: 'Table', description: 'A title and a table of a few rows and columns', uses: ['title', 'rows', 'header'],
    place: c => { const b = below(c), rows = (c.rows ?? []).filter(r => r.length); return [...title(c), ...(rows.length ? [{ kind: 'table', role: 'table', x: M, y: b.y, w: INNER, h: Math.min(b.h, 40 + rows.length * 46), rows, header: c.header !== false, size: 17 } as Placed] : [])]; } },
  { id: 'title-only', name: 'Title only', description: 'A title, with the rest of the page free for your own parts', uses: ['title'], place: c => title(c) },
  { id: 'closing', name: 'Closing', description: 'The last slide: a few words in the middle, such as a thank-you and a contact', uses: ['title', 'subtitle'],
    place: c => [...text('title', M + 60, 170, INNER - 120, 110, c.title, { size: 48, align: 'center', valign: 'bottom' }), bar(W / 2 - 28, 296), ...text('subtitle', M + 100, 318, INNER - 200, 80, c.subtitle, { size: 21, align: 'center', color: 'muted', valign: 'top' })] },
  { id: 'blank', name: 'Blank', description: 'An empty page', uses: [], place: () => [] },
];
export const layoutOf = (id: string | null | undefined): Layout | undefined => LAYOUTS.find(l => l.id === id);
/** The roles that hold the words of a slide, in reading order. Decoration is not in the list. */
export const isContent = (role: string | undefined) => !!role && role !== 'deco';
