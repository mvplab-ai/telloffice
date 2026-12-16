// The slides editor's own toolbar icons, added to the shared set under names that start with "sl-".
import { addIcons } from '../icons.tsx';

addIcons({
  'sl-layout': '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.500 9.500h17M10 9.500v10"/>',
  'sl-theme': '<path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.300 0 2-.900 2-2 0-.600-.300-1-.600-1.400-.300-.400-.400-.800-.400-1.100 0-.800.700-1.500 1.500-1.500h1.800c2.300 0 4.200-1.900 4.200-4.200 0-3.800-3.800-6.800-8.500-6.800z"/><circle cx="7.800" cy="11" r=".9"/><circle cx="10.500" cy="7.500" r=".9"/><circle cx="14.500" cy="7.500" r=".9"/>',
  'sl-text': '<path d="M5 6.500v-2h14v2M12 4.500v15M9 19.500h6"/>',
  'sl-shape': '<rect x="3.500" y="3.500" width="10" height="10" rx="1.500"/><circle cx="15" cy="15" r="5.500"/>',
  'sl-picture': '<rect x="3.500" y="4.500" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.600"/><path d="m4 17 4.500-4 3.500 3 3-2.500 5 4"/>',
  'sl-table': '<rect x="3.500" y="4.500" width="17" height="15" rx="2"/><path d="M3.500 9.500h17M3.500 14.500h17M9.500 4.500v15M15 4.500v15"/>',
  'sl-front': '<rect x="9" y="9" width="11.500" height="11.500" rx="1.500" fill="currentColor" fill-opacity=".18"/><path d="M14.500 9V5a1.500 1.500 0 0 0-1.500-1.500H5A1.500 1.500 0 0 0 3.500 5v8A1.500 1.500 0 0 0 5 14.500h4"/>',
  'sl-back': '<rect x="3.500" y="3.500" width="11.500" height="11.500" rx="1.500" fill="currentColor" fill-opacity=".18"/><path d="M15 9.500h4a1.500 1.500 0 0 1 1.500 1.500v8a1.500 1.500 0 0 1-1.500 1.500h-8A1.500 1.500 0 0 1 9.500 19v-4"/>',
  'sl-top': '<path d="M4 4.500h16M12 20V9M8 12.500 12 8.500l4 4"/>',
  'sl-middle': '<path d="M4 12h16M12 3v5.500M9.500 6.500 12 9l2.500-2.500M12 21v-5.500M9.500 17.500 12 15l2.500 2.500"/>',
  'sl-bottom': '<path d="M4 19.500h16M12 4v11M8 11.500l4 4 4-4"/>',
  'sl-notes': '<path d="M5 4.500h14a1.500 1.500 0 0 1 1.500 1.500v9a1.500 1.500 0 0 1-1.500 1.500h-6L8.500 20v-3.500H5A1.500 1.500 0 0 1 3.500 15V6A1.500 1.500 0 0 1 5 4.500z"/><path d="M7.500 9h9M7.500 12.500h6"/>',
  'sl-copy': '<rect x="8.500" y="8.500" width="12" height="12" rx="2"/><path d="M15.500 8.500V5.500a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
  'sl-dl': '<path d="M12 4v11M7.500 11 12 15.500 16.500 11M5 19.500h14"/>',
});
