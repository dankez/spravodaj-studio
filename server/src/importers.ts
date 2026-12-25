import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import mammoth from 'mammoth';
import { marked } from 'marked';
import JSZip from 'jszip';
import PostalMime from 'postal-mime';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { SPRAVODAJ_STANDARD, type Article, type MediaAsset } from '@spravodaj/shared';
import type { StorageService } from './storage.js';

const execFileAsync = promisify(execFile);

export interface ImportedArticlePayload {
  article: Article;
  warnings: string[];
  extractedMediaCount: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function detectSvgMeta(svgBuffer: Buffer): {
  widthPx?: number;
  heightPx?: number;
  svgHasViewBox: boolean;
  svgHasExternalLinks: boolean;
} {
  const xml = svgBuffer.toString('utf8');
  const viewBoxMatch = xml.match(/viewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i);
  const widthMatch = xml.match(/<svg[^>]*\bwidth\s*=\s*["']([\d.]+)(?:px)?["']/i);
  const heightMatch = xml.match(/<svg[^>]*\bheight\s*=\s*["']([\d.]+)(?:px)?["']/i);

  let widthPx: number | undefined;
  let heightPx: number | undefined;
  if (viewBoxMatch) {
    widthPx = Math.round(Number(viewBoxMatch[3]));
    heightPx = Math.round(Number(viewBoxMatch[4]));
  }
  if (!widthPx && widthMatch) widthPx = Math.round(Number(widthMatch[1]));
  if (!heightPx && heightMatch) heightPx = Math.round(Number(heightMatch[1]));

  const svgHasExternalLinks =
    /(?:xlink:)?href\s*=\s*["']https?:\/\//i.test(xml) ||
    /url\(\s*["']?https?:\/\//i.test(xml);

  return {
    widthPx,
    heightPx,
    svgHasViewBox: Boolean(viewBoxMatch),
    svgHasExternalLinks,
  };
}

function guessMimeFromExt(filename: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case '.svg':
      return 'image/svg+xml';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.tif':
    case '.tiff':
      return 'image/tiff';
    default:
      return fallback;
  }
}

export function isSvgFile(filename: string, mimeType?: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return ext === '.svg' || mimeType?.toLowerCase().includes('svg') === true;
}

/**
 * Uloží médium (JPG, PNG, SVG).
 * ZÁSADA: SVG sa NIKDY nekomprimuje ani neposiela cez sharp — ukladá sa 1:1 originál.
 */
export async function processAndStoreMedia(
  storage: StorageService,
  issueId: string,
  buffer: Buffer,
  originalFilename: string,
  mimeType?: string,
  articleId?: string,
  figureNumber?: number,
): Promise<MediaAsset> {
  const id = uuidv4().slice(0, 12);
  const ext = path.extname(originalFilename).toLowerCase() || (isSvgFile(originalFilename, mimeType) ? '.svg' : '.bin');
  const resolvedMime = mimeType || guessMimeFromExt(originalFilename);
  const svg = isSvgFile(originalFilename, resolvedMime);
  const storedFilename = `${id}${ext}`;
  const now = new Date().toISOString();

  // Originál vždy ukladáme bez straty
  await storage.saveMediaBuffer(issueId, storedFilename, buffer);

  if (svg) {
    const meta = detectSvgMeta(buffer);
    return {
      id,
      articleId,
      filename: originalFilename,
      storedFilename,
      mimeType: 'image/svg+xml',
      isSvg: true,
      sizeBytes: buffer.length,
      widthPx: meta.widthPx,
      heightPx: meta.heightPx,
      svgHasViewBox: meta.svgHasViewBox,
      svgHasExternalLinks: meta.svgHasExternalLinks,
      placement: 'col2',
      caption: '',
      credit: '',
      figureNumber,
      createdAt: now,
    };
  }

  let widthPx: number | undefined;
  let heightPx: number | undefined;
  let webFilename: string | undefined;

  try {
    const meta = await sharp(buffer).metadata();
    widthPx = meta.width;
    heightPx = meta.height;

    // Web-optimalizovaná kópia (~150 DPI pre max šírku 161 mm ≈ 950 px), originál ostáva nedotknutý!
    if (resolvedMime.startsWith('image/')) {
      const targetMaxPx = Math.round((SPRAVODAJ_STANDARD.rawWidthMm / 25.4) * SPRAVODAJ_STANDARD.webTargetDpi);
      const webBuf = await sharp(buffer)
        .rotate()
        .resize({ width: targetMaxPx, withoutEnlargement: true })
        .toColorspace('srgb')
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer();
      webFilename = `${id}.web.jpg`;
      await storage.saveMediaBuffer(issueId, webFilename, webBuf);
    }
  } catch {
    // Ak obrázok nevie sharp dekódovať (napr. exotický formát), originál je stále uložený
  }

  return {
    id,
    articleId,
    filename: originalFilename,
    storedFilename,
    webFilename,
    mimeType: resolvedMime,
    isSvg: false,
    sizeBytes: buffer.length,
    widthPx,
    heightPx,
    placement: 'col1',
    caption: '',
    credit: '',
    figureNumber,
    createdAt: now,
  };
}

interface MarkdownImportResult {
  title?: string;
  subtitle?: string;
  authors?: string;
  rubric?: string;
  lead?: string;
  html: string;
}

function parseFrontmatter(raw: string): {
  meta: Record<string, string>;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!fmMatch) {
    return { meta: {}, body: normalized };
  }
  const meta: Record<string, string> = {};
  for (const line of fmMatch[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase().trim();
    const val = kv[2].trim().replace(/^["']|["']$/g, '');
    if (val) meta[key] = val;
  }
  return { meta, body: fmMatch[2] };
}

function hasMarkdownTableSyntax(text: string): boolean {
  return /(?:^|\n)\s*\|?.+\|.+\n\s*\|?\s*:?-{3,}:?\s*\|/m.test(text);
}

/**
 * Plnohodnotný GFM Markdown importér (tabuľky, odrážky, linky, bold/italic, citácie, frontmatter).
 */
function importMarkdownToHtml(rawText: string): MarkdownImportResult {
  const { meta, body } = parseFrontmatter(rawText);

  // Odstrániť HTML/Markdown komentáre a samostatné oddeľovacie čiary (---, ***, ___)
  const preprocessed = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^(?:\s*[-*_]{3,}\s*)$/gm, '')
    .trim();

  const rendered = marked.parse(preprocessed, {
    async: false,
    gfm: true,
    breaks: false,
  }) as string;

  // Odstrániť prípadné zvyškové <hr> a nechať čitateľný text linkov
  const html = rendered
    .replace(/<hr\s*\/?>/gi, '')
    .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, '$1')
    .trim();

  return {
    title: meta.title,
    subtitle: meta.subtitle,
    authors: meta.authors || meta.author,
    rubric: meta.rubric,
    lead: meta.lead,
    html,
  };
}

function plainTextToHtml(text: string): { title?: string; bodyHtml: string } {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (blocks.length === 0) return { bodyHtml: '<p></p>' };

  let title: string | undefined;
  const htmlParts: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (i === 0 && block.length < 140 && !block.includes('\n')) {
      title = block.replace(/^#+\s*/, '');
      continue;
    }
    if (block.startsWith('#')) {
      const m = block.match(/^(#{1,3})\s+(.*)/);
      if (m) {
        const level = Math.min(3, Math.max(2, m[1].length));
        htmlParts.push(`<h${level}>${escapeHtml(m[2])}</h${level}>`);
        continue;
      }
    }
    htmlParts.push(`<p>${escapeHtml(block).replace(/\n/g, '<br/>')}</p>`);
  }
  return { title, bodyHtml: htmlParts.join('\n') || '<p></p>' };
}

function sanitizeImportedHtml(html: string): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\s+on[a-z]+="[^"]*"/gi, '')
    .replace(/\s+style="[^"]*"/gi, '')
    .replace(/\s+(?:width|height|border|cellpadding|cellspacing|bgcolor|align|valign|face|color|size|colspan|rowspan)="[^"]*"/gi, '')
    .replace(/\s+class="(?!sss-caption\b)[^"]*"/gi, '')
    .replace(/<\/?font\b[^>]*>/gi, '')
    .replace(/<\/?span\b[^>]*>/gi, '')
    .replace(/<\/?div\b[^>]*>/gi, '')
    .replace(/<\/?section\b[^>]*>/gi, '')
    .replace(/<\/?article\b[^>]*>/gi, '')
    .replace(/<\/?header\b[^>]*>/gi, '')
    .replace(/<\/?footer\b[^>]*>/gi, '')
    .trim();

  // Odstrániť viacnásobné obyčajné medzery iba v textových uzloch
  return cleaned
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith('<') ? part : part.replace(/ {2,}/g, ' ')))
    .join('');
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanHeadingInner(inner: string): string {
  return inner.replace(/<\/?(?:strong|b)[^>]*>/gi, '').trim();
}

function splitTopLevelBlocks(html: string): string[] {
  const blocks: string[] = [];
  const tagRegex = /<(table|figure|h1|h2|h3|h4|p|ul|ol|blockquote)\b[^>]*>/gi;
  let pos = 0;

  while (pos < html.length) {
    tagRegex.lastIndex = pos;
    const match = tagRegex.exec(html);
    if (!match) break;

    const start = match.index;
    const tag = match[1].toLowerCase();
    const openRegex = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
    const closeRegex = new RegExp(`</${tag}\\s*>`, 'gi');
    let depth = 1;
    let cursor = start + match[0].length;

    while (depth > 0 && cursor < html.length) {
      openRegex.lastIndex = cursor;
      closeRegex.lastIndex = cursor;
      const nextOpen = openRegex.exec(html);
      const nextClose = closeRegex.exec(html);

      if (!nextClose) {
        cursor = html.length;
        break;
      }
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth += 1;
        cursor = nextOpen.index + nextOpen[0].length;
      } else {
        depth -= 1;
        cursor = nextClose.index + nextClose[0].length;
      }
    }

    blocks.push(html.slice(start, cursor));
    pos = cursor;
  }

  return blocks;
}

function extractTableRows(tableHtml: string): string[][] {
  const rows: string[][] = [];
  const trMatches = tableHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  for (const tr of trMatches) {
    const cells: string[] = [];
    const cellMatches = tr.match(/<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi) || [];
    for (const c of cellMatches) {
      const inner = c.replace(/^<(?:td|th)\b[^>]*>/i, '').replace(/<\/(?:td|th)\s*>$/i, '');
      cells.push(inner.trim());
    }
    if (cells.length > 0) rows.push(cells);
  }
  return rows;
}

function isLayoutTable(rows: string[][], tableHtml = ''): boolean {
  if (rows.length === 0) return true;
  let hasRichBlock = false;
  let hasLongText = false;
  let hasMultipleParagraphs = false;
  let maxCols = 0;

  for (const row of rows) {
    if (row.length > maxCols) maxCols = row.length;
    for (const cell of row) {
      if (/<(?:h1|h2|h3|img)\b/i.test(cell)) hasRichBlock = true;
      if (stripHtmlTags(cell).length > 260) hasLongText = true;
      const pCount = (cell.match(/<p\b/gi) || []).length;
      if (pCount >= 2) hasMultipleParagraphs = true;
    }
  }

  // Layoutovú tabuľku s nadpismi alebo obrázkami vždy rozbaliť
  if (hasRichBlock) return true;
  // GFM Markdown tabuľky a skutočné dátové tabuľky s <thead> vždy zachovať (aj pri dlhších bunkách)
  if (/<thead\b/i.test(tableHtml)) return false;
  if (hasLongText) return true;
  if (maxCols <= 2 && hasMultipleParagraphs) return true;
  if (/<th\b/i.test(tableHtml)) return false;
  return false;
}

function isHeaderOrFooterParagraph(
  block: string,
  isEdge: boolean,
  duplicateShortTexts?: Set<string>,
): boolean {
  if (!/^<p\b/i.test(block)) return false;
  if (/<img\b/i.test(block)) return false;
  const plain = stripHtmlTags(block);
  if (!plain) return true;

  // Maketová hlavička SPRAVODAJ / SLOVENSKÁ SPELEOLOGICKÁ SPOLOČNOSŤ
  if (/^SPRAVODAJ\s*[\/•|–-]\s*SLOVENSK[ÁA]\s+SPELEOLOGICK[ÁA]\s+SPOLO[ČC]NOS[ŤT]/i.test(plain)) {
    return true;
  }

  // Bežiaca päta Spravodaj SSS X/YYYY (voliteľne s číslom strany)
  if (/^(?:\d{1,3}\s+)?Spravodaj\s+SSS\s+\d{1,2}\s*\/\s*\d{4}(?:\s+\d{1,3})?$/i.test(plain)) {
    return true;
  }

  // Číslovanie strán (Strana X z Y, Str. X, samostatné číslo strany)
  if (/^(?:Strana|Str\.)\s+\d{1,4}(?:\s*(?:z|\/)\s*\d{1,4})?$/i.test(plain)) {
    return true;
  }
  if (/^\d{1,4}$/.test(plain)) {
    return true;
  }

  // Opakujúca sa krátka hlavička / päta (2× a viac v dokumente)
  if (duplicateShortTexts && plain.length <= 120 && duplicateShortTexts.has(plain)) {
    return true;
  }

  // Koncová kontaktná lišta / päta článku (napr. speleofotografia.sss.sk / Instagram @speleof ...)
  if (
    isEdge &&
    plain.length <= 140 &&
    /[\/•|]/.test(plain) &&
    /(?:sss\.sk|www\.|\.sk\b|\.cz\b|\.com\b|@[a-z0-9_.-]+)/i.test(plain)
  ) {
    return true;
  }

  return false;
}

function collectDuplicateShortParagraphs(html: string): Set<string> {
  const counts = new Map<string, number>();
  const pMatches = html.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
  for (const p of pMatches) {
    const plain = stripHtmlTags(p);
    if (plain.length >= 6 && plain.length <= 120) {
      counts.set(plain, (counts.get(plain) || 0) + 1);
    }
  }
  const dups = new Set<string>();
  for (const [txt, cnt] of counts.entries()) {
    if (cnt >= 2) dups.add(txt);
  }
  return dups;
}

function extractImageIdsFromHtml(html: string): string[] {
  const ids: string[] = [];
  const regex = /\/media\/([^/"'\s]+)\/raw/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    ids.push(m[1]);
  }
  return ids;
}

function normalizeFormattedDocxHtml(
  rawHtml: string,
  images: MediaAsset[],
): { title?: string; lead?: string; bodyHtml: string } {
  const imageById = new Map(images.map((m) => [m.id, m]));
  const sideBySideIds = new Set<string>();
  const duplicateShortTexts = collectDuplicateShortParagraphs(rawHtml);

  type StreamItem =
    | { kind: 'html'; html: string }
    | { kind: 'dataTable'; cols: number; rows: string[][]; hasHeader: boolean };

  const stream: StreamItem[] = [];

  const pushBlocks = (html: string): void => {
    const blocks = splitTopLevelBlocks(html);
    for (let idx = 0; idx < blocks.length; idx++) {
      const block = blocks[idx];
      const isEdge = idx === 0 || idx === blocks.length - 1;
      if (isHeaderOrFooterParagraph(block, isEdge, duplicateShortTexts)) continue;
      if (/^<table\b/i.test(block)) {
        const rows = extractTableRows(block);
        if (isLayoutTable(rows, block)) {
          // Zistiť dvojicu fotiek vedľa seba v layoutovej tabuľke → col1 (65,5 mm)
          for (const row of rows) {
            if (row.length === 2 && row.every((c) => /<img\b/i.test(c))) {
              for (const c of row) {
                for (const id of extractImageIdsFromHtml(c)) sideBySideIds.add(id);
              }
            }
          }
          for (const row of rows) {
            for (const cell of row) {
              pushBlocks(cell);
            }
          }
        } else {
          const cols = Math.max(...rows.map((r) => r.length));
          const hasHeader = /<(?:thead|th)\b/i.test(block);
          stream.push({ kind: 'dataTable', cols, rows, hasHeader });
        }
      } else {
        stream.push({ kind: 'html', html: block });
      }
    }
  };

  pushBlocks(rawHtml);

  // Zlúčiť po sebe idúce 1-riadkové dátové tabuľky s rovnakým počtom stĺpcov
  const mergedBlocks: string[] = [];
  for (let i = 0; i < stream.length; i++) {
    const item = stream[i];
    if (item.kind === 'html') {
      mergedBlocks.push(item.html);
      continue;
    }
    const allRows = [...item.rows];
    const cols = item.cols;
    let hasHeader = item.hasHeader;
    while (
      i + 1 < stream.length &&
      stream[i + 1].kind === 'dataTable' &&
      (stream[i + 1] as { kind: 'dataTable'; cols: number; rows: string[][]; hasHeader: boolean }).cols === cols &&
      !(stream[i + 1] as { kind: 'dataTable'; cols: number; rows: string[][]; hasHeader: boolean }).hasHeader
    ) {
      i += 1;
      allRows.push(...(stream[i] as { kind: 'dataTable'; cols: number; rows: string[][]; hasHeader: boolean }).rows);
    }

    const firstRowIsHeader =
      hasHeader ||
      (allRows.length >= 2 && allRows[0].every((c) => /<(?:strong|b)\b/i.test(c)));

    const renderCell = (cell: string, tag: 'th' | 'td'): string => {
      const clean = cell.replace(/^<p\b[^>]*>([\s\S]*)<\/p>$/i, '$1').trim();
      const inner = tag === 'th' ? cleanHeadingInner(clean) : clean;
      return `<${tag}>${inner}</${tag}>`;
    };

    const headHtml = firstRowIsHeader
      ? `<thead><tr>${allRows[0].map((c) => renderCell(c, 'th')).join('')}</tr></thead>`
      : '';
    const bodyRows = firstRowIsHeader ? allRows.slice(1) : allRows;
    const bodyRowsHtml = bodyRows
      .map((r) => `<tr>${r.map((c) => renderCell(c, 'td')).join('')}</tr>`)
      .join('');
    mergedBlocks.push(`<table>${headHtml}<tbody>${bodyRowsHtml}</tbody></table>`);
  }

  // Extrahovať title, lead, popisky obrázkov a odstrániť <img> duplicity z bodyHtml
  let title: string | undefined;
  let lead: string | undefined;
  let seenFirstContent = false;
  const finalBlocks: string[] = [];

  for (let i = 0; i < mergedBlocks.length; i++) {
    const block = mergedBlocks[i];

    // Prvé H1 → article.title; ďalšie H1 → H2
    if (/^<h1\b/i.test(block)) {
      const inner = block.replace(/^<h1\b[^>]*>/i, '').replace(/<\/h1\s*>$/i, '');
      const cleanTitle = stripHtmlTags(inner);
      if (!title) {
        title = cleanTitle;
        continue;
      }
      seenFirstContent = true;
      finalBlocks.push(`<h2>${escapeHtml(cleanTitle)}</h2>`);
      continue;
    }

    if (/^<h[234]\b/i.test(block)) {
      seenFirstContent = true;
      const tag = block.match(/^<(h[234])\b/i)![1].toLowerCase();
      const inner = block.replace(/^<h[234]\b[^>]*>/i, '').replace(/<\/h[234]\s*>$/i, '');
      finalBlocks.push(`<${tag}>${cleanHeadingInner(inner)}</${tag}>`);
      continue;
    }

    // Zachovať existujúci marker inline obrázka <figure data-asset-id="...">
    if (/^<figure\b[^>]*data-asset-id=/i.test(block)) {
      const m = block.match(/data-asset-id="([^"]+)"/i);
      if (m && imageById.has(m[1])) {
        seenFirstContent = true;
        finalBlocks.push(block);
      }
      continue;
    }

    const imgIds = extractImageIdsFromHtml(block);
    if (imgIds.length > 0) {
      const textWithoutImgs = stripHtmlTags(block.replace(/<img\b[^>]*>/gi, ''));
      // Samostatný obrázok v odseku → vložiť <figure data-asset-id="..."> na pôvodnú pozíciu
      if (!textWithoutImgs) {
        if (i + 1 < mergedBlocks.length) {
          const nextBlock = mergedBlocks[i + 1];
          const isCaptionClass = /^<p[^>]*class="[^"]*sss-caption[^"]*"/i.test(nextBlock);
          const nextPlain = stripHtmlTags(nextBlock);
          const isShortCaption =
            /^<p\b/i.test(nextBlock) &&
            !extractImageIdsFromHtml(nextBlock).length &&
            nextPlain.length > 0 &&
            nextPlain.length <= 220;

          if (isCaptionClass || isShortCaption) {
            const asset = imageById.get(imgIds[imgIds.length - 1]);
            if (asset && !asset.caption) {
              const creditMatch = nextPlain.match(/\b((?:Foto|Mapa|Autor)\s*:\s*[^.;]+(?:\.|$))/i);
              if (creditMatch) {
                asset.credit = creditMatch[1].replace(/\.$/, '').trim();
                asset.caption = nextPlain.replace(creditMatch[0], '').trim();
              } else {
                asset.caption = nextPlain;
              }
            }
            i += 1; // preskočiť popiskový odsek, už je v asset.caption
          }
        }
        for (const id of imgIds) {
          const asset = imageById.get(id);
          if (asset) {
            finalBlocks.push(
              `<figure data-asset-id="${asset.id}" data-placement="${asset.placement}"></figure>`,
            );
          }
        }
      } else {
        finalBlocks.push(`<p>${block.replace(/<img\b[^>]*>/gi, '').replace(/^<p\b[^>]*>|<\/p\s*>$/gi, '').trim()}</p>`);
      }
      seenFirstContent = true;
      continue;
    }

    // Prvý textový odsek po titulnom H1 → perex (lead)
    if (!lead && !seenFirstContent && /^<p\b/i.test(block)) {
      const plain = stripHtmlTags(block);
      if (plain.length >= 60 && plain.length <= 450) {
        lead = plain;
        continue;
      }
    }

    // Prípadné osamelé sss-caption odseky ponechať ako bežný kurzívový odsek
    if (/^<p[^>]*class="[^"]*sss-caption[^"]*"/i.test(block)) {
      const plain = stripHtmlTags(block);
      if (plain) finalBlocks.push(`<p><em>${escapeHtml(plain)}</em></p>`);
      continue;
    }

    if (stripHtmlTags(block)) {
      seenFirstContent = true;
      finalBlocks.push(block);
    }
  }

  // Inteligentné nastavenie placement pre extrahované obrázky
  for (const asset of images) {
    if (sideBySideIds.has(asset.id)) {
      asset.placement = 'col1';
    } else if (!asset.isSvg && asset.widthPx && asset.widthPx <= 500) {
      asset.placement = 'col1';
    } else if (
      !asset.isSvg &&
      asset.widthPx &&
      asset.heightPx &&
      asset.widthPx >= 1800 &&
      asset.widthPx / asset.heightPx >= 1.5
    ) {
      asset.placement = 'col2';
    }
  }

  // Odstrániť prípadnú koncovú pätovú lištu po zlúčení a rozbalení
  while (
    finalBlocks.length > 0 &&
    isHeaderOrFooterParagraph(finalBlocks[finalBlocks.length - 1], true, duplicateShortTexts)
  ) {
    finalBlocks.pop();
  }

  // Synchronizovať finálne smart placement hodnoty do inline <figure> markerov
  const bodyHtml = finalBlocks
    .join('\n')
    .replace(/<figure data-asset-id="([^"]+)" data-placement="[^"]*"><\/figure>/gi, (full, id: string) => {
      const asset = imageById.get(id);
      if (!asset) return full;
      return `<figure data-asset-id="${asset.id}" data-placement="${asset.placement}"></figure>`;
    });

  return {
    title,
    lead,
    bodyHtml: bodyHtml || '<p></p>',
  };
}

/**
 * 1. krok spracovania: zbaví HTML cudzieho formátovania, layoutových tabuliek s čiarami,
 * opakujúcich sa hlavičiek a piet.
 */
export function cleanArticleHtml(
  rawHtml: string,
  images: MediaAsset[] = [],
): { title?: string; lead?: string; bodyHtml: string } {
  return normalizeFormattedDocxHtml(sanitizeImportedHtml(rawHtml), images);
}

function extractTitleFromHtml(html: string): { title?: string; bodyHtml: string } {
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) {
    const title = h1Match[1].replace(/<[^>]+>/g, '').trim();
    const rest = html.replace(h1Match[0], '').trim();
    return { title, bodyHtml: rest || '<p></p>' };
  }
  return { bodyHtml: html };
}

async function importOdtBuffer(
  storage: StorageService,
  issueId: string,
  articleId: string,
  buffer: Buffer,
  warnings: string[],
): Promise<{ title?: string; bodyHtml: string; images: MediaAsset[] }> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Neplatný ODT súbor (chýba content.xml).');
  }
  const xml = await contentFile.async('string');

  const images: MediaAsset[] = [];
  const pictureEntries = Object.keys(zip.files).filter(
    (name) => name.startsWith('Pictures/') && !zip.files[name].dir,
  );
  for (let i = 0; i < pictureEntries.length; i++) {
    const entryName = pictureEntries[i];
    const picBuf = await zip.file(entryName)!.async('nodebuffer');
    const filename = path.basename(entryName);
    const mime = guessMimeFromExt(filename);
    if (mime.startsWith('image/')) {
      const asset = await processAndStoreMedia(
        storage,
        issueId,
        picBuf,
        filename,
        mime,
        articleId,
        images.length + 1,
      );
      images.push(asset);
    }
  }

  // Jednoduché a spoľahlivé parsovanie ODT nadpisov (<text:h>) a odsekov (<text:p>)
  const bodyMatch = xml.match(/<office:text[^>]*>([\s\S]*?)<\/office:text>/i);
  const bodyXml = bodyMatch ? bodyMatch[1] : xml;
  const elements = bodyXml.match(/<text:(h|p)\b[^>]*>[\s\S]*?<\/text:\1>/gi) || [];

  let title: string | undefined;
  const htmlParts: string[] = [];
  for (const el of elements) {
    const isHeading = /^<text:h\b/i.test(el);
    const text = el
      .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/>/gi, (_, c) => ' '.repeat(Number(c || 1)))
      .replace(/<text:line-break\s*\/>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim();

    if (!text) continue;
    if (isHeading && !title) {
      title = text;
      continue;
    }
    if (isHeading) {
      htmlParts.push(`<h2>${escapeHtml(text)}</h2>`);
    } else {
      htmlParts.push(`<p>${escapeHtml(text).replace(/\n/g, '<br/>')}</p>`);
    }
  }

  if (images.length > 0) {
    warnings.push(`Z ODT bolo extrahovaných ${images.length} obrázkov v pôvodnej kvalite.`);
  }
  return { title, bodyHtml: htmlParts.join('\n') || '<p></p>', images };
}

async function tryConvertDocWithLibreOffice(buffer: Buffer, originalName: string): Promise<Buffer | null> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-doc-'));
  const inPath = path.join(tmpDir, path.basename(originalName));
  try {
    await fs.writeFile(inPath, buffer);
    await execFileAsync('soffice', ['--headless', '--convert-to', 'docx', '--outdir', tmpDir, inPath], {
      timeout: 20000,
    });
    const outName = `${path.basename(originalName, path.extname(originalName))}.docx`;
    return await fs.readFile(path.join(tmpDir, outName));
  } catch {
    return null;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function importDocumentBuffer(
  storage: StorageService,
  issueId: string,
  buffer: Buffer,
  originalFilename: string,
  order: number,
): Promise<ImportedArticlePayload> {
  const ext = path.extname(originalFilename).toLowerCase();
  const baseTitle = path.basename(originalFilename, ext).replace(/[_-]+/g, ' ').trim();
  const articleId = `art-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const warnings: string[] = [];
  const images: MediaAsset[] = [];

  let rubric = 'Z DOMOVA';
  let title = baseTitle || 'Nový importovaný článok';
  let subtitle = '';
  let authors = '';
  let lead = '';
  let bodyHtml = '<p></p>';
  let notes = '';

  if (ext === '.doc') {
    const converted = await tryConvertDocWithLibreOffice(buffer, originalFilename);
    if (!converted) {
      throw new Error(
        'Starší binárny formát .doc nie je na tomto hostingu priamo podporovaný. Prosím uložte súbor v Worde / LibreOffice ako .docx alebo .odt a nahrajte znova.',
      );
    }
    buffer = converted;
    warnings.push('Súbor .doc bol automaticky skonvertovaný cez LibreOffice do .docx.');
  }

  if (ext === '.docx' || ext === '.doc') {
    let figCounter = 0;
    const result = await mammoth.convertToHtml(
      { buffer },
      {
        styleMap: [
          "p[style-name='Caption'] => p.sss-caption:fresh",
          "p[style-name='caption'] => p.sss-caption:fresh",
        ],
        convertImage: mammoth.images.imgElement(async (img) => {
          figCounter += 1;
          const imgBuf = await img.readAsBuffer();
          const mime = img.contentType || 'image/png';
          const imgExt =
            mime.includes('svg') ? '.svg' : mime.includes('jpeg') ? '.jpg' : mime.includes('png') ? '.png' : '.bin';
          const fname = `docx-img-${figCounter}${imgExt}`;
          const asset = await processAndStoreMedia(
            storage,
            issueId,
            imgBuf,
            fname,
            mime,
            articleId,
            figCounter,
          );
          images.push(asset);
          return {
            src: `/api/v1/issues/${issueId}/media/${asset.id}/raw`,
            alt: fname,
          };
        }),
      },
    );
    const normalized = cleanArticleHtml(result.value, images);
    if (normalized.title) title = normalized.title;
    if (normalized.lead) lead = normalized.lead;
    bodyHtml = normalized.bodyHtml;
    for (const msg of result.messages) {
      if (msg.type === 'warning') warnings.push(msg.message);
    }
    if (images.length > 0) {
      warnings.push(`Z DOCX bolo extrahovaných ${images.length} vložených obrázkov.`);
    }
  } else if (ext === '.odt') {
    const res = await importOdtBuffer(storage, issueId, articleId, buffer, warnings);
    const cleaned = cleanArticleHtml(res.bodyHtml, res.images);
    if (res.title) title = res.title;
    else if (cleaned.title) title = cleaned.title;
    if (cleaned.lead) lead = cleaned.lead;
    bodyHtml = cleaned.bodyHtml;
    images.push(...res.images);
  } else if (ext === '.eml') {
    const parsed = await PostalMime.parse(buffer);
    if (parsed.subject) title = parsed.subject.trim();
    if (parsed.from?.name || parsed.from?.address) {
      authors = parsed.from.name || parsed.from.address || '';
      notes = `Importované z e-mailu od: ${parsed.from.name || ''} <${parsed.from.address || ''}>`.trim();
    }
    if (parsed.html) {
      const cleaned = cleanArticleHtml(parsed.html, []);
      if (cleaned.lead) lead = cleaned.lead;
      bodyHtml = cleaned.bodyHtml;
    } else if (parsed.text) {
      bodyHtml = plainTextToHtml(parsed.text).bodyHtml;
    }
    let figCounter = 0;
    for (const att of parsed.attachments || []) {
      const attName = att.filename || `priloha-${figCounter + 1}`;
      const mime = att.mimeType || guessMimeFromExt(attName);
      if (mime.startsWith('image/') || isSvgFile(attName, mime)) {
        figCounter += 1;
        const attBuf =
          typeof att.content === 'string'
            ? Buffer.from(att.content, 'base64')
            : att.content instanceof Uint8Array
              ? Buffer.from(att.content)
              : Buffer.from(new Uint8Array(att.content));
        const asset = await processAndStoreMedia(
          storage,
          issueId,
          attBuf,
          attName,
          mime,
          articleId,
          figCounter,
        );
        images.push(asset);
      }
    }
    if (images.length > 0) {
      warnings.push(`Z e-mailu bolo extrahovaných ${images.length} obrazových príloh.`);
    }
  } else if (ext === '.html' || ext === '.htm') {
    const rawHtml = buffer.toString('utf8');
    const cleaned = cleanArticleHtml(rawHtml, []);
    if (cleaned.title) title = cleaned.title;
    if (cleaned.lead) lead = cleaned.lead;
    bodyHtml = cleaned.bodyHtml;
  } else if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    const rawText = buffer.toString('utf8');
    if (ext === '.md' || ext === '.markdown' || hasMarkdownTableSyntax(rawText)) {
      const md = importMarkdownToHtml(rawText);
      const cleaned = cleanArticleHtml(md.html, []);
      if (md.rubric) rubric = md.rubric;
      if (md.title) title = md.title;
      else if (cleaned.title) title = cleaned.title;
      if (md.subtitle) subtitle = md.subtitle;
      if (md.authors) authors = md.authors;
      if (md.lead) lead = md.lead;
      else if (cleaned.lead) lead = cleaned.lead;
      bodyHtml = cleaned.bodyHtml;
    } else {
      const parsed = plainTextToHtml(rawText);
      if (parsed.title) title = parsed.title;
      bodyHtml = parsed.bodyHtml;
    }
  } else {
    throw new Error(
      `Nepodporovaný formát „${ext}“. Podporované: .docx, .odt, .eml, .txt, .md, .markdown, .html (a obrázky .jpg, .png, .svg).`,
    );
  }

  const article: Article = {
    id: articleId,
    rubric,
    title,
    subtitle,
    authors,
    lead,
    bodyHtml,
    language: 'sk',
    images,
    status: 'draft',
    order,
    notes,
    sourceFilename: originalFilename,
    createdAt: now,
    updatedAt: now,
  };

  return { article, warnings, extractedMediaCount: images.length };
}
