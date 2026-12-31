import { describe, expect, it } from 'vitest';
import { PAGE_DEFAULT } from '@telloffice/format-doc';
import { paperPx, planPages } from '../src/doc/pages.ts';

describe('screen pages', () => {
  it('uses Letter and A4 paper sizes that match print', () => {
    expect(paperPx(PAGE_DEFAULT)).toMatchObject({ w: 816, h: 1056, top: 96, bottom: 96 });
    expect(paperPx({ size: 'a4', orientation: 'landscape', top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 }).h).toBe(594.96 * 96 / 72);
    const letter = paperPx(PAGE_DEFAULT), content = letter.h - letter.top - letter.bottom;
    expect([content, planPages([{ pos: 2, top: 96, bot: 96 + content, row: true }], letter).pages, planPages([{ pos: 1, top: 96, bot: 200 }, { pos: 2, top: 212, bot: 1212, row: true }], letter).gaps[0]?.pos]).toEqual([864, 1, 2]);
  });

  it('moves overflow to the next page, keeps a tall row that starts the page, and honours a manual break', () => {
    const box = paperPx(PAGE_DEFAULT);
    expect(planPages([{ pos: 1, top: 96, bot: 120 }, { pos: 2, top: 120, bot: 144 }], box)).toEqual({ gaps: [], pages: 1 });
    const split = planPages([{ pos: 1, top: 936, bot: 960, block: 1 }, { pos: 8, top: 960, bot: 984, block: 2 }], box);
    expect(split.pages).toBe(2);
    expect(split.gaps).toEqual([{ pos: 8, h: 220 }]);
    const orphan = planPages([{ pos: 1, top: 936, bot: 960, block: 1 }, { pos: 8, top: 960, bot: 984, block: 1 }, { pos: 16, top: 984, bot: 1008, block: 1 }], box);
    expect(orphan.gaps[0]?.pos).toBe(1);
    const tallLines = (pos0: number, top0: number, n: number, block: number) => Array.from({ length: n }, (_, i) => ({ pos: pos0 + i, top: top0 + i * 24, bot: top0 + (i + 1) * 24, block, row: i === 0, tall: true }));
    const topTall = planPages(tallLines(2, 97, 40, 2), box);
    expect(topTall.pages).toBe(2);
    expect(topTall.gaps[0]?.pos).toBe(37);
    const movedTall = planPages([{ pos: 1, top: 96, bot: 120, block: 1 }, ...tallLines(3, 132, 40, 3)], box);
    expect(movedTall.gaps[0]?.pos).toBe(3);
    const manual = planPages([{ pos: 4, top: 96, bot: 140, br: true }, { pos: 5, top: 152, bot: 176 }], box);
    expect(manual).toMatchObject({ pages: 2, gaps: [{ pos: 4 }] });
    expect(planPages([{ pos: 5, top: 152, bot: 176 }, { pos: 4, top: 176, bot: 200, br: true }], box).pages).toBe(1);
    const rows = planPages([{ pos: 10, top: 900, bot: 930, block: 3, row: true }, { pos: 20, top: 930, bot: 980, block: 3, row: true }], box);
    expect(rows.gaps[0]?.pos).toBe(20);
  });
});
