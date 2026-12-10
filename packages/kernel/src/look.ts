// How things look, shared by every format: the fonts that ship with TellOffice, sizes, and colours by name.
// No dependencies, so the browser app and the format packages can both use it.

export type FontGroup = 'serif' | 'sans' | 'display' | 'hand' | 'mono' | 'computer';
export interface FontChoice { name: string; css: string; group: FontGroup; pkg?: string }
export const FONT_GROUPS: { id: FontGroup; label: string }[] = [
  { id: 'serif', label: 'Serif' }, { id: 'sans', label: 'Sans serif' }, { id: 'display', label: 'Display' },
  { id: 'hand', label: 'Handwriting' }, { id: 'mono', label: 'Monospace' }, { id: 'computer', label: 'On this computer only' },
];
/** Every group except "computer" ships with TellOffice and looks the same for everyone. "computer" fonts show only where installed. */
export const FONTS: FontChoice[] = [
  { name: "Newsreader", css: "\"Newsreader Variable\", Newsreader, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/newsreader' },
  { name: "Source Serif", css: "\"Source Serif 4 Variable\", \"Source Serif 4\", Georgia, serif", group: 'serif', pkg: '@fontsource-variable/source-serif-4' },
  { name: "Lora", css: "\"Lora Variable\", Lora, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/lora' },
  { name: "EB Garamond", css: "\"EB Garamond Variable\", \"EB Garamond\", Georgia, serif", group: 'serif', pkg: '@fontsource-variable/eb-garamond' },
  { name: "Merriweather", css: "\"Merriweather Variable\", Merriweather, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/merriweather' },
  { name: "Libre Baskerville", css: "\"Libre Baskerville Variable\", \"Libre Baskerville\", Georgia, serif", group: 'serif', pkg: '@fontsource-variable/libre-baskerville' },
  { name: "Crimson Pro", css: "\"Crimson Pro Variable\", \"Crimson Pro\", Georgia, serif", group: 'serif', pkg: '@fontsource-variable/crimson-pro' },
  { name: "Cormorant", css: "\"Cormorant Variable\", Cormorant, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/cormorant' },
  { name: "Literata", css: "\"Literata Variable\", Literata, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/literata' },
  { name: "Noto Serif", css: "\"Noto Serif Variable\", \"Noto Serif\", Georgia, serif", group: 'serif', pkg: '@fontsource-variable/noto-serif' },
  { name: "PT Serif", css: "\"PT Serif\", Georgia, serif", group: 'serif', pkg: '@fontsource/pt-serif' },
  { name: "Spectral", css: "\"Spectral\", Georgia, serif", group: 'serif', pkg: '@fontsource/spectral' },
  { name: "IBM Plex Serif", css: "\"IBM Plex Serif\", Georgia, serif", group: 'serif', pkg: '@fontsource/ibm-plex-serif' },
  { name: "Alegreya", css: "\"Alegreya Variable\", Alegreya, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/alegreya' },
  { name: "Vollkorn", css: "\"Vollkorn Variable\", Vollkorn, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/vollkorn' },
  { name: "Bitter", css: "\"Bitter Variable\", Bitter, Georgia, serif", group: 'serif', pkg: '@fontsource-variable/bitter' },
  { name: "Roboto Slab", css: "\"Roboto Slab Variable\", \"Roboto Slab\", Georgia, serif", group: 'serif', pkg: '@fontsource-variable/roboto-slab' },
  { name: "Figtree", css: "\"Figtree Variable\", Figtree, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/figtree' },
  { name: "Inter", css: "\"Inter Variable\", Inter, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/inter' },
  { name: "Roboto", css: "\"Roboto Variable\", Roboto, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/roboto' },
  { name: "Open Sans", css: "\"Open Sans Variable\", \"Open Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/open-sans' },
  { name: "Lato", css: "\"Lato\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource/lato' },
  { name: "Poppins", css: "\"Poppins\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource/poppins' },
  { name: "Montserrat", css: "\"Montserrat Variable\", Montserrat, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/montserrat' },
  { name: "Noto Sans", css: "\"Noto Sans Variable\", \"Noto Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/noto-sans' },
  { name: "Source Sans", css: "\"Source Sans 3 Variable\", \"Source Sans 3\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/source-sans-3' },
  { name: "IBM Plex Sans", css: "\"IBM Plex Sans Variable\", \"IBM Plex Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/ibm-plex-sans' },
  { name: "DM Sans", css: "\"DM Sans Variable\", \"DM Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/dm-sans' },
  { name: "Manrope", css: "\"Manrope Variable\", Manrope, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/manrope' },
  { name: "Work Sans", css: "\"Work Sans Variable\", \"Work Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/work-sans' },
  { name: "Nunito", css: "\"Nunito Variable\", Nunito, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/nunito' },
  { name: "Raleway", css: "\"Raleway Variable\", Raleway, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/raleway' },
  { name: "Rubik", css: "\"Rubik Variable\", Rubik, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/rubik' },
  { name: "Karla", css: "\"Karla Variable\", Karla, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/karla' },
  { name: "Outfit", css: "\"Outfit Variable\", Outfit, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/outfit' },
  { name: "Plus Jakarta Sans", css: "\"Plus Jakarta Sans Variable\", \"Plus Jakarta Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/plus-jakarta-sans' },
  { name: "Space Grotesk", css: "\"Space Grotesk Variable\", \"Space Grotesk\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/space-grotesk' },
  { name: "Libre Franklin", css: "\"Libre Franklin Variable\", \"Libre Franklin\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/libre-franklin' },
  { name: "Public Sans", css: "\"Public Sans Variable\", \"Public Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/public-sans' },
  { name: "Archivo", css: "\"Archivo Variable\", Archivo, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/archivo' },
  { name: "Geist", css: "\"Geist Variable\", Geist, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/geist' },
  { name: "Lexend", css: "\"Lexend Variable\", Lexend, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/lexend' },
  { name: "Quicksand", css: "\"Quicksand Variable\", Quicksand, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/quicksand' },
  { name: "Josefin Sans", css: "\"Josefin Sans Variable\", \"Josefin Sans\", system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/josefin-sans' },
  { name: "Cabin", css: "\"Cabin Variable\", Cabin, system-ui, sans-serif", group: 'sans', pkg: '@fontsource-variable/cabin' },
  { name: "Playfair Display", css: "\"Playfair Display Variable\", \"Playfair Display\", Georgia, serif", group: 'display', pkg: '@fontsource-variable/playfair-display' },
  { name: "Fraunces", css: "\"Fraunces Variable\", Fraunces, Georgia, serif", group: 'display', pkg: '@fontsource-variable/fraunces' },
  { name: "DM Serif Display", css: "\"DM Serif Display\", Georgia, serif", group: 'display', pkg: '@fontsource/dm-serif-display' },
  { name: "Abril Fatface", css: "\"Abril Fatface\", Georgia, serif", group: 'display', pkg: '@fontsource/abril-fatface' },
  { name: "Oswald", css: "\"Oswald Variable\", Oswald, system-ui, sans-serif", group: 'display', pkg: '@fontsource-variable/oswald' },
  { name: "Bebas Neue", css: "\"Bebas Neue\", system-ui, sans-serif", group: 'display', pkg: '@fontsource/bebas-neue' },
  { name: "Bricolage Grotesque", css: "\"Bricolage Grotesque Variable\", \"Bricolage Grotesque\", system-ui, sans-serif", group: 'display', pkg: '@fontsource-variable/bricolage-grotesque' },
  { name: "Comfortaa", css: "\"Comfortaa Variable\", Comfortaa, system-ui, sans-serif", group: 'display', pkg: '@fontsource-variable/comfortaa' },
  { name: "Caveat", css: "\"Caveat Variable\", Caveat, cursive", group: 'hand', pkg: '@fontsource-variable/caveat' },
  { name: "Dancing Script", css: "\"Dancing Script Variable\", \"Dancing Script\", cursive", group: 'hand', pkg: '@fontsource-variable/dancing-script' },
  { name: "Pacifico", css: "\"Pacifico\", cursive", group: 'hand', pkg: '@fontsource/pacifico' },
  { name: "Permanent Marker", css: "\"Permanent Marker\", cursive", group: 'hand', pkg: '@fontsource/permanent-marker' },
  { name: "Patrick Hand", css: "\"Patrick Hand\", cursive", group: 'hand', pkg: '@fontsource/patrick-hand' },
  { name: "Comic Neue", css: "\"Comic Neue\", cursive", group: 'hand', pkg: '@fontsource/comic-neue' },
  { name: "JetBrains Mono", css: "\"JetBrains Mono Variable\", \"JetBrains Mono\", ui-monospace, monospace", group: 'mono', pkg: '@fontsource-variable/jetbrains-mono' },
  { name: "Roboto Mono", css: "\"Roboto Mono Variable\", \"Roboto Mono\", ui-monospace, monospace", group: 'mono', pkg: '@fontsource-variable/roboto-mono' },
  { name: "Source Code Pro", css: "\"Source Code Pro Variable\", \"Source Code Pro\", ui-monospace, monospace", group: 'mono', pkg: '@fontsource-variable/source-code-pro' },
  { name: "Fira Code", css: "\"Fira Code Variable\", \"Fira Code\", ui-monospace, monospace", group: 'mono', pkg: '@fontsource-variable/fira-code' },
  { name: "Inconsolata", css: "\"Inconsolata Variable\", Inconsolata, ui-monospace, monospace", group: 'mono', pkg: '@fontsource-variable/inconsolata' },
  { name: "Geist Mono", css: "\"Geist Mono Variable\", \"Geist Mono\", ui-monospace, monospace", group: 'mono', pkg: '@fontsource-variable/geist-mono' },
  { name: "Courier Prime", css: "\"Courier Prime\", ui-monospace, monospace", group: 'mono', pkg: '@fontsource/courier-prime' },
  { name: "Arial", css: "Arial, Helvetica, sans-serif", group: 'computer' },
  { name: "Calibri", css: "Calibri, Carlito, Arial, sans-serif", group: 'computer' },
  { name: "Cambria", css: "Cambria, Georgia, serif", group: 'computer' },
  { name: "Georgia", css: "Georgia, serif", group: 'computer' },
  { name: "Helvetica", css: "Helvetica, Arial, sans-serif", group: 'computer' },
  { name: "Times New Roman", css: "\"Times New Roman\", Times, serif", group: 'computer' },
  { name: "Verdana", css: "Verdana, Geneva, sans-serif", group: 'computer' },
  { name: "Tahoma", css: "Tahoma, Verdana, sans-serif", group: 'computer' },
  { name: "Trebuchet MS", css: "\"Trebuchet MS\", Tahoma, sans-serif", group: 'computer' },
  { name: "Garamond", css: "Garamond, \"EB Garamond\", serif", group: 'computer' },
  { name: "Courier New", css: "\"Courier New\", Courier, monospace", group: 'computer' },
  { name: "Comic Sans MS", css: "\"Comic Sans MS\", \"Comic Neue\", cursive", group: 'computer' },
];
export const BUNDLED_FONTS = FONTS.filter(f => f.group !== 'computer');
export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72, 96];
export const ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

const squash = (s: string) => s.toLowerCase().replace(/\s+(variable|[34])$/, '').replace(/[\s-]/g, '');
/** The stored value for a font, from the name a person or the agent used. Unknown names are kept and fall back to a serif. */
export function fontCss(name: string): string {
  const want = squash(name.trim());
  const hit = FONTS.find(f => squash(f.name) === want);
  return hit ? hit.css : `"${name.trim().replace(/["\\;{}<>]/g, '')}", serif`;
}
/** The name to show for a stored font value. */
export function fontName(css: string | null | undefined): string | null {
  if (!css) return null;
  return FONTS.find(f => f.css === css)?.name ?? css.split(',')[0]!.replace(/"/g, '').replace(/ Variable$/, '').trim();
}
/** A sentence listing font names for a tool description. */
export const FONT_NAMES_NOTE = `Fonts that always work: ${BUNDLED_FONTS.map(f => f.name).join(', ')}. Fonts that show only where installed: ${FONTS.filter(f => f.group === 'computer').map(f => f.name).join(', ')}.`;

/** Swatches offered in the colour pickers: [name, hex]. */
export const TEXT_COLOURS: [string, string][] = [['Black', '#141413'], ['Grey', '#6B6A63'], ['Red', '#B42318'], ['Orange', '#C2410C'], ['Amber', '#A16207'], ['Green', '#2D6A4F'], ['Teal', '#0F766E'], ['Blue', '#1D4ED8'], ['Navy', '#1E3A8A'], ['Purple', '#6D28D9'], ['Pink', '#BE185D'], ['Brown', '#7C4A2D']];
export const SOFT_COLOURS: [string, string][] = [['Yellow', '#FEF08A'], ['Green', '#BBF7D0'], ['Blue', '#BFDBFE'], ['Pink', '#FBCFE8'], ['Orange', '#FED7AA'], ['Purple', '#E9D5FF'], ['Red', '#FECACA'], ['Grey', '#E5E7EB'], ['Teal', '#99F6E4'], ['White', '#FFFFFF']];
const NAMED: Record<string, string> = { ...Object.fromEntries(TEXT_COLOURS.map(([n, h]) => [n.toLowerCase(), h])), white: '#FFFFFF', gray: '#6B6A63', yellow: '#CA8A04' };
const SOFT: Record<string, string> = { ...Object.fromEntries(SOFT_COLOURS.map(([n, h]) => [n.toLowerCase(), h])), gray: '#E5E7EB' };
const OFF = new Set(['', 'none', 'default', 'auto', 'automatic', 'remove', 'off', 'transparent']);
/** A colour as stored: "#RRGGBB", null to remove it, or undefined when the input is not a colour. `soft` picks the pale version of a named colour, for highlights and fills. */
export function colour(input: string, soft = false): string | null | undefined {
  const v = input.trim().toLowerCase();
  if (OFF.has(v)) return null;
  if (/^#[0-9a-f]{6}$/.test(v)) return v.toUpperCase();
  if (/^#[0-9a-f]{3}$/.test(v)) return ('#' + [...v.slice(1)].map(c => c + c).join('')).toUpperCase();
  return (soft ? SOFT[v] : undefined) ?? NAMED[v];
}
