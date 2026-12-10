// The sheet editor's own toolbar icons, added to the shared set under names that start with "sh-".
import { addIcons } from '../icons.tsx';

addIcons({
  'sh-fill': '<path d="m11 3.5-6.6 6.6a2 2 0 0 0 0 2.8l4.7 4.7a2 2 0 0 0 2.8 0l6.6-6.6z"/><path d="M5 12.5h12.5M20 15.5s-1.7 2.1-1.7 3.3a1.7 1.7 0 0 0 3.4 0c0-1.2-1.7-3.3-1.7-3.3z"/>',
  'sh-border': '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v16M4 12h16"/>',
  'sh-wrap': '<path d="M4 6h16M4 12h12.5a3 3 0 0 1 0 6H13"/><path d="m15 15.5-2.5 2.5 2.5 2.5M4 18h5"/>',
  'sh-az': '<path d="M7 5v14M4 16l3 3 3-3M14 7h3M14 12h5M14 17h7"/>',
  'sh-za': '<path d="M7 5v14M4 16l3 3 3-3M14 7h7M14 12h5M14 17h3"/>',
  'sh-fit': '<path d="M4 5v14M20 5v14M8 12h8M10.5 9.5 8 12l2.5 2.5M13.5 9.5 16 12l-2.5 2.5"/>',
  'sh-dl': '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  'sh-top': '<path d="M5 5h14M12 20V9M8.5 12.5 12 9l3.5 3.5"/>',
  'sh-mid': '<path d="M5 12h14M12 3v5M9.5 5.5 12 8l2.5-2.5M12 21v-5M9.5 18.5 12 16l2.5 2.5"/>',
  'sh-bot': '<path d="M5 19h14M12 4v11M8.5 11.5 12 15l3.5-3.5"/>',
  'sh-merge': '<rect x="3.5" y="6" width="17" height="12" rx="1.5"/><path d="M8.5 12H5.800M8.500 12 7 10.500M8.500 12 7 13.500M15.500 12h2.700M15.500 12l1.500-1.500M15.500 12l1.500 1.500M12 6v2.500M12 15.500V18"/>',
  'sh-freeze': '<rect x="3.5" y="4.500" width="17" height="15" rx="1.5"/><path d="M3.500 10h17M9.500 4.500v15"/><path d="M5.500 7.250h2M11.500 7.250h7" opacity=".55"/>',
  'sh-filter': '<path d="M4 5.500h16l-6.200 7.300v5.200l-3.600 1.800v-7z"/>',
  'sh-rules': '<rect x="3.5" y="4.500" width="17" height="15" rx="1.5"/><path d="M3.500 9.500h17M3.500 14.500h17M12 4.500v15"/><path d="M13.200 10.700h6.100v2.600h-6.100z" fill="currentColor" stroke="none" opacity=".45"/>',
  'sh-down': '<path d="M12 5v14M6 13l6 6 6-6"/>',
});
