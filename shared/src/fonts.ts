import type { FontPreset, FontPresetId } from './types.js';

const DIACRITICS_SAMPLE = 'ľščťžýáíéúäôňďĺŕ ěříů űő ÁÉÍÓÚÄÖÜŐŰ';

export const FONT_PRESETS: FontPreset[] = [
  {
    id: 'source-serif-4',
    name: 'Source Serif 4 (Default)',
    description:
      'Najbližšia moderná open-source náhrada za komerčný ITC Legacy Serif + IBM Plex Mono pre obálku.',
    isDefault: true,
    license: 'SIL OFL 1.1',
    bodyFont: "'Source Serif 4', Georgia, serif",
    bodyTypstName: 'Source Serif 4',
    sansFont: "'Source Sans 3', sans-serif",
    sansTypstName: 'Source Sans 3',
    monoFont: "'IBM Plex Mono', monospace",
    monoTypstName: 'IBM Plex Mono',
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;700&family=Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400;1,8..60,700&display=swap',
    diacriticsSample: DIACRITICS_SAMPLE,
  },
  {
    id: 'literata',
    name: 'Literata',
    description:
      'Moderný časopisový serif navrhnutý pre dlhé čítanie s výbornou slovenskou, českou a maďarskou diakritikou.',
    isDefault: false,
    license: 'SIL OFL 1.1',
    bodyFont: "'Literata', Georgia, serif",
    bodyTypstName: 'Literata',
    sansFont: "'Inter', sans-serif",
    sansTypstName: 'Inter',
    monoFont: "'JetBrains Mono', monospace",
    monoTypstName: 'JetBrains Mono',
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@600;700&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;0,7..72,700;1,7..72,400;1,7..72,700&display=swap',
    diacriticsSample: DIACRITICS_SAMPLE,
  },
  {
    id: 'newsreader',
    name: 'Newsreader',
    description:
      'Klasický periodický/novinový serif vhodný pre dvojstĺpcovú časopisovú sadzbu.',
    isDefault: false,
    license: 'SIL OFL 1.1',
    bodyFont: "'Newsreader', Georgia, serif",
    bodyTypstName: 'Newsreader',
    sansFont: "'Inter', sans-serif",
    sansTypstName: 'Inter',
    monoFont: "'IBM Plex Mono', monospace",
    monoTypstName: 'IBM Plex Mono',
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;700&family=Inter:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;0,6..72,700;1,6..72,400;1,6..72,700&display=swap',
    diacriticsSample: DIACRITICS_SAMPLE,
  },
  {
    id: 'eb-garamond',
    name: 'EB Garamond',
    description:
      'Tradičný knižný humanistický serif s jemným kontrastom ťahov a plnou SK/CZ/HU podporou.',
    isDefault: false,
    license: 'SIL OFL 1.1',
    bodyFont: "'EB Garamond', Georgia, serif",
    bodyTypstName: 'EB Garamond',
    sansFont: "'Source Sans 3', sans-serif",
    sansTypstName: 'Source Sans 3',
    monoFont: "'IBM Plex Mono', monospace",
    monoTypstName: 'IBM Plex Mono',
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,700&family=IBM+Plex+Mono:wght@500;700&family=Source+Sans+3:wght@400;600;700&display=swap',
    diacriticsSample: DIACRITICS_SAMPLE,
  },
  {
    id: 'pt-serif',
    name: 'PT Serif',
    description:
      'Odolný, výrazne čitateľný serif do užších stĺpcov a pre tlač na nenatieranom papieri.',
    isDefault: false,
    license: 'SIL OFL 1.1',
    bodyFont: "'PT Serif', Georgia, serif",
    bodyTypstName: 'PT Serif',
    sansFont: "'Inter', sans-serif",
    sansTypstName: 'Inter',
    monoFont: "'IBM Plex Mono', monospace",
    monoTypstName: 'IBM Plex Mono',
    googleFontsUrl:
      'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;700&family=Inter:wght@400;500;600;700&family=PT+Serif:ital,wght@0,400;0,700;1,400;1,700&display=swap',
    diacriticsSample: DIACRITICS_SAMPLE,
  },
];

export const DEFAULT_FONT_PRESET_ID: FontPresetId = 'source-serif-4';

export function getFontPreset(id?: string): FontPreset {
  return FONT_PRESETS.find((p) => p.id === id) ?? FONT_PRESETS[0];
}
