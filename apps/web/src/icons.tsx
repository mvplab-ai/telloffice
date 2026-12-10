const P: Record<string, string> = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
  sheet: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
  design: '<path d="M6 2v20M18 2v20M2 6h20M2 18h20"/>',
  data: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  board: '<rect x="3" y="3" width="9" height="9" rx="1.5"/><circle cx="16.5" cy="16.5" r="4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  cursor: '<path d="M5 3l14 7-6 2-2 6z"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16v.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic: '<path d="M10 5h8M6 19h8M14 5l-4 14"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
  ul: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  ol: '<path d="M10 6h10M10 12h10M10 18h10M4 4.5 5.500 4v5M4 15.500h2.500L4 19h2.500"/>',
  quote: '<path d="M5 6v12M10 8h10M10 12h10M10 16h6"/>',
  rule: '<path d="M4 12h16"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  comment: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.6c-.3.3-.8 0-.8-.4V16A2.5 2.5 0 0 1 4 13.5z"/>',
  upload: '<path d="M12 16V4m0 0-4 4m4-4 4 4M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
  underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  strike: '<path d="M4 12h16M16.500 8A4.200 3.300 0 0 0 12 5c-2.600 0-4.300 1.300-4.300 3.200M7.500 16A4.200 3.300 0 0 0 12 19c2.600 0 4.300-1.300 4.300-3.200"/>',
  alignl: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  alignc: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  alignr: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  alignj: '<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>',
  color: '<path d="M6.500 15 12 3l5.500 12M8.600 10.500h6.800"/>',
  marker: '<path d="m14.500 3.500 4 4-8 8h-4v-4z"/>',
  clear: '<path d="M5 6h12M11 6v12M8 18h6"/><path d="m16.500 14 4.500 4.500m0-4.500-4.500 4.500"/>',
  spacing: '<path d="M11 6h10M11 12h10M11 18h10M5 5v14M3 7l2-2 2 2M3 17l2 2 2-2"/>',
  print: '<path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v6H7z"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  play: '<path d="M7 4.500v15l12-7.500z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
};
/** Lets a format add its own icons: name to SVG path markup on a 24 by 24 grid, drawn as 1.6px strokes. */
export function addIcons(more: Record<string, string>) { Object.assign(P, more); }
export function I({ n, s = 16, style }: { n: string; s?: number; style?: React.CSSProperties }) {
  return <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: s, height: s, ...style }} dangerouslySetInnerHTML={{ __html: P[n] ?? '' }} />;
}
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M20.5 11.5H37L49.5 24V39.5a5.5 5.5 0 0 1-5.5 5.5H31L20.5 54V45a5.5 5.5 0 0 1-5.5-5.5V17a5.5 5.5 0 0 1 5.5-5.5Z" fill="currentColor" />
      <path d="M37 11.5V19a5 5 0 0 0 5 5h7.5Z" fill="var(--pri)" opacity=".2" />
      <rect x="22" y="27.5" width="20.5" height="4.6" rx="2.3" fill="var(--pri)" />
      <rect x="22" y="35.4" width="12.5" height="4.6" rx="2.3" fill="#E07B50" />
    </svg>
  );
}
export const AgentBadge = ({ size = 18 }: { size?: number }) => <span className="aga" style={{ width: size, height: size }}><I n="cursor" s={Math.round(size * 0.55)} /></span>;
