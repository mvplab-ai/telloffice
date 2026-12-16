// The themes of a deck. A theme sets the fonts and the colours; each slide and each part follows it.

export interface Theme {
  id: string; name: string; description: string;
  /** Names of fonts that ship with TellOffice. */
  heading: string; body: string; headingWeight: number;
  background: string; ink: string; muted: string; accent: string; accent2: string; surface: string; line: string;
  /** The colour of text that is on the accent colour. */
  onAccent: string;
}

export const THEMES: Theme[] = [
  { id: 'plain', name: 'Plain', description: 'White, with black text and a blue accent', heading: 'Inter', body: 'Inter', headingWeight: 650, background: '#FFFFFF', ink: '#16181D', muted: '#5F6672', accent: '#2457D6', accent2: '#0F9D8A', surface: '#F2F4F7', line: '#D9DEE6', onAccent: '#FFFFFF' },
  { id: 'editorial', name: 'Editorial', description: 'Off-white, with serif titles and a deep red accent', heading: 'Fraunces', body: 'Source Sans', headingWeight: 560, background: '#FBF8F2', ink: '#1F1B16', muted: '#6E655A', accent: '#A3261F', accent2: '#1F5E7A', surface: '#F1EADD', line: '#DDD3C2', onAccent: '#FFFFFF' },
  { id: 'midnight', name: 'Midnight', description: 'Dark navy, with white text and a cyan accent', heading: 'Space Grotesk', body: 'Inter', headingWeight: 600, background: '#0E1628', ink: '#F4F6FB', muted: '#9AA6BF', accent: '#4CC9F0', accent2: '#F7B267', surface: '#1A2540', line: '#2C3A5C', onAccent: '#0E1628' },
  { id: 'forest', name: 'Forest', description: 'Soft green-grey, with serif titles and a green accent', heading: 'Lora', body: 'Karla', headingWeight: 600, background: '#F4F6F1', ink: '#1C2A22', muted: '#5C6B61', accent: '#2F6B4F', accent2: '#B8692E', surface: '#E5EBE2', line: '#CBD5C8', onAccent: '#FFFFFF' },
  { id: 'signal', name: 'Signal', description: 'White and black, with heavy titles and a yellow accent', heading: 'Archivo', body: 'Archivo', headingWeight: 800, background: '#FFFFFF', ink: '#0B0B0C', muted: '#55565B', accent: '#FFC800', accent2: '#0B0B0C', surface: '#F3F3F1', line: '#D6D6D2', onAccent: '#0B0B0C' },
  { id: 'studio', name: 'Studio', description: 'Light grey, with rounded titles and a violet accent', heading: 'Manrope', body: 'Manrope', headingWeight: 700, background: '#F6F6F8', ink: '#1B1A22', muted: '#66647A', accent: '#6C47E0', accent2: '#E0477F', surface: '#EAE9F0', line: '#D5D3E0', onAccent: '#FFFFFF' },
  { id: 'clay', name: 'Clay', description: 'Warm sand, with display titles and a rust accent', heading: 'DM Serif Display', body: 'DM Sans', headingWeight: 400, background: '#F7F0E6', ink: '#2A211B', muted: '#75675C', accent: '#B4532E', accent2: '#3F6B63', surface: '#EDE1D1', line: '#DCCDB8', onAccent: '#FFFFFF' },
  { id: 'slate', name: 'Slate', description: 'Dark charcoal, with white text and a lime accent', heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans', headingWeight: 700, background: '#1B1D21', ink: '#F5F5F2', muted: '#A4A7AD', accent: '#C6F24E', accent2: '#7CC6FF', surface: '#2A2D33', line: '#3D4149', onAccent: '#1B1D21' },
];
export const DEFAULT_THEME = 'plain';
export const themeOf = (id: string | null | undefined): Theme => THEMES.find(t => t.id === id) ?? THEMES[0]!;
