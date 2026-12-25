import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPRAVODAJ_STANDARD,
  calculateSpineWidthMm,
  calculateVolumeRoman,
  fixHtmlTypography,
  calculateAssetDpi,
  runArticlePreflight,
  getFontPreset,
} from './index.js';

test('standard dimensions match Spravodaj SSS 2023-2026', () => {
  assert.equal(SPRAVODAJ_STANDARD.trimWidthMm, 155);
  assert.equal(SPRAVODAJ_STANDARD.trimHeightMm, 227);
  assert.equal(SPRAVODAJ_STANDARD.marginInsideMm, 12);
  assert.equal(SPRAVODAJ_STANDARD.marginOutsideMm, 8);
  assert.equal(SPRAVODAJ_STANDARD.columnWidthMm * 2 + SPRAVODAJ_STANDARD.columnGutterMm, 135);
  assert.equal(calculateVolumeRoman(2025), 'LVI');
  assert.equal(calculateVolumeRoman(2026), 'LVII');
  assert.ok(calculateSpineWidthMm(108, 90) > 5);
  assert.ok(calculateSpineWidthMm(48, 90) < calculateSpineWidthMm(108, 90));
});

test('default font preset is Source Serif 4 with SK/CZ/HU diacritics', () => {
  const preset = getFontPreset();
  assert.equal(preset.id, 'source-serif-4');
  assert.ok(preset.diacriticsSample.includes('ľ'));
  assert.ok(preset.diacriticsSample.includes('ř'));
  assert.ok(preset.diacriticsSample.includes('ű'));
  assert.ok(preset.diacriticsSample.includes('ő'));
});

test('SK typography fixes quotes, dashes, nbsp and leaves HTML tags untouched', () => {
  const input =
    '<p>V "Demänovskej jaskyni" sme v 2023-2026 zamerali 10-15 m a hĺbku 120 m n. m. pozri obr. 1.</p><p>   </p>';
  const out = fixHtmlTypography(input, 'sk');
  assert.ok(out.includes('„Demänovskej jaskyni“'));
  assert.ok(out.includes('2023–2026'));
  assert.ok(out.includes('10–15\u00A0m'));
  assert.ok(out.includes('v\u00A02023–2026'));
  assert.ok(out.includes('obr.\u00A01'));
  assert.ok(!out.includes('<p>   </p>'));
});

test('SVG stays vector without DPI penalty and flags missing viewBox', () => {
  const dpi = calculateAssetDpi({
    id: 'a1',
    filename: 'mapa.svg',
    storedFilename: 'a1.svg',
    mimeType: 'image/svg+xml',
    isSvg: true,
    sizeBytes: 1200,
    svgHasViewBox: false,
    placement: 'col2',
    caption: 'Mapa jaskyne',
    credit: 'Mapa: J. Novák',
    createdAt: new Date().toISOString(),
  });
  assert.equal(dpi.status, 'vector');
  assert.equal(dpi.effectiveDpi, null);

  const issues = runArticlePreflight({
    id: 'art1',
    rubric: 'VÝSKUM A PRIESKUM',
    title: 'Test',
    subtitle: '',
    authors: 'Autor',
    lead: '',
    bodyHtml: '<p>Pozri obr. 1.</p>',
    language: 'sk',
    images: [
      {
        id: 'a1',
        filename: 'mapa.svg',
        storedFilename: 'a1.svg',
        mimeType: 'image/svg+xml',
        isSvg: true,
        sizeBytes: 1200,
        svgHasViewBox: false,
        placement: 'col2',
        caption: 'Mapa',
        credit: 'Mapa: X',
        createdAt: new Date().toISOString(),
      },
    ],
    status: 'draft',
    order: 0,
    notes: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  assert.ok(issues.some((i) => i.code === 'SVG_MISSING_VIEWBOX'));
});

test('JPG DPI check enforces 300 DPI print threshold', () => {
  const low = calculateAssetDpi({
    id: 'j1',
    filename: 'foto.jpg',
    storedFilename: 'j1.jpg',
    mimeType: 'image/jpeg',
    isSvg: false,
    sizeBytes: 50000,
    widthPx: 600,
    heightPx: 400,
    placement: 'col2',
    caption: '',
    credit: '',
    createdAt: new Date().toISOString(),
  });
  assert.equal(low.status, 'error');
  assert.ok((low.effectiveDpi ?? 0) < 200);

  const ok = calculateAssetDpi({
    id: 'j2',
    filename: 'foto_hr.jpg',
    storedFilename: 'j2.jpg',
    mimeType: 'image/jpeg',
    isSvg: false,
    sizeBytes: 500000,
    widthPx: 1800,
    heightPx: 1200,
    placement: 'col2',
    caption: '',
    credit: '',
    createdAt: new Date().toISOString(),
  });
  assert.equal(ok.status, 'ok');
  assert.ok((ok.effectiveDpi ?? 0) >= 300);
});
