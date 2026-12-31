// The shapes of a deck: a slide is a fixed 16:9 page that holds parts (text, shapes, pictures, tables).

/** The page, in points. It is the size of a 16:9 slide in PowerPoint, so a download needs no scaling. */
export const W = 960, H = 540;

export type Kind = 'text' | 'shape' | 'image' | 'table' | 'chart';
/** Chart types a slide can draw. They match the types a sheet already draws. */
export const CHARTS = ['column', 'stacked_column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter'] as const;
export type SlideChart = (typeof CHARTS)[number];
export const CHART_LABELS: Record<SlideChart, string> = { column: 'Column', stacked_column: 'Stacked column', bar: 'Bar', line: 'Line', area: 'Area', pie: 'Pie', doughnut: 'Doughnut', scatter: 'Scatter' };
/** A stored chart type. Unknown values are dropped. */
export function chartOf(v: unknown): SlideChart | undefined { return typeof v === 'string' && (CHARTS as readonly string[]).includes(v) ? v as SlideChart : undefined; }
export const SHAPES = ['rectangle', 'rounded', 'ellipse', 'line', 'arrow'] as const;
export type Shape = (typeof SHAPES)[number];
/** A colour of the theme by name, so that a part follows the theme when it changes. */
export const TOKENS = ['ink', 'muted', 'accent', 'accent2', 'surface', 'background', 'line', 'on-accent'] as const;
export type Token = (typeof TOKENS)[number];

export interface Look {
  /** The largest size of the text, in points. With `shrink`, long text gets a smaller size so that it stays in its box. */
  size?: number; shrink?: boolean;
  /** A colour of the theme by name, or #RRGGBB. */
  color?: string; fill?: string; line?: string; lineWidth?: number;
  bold?: boolean; italic?: boolean; font?: string;
  align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom';
}

/** One part of a slide. `role` is the job it has in the layout of the slide (title, body, ...); a part with no role was put there freely. */
export interface Part extends Look {
  id: string; kind: Kind; x: number; y: number; w: number; h: number; role?: string;
  /** Text in light Markdown: a line that starts with "- " is a bullet, **bold**, *italic*, [a link](https://...). */
  text?: string;
  shape?: Shape;
  /** A picture that the server keeps (/api/assets/...). With no url, the part shows as a place for a picture, with `alt` as the hint. */
  url?: string; alt?: string; fit?: 'cover' | 'contain';
  rows?: string[][]; header?: boolean;
  /** A table or a chart that reads a range of a sheet tab in the same file. Missing means the part keeps its own data. */
  from?: { tab: string; sheet: string; range: string };
  /** The type of a chart. Missing on a chart is read as column. */
  chart?: SlideChart;
}

/** How a slide enters in present mode. A missing value is fade, which is how present mode already moved. */
export const TRANSITIONS = ['none', 'fade', 'slide'] as const;
export type Transition = (typeof TRANSITIONS)[number];

export interface Slide { id: string; layout: string; notes: string; background: string | null; parts: Part[]; transition?: Transition; steps?: string[] }
