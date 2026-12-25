import {
  SPRAVODAJ_STANDARD,
  calculateSpineWidthMm,
  estimateIssuePages,
  getFontPreset,
  type Article,
  type Issue,
  type MediaAsset,
} from '@spravodaj/shared';

function escapeTypst(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/#/g, '\\#')
    .replace(/\$/g, '\\$')
    .replace(/@/g, '\\@')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/</g, '\\<')
    .replace(/>/g, '\\>');
}

function tableHtmlToTypst(tableHtml: string): string {
  const rowMatches = tableHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  if (rowMatches.length === 0) return '';
  const rows: Array<Array<{ isHeader: boolean; text: string }>> = [];
  let maxCols = 0;

  for (const tr of rowMatches) {
    const cellMatches = tr.match(/<(th|td)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];
    const cells = cellMatches.map((c) => {
      const isHeader = /^<th\b/i.test(c);
      const inner = c.replace(/^<(?:th|td)\b[^>]*>/i, '').replace(/<\/(?:th|td)\s*>$/i, '');
      return { isHeader, text: escapeTypst(stripTags(inner)) };
    });
    if (cells.length > maxCols) maxCols = cells.length;
    if (cells.length > 0) rows.push(cells);
  }
  if (maxCols === 0) return '';

  const cellEntries: string[] = [];
  for (const row of rows) {
    for (let i = 0; i < maxCols; i++) {
      const cell = row[i];
      if (!cell) {
        cellEntries.push('[]');
      } else if (cell.isHeader) {
        cellEntries.push(`[*${cell.text}*]`);
      } else {
        cellEntries.push(`[${cell.text}]`);
      }
    }
  }

  return `\n\n#table(\n  columns: ${maxCols},\n  stroke: 0.4pt + rgb("#9ca3af"),\n  inset: 4pt,\n  ${cellEntries.join(', ')},\n)\n\n`;
}

function htmlToTypst(html: string, images: MediaAsset[]): { typst: string; placedIds: Set<string> } {
  const imageById = new Map(images.map((m) => [m.id, m]));
  const placedIds = new Set<string>();
  let out = html;

  // Nahradiť inline <figure data-asset-id="..."> na presnej pozícii v texte
  out = out.replace(/<figure\b[^>]*data-asset-id="([^"]+)"[^>]*>[\s\S]*?<\/figure>/gi, (_, id: string) => {
    const asset = imageById.get(id);
    if (!asset) return '';
    placedIds.add(asset.id);
    return `\n\n__TYPST_MEDIA_${asset.id}__\n\n`;
  });

  out = out.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (t) => tableHtmlToTypst(t));
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n\n== ${escapeTypst(stripTags(t))}\n\n`);
  out = out.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n\n=== ${escapeTypst(stripTags(t))}\n\n`);
  out = out.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, (_, t) => `*${escapeTypst(stripTags(t))}*`);
  out = out.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, (_, t) => `*${escapeTypst(stripTags(t))}*`);
  out = out.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, (_, t) => `_${escapeTypst(stripTags(t))}_`);
  out = out.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, (_, t) => `_${escapeTypst(stripTags(t))}_`);
  out = out.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${escapeTypst(stripTags(t))}`);
  out = out.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, t) => {
    const clean = t.trim();
    if (!clean) return '';
    return `\n\n${clean}\n\n`;
  });
  out = out.replace(/<img[^>]*>/gi, '');
  out = out.replace(/<[^>]+>/g, '');
  out = decodeEntities(out);

  // Vložiť skutočný Typst blok pre každý inline obrázok (bez escapovania #)
  out = out.replace(/__TYPST_MEDIA_([a-zA-Z0-9_-]+)__/g, (_, id: string) => {
    const asset = imageById.get(id);
    return asset ? renderMediaBlock(asset) : '';
  });

  return { typst: out.replace(/\n{3,}/g, '\n\n').trim(), placedIds };
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, '').trim());
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, '\u00A0')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function renderMediaBlock(asset: MediaAsset): string {
  const pathRef = `../media/${asset.storedFilename}`;
  const captionParts: string[] = [];
  if (asset.caption?.trim()) captionParts.push(escapeTypst(asset.caption.trim()));
  if (asset.credit?.trim()) captionParts.push(`_${escapeTypst(asset.credit.trim())}_`);
  const captionText = captionParts.join(' ');

  if (asset.placement === 'col2') {
    return `\n#place(\n  top + center,\n  scope: "parent",\n  float: true,\n  figure(\n    image("${pathRef}", width: ${SPRAVODAJ_STANDARD.textAreaWidthMm}mm),\n    caption: [${captionText}],\n  )\n)\n`;
  }
  if (asset.placement === 'full-bleed') {
    return `\n#colbreak(weak: true)\n#page(margin: 0mm, header: none, footer: none)[\n  #image("${pathRef}", width: 100%, height: 100%, fit: "cover")\n]\n`;
  }
  return `\n#figure(\n  image("${pathRef}", width: 100%),\n  caption: [${captionText}],\n)\n`;
}

function renderArticleTypst(article: Article): string {
  const parts: string[] = [];
  parts.push(`#article-header("${escapeTypst(article.rubric || 'Z DOMOVA')}", "${escapeTypst(article.title)}", subtitle: "${escapeTypst(article.subtitle || '')}", authors: "${escapeTypst(article.authors || '')}", lead: "${escapeTypst(article.lead || '')}")`);
  const converted = htmlToTypst(article.bodyHtml, article.images);
  parts.push(converted.typst);
  // Na koniec pridať iba neumiestnené obrázky
  for (const img of article.images) {
    if (!converted.placedIds.has(img.id)) {
      parts.push(renderMediaBlock(img));
    }
  }
  return parts.join('\n\n');
}

export function generateTypstFiles(issue: Issue): {
  'typst/spravodaj-sss.typ': string;
  'typst/main.typ': string;
  'typst/cover.typ': string;
} {
  const preset = getFontPreset(issue.fontPresetId);
  const estPages = estimateIssuePages(issue.articles);
  const spineMm = calculateSpineWidthMm(estPages, issue.paperGsm);
  const coverWidthMm = SPRAVODAJ_STANDARD.trimWidthMm * 2 + spineMm;

  const frontImg = issue.articles
    .flatMap((a) => a.images)
    .find((m) => m.id === issue.cover.frontImageId);
  const backImg = issue.articles
    .flatMap((a) => a.images)
    .find((m) => m.id === issue.cover.backImageId);

  const template = `// Šablóna Spravodaj SSS (štandard 2023–2026)
// Formát: ${SPRAVODAJ_STANDARD.trimWidthMm} × ${SPRAVODAJ_STANDARD.trimHeightMm} mm, spadávka ${SPRAVODAJ_STANDARD.bleedMm} mm
// Zrkadlové okraje: vnútorný ${SPRAVODAJ_STANDARD.marginInsideMm} mm, vonkajší ${SPRAVODAJ_STANDARD.marginOutsideMm} mm
// 2 stĺpce: ${SPRAVODAJ_STANDARD.columnWidthMm} mm + ${SPRAVODAJ_STANDARD.columnGutterMm} mm gutter

#let mode = sys.inputs.at("mode", default: "web")
#let is-print = mode == "print"
#let bleed = if is-print { ${SPRAVODAJ_STANDARD.bleedMm}mm } else { 0mm }

#let current-rubric = state("rubric", "")

#let sss-setup(
  issue-number: ${issue.number},
  issue-year: ${issue.year},
  volume-roman: "${escapeTypst(issue.volumeRoman)}",
  body,
) = {
  set document(
    title: "Spravodaj SSS " + str(issue-number) + "/" + str(issue-year),
    author: "Slovenská speleologická spoločnosť",
  )

  set text(
    font: ("${preset.bodyTypstName}", "Liberation Serif", "DejaVu Serif"),
    size: 9pt,
    lang: "sk",
    hyphenate: true,
    fill: rgb("#111827"),
  )

  set par(
    justify: true,
    leading: 0.62em,
    first-line-indent: 1.1em,
    spacing: 0.62em,
  )

  set page(
    width: ${SPRAVODAJ_STANDARD.trimWidthMm}mm + 2 * bleed,
    height: ${SPRAVODAJ_STANDARD.trimHeightMm}mm + 2 * bleed,
    margin: (
      inside: ${SPRAVODAJ_STANDARD.marginInsideMm}mm + bleed,
      outside: ${SPRAVODAJ_STANDARD.marginOutsideMm}mm + bleed,
      top: ${SPRAVODAJ_STANDARD.marginTopMm}mm + bleed,
      bottom: ${SPRAVODAJ_STANDARD.marginBottomMm}mm + bleed,
    ),
    columns: ${SPRAVODAJ_STANDARD.columns},
    header: context {
      let pg = counter(page).get().first()
      if pg <= 1 { return }
      let rub = current-rubric.get()
      let is-odd = calc.odd(pg)
      stack(
        spacing: 2pt,
        align(if is-odd { right } else { left })[
          #text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 7.5pt, weight: "semibold", tracking: 0.08em, fill: rgb("#374151"))[#upper(rub)]
        ],
        line(length: 100%, stroke: 0.5pt + rgb("#6b7280")),
      )
    },
    footer: context {
      let pg = counter(page).get().first()
      let is-odd = calc.odd(pg)
      let label = [Spravodaj SSS #issue-number/#issue-year]
      let pnum = text(weight: "bold")[#pg]
      stack(
        spacing: 3pt,
        line(length: 100%, stroke: 0.5pt + rgb("#6b7280")),
        text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 7.5pt, fill: rgb("#374151"))[
          #grid(
            columns: (1fr, 1fr),
            align(left)[#if is-odd { label } else { pnum }],
            align(right)[#if is-odd { pnum } else { label }],
          )
        ],
      )
    },
  )

  set columns(gutter: ${SPRAVODAJ_STANDARD.columnGutterMm}mm)

  show heading.where(level: 2): it => block(above: 0.9em, below: 0.35em)[
    #set par(first-line-indent: 0pt)
    #text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 9.5pt, weight: "bold")[#it.body]
  ]

  show figure.caption: it => [
    #set text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 7.5pt, style: "italic", fill: rgb("#374151"))
    #set par(justify: false, first-line-indent: 0pt, leading: 0.45em)
    #it.body
  ]

  body
}

#let article-header(rubric, title, subtitle: "", authors: "", lead: "") = {
  current-rubric.update(rubric)
  place(
    top + left,
    scope: "parent",
    float: true,
    block(width: 100%, below: 6pt)[
      #set par(justify: false, first-line-indent: 0pt)
      #text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 7.5pt, weight: "bold", tracking: 0.09em, fill: rgb("#4b5563"))[#upper(rubric)]
      #v(2pt)
      #line(length: 100%, stroke: 0.8pt + rgb("#111827"))
      #v(6pt)
      #text(size: 16pt, weight: "bold", tracking: -0.01em)[#title]
      #if subtitle != "" [
        #v(3pt)
        #text(size: 10.5pt, style: "italic", fill: rgb("#374151"))[#subtitle]
      ]
      #if authors != "" [
        #v(4pt)
        #text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 8.5pt, weight: "semibold", fill: rgb("#1f2937"))[#authors]
      ]
      #if lead != "" [
        #v(5pt)
        #text(size: 9pt, weight: "semibold", fill: rgb("#1f2937"))[#lead]
      ]
      #v(4pt)
    ]
  )
}
`;

  const mainTyp = `#import "spravodaj-sss.typ": sss-setup, article-header

#show: sss-setup.with(
  issue-number: ${issue.number},
  issue-year: ${issue.year},
  volume-roman: "${escapeTypst(issue.volumeRoman)}",
)

// Tiráž a obsah na prvej vnútornej strane
#block(width: 100%, inset: 8pt, stroke: 0.5pt + rgb("#9ca3af"), fill: rgb("#f9fafb"))[
  #set par(first-line-indent: 0pt, justify: false)
  #text(font: ("${preset.monoTypstName}", "DejaVu Sans Mono"), size: 11pt, weight: "bold")[SPRAVODAJ SSS ${issue.number}/${issue.year}]
  #v(2pt)
  #text(size: 8.5pt, style: "italic")[Ročník ${escapeTypst(issue.volumeRoman)} · ${escapeTypst(issue.colophon.registration)}]
  #v(6pt)
  #text(size: 7.5pt)[
    *Vydavateľ:* ${escapeTypst(issue.colophon.publisher)}\\
    *Adresa:* ${escapeTypst(issue.colophon.address)}\\
    *Hlavný redaktor:* ${escapeTypst(issue.colophon.chiefEditor)}\\
    *Redakčná rada:* ${escapeTypst(issue.colophon.editorialBoard)}\\
    *Sadzba:* ${escapeTypst(issue.colophon.typesetting)}\\
    *Náklad:* ${escapeTypst(issue.colophon.circulation)}
  ]
]

#v(8pt)

${issue.articles.map((art, i) => `${i > 0 ? '\n#pagebreak(weak: true)\n' : ''}${renderArticleTypst(art)}`).join('\n\n')}
`;

  const coverTyp = `// Rozložená obálka Spravodaj SSS ${issue.number}/${issue.year}
// 4. strana (${SPRAVODAJ_STANDARD.trimWidthMm}mm) + chrbát (${spineMm}mm pri ${issue.paperGsm} g/m² / cca ${estPages} str.) + 1. strana (${SPRAVODAJ_STANDARD.trimWidthMm}mm)
#let mode = sys.inputs.at("mode", default: "print")
#let bleed = if mode == "print" { ${SPRAVODAJ_STANDARD.bleedMm}mm } else { 0mm }

#set page(
  width: ${coverWidthMm}mm + 2 * bleed,
  height: ${SPRAVODAJ_STANDARD.trimHeightMm}mm + 2 * bleed,
  margin: 0mm,
)

#grid(
  columns: (${SPRAVODAJ_STANDARD.trimWidthMm}mm + bleed, ${spineMm}mm, ${SPRAVODAJ_STANDARD.trimWidthMm}mm + bleed),
  // Zadná strana (4. obálková)
  box(width: 100%, height: 100%, fill: rgb("#1f2937"))[
    ${backImg ? `#place(top + left, image("../media/${backImg.storedFilename}", width: 100%, height: 100%, fit: "cover"))` : ''}
    #place(bottom + left, dx: 10mm + bleed, dy: -10mm - bleed)[
      #box(fill: rgb(255, 255, 255, 220), inset: 4pt)[
        #text(font: ("${preset.monoTypstName}", "DejaVu Sans Mono"), size: 8pt, weight: "bold")[ISSN ${escapeTypst(issue.cover.issn || SPRAVODAJ_STANDARD.issn)}]
      ]
    ]
  ],
  // Chrbát
  box(width: 100%, height: 100%, fill: rgb("${issue.cover.accentColor || '#1f2937'}"))[
    #align(center + horizon)[
      #rotate(-90deg)[
        #text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 7pt, fill: white, weight: "bold")[SPRAVODAJ SSS ${issue.number}/${issue.year}]
      ]
    ]
  ],
  // Predná strana (1. obálková)
  box(width: 100%, height: 100%, fill: rgb("#0f172a"))[
    ${frontImg ? `#place(top + left, image("../media/${frontImg.storedFilename}", width: 100%, height: 100%, fit: "cover"))` : ''}
    #place(top + left, dx: 10mm, dy: 12mm + bleed)[
      #box(fill: rgb(255, 255, 255, 225), inset: (x: 8pt, y: 6pt), width: 135mm)[
        #text(font: ("${preset.monoTypstName}", "DejaVu Sans Mono"), size: 22pt, weight: "bold", tracking: 0.06em)[SPRAVODAJ]
        #linebreak()
        #text(font: ("${preset.monoTypstName}", "DejaVu Sans Mono"), size: 9.5pt, weight: "medium")[slovenskej speleologickej spoločnosti]
        #v(4pt)
        #text(font: ("${preset.sansTypstName}", "DejaVu Sans"), size: 8.5pt, weight: "bold")[Ročník ${escapeTypst(issue.volumeRoman)} · ${issue.number}/${issue.year}]
      ]
    ]
  ],
)
`;

  return {
    'typst/spravodaj-sss.typ': template,
    'typst/main.typ': mainTyp,
    'typst/cover.typ': coverTyp,
  };
}
