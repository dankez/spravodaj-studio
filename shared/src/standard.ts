import type { ImagePlacement } from './types.js';

/** Presný štandard Spravodaj SSS overený z PDF 2023–2026 */
export const SPRAVODAJ_STANDARD = {
  trimWidthMm: 155,
  trimHeightMm: 227,
  bleedMm: 3,
  rawWidthMm: 155 + 6, // 161 mm s bleed
  rawHeightMm: 227 + 6, // 233 mm s bleed
  marginInsideMm: 12,
  marginOutsideMm: 8,
  marginTopMm: 10.8,
  marginBottomMm: 12,
  headerOffsetMm: 9.4,
  footerBaselineMm: 220.8,
  columns: 2,
  columnWidthMm: 65.5,
  columnGutterMm: 4.0,
  textAreaWidthMm: 135, // 2 * 65.5 + 4 = 135 mm
  minPrintDpi: 300,
  warnPrintDpi: 200,
  webTargetDpi: 150,
  issn: '1335-5023',
  brandTitle: 'SPRAVODAJ',
  brandSubtitle: 'slovenskej speleologickej spoločnosti',
  defaultPaperGsm: 90,
  volumeBaseYear: 1969, // 2025 = LVI (56), 2026 = LVII (57)
} as const;

export const SPRAVODAJ_RUBRICS = [
  'Z DOMOVA',
  'VÝSKUM A PRIESKUM',
  'HISTÓRIA',
  'ZAHRANIČIE',
  'ZO ŽIVOTA SSS',
  'SPOLOČENSKÁ RUBRIKA',
  'ZO SVETA',
  'RECENZIE',
  'SPRÁVY ZO SKUPÍN',
  'OZNAMY',
] as const;

export const PLACEMENT_WIDTH_MM: Record<ImagePlacement, number> = {
  col1: SPRAVODAJ_STANDARD.columnWidthMm, // 65.5 mm
  col2: SPRAVODAJ_STANDARD.textAreaWidthMm, // 135 mm
  'full-bleed': SPRAVODAJ_STANDARD.rawWidthMm, // 161 mm
};

/** Prevod celého čísla na rímske číslice (napr. 57 → LVII) */
export function toRoman(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return 'I';
  const pairs: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.floor(num);
  let result = '';
  for (const [value, symbol] of pairs) {
    while (n >= value) {
      result += symbol;
      n -= value;
    }
  }
  return result;
}

/** Výpočet rímskeho ročníka podľa roka (overené: 2025 = LVI, 2026 = LVII) */
export function calculateVolumeRoman(year: number): string {
  return toRoman(Math.max(1, year - SPRAVODAJ_STANDARD.volumeBaseYear));
}

/** Výpočet šírky chrbta v mm pre väzbu V2 podľa počtu strán a gramáže papiera */
export function calculateSpineWidthMm(
  pageCount: number,
  paperGsm: number = SPRAVODAJ_STANDARD.defaultPaperGsm,
): number {
  const safePages = Math.max(4, Math.ceil(pageCount / 4) * 4);
  const safeGsm = Math.max(60, Math.min(200, paperGsm || 90));
  const sheetThicknessMm = (safeGsm / 90) * 0.105;
  const raw = (safePages / 2) * sheetThicknessMm + 0.5;
  return Math.round(raw * 10) / 10;
}

/** Odhad počtu strán celého čísla na základe dĺžky textov a umiestnenia obrázkov */
export function estimateIssuePages(
  articles: Array<{ bodyHtml: string; images: Array<{ placement: ImagePlacement }> }>,
): number {
  let rawPages = 2; // obsah + tiráž / úvodník
  for (const article of articles) {
    const plain = article.bodyHtml
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const textPages = plain.length / 2600; // cca 2600 znakov na 2-stĺpcovú stranu 155x227mm
    let imagePages = 0;
    for (const img of article.images) {
      if (img.placement === 'col1') imagePages += 0.22;
      else if (img.placement === 'col2') imagePages += 0.45;
      else imagePages += 1.0;
    }
    rawPages += Math.max(0.5, 0.25 + textPages + imagePages);
  }
  // Zaokrúhliť nahor na násobok 4 (tlačový hárok)
  return Math.max(8, Math.ceil(rawPages / 4) * 4);
}
