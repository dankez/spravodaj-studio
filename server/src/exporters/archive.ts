import JSZip from 'jszip';
import type { Article, Issue } from '@spravodaj/shared';
import type { StorageService } from '../storage.js';
import { generateTypstFiles } from './typst.js';
import {
  articleToMarkdown,
  generateArticleDocxBuffer,
  generateArticleIcmlString,
  generateFiguresText,
} from './articleExports.js';

/**
 * Vygeneruje kompletný grafický/tlačový ZIP balík pre jeden článok.
 * Obsahuje .docx, .icml (InDesign), .md, Typst, popisky.txt a originálne médiá v Links/ aj media/.
 * SVG súbory sa ukladajú s compression: 'STORE' (bajt-po-bajte bez kompresie).
 */
export async function generateSingleArticleZip(
  storage: StorageService,
  issue: Issue,
  article: Article,
): Promise<Buffer> {
  const zip = new JSZip();

  const [docxBuf] = await Promise.all([generateArticleDocxBuffer(storage, issue, article)]);
  zip.file('clanok.docx', docxBuf);
  zip.file('clanok.icml', generateArticleIcmlString(article));
  zip.file('article.md', articleToMarkdown(article));
  zip.file('article.json', JSON.stringify(article, null, 2));
  zip.file('popisky.txt', generateFiguresText(article));

  const singleIssue: Issue = { ...issue, articles: [article] };
  const typstFiles = generateTypstFiles(singleIssue);
  zip.file('typst/spravodaj-sss.typ', typstFiles['typst/spravodaj-sss.typ']);
  zip.file('typst/main.typ', typstFiles['typst/main.typ']);

  for (const img of article.images) {
    const buf = await storage.readMediaBuffer(issue.id, img.storedFilename);
    if (buf) {
      const opts = { compression: (img.isSvg ? 'STORE' : 'DEFLATE') as 'STORE' | 'DEFLATE' };
      zip.file(`Links/${img.storedFilename}`, buf, opts);
      zip.file(`media/${img.storedFilename}`, buf, opts);
    }
  }

  zip.file(
    'README.txt',
    `Spravodaj SSS — Balík jedného článku pre grafika a tlačiareň\n` +
      `=============================================================\n` +
      `Článok: ${article.title}\n` +
      `Rubrika: ${article.rubric}\n` +
      `Autori: ${article.authors || '—'}\n\n` +
      `Obsah balíka:\n` +
      `- clanok.docx : Štruktúrovaný dokument (Word, LibreOffice, InDesign, Affinity, Scribus)\n` +
      `- clanok.icml : Natívny XML súbor pre Adobe InDesign / InCopy so sémantickými štýlmi\n` +
      `- article.md  : Čistý text v GFM Markdown (vrátane tabuliek a odkazov na Links/)\n` +
      `- article.json: Kompletné štruktúrované dáta článku\n` +
      `- popisky.txt : Prehľad všetkých obrázkov, rozlíšení, popiskov a autorov\n` +
      `- Links/      : Originálne fotografie (plné tlačové rozlíšenie) a nekomprimované SVG\n` +
      `- media/      : Rovnaké prílohy pre priamu kompiláciu cez Typst\n` +
      `- typst/      : Šablóna Spravodaj SSS (155×227 mm, 3 mm bleed, 2 stĺpce)\n\n` +
      `Odporúčaný postup pre grafika:\n` +
      `- Adobe InDesign: File -> Place -> clanok.icml (alebo clanok.docx) + pripojiť súbory z Links/\n` +
      `- Affinity Publisher / Scribus: importovať clanok.docx a nahradiť/pripojiť obrázky z Links/\n` +
      `- Vektorové SVG sú uložené bez kompresie v priečinku Links/ (nikdy ich nerasterizujte)\n`,
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export async function generateOpenArchiveZip(
  storage: StorageService,
  issue: Issue,
): Promise<Buffer> {
  const zip = new JSZip();
  zip.file('issue.json', JSON.stringify(issue, null, 2));

  const typstFiles = generateTypstFiles(issue);
  for (const [relPath, content] of Object.entries(typstFiles)) {
    zip.file(relPath, content);
  }

  for (let i = 0; i < issue.articles.length; i++) {
    const art = issue.articles[i];
    const num = String(i + 1).padStart(2, '0');
    zip.file(`articles/${num}-${art.id}.md`, articleToMarkdown(art));

    for (const img of art.images) {
      const buf = await storage.readMediaBuffer(issue.id, img.storedFilename);
      if (buf) {
        zip.file(`media/${img.storedFilename}`, buf, {
          compression: img.isSvg ? 'STORE' : 'DEFLATE',
        });
      }
    }
  }

  zip.file(
    'README.txt',
    `Spravodaj SSS ${issue.number}/${issue.year} – Otvorený archívny balík\n` +
      `================================================================\n` +
      `Tento balík obsahuje všetky dáta v otvorených formátoch:\n` +
      `- issue.json: štruktúrované dáta celého čísla\n` +
      `- articles/*.md: čisté texty článkov v Markdown\n` +
      `- typst/: kompletné Typst šablóny (155×227 mm, 3 mm bleed, 2 stĺpce)\n` +
      `- media/: originálne obrázky JPG/PNG a nekomprimované vektorové SVG\n\n` +
      `Kompilácia do tlačového PDF (lokálne alebo cez GitHub Actions):\n` +
      `  typst compile --root . --input mode=print typst/main.typ spravodaj-print.pdf\n` +
      `  typst compile --root . --input mode=web typst/main.typ spravodaj-web.pdf\n`,
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
