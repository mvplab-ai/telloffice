// Header text in a filtered column must end before the filter button.
import { describe, expect, it } from 'vitest';
import { FILTER_BTN, headerTextMax } from '../src/sheet/parts.ts';

describe('filtered header text room', () => {
  it('ends at the left edge of the filter button', () => {
    for (const cw of [28, 48, 56, 100, 240]) {
      const max = headerTextMax(cw, true);
      expect(6 + max + FILTER_BTN + 3).toBe(cw + 1);
      const buttonLeft = cw - FILTER_BTN - 2;
      const textRight = -1 + 6 + max;
      expect(textRight).toBe(buttonLeft - 1);
    }
  });
  it('does not shrink a header that has no filter button', () => {
    expect(headerTextMax(100, false)).toBe(100 + 1 - 6 - 5);
    expect(headerTextMax(100, true)).toBeLessThan(headerTextMax(100, false));
  });
  it('keeps the same hash room as a filtered header on main', () => {
    expect(100 - FILTER_BTN).toBe(82);
    expect(headerTextMax(100, true)).toBe(74);
  });
});
