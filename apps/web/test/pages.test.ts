import { describe, expect, it } from 'vitest';
import { PAGE_DEFAULT } from '@telloffice/format-doc';
import { paperPx, planPages } from '../src/doc/pages.ts';

describe('screen pages', () => {
  it('uses Letter and A4 paper sizes that match print', () => {
    expect(paperPx(PAGE_DEFAULT)).toMatchObject({ w: 816, h: 1056, top: 96, bottom: 96 });
    expect(paperPx({ size: 'a4', orientation: 'landscape', top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 }).w).toBeCloseTo(841.92 * 96 / 72, 5);
    expect(paperPx({ size: 'a4', orientation: 'landscape', top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 }).h).toBeCloseTo(594.96 * 96 / 72, 5);
  });

  it('starts a new page when a line does not fit, and after a manual break', () => {
    const box = paperPx(PAGE_DEFAULT);
    const fit = planPages([{ pos: 1, top: 96, bot: 120 }, { pos: 2, top: 120, bot: 144 }], box);
    expect(fit).toEqual({ gaps: [], pages: 1 });
    const split = planPages([{ pos: 1, top: 936, bot: 960, block: 1 }, { pos: 8, top: 960, bot: 984, block: 2 }], box);
    expect(split.pages).toBe(2);
    expect(split.gaps).toEqual([{ pos: 8, h: 0 + 96 + 28 + 96 }]);
    const orphan = planPages([
      { pos: 1, top: 936, bot: 960, block: 1 },
      { pos: 8, top: 960, bot: 984, block: 1 },
      { pos: 16, top: 984, bot: 1008, block: 1 },
    ], box);
    expect(orphan.pages).toBe(2);
    expect(orphan.gaps[0]?.pos).toBe(1);
    const manual = planPages([{ pos: 4, top: 96, bot: 140, br: true }, { pos: 5, top: 152, bot: 176 }], box);
    expect(manual.pages).toBe(2);
    expect(manual.gaps[0]?.pos).toBe(4);
    const rows = planPages([
      { pos: 10, top: 900, bot: 930, block: 3, row: true },
      { pos: 20, top: 930, bot: 980, block: 3, row: true },
    ], box);
    expect(rows.gaps[0]?.pos).toBe(20);
  });
});
