import JSZip from 'jszip';
import { getFontPreset, type Issue, type MediaAsset } from '@spravodaj/shared';
import type { StorageService } from '../storage.js';

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanXhtmlFragment(html: string): string {
  return html
    .replace(/<img[^>]*>/gi, '')
    .replace(/<br\s*>/gi, '<br />')
    .replace(/<hr\s*>/gi, '<hr />')
    .replace(/&nbsp;/g, '&#160;');
}

/**
 * Vygeneruje validný EPUB 3 balík vrátane originálnych nekomprimovaných SVG súborov.
 */
export async function generateEpub3Buffer(
  storage: StorageService,
  issue: Issue,
): Promise<Buffer> {
  const zip = new JSZip();
  const preset = getFontPreset(issue.fontPresetId);

  // EPUB vyžaduje mimetype ako prvý nekomprimovaný súbor
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  zip.file(
    'OEBPS/styles.css',
    `body { font-family: ${preset.bodyFont}; line-height: 1.5; margin: 5%; color: #111827; }
.rubric { font-family: ${preset.sansFont}; font-size: 0.78em; text-transform: uppercase; letter-spacing: 0.08em; border-bottom: 1px solid #111827; padding-bottom: 0.2em; color: #374151; }
h1 { font-size: 1.5em; margin: 0.4em 0 0.2em; line-height: 1.2; }
.subtitle { font-style: italic; color: #374151; margin: 0 0 0.4em; }
.authors { font-family: ${preset.sansFont}; font-weight: 600; font-size: 0.9em; margin: 0 0 0.8em; }
.lead { font-weight: 600; margin-bottom: 1em; }
p { text-align: justify; text-indent: 1.1em; margin: 0 0 0.3em; }
figure { margin: 1em 0; text-align: center; }
figure img { max-width: 100%; height: auto; }
figcaption { font-family: ${preset.sansFont}; font-size: 0.82em; font-style: italic; color: #374151; margin-top: 0.3em; }
`,
  );

  const manifestItems: string[] = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="css" href="styles.css" media-type="text/css"/>`,
  ];
  const spineItems: string[] = [];
  const navLinks: string[] = [];
  const addedMedia = new Set<string>();

  const addMediaAsset = async (asset: MediaAsset): Promise<void> => {
    if (addedMedia.has(asset.id)) return;
    const buf = await storage.readMediaBuffer(issue.id, asset.storedFilename);
    if (!buf) return;
    addedMedia.add(asset.id);
    // SVG ukladáme bez kompresie (STORE) aby zostalo 100% bajtovo čisté
    zip.file(`OEBPS/media/${asset.storedFilename}`, buf, {
      compression: asset.isSvg ? 'STORE' : 'DEFLATE',
    });
    manifestItems.push(
      `<item id="media-${escXml(asset.id)}" href="media/${escXml(asset.storedFilename)}" media-type="${escXml(asset.mimeType)}"/>`,
    );
  };

  for (let i = 0; i < issue.articles.length; i++) {
    const art = issue.articles[i];
    const chapFile = `chapter-${i + 1}.xhtml`;

    const imageById = new Map(art.images.map((m) => [m.id, m]));
    const placedIds = new Set<string>();
    const renderFigXhtml = (img: MediaAsset): string => {
      const caption = [img.caption, img.credit].filter(Boolean).join(' ');
      return `<figure><img src="media/${escXml(img.storedFilename)}" alt="${escXml(img.caption || img.filename)}"/><figcaption>${escXml(caption)}</figcaption></figure>`;
    };

    for (const img of art.images) {
      await addMediaAsset(img);
    }

    const bodyWithInlineFigs = cleanXhtmlFragment(art.bodyHtml).replace(
      /<figure\b[^>]*data-asset-id="([^"]+)"[^>]*>[\s\S]*?<\/figure>/gi,
      (_, id: string) => {
        const asset = imageById.get(id);
        if (!asset) return '';
        placedIds.add(asset.id);
        return renderFigXhtml(asset);
      },
    );

    const trailingFigs: string[] = [];
    for (const img of art.images) {
      if (!placedIds.has(img.id)) {
        trailingFigs.push(renderFigXhtml(img));
      }
    }

    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escXml(art.language || 'sk')}">
<head>
  <meta charset="utf-8"/>
  <title>${escXml(art.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <div class="rubric">${escXml(art.rubric || 'Z DOMOVA')}</div>
  <h1>${escXml(art.title)}</h1>
  ${art.subtitle ? `<div class="subtitle">${escXml(art.subtitle)}</div>` : ''}
  ${art.authors ? `<div class="authors">${escXml(art.authors)}</div>` : ''}
  ${art.lead ? `<div class="lead">${escXml(art.lead)}</div>` : ''}
  <div class="body">${bodyWithInlineFigs}</div>
  ${trailingFigs.join('\n  ')}
</body>
</html>`;

    zip.file(`OEBPS/${chapFile}`, xhtml);
    manifestItems.push(`<item id="chap-${i + 1}" href="${chapFile}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="chap-${i + 1}"/>`);
    navLinks.push(`<li><a href="${chapFile}">${escXml(art.title)}</a></li>`);
  }

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="sk">
<head><meta charset="utf-8"/><title>Obsah</title><link rel="stylesheet" type="text/css" href="styles.css"/></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Spravodaj SSS ${issue.number}/${issue.year}</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`,
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:spravodaj-sss:${issue.year}:${issue.number}</dc:identifier>
    <dc:title>${escXml(issue.title)}</dc:title>
    <dc:language>sk</dc:language>
    <dc:publisher>${escXml(issue.colophon.publisher)}</dc:publisher>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine>
    ${spineItems.join('\n    ')}
  </spine>
</package>`,
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
