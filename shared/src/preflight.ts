import { PLACEMENT_WIDTH_MM, SPRAVODAJ_STANDARD } from './standard.js';
import { countTypographyIssues } from './typography.js';
import type { Article, DpiReport, Issue, MediaAsset, PreflightIssue } from './types.js';

/** Vypočíta efektívne DPI obrázka pre zadané umiestnenie na strane Spravodaja */
export function calculateAssetDpi(asset: MediaAsset): DpiReport {
  const widthMm = PLACEMENT_WIDTH_MM[asset.placement] ?? SPRAVODAJ_STANDARD.columnWidthMm;
  if (asset.isSvg) {
    return {
      placementWidthMm: widthMm,
      dpiX: null,
      dpiY: null,
      effectiveDpi: null,
      status: 'vector',
    };
  }
  if (!asset.widthPx || !asset.heightPx || asset.widthPx <= 0) {
    return {
      placementWidthMm: widthMm,
      dpiX: null,
      dpiY: null,
      effectiveDpi: null,
      status: 'unknown',
    };
  }
  const widthInches = widthMm / 25.4;
  const effectiveDpi = Math.round(asset.widthPx / widthInches);
  const status =
    effectiveDpi >= SPRAVODAJ_STANDARD.minPrintDpi
      ? 'ok'
      : effectiveDpi >= SPRAVODAJ_STANDARD.warnPrintDpi
        ? 'warning'
        : 'error';
  return {
    placementWidthMm: widthMm,
    dpiX: effectiveDpi,
    dpiY: effectiveDpi,
    effectiveDpi,
    status,
  };
}

/** Skontroluje celý článok vrátane médií, SVG pravidiel a odkazov na obrázky */
export function runArticlePreflight(article: Article): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  const prefix = `${article.id}`;

  if (!article.rubric?.trim()) {
    issues.push({
      id: `${prefix}-no-rubric`,
      severity: 'warning',
      code: 'MISSING_RUBRIC',
      message: 'Článok nemá pridelenú rubriku (napr. Z DOMOVA, VÝSKUM A PRIESKUM).',
      suggestion: 'Vyberte rubriku v hlavičke článku.',
      articleId: article.id,
      articleTitle: article.title,
      autoFixable: false,
    });
  }

  if (!article.authors?.trim()) {
    issues.push({
      id: `${prefix}-no-authors`,
      severity: 'warning',
      code: 'MISSING_AUTHOR',
      message: 'Článok nemá uvedeného autora.',
      suggestion: 'Doplňte meno autora alebo použite AI analýzu importu.',
      articleId: article.id,
      articleTitle: article.title,
      autoFixable: false,
    });
  }

  const typo = countTypographyIssues(article.bodyHtml || '');
  if (typo.straightQuotes > 0 || typo.doubleSpaces > 0 || typo.badRanges > 0) {
    issues.push({
      id: `${prefix}-typography`,
      severity: 'info',
      code: 'TYPOGRAPHY_ISSUES',
      message: `Typografia: ${typo.straightQuotes} rovných úvodzoviek, ${typo.doubleSpaces} zdvojených medzier, ${typo.badRanges} rozsahov so spojovníkom.`,
      suggestion: 'Kliknite na „Opraviť SK/CZ/HU typografiu“ pre automatickú úpravu.',
      articleId: article.id,
      articleTitle: article.title,
      autoFixable: true,
      fixType: 'typography',
    });
  }

  const plainBody = (article.bodyHtml || '').replace(/<[^>]+>/g, ' ');
  const figRefs = Array.from(plainBody.matchAll(/\bobr\.\s*(\d+)/gi)).map((m) => Number(m[1]));
  if (figRefs.length > 0 && article.images.length === 0) {
    issues.push({
      id: `${prefix}-missing-figs`,
      severity: 'error',
      code: 'FIG_REF_MISSING',
      message: `Text odkazuje na obr. (${[...new Set(figRefs)].join(', ')}), ale článok nemá priradené žiadne obrázky.`,
      articleId: article.id,
      articleTitle: article.title,
      autoFixable: false,
    });
  } else if (figRefs.length > 0) {
    const maxRef = Math.max(...figRefs);
    if (maxRef > article.images.length) {
      issues.push({
        id: `${prefix}-fig-count-mismatch`,
        severity: 'warning',
        code: 'FIG_COUNT_MISMATCH',
        message: `Text odkazuje na obr. ${maxRef}, no článok má iba ${article.images.length} nahraných obrázkov.`,
        articleId: article.id,
        articleTitle: article.title,
        autoFixable: false,
      });
    }
  }

  for (const asset of article.images) {
    if (asset.isSvg) {
      if (asset.svgHasViewBox === false) {
        issues.push({
          id: `${prefix}-${asset.id}-svg-viewbox`,
          severity: 'warning',
          code: 'SVG_MISSING_VIEWBOX',
          message: `SVG „${asset.filename}“ nemá atribút viewBox — v tlači sa môže zle škálovať.`,
          suggestion: 'Skontrolujte pôvodný SVG súbor (SVG sa nikdy nekomprimuje ani nerasterizuje).',
          articleId: article.id,
          articleTitle: article.title,
          assetId: asset.id,
          autoFixable: false,
        });
      }
      if (asset.svgHasExternalLinks) {
        issues.push({
          id: `${prefix}-${asset.id}-svg-ext`,
          severity: 'error',
          code: 'SVG_EXTERNAL_LINK',
          message: `SVG „${asset.filename}“ obsahuje externý odkaz (http/https). Tlačiareň ho nemusí načítať.`,
          suggestion: 'Vložte externé obrázky priamo do SVG ako data URI alebo priložte osobitne.',
          articleId: article.id,
          articleTitle: article.title,
          assetId: asset.id,
          autoFixable: false,
        });
      }
    } else {
      const dpi = calculateAssetDpi(asset);
      if (dpi.status === 'error') {
        issues.push({
          id: `${prefix}-${asset.id}-low-dpi`,
          severity: 'error',
          code: 'IMAGE_LOW_DPI',
          message: `Obrázok „${asset.filename}“ má iba ${dpi.effectiveDpi} DPI pri šírke ${dpi.placementWidthMm} mm (minimum pre tlač je ${SPRAVODAJ_STANDARD.minPrintDpi} DPI).`,
          suggestion: 'Zmenšite umiestnenie na 1 stĺpec (65,5 mm) alebo nahrajte vyššie rozlíšenie.',
          articleId: article.id,
          articleTitle: article.title,
          assetId: asset.id,
          autoFixable: asset.placement !== 'col1',
          fixType: 'image-placement',
        });
      } else if (dpi.status === 'warning') {
        issues.push({
          id: `${prefix}-${asset.id}-warn-dpi`,
          severity: 'warning',
          code: 'IMAGE_MARGINAL_DPI',
          message: `Obrázok „${asset.filename}“ má ${dpi.effectiveDpi} DPI pri šírke ${dpi.placementWidthMm} mm (odporúčané ≥ 300 DPI).`,
          suggestion: 'Zvážte zmenšenie šírky alebo nahranie originálu.',
          articleId: article.id,
          articleTitle: article.title,
          assetId: asset.id,
          autoFixable: false,
        });
      }
    }

    if (!asset.caption?.trim()) {
      issues.push({
        id: `${prefix}-${asset.id}-no-caption`,
        severity: 'warning',
        code: 'IMAGE_MISSING_CAPTION',
        message: `Obrázok „${asset.filename}“ nemá popis (caption).`,
        articleId: article.id,
        articleTitle: article.title,
        assetId: asset.id,
        autoFixable: false,
      });
    }
    if (!asset.credit?.trim()) {
      issues.push({
        id: `${prefix}-${asset.id}-no-credit`,
        severity: 'info',
        code: 'IMAGE_MISSING_CREDIT',
        message: `Obrázok „${asset.filename}“ nemá autora (napr. Foto: / Mapa:).`,
        articleId: article.id,
        articleTitle: article.title,
        assetId: asset.id,
        autoFixable: false,
      });
    }
  }

  return issues;
}

/** Spustí preflight kontrolu nad celým číslom */
export function runIssuePreflight(issue: Issue): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  if (issue.articles.length === 0) {
    issues.push({
      id: `${issue.id}-empty`,
      severity: 'info',
      code: 'EMPTY_ISSUE',
      message: 'Číslo zatiaľ neobsahuje žiadne články. Importujte .docx, .odt, .eml alebo .txt.',
      autoFixable: false,
    });
  }
  if (!issue.cover.frontImageId) {
    issues.push({
      id: `${issue.id}-no-cover-front`,
      severity: 'warning',
      code: 'COVER_NO_FRONT_IMAGE',
      message: 'Obálka nemá zvolenú fotografiu pre 1. stranu.',
      autoFixable: false,
    });
  }
  if (!issue.cover.issn?.trim()) {
    issues.push({
      id: `${issue.id}-no-issn`,
      severity: 'warning',
      code: 'MISSING_ISSN',
      message: 'Chýba ISSN na zadnej strane obálky (štandard: 1335-5023).',
      autoFixable: false,
    });
  }
  for (const article of issue.articles) {
    issues.push(...runArticlePreflight(article));
  }
  return issues;
}
