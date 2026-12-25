import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertMillimetersToTwip,
} from 'docx';
import { SPRAVODAJ_STANDARD, type Article, type Issue, type MediaAsset } from '@spravodaj/shared';
import type { StorageService } from '../storage.js';

export function articleFileSlug(article: Article): string {
  const slug = article.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return slug || article.id;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCharCode(parseInt(n, 16)));
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  );
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface InlineSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

function parseInlineSpans(html: string): InlineSpan[] {
  const normalized = html.replace(/<br\s*\/?>/gi, '\n');
  const tokenRe = /<(\/?)(strong|b|em|i)\b[^>]*>/gi;
  const spans: InlineSpan[] = [];
  let bold = 0;
  let italic = 0;
  let lastIdx = 0;

  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(normalized)) !== null) {
    if (m.index > lastIdx) {
      const raw = normalized.slice(lastIdx, m.index).replace(/<[^>]+>/g, '');
      const text = decodeHtmlEntities(raw);
      if (text) spans.push({ text, bold: bold > 0, italic: italic > 0 });
    }
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    if (tag === 'strong' || tag === 'b') bold = Math.max(0, bold + (closing ? -1 : 1));
    if (tag === 'em' || tag === 'i') italic = Math.max(0, italic + (closing ? -1 : 1));
    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < normalized.length) {
    const raw = normalized.slice(lastIdx).replace(/<[^>]+>/g, '');
    const text = decodeHtmlEntities(raw);
    if (text) spans.push({ text, bold: bold > 0, italic: italic > 0 });
  }

  return spans;
}

type HtmlBlock =
  | { kind: 'h2'; html: string }
  | { kind: 'h3'; html: string }
  | { kind: 'p'; html: string }
  | { kind: 'blockquote'; html: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'table'; rows: Array<{ isHeader: boolean; cells: string[] }> }
  | { kind: 'figure'; assetId: string; placement?: string };

function parseTableRows(tableHtml: string): Array<{ isHeader: boolean; cells: string[] }> {
  const rows: Array<{ isHeader: boolean; cells: string[] }> = [];
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;
  const theadMatch = tableHtml.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
  const theadEnd = theadMatch && theadMatch.index !== undefined
    ? theadMatch.index + theadMatch[0].length
    : -1;

  while ((rowMatch = trRe.exec(tableHtml)) !== null) {
    const rowContent = rowMatch[1];
    const isInThead = theadEnd > 0 && rowMatch.index < theadEnd;
    const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    const cells: string[] = [];
    let hasTh = false;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = cellRe.exec(rowContent)) !== null) {
      if (cMatch[1].toLowerCase() === 'th') hasTh = true;
      cells.push(cMatch[2].trim());
    }
    if (cells.length > 0) {
      rows.push({ isHeader: isInThead || hasTh, cells });
    }
  }
  return rows;
}

function parseBodyBlocks(bodyHtml: string): HtmlBlock[] {
  const blocks: HtmlBlock[] = [];
  const blockRe =
    /<(h2|h3|p|blockquote|ul|ol|table|figure)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = blockRe.exec(bodyHtml)) !== null) {
    const between = bodyHtml.slice(lastIdx, m.index).trim();
    if (between) {
      const plain = stripTags(between).trim();
      if (plain) blocks.push({ kind: 'p', html: between });
    }

    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const inner = m[3] || '';

    if (tag === 'h2') {
      if (stripTags(inner).trim()) blocks.push({ kind: 'h2', html: inner });
    } else if (tag === 'h3') {
      if (stripTags(inner).trim()) blocks.push({ kind: 'h3', html: inner });
    } else if (tag === 'p') {
      if (stripTags(inner).trim()) blocks.push({ kind: 'p', html: inner });
    } else if (tag === 'blockquote') {
      if (stripTags(inner).trim()) blocks.push({ kind: 'blockquote', html: inner });
    } else if (tag === 'ul' || tag === 'ol') {
      const items: string[] = [];
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let li: RegExpExecArray | null;
      while ((li = liRe.exec(inner)) !== null) {
        if (stripTags(li[1]).trim()) items.push(li[1].trim());
      }
      if (items.length > 0) blocks.push({ kind: 'list', ordered: tag === 'ol', items });
    } else if (tag === 'table') {
      const rows = parseTableRows(inner);
      if (rows.length > 0) blocks.push({ kind: 'table', rows });
    } else if (tag === 'figure') {
      const idMatch = attrs.match(/data-asset-id="([^"]+)"/i);
      const plMatch = attrs.match(/data-placement="([^"]+)"/i);
      if (idMatch) {
        blocks.push({ kind: 'figure', assetId: idMatch[1], placement: plMatch?.[1] });
      }
    }

    lastIdx = blockRe.lastIndex;
  }

  if (lastIdx < bodyHtml.length) {
    const tail = stripTags(bodyHtml.slice(lastIdx)).trim();
    if (tail) blocks.push({ kind: 'p', html: bodyHtml.slice(lastIdx) });
  }

  return blocks;
}

function inlineHtmlToMarkdown(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
      .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
      .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function formatPlacementLabel(placement?: string): string {
  if (placement === 'full-bleed') return 'celá strana';
  if (placement === 'col2') return 'celá šírka (2 stĺpce)';
  return '1 stĺpec';
}

function formatFigureCaption(asset: MediaAsset, index: number): string {
  const num = asset.figureNumber || index;
  const parts: string[] = [];
  if (asset.caption?.trim()) parts.push(asset.caption.trim());
  if (asset.credit?.trim()) parts.push(`(${asset.credit.trim()})`);
  return parts.length > 0 ? `Obr. ${num}: ${parts.join(' ')}` : `Obr. ${num}: ${asset.filename}`;
}

/**
 * Vygeneruje čistý GFM Markdown článku s YAML frontmatter, tabuľkami a odkazmi na prílohy (Links/).
 */
export function articleToMarkdown(article: Article): string {
  const assetMap = new Map(article.images.map((m) => [m.id, m]));
  const placedIds = new Set<string>();
  const blocks = parseBodyBlocks(article.bodyHtml);
  const out: string[] = [];

  for (const block of blocks) {
    if (block.kind === 'h2') {
      out.push(`## ${inlineHtmlToMarkdown(block.html)}`);
    } else if (block.kind === 'h3') {
      out.push(`### ${inlineHtmlToMarkdown(block.html)}`);
    } else if (block.kind === 'p') {
      out.push(inlineHtmlToMarkdown(block.html));
    } else if (block.kind === 'blockquote') {
      const lines = inlineHtmlToMarkdown(block.html)
        .split('\n')
        .map((l) => `> ${l}`);
      out.push(lines.join('\n'));
    } else if (block.kind === 'list') {
      const lines = block.items.map((item, idx) =>
        block.ordered ? `${idx + 1}. ${inlineHtmlToMarkdown(item)}` : `- ${inlineHtmlToMarkdown(item)}`,
      );
      out.push(lines.join('\n'));
    } else if (block.kind === 'table') {
      const colCount = Math.max(...block.rows.map((r) => r.cells.length));
      const pad = (cells: string[]) =>
        Array.from({ length: colCount }, (_v, i) =>
          inlineHtmlToMarkdown(cells[i] || '').replace(/\|/g, '\\|').replace(/\n+/g, ' '),
        );
      const headerRow = pad(block.rows[0].cells);
      const sepRow = Array.from({ length: colCount }, () => '---');
      const dataRows = block.rows.slice(1).map((r) => `| ${pad(r.cells).join(' | ')} |`);
      out.push([`| ${headerRow.join(' | ')} |`, `| ${sepRow.join(' | ')} |`, ...dataRows].join('\n'));
    } else if (block.kind === 'figure') {
      const asset = assetMap.get(block.assetId);
      if (asset) {
        placedIds.add(asset.id);
        const idx = article.images.findIndex((m) => m.id === asset.id) + 1;
        const caption = formatFigureCaption(asset, idx);
        out.push(`![${asset.caption || asset.filename}](Links/${asset.storedFilename})\n*${caption}*`);
      }
    }
  }

  const remaining = article.images.filter((m) => !placedIds.has(m.id));
  if (remaining.length > 0) {
    out.push('## Prílohy a obrázky');
    for (const asset of remaining) {
      const idx = article.images.findIndex((m) => m.id === asset.id) + 1;
      const caption = formatFigureCaption(asset, idx);
      out.push(`![${asset.caption || asset.filename}](Links/${asset.storedFilename})\n*${caption}*`);
    }
  }

  const escYaml = (v: string) => (v || '').replace(/"/g, '\\"');
  const frontmatter = [
    '---',
    `rubric: "${escYaml(article.rubric)}"`,
    `title: "${escYaml(article.title)}"`,
    ...(article.subtitle ? [`subtitle: "${escYaml(article.subtitle)}"`] : []),
    `authors: "${escYaml(article.authors)}"`,
    `status: "${article.status}"`,
    `language: "${article.language}"`,
    '---',
  ].join('\n');

  const header: string[] = [`# ${article.title}`];
  if (article.subtitle) header.push(`*${article.subtitle}*`);
  if (article.authors) header.push(`**Autori:** ${article.authors}`);
  if (article.lead) header.push(`**${article.lead}**`);

  return `${frontmatter}\n\n${header.join('\n\n')}\n\n${out.join('\n\n')}\n`;
}

/**
 * Textový zoznam všetkých príloh a popiskov (popisky.txt) pre grafika/sadzača.
 */
export function generateFiguresText(article: Article): string {
  const lines: string[] = [
    `Zoznam príloh a popiskov — ${article.title}`,
    `Rubrika: ${article.rubric}`,
    `Autori: ${article.authors || '—'}`,
    '='.repeat(64),
    '',
  ];

  if (article.images.length === 0) {
    lines.push('Článok neobsahuje žiadne obrazové prílohy.');
    return lines.join('\n') + '\n';
  }

  article.images.forEach((asset, i) => {
    const num = asset.figureNumber || i + 1;
    const dim =
      asset.isSvg
        ? 'vektor SVG (bez kompresie)'
        : asset.widthPx && asset.heightPx
          ? `${asset.widthPx} × ${asset.heightPx} px`
          : 'neznáme rozlíšenie';
    lines.push(
      `Obr. ${num} | Links/${asset.storedFilename} | ${formatPlacementLabel(asset.placement)} | ${dim}`,
    );
    lines.push(`  Pôvodný názov: ${asset.filename}`);
    lines.push(`  Popis: ${asset.caption?.trim() || '— CHÝBA —'}`);
    lines.push(`  Autor / Kredit: ${asset.credit?.trim() || '— CHÝBA —'}`);
    lines.push('');
  });

  return lines.join('\n');
}

function icmlStyledRun(text: string, charStyle: 'Normal' | 'Bold' | 'Italic' | 'BoldItalic'): string {
  const styleRef = `CharacterStyle/${charStyle}`;
  const parts = text.split('\n');
  const inner = parts
    .map((line, i) => `${i > 0 ? '<Br />' : ''}<Content>${escapeXml(line)}</Content>`)
    .join('');
  return `\t\t<CharacterStyleRange AppliedCharacterStyle="${styleRef}">${inner}</CharacterStyleRange>`;
}

function icmlParagraph(styleName: string, spans: InlineSpan[], withBreak = true): string {
  const runs = spans
    .map((s) => {
      const charStyle =
        s.bold && s.italic ? 'BoldItalic' : s.bold ? 'Bold' : s.italic ? 'Italic' : 'Normal';
      return icmlStyledRun(s.text, charStyle);
    })
    .join('\n');
  const br = withBreak ? '\n\t\t<CharacterStyleRange AppliedCharacterStyle="CharacterStyle/Normal"><Br /></CharacterStyleRange>' : '';
  return `\t<ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/${escapeXml(styleName)}">\n${runs}${br}\n\t</ParagraphStyleRange>`;
}

/**
 * Vygeneruje natívny Adobe InDesign / InCopy súbor (.icml) so sémantickými štýlmi.
 * Priamy import cez File → Place v Adobe InDesign.
 */
export function generateArticleIcmlString(article: Article): string {
  const assetMap = new Map(article.images.map((m) => [m.id, m]));
  const placedIds = new Set<string>();
  const storyBlocks: string[] = [];

  if (article.rubric) {
    storyBlocks.push(icmlParagraph('Rubrika', [{ text: article.rubric.toUpperCase() }]));
  }
  storyBlocks.push(icmlParagraph('Nadpis', [{ text: article.title }]));
  if (article.subtitle) {
    storyBlocks.push(icmlParagraph('Podnadpis', [{ text: article.subtitle }]));
  }
  if (article.authors) {
    storyBlocks.push(icmlParagraph('Autori', [{ text: article.authors }]));
  }
  if (article.lead) {
    storyBlocks.push(icmlParagraph('Perex', [{ text: article.lead }]));
  }

  for (const block of parseBodyBlocks(article.bodyHtml)) {
    if (block.kind === 'h2') {
      storyBlocks.push(icmlParagraph('Medzinadpis H2', parseInlineSpans(block.html)));
    } else if (block.kind === 'h3') {
      storyBlocks.push(icmlParagraph('Medzinadpis H3', parseInlineSpans(block.html)));
    } else if (block.kind === 'p') {
      const spans = parseInlineSpans(block.html);
      if (spans.length > 0) storyBlocks.push(icmlParagraph('Text', spans));
    } else if (block.kind === 'blockquote') {
      const spans = parseInlineSpans(block.html);
      if (spans.length > 0) storyBlocks.push(icmlParagraph('Citát', spans));
    } else if (block.kind === 'list') {
      block.items.forEach((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : '• ';
        storyBlocks.push(icmlParagraph('Odrážka', [{ text: prefix }, ...parseInlineSpans(item)]));
      });
    } else if (block.kind === 'table') {
      block.rows.forEach((row) => {
        const line = row.cells.map((c) => stripTags(c).replace(/\s+/g, ' ').trim()).join('\t');
        storyBlocks.push(
          icmlParagraph('Text', [{ text: line, bold: row.isHeader }]),
        );
      });
    } else if (block.kind === 'figure') {
      const asset = assetMap.get(block.assetId);
      if (asset) {
        placedIds.add(asset.id);
        const idx = article.images.findIndex((m) => m.id === asset.id) + 1;
        storyBlocks.push(
          icmlParagraph('Popis obrázka', [
            { text: `[SÚBOR: Links/${asset.storedFilename} — ${formatPlacementLabel(block.placement || asset.placement)}] `, bold: true },
            { text: formatFigureCaption(asset, idx), italic: true },
          ]),
        );
      }
    }
  }

  for (const asset of article.images) {
    if (placedIds.has(asset.id)) continue;
    const idx = article.images.findIndex((m) => m.id === asset.id) + 1;
    storyBlocks.push(
      icmlParagraph('Popis obrázka', [
        { text: `[SÚBOR: Links/${asset.storedFilename} — ${formatPlacementLabel(asset.placement)}] `, bold: true },
        { text: formatFigureCaption(asset, idx), italic: true },
      ]),
    );
  }

  const paraStyles = [
    'Rubrika',
    'Nadpis',
    'Podnadpis',
    'Autori',
    'Perex',
    'Medzinadpis H2',
    'Medzinadpis H3',
    'Text',
    'Odrážka',
    'Citát',
    'Popis obrázka',
  ]
    .map(
      (name) =>
        `\t\t<ParagraphStyle Self="ParagraphStyle/${escapeXml(name)}" Name="${escapeXml(name)}" />`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<?aid style="50" type="snippet" readerVersion="6.0" featureSet="513" product="8.0(370)" ?>
<Document DOMVersion="8.0" Self="d">
\t<RootCharacterStyleGroup Self="rcsg">
\t\t<CharacterStyle Self="CharacterStyle/Normal" Name="Normal" />
\t\t<CharacterStyle Self="CharacterStyle/Bold" Name="Bold" FontStyle="Bold" />
\t\t<CharacterStyle Self="CharacterStyle/Italic" Name="Italic" FontStyle="Italic" />
\t\t<CharacterStyle Self="CharacterStyle/BoldItalic" Name="BoldItalic" FontStyle="Bold Italic" />
\t</RootCharacterStyleGroup>
\t<RootParagraphStyleGroup Self="rpsg">
${paraStyles}
\t</RootParagraphStyleGroup>
\t<Story Self="s1" AppliedTOCStyle="n" TrackChanges="false" StoryTitle="${escapeXml(article.title)}">
${storyBlocks.join('\n')}
\t</Story>
</Document>
`;
}

function spansToDocxRuns(
  spans: InlineSpan[],
  defaults: { size?: number; bold?: boolean; italics?: boolean; color?: string; font?: string } = {},
): TextRun[] {
  const runs: TextRun[] = [];
  for (const span of spans) {
    const lines = span.text.split('\n');
    lines.forEach((line, idx) => {
      if (idx > 0) runs.push(new TextRun({ break: 1 }));
      if (!line && lines.length > 1) return;
      runs.push(
        new TextRun({
          text: line,
          size: defaults.size ?? 20, // 10 pt
          bold: Boolean(defaults.bold || span.bold),
          italics: Boolean(defaults.italics || span.italic),
          color: defaults.color,
          font: defaults.font ?? 'Georgia',
        }),
      );
    });
  }
  return runs;
}

function computeDocxImageSize(asset: MediaAsset, placement?: string): { width: number; height: number } {
  const maxWidthPx = placement === 'col1' ? 250 : 495; // ~66 mm vs ~131 mm pri 96 DPI
  if (asset.widthPx && asset.heightPx && asset.widthPx > 0 && asset.heightPx > 0) {
    const scale = Math.min(1, maxWidthPx / asset.widthPx);
    const width = Math.max(80, Math.round(asset.widthPx * scale));
    const height = Math.max(40, Math.round(asset.heightPx * scale));
    // obmedz maximálnu výšku na cca 620 px aby sa neprekročila strana 227 mm
    if (height > 620) {
      const hScale = 620 / height;
      return { width: Math.round(width * hScale), height: 620 };
    }
    return { width, height };
  }
  return { width: maxWidthPx, height: Math.round(maxWidthPx * 0.66) };
}

async function buildDocxFigureBlocks(
  storage: StorageService,
  issueId: string,
  asset: MediaAsset,
  figIndex: number,
  placement?: string,
): Promise<Paragraph[]> {
  const paras: Paragraph[] = [];
  const effectivePlacement = placement || asset.placement;

  if (asset.isSvg) {
    // SVG sa NIKDY nerasterizuje ani nekomprimuje — vložíme prehľadný odkaz na súbor v Links/
    paras.push(
      new Paragraph({
        spacing: { before: 140, after: 40 },
        shading: { type: ShadingType.SOLID, fill: 'F5F5F4', color: 'F5F5F4' },
        border: {
          top: { style: BorderStyle.SINGLE, size: 4, color: 'A8A29E' },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: 'A8A29E' },
          left: { style: BorderStyle.SINGLE, size: 12, color: '7C2D12' },
          right: { style: BorderStyle.SINGLE, size: 4, color: 'A8A29E' },
        },
        indent: { left: 120, right: 120 },
        children: [
          new TextRun({
            text: `[VEKTOROVÝ SVG SÚBOR: Links/${asset.storedFilename} — priložený bez kompresie v ZIP balíku]`,
            bold: true,
            size: 17,
            color: '44403C',
            font: 'Arial',
          }),
        ],
      }),
    );
  } else {
    const buf = await storage.readMediaBuffer(issueId, asset.storedFilename);
    const mime = asset.mimeType.toLowerCase();
    if (buf && (mime.includes('jpeg') || mime.includes('jpg') || mime.includes('png'))) {
      const dims = computeDocxImageSize(asset, effectivePlacement);
      paras.push(
        new Paragraph({
          spacing: { before: 140, after: 40 },
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              type: mime.includes('png') ? 'png' : 'jpg',
              data: buf,
              transformation: dims,
            }),
          ],
        }),
      );
    } else {
      paras.push(
        new Paragraph({
          spacing: { before: 140, after: 40 },
          children: [
            new TextRun({
              text: `[OBRÁZOK: Links/${asset.storedFilename}]`,
              bold: true,
              size: 18,
              color: '57534E',
            }),
          ],
        }),
      );
    }
  }

  paras.push(
    new Paragraph({
      spacing: { before: 20, after: 140 },
      children: [
        new TextRun({
          text: formatFigureCaption(asset, figIndex),
          italics: true,
          size: 16,
          color: '44403C',
          font: 'Arial',
        }),
      ],
    }),
  );

  return paras;
}

/**
 * Vygeneruje štruktúrovaný .docx dokument (155 × 227 mm) so sémantickými štýlmi a vloženými JPG/PNG fotkami.
 * Otvoriteľný v Microsoft Word, LibreOffice, Adobe InDesign, Affinity Publisher aj Scribus.
 */
export async function generateArticleDocxBuffer(
  storage: StorageService,
  issue: Issue,
  article: Article,
): Promise<Buffer> {
  const assetMap = new Map(article.images.map((m) => [m.id, m]));
  const placedIds = new Set<string>();
  const children: Array<Paragraph | Table> = [];

  if (article.rubric) {
    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: article.rubric.toUpperCase(),
            bold: true,
            size: 17,
            color: '7C2D12',
            font: 'Arial',
          }),
        ],
      }),
    );
  }

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: article.title,
          bold: true,
          size: 36, // 18 pt
          color: '1C1917',
          font: 'Georgia',
        }),
      ],
    }),
  );

  if (article.subtitle) {
    children.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: article.subtitle,
            italics: true,
            size: 22,
            color: '44403C',
            font: 'Georgia',
          }),
        ],
      }),
    );
  }

  if (article.authors) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: article.authors,
            bold: true,
            size: 19,
            color: '292524',
            font: 'Arial',
          }),
        ],
      }),
    );
  }

  if (article.lead) {
    children.push(
      new Paragraph({
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: article.lead,
            bold: true,
            size: 21,
            color: '292524',
            font: 'Georgia',
          }),
        ],
      }),
    );
  }

  for (const block of parseBodyBlocks(article.bodyHtml)) {
    if (block.kind === 'h2') {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 180, after: 70 },
          children: spansToDocxRuns(parseInlineSpans(block.html), {
            size: 24,
            bold: true,
            color: '1C1917',
            font: 'Arial',
          }),
        }),
      );
    } else if (block.kind === 'h3') {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 140, after: 60 },
          children: spansToDocxRuns(parseInlineSpans(block.html), {
            size: 21,
            bold: true,
            color: '292524',
            font: 'Arial',
          }),
        }),
      );
    } else if (block.kind === 'p') {
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          alignment: AlignmentType.JUSTIFIED,
          children: spansToDocxRuns(parseInlineSpans(block.html)),
        }),
      );
    } else if (block.kind === 'blockquote') {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 100 },
          indent: { left: 360 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 12, color: 'A8A29E' },
          },
          children: spansToDocxRuns(parseInlineSpans(block.html), {
            italics: true,
            color: '44403C',
          }),
        }),
      );
    } else if (block.kind === 'list') {
      block.items.forEach((item, idx) => {
        children.push(
          new Paragraph({
            spacing: { after: 50 },
            indent: { left: 320, hanging: 160 },
            children: [
              new TextRun({
                text: block.ordered ? `${idx + 1}. ` : '• ',
                bold: block.ordered,
                size: 20,
                font: 'Georgia',
              }),
              ...spansToDocxRuns(parseInlineSpans(item)),
            ],
          }),
        );
      });
    } else if (block.kind === 'table') {
      const colCount = Math.max(...block.rows.map((r) => r.cells.length));
      const docxRows = block.rows.map(
        (row, rIdx) =>
          new TableRow({
            tableHeader: row.isHeader || rIdx === 0,
            children: Array.from({ length: colCount }, (_v, cIdx) => {
              const cellHtml = row.cells[cIdx] || '';
              return new TableCell({
                shading:
                  row.isHeader
                    ? { type: ShadingType.SOLID, fill: 'F5F5F4', color: 'F5F5F4' }
                    : undefined,
                borders: {
                  top: { style: BorderStyle.SINGLE, size: rIdx === 0 ? 8 : 2, color: rIdx === 0 ? '18181B' : 'D6D3D1' },
                  bottom: {
                    style: BorderStyle.SINGLE,
                    size: row.isHeader || rIdx === block.rows.length - 1 ? 6 : 2,
                    color: row.isHeader || rIdx === block.rows.length - 1 ? '52525B' : 'E5E7EB',
                  },
                  left: { style: BorderStyle.NONE },
                  right: { style: BorderStyle.NONE },
                },
                children: [
                  new Paragraph({
                    spacing: { before: 40, after: 40 },
                    children: spansToDocxRuns(parseInlineSpans(cellHtml), {
                      size: 17,
                      bold: row.isHeader,
                      font: 'Arial',
                    }),
                  }),
                ],
              });
            }),
          }),
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: docxRows,
        }),
      );
      children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
    } else if (block.kind === 'figure') {
      const asset = assetMap.get(block.assetId);
      if (asset) {
        placedIds.add(asset.id);
        const idx = article.images.findIndex((m) => m.id === asset.id) + 1;
        const figParas = await buildDocxFigureBlocks(
          storage,
          issue.id,
          asset,
          idx,
          block.placement,
        );
        children.push(...figParas);
      }
    }
  }

  for (const asset of article.images) {
    if (placedIds.has(asset.id)) continue;
    const idx = article.images.findIndex((m) => m.id === asset.id) + 1;
    const figParas = await buildDocxFigureBlocks(storage, issue.id, asset, idx);
    children.push(...figParas);
  }

  const doc = new Document({
    creator: article.authors || 'Spravodaj SSS Studio',
    title: article.title,
    description: `${article.rubric} — Spravodaj SSS ${issue.number}/${issue.year}`,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(SPRAVODAJ_STANDARD.trimWidthMm),
              height: convertMillimetersToTwip(SPRAVODAJ_STANDARD.trimHeightMm),
            },
            margin: {
              top: convertMillimetersToTwip(14),
              bottom: convertMillimetersToTwip(14),
              left: convertMillimetersToTwip(SPRAVODAJ_STANDARD.marginInsideMm),
              right: convertMillimetersToTwip(SPRAVODAJ_STANDARD.marginOutsideMm),
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
