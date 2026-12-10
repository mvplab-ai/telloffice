import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BUNDLED_FONTS, FONTS, FONT_GROUPS, colour, fontCss, fontName } from '../src/look.ts';

describe('fonts and colours shared by every format', () => {
  it('loads every bundled font in the browser app, and nothing that is not in the table', () => {
    const loaded = new Set([...readFileSync(new URL('../../../apps/web/src/fonts.gen.ts', import.meta.url), 'utf8').matchAll(/^import '(@fontsource(?:-variable)?\/[^/']+)/gm)].map(m => m[1]));
    expect([...loaded].sort()).toEqual(BUNDLED_FONTS.map(f => f.pkg!).sort());
    const web = JSON.parse(readFileSync(new URL('../../../apps/web/package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
    for (const f of BUNDLED_FONTS) expect(web.dependencies[f.pkg!], f.name).toBeTruthy();
  });
  it('has no two fonts with the same name or the same stored value, and every font is in a known group', () => {
    expect(new Set(FONTS.map(f => f.name.toLowerCase())).size).toBe(FONTS.length);
    expect(new Set(FONTS.map(f => f.css)).size).toBe(FONTS.length);
    expect(FONTS.length).toBeGreaterThan(70);
    for (const f of FONTS) expect(FONT_GROUPS.some(g => g.id === f.group), f.name).toBe(true);
  });
  it('finds a font however its name is written, and gives its name back', () => {
    for (const f of FONTS) expect(fontName(fontCss(f.name.toUpperCase())), f.name).toBe(f.name);
    expect(fontCss('source serif 4')).toBe(fontCss('Source Serif'));
    expect(fontCss('plus-jakarta-sans')).toBe(fontCss('Plus Jakarta Sans'));
    expect(fontCss('Made Up; Font')).toBe('"Made Up Font", serif');
  });
  it('reads colours by name or hex, pale for highlights, and says when something is not a colour', () => {
    expect(colour('Navy')).toBe('#1E3A8A');
    expect(colour('#abc')).toBe('#AABBCC');
    expect(colour('yellow', true)).toBe('#FEF08A');
    expect(colour('yellow')).toBe('#CA8A04');
    expect(colour('none')).toBeNull();
    expect(colour('sparkly')).toBeUndefined();
  });
});
