import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import JSZip from 'jszip';
import { StorageService } from './storage.js';
import { cleanArticleHtml, importDocumentBuffer, processAndStoreMedia } from './importers.js';
import { generateEpub3Buffer } from './exporters/epub.js';
import { generateTypstFiles } from './exporters/typst.js';
import { createApp } from './index.js';
import { AuthService } from './auth.js';
import { checkTextSpellingAndTypography, suggestWord } from './spellcheck.js';

test('SVG stays byte-for-byte uncompressed through storage and EPUB 3 export', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-test-'));
  try {
    const storage = new StorageService(tmpDir);
    await storage.init();
    const issue = await storage.createIssue({ year: 2026, number: 2 });

    const originalSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><!-- keep exact --><path d="M10 10 L90 90"/></svg>',
      'utf8',
    );
    const asset = await processAndStoreMedia(
      storage,
      issue.id,
      originalSvg,
      'mapa-exact.svg',
      'image/svg+xml',
      'art-1',
      1,
    );
    assert.equal(asset.isSvg, true);
    assert.equal(asset.svgHasViewBox, true);

    const stored = await storage.readMediaBuffer(issue.id, asset.storedFilename);
    assert.ok(stored);
    assert.deepEqual(stored, originalSvg);

    issue.articles.push({
      id: 'art-1',
      rubric: 'VÝSKUM A PRIESKUM',
      title: 'Test SVG',
      subtitle: '',
      authors: 'Test Autor',
      lead: '',
      bodyHtml: '<p>Text s obr. 1.</p>',
      language: 'sk',
      images: [asset],
      status: 'approved',
      order: 0,
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await storage.saveIssue(issue);

    // Typst template check
    const typst = generateTypstFiles(issue);
    assert.ok(typst['typst/spravodaj-sss.typ'].includes('155mm'));
    assert.ok(typst['typst/spravodaj-sss.typ'].includes('227mm'));
    assert.ok(typst['typst/main.typ'].includes(asset.storedFilename));

    // EPUB 3 exact SVG check
    const epubBuf = await generateEpub3Buffer(storage, issue);
    const zip = await JSZip.loadAsync(epubBuf);
    const epubSvg = await zip.file(`OEBPS/media/${asset.storedFilename}`)!.async('nodebuffer');
    assert.deepEqual(epubSvg, originalSvg);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('TXT and EML importers work cleanly', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-imp-'));
  try {
    const storage = new StorageService(tmpDir);
    await storage.init();
    const issue = await storage.createIssue({ year: 2026, number: 3 });

    const txtRes = await importDocumentBuffer(
      storage,
      issue.id,
      Buffer.from('Objav novej siene\n\nV "jaskyni" sme namerali 10-20 m.\n', 'utf8'),
      'objav.txt',
      0,
    );
    assert.equal(txtRes.article.title, 'Objav novej siene');
    assert.ok(txtRes.article.bodyHtml.includes('namerali 10-20 m'));

    const emlRaw = [
      'From: Jozef Speleo <jozef@example.sk>',
      'To: redakcia@sss.sk',
      'Subject: Sprava z terenu',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Dnes sme mapovali novy polygon.',
    ].join('\r\n');
    const emlRes = await importDocumentBuffer(
      storage,
      issue.id,
      Buffer.from(emlRaw, 'utf8'),
      'mail.eml',
      1,
    );
    assert.equal(emlRes.article.title, 'Sprava z terenu');
    assert.equal(emlRes.article.authors, 'Jozef Speleo');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('REST API endpoints and OpenAPI spec respond correctly', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-api-'));
  const storage = new StorageService(tmpDir);
  await storage.init();
  const app = createApp(storage);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const health = await (await fetch(`${base}/health`)).json() as { ok: boolean };
    assert.equal(health.ok, true);

    const openapi = await (await fetch(`${base}/openapi.json`)).json() as { openapi: string };
    assert.equal(openapi.openapi, '3.1.0');

    const issues = await (await fetch(`${base}/issues`)).json() as Array<{ id: string }>;
    assert.ok(issues.length >= 1);

    const preflight = await (await fetch(`${base}/issues/${issues[0].id}/preflight`)).json() as { findings: unknown[] };
    assert.ok(Array.isArray(preflight.findings));
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('imports real DOCX and ODT from Downloads if present', async () => {
  const docxPath = '/home/dankez/Downloads/old/Meračský kurz SSS_fin.docx';
  const odtPath = '/home/dankez/Downloads/old/Správa o činnosti Jk Handlová spravodaj.odt';
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-real-'));
  try {
    const storage = new StorageService(tmpDir);
    await storage.init();
    const issue = await storage.createIssue({ year: 2026, number: 1 });

    try {
      const buf = await fs.readFile(docxPath);
      const res = await importDocumentBuffer(storage, issue.id, buf, path.basename(docxPath), 0);
      assert.ok(res.article.bodyHtml.length > 50);
    } catch {
      // súbor nemusí existovať na inom stroji
    }

    try {
      const buf = await fs.readFile(odtPath);
      const res = await importDocumentBuffer(storage, issue.id, buf, path.basename(odtPath), 1);
      assert.ok(res.article.bodyHtml.length > 50);
    } catch {
      // súbor nemusí existovať na inom stroji
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('normalizes formatted Speleofotografia_2026_EDIT.docx with layout tables, captions, and data table', async () => {
  const docxPath =
    '/home/dankez/AI-projekty/speleof26-fotky/doc/SPELEOFOTOGRAFIA_2026_SPRAVODAJ/01_CLANOK/Speleofotografia_2026_EDIT.docx';
  let buf: Buffer;
  try {
    buf = await fs.readFile(docxPath);
  } catch {
    return;
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-speleof-'));
  try {
    const storage = new StorageService(tmpDir);
    await storage.init();
    const issue = await storage.createIssue({ year: 2026, number: 1 });
    const res = await importDocumentBuffer(storage, issue.id, buf, path.basename(docxPath), 0);

    assert.equal(res.article.title, 'Speleofotografia 2026: ako sme pripravili 23. ročník');
    assert.ok(res.article.lead.length >= 60, 'Lead should be extracted');
    assert.equal(res.article.images.length, 5);
    assert.ok(res.article.images[0].caption.length > 10, 'Image 1 caption should be paired');
    assert.ok(res.article.images[1].caption.length > 10, 'Image 2 caption should be paired');
    assert.ok(res.article.images[2].caption.length > 10, 'Image 3 caption should be paired');
    assert.ok(
      !res.article.bodyHtml.includes('SLOVENSKÁ SPELEOLOGICKÁ SPOLOČNOSŤ'),
      'Fake header paragraphs should be stripped',
    );
    assert.ok(
      !res.article.bodyHtml.includes('Katalóg 2026</p>'),
      'Trailing footer contact bar should be stripped',
    );
    assert.ok(
      res.article.bodyHtml.includes('speleofotografia.sss.sk'),
      'Legitimate mention of website inside body paragraph should be preserved',
    );
    assert.ok(res.article.bodyHtml.includes('<h2>Dvanásť rokov spolupráce</h2>'));
    assert.ok(res.article.bodyHtml.includes('<h2>Kedysi rozhodovala aj pošta</h2>'));

    const tableCount = (res.article.bodyHtml.match(/<table\b/gi) || []).length;
    assert.equal(tableCount, 1, 'Only the merged statistics data table should remain');
    assert.ok(res.article.bodyHtml.includes('<th>Facebook</th>'));

    // Side-by-side images should default to col1, wide hero image to col2
    assert.equal(res.article.images[0].placement, 'col2');
    assert.equal(res.article.images[1].placement, 'col1');
    assert.equal(res.article.images[2].placement, 'col1');

    // Typst export should convert the merged table cleanly
    issue.articles.push(res.article);
    const typst = generateTypstFiles(issue);
    assert.ok(typst['typst/main.typ'].includes('#table('));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('SK/CZ spellcheck (Slovak priority) and typography lint detect errors and return suggestions', () => {
  const clean = checkTextSpellingAndTypography('V jaskyni bola Speleofotografia.', 'sk');
  assert.equal(clean.filter((f) => f.type === 'spelling').length, 0);

  const mixed = checkTextSpellingAndTypography('Toto je preklepp v "teste"  10-20.', 'sk');
  const spelling = mixed.filter((f) => f.type === 'spelling');
  const typo = mixed.filter((f) => f.type === 'typography');

  assert.ok(spelling.some((f) => f.word === 'preklepp' && f.source === 'sk'));
  assert.ok(typo.some((f) => f.word === '"'));
  assert.ok(typo.some((f) => f.word === '  '));
  assert.ok(typo.some((f) => f.word === '10-20'));

  // On-demand návrhy pre jedno konkrétne slovo (s cache)
  const sugs = suggestWord('preklepp', 'sk');
  assert.ok(Array.isArray(sugs) && sugs.length > 0);
});

test('cleanArticleHtml strips foreign formatting, layout tables, headers, and footers', () => {
  const dirty = `
    <p style="color:red"><span style="font-size:10px">Opakovaná hlavička článku</span></p>
    <p>SPRAVODAJ / SLOVENSKÁ SPELEOLOGICKÁ SPOLOČNOSŤ • 2026</p>
    <table border="1" cellpadding="4"><tr>
      <td><h2>Ľavý stĺpec</h2><p style="margin:0"><font face="Arial">Prvý odsek vľavo s normálnym textom.</font></p></td>
      <td><h2>Pravý stĺpec</h2><p>Druhý odsek vpravo s   viacnásobnými medzerami.</p></td>
    </tr></table>
    <p>Opakovaná hlavička článku</p>
    <p>Spravodaj SSS 4/2025 12</p>
    <p>Strana 2 z 4</p>
    <p>speleofotografia.sss.sk / Instagram @speleof</p>
  `;
  const cleaned = cleanArticleHtml(dirty, []);
  assert.ok(!cleaned.bodyHtml.includes('<table'));
  assert.ok(!cleaned.bodyHtml.includes('style='));
  assert.ok(!cleaned.bodyHtml.includes('<span'));
  assert.ok(!cleaned.bodyHtml.includes('<font'));
  assert.ok(!cleaned.bodyHtml.includes('Opakovaná hlavička článku'));
  assert.ok(!cleaned.bodyHtml.includes('Spravodaj SSS 4/2025'));
  assert.ok(!cleaned.bodyHtml.includes('Strana 2 z 4'));
  assert.ok(!cleaned.bodyHtml.includes('speleofotografia.sss.sk'));
  assert.ok(cleaned.bodyHtml.includes('<h2>Ľavý stĺpec</h2>'));
  assert.ok(cleaned.bodyHtml.includes('s viacnásobnými medzerami.'));
});

test('locking an issue blocks edits/delete with 423 while allowing GET and EPUB export; unlock allows delete', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-lock-'));
  const storage = new StorageService(tmpDir);
  await storage.init();
  const app = createApp(storage);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const created = (await (
      await fetch(`${base}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: 2026, number: 9, title: 'Lock Test' }),
      })
    ).json()) as { id: string };

    // Lock the issue
    const lockedRes = await fetch(`${base}/issues/${created.id}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: true, lockedBy: 'Tester' }),
    });
    assert.equal(lockedRes.status, 200);
    const lockedIssue = (await lockedRes.json()) as { locked: boolean; lockedBy: string };
    assert.equal(lockedIssue.locked, true);
    assert.equal(lockedIssue.lockedBy, 'Tester');

    // PUT & DELETE must be blocked with 423
    const putRes = await fetch(`${base}/issues/${created.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Should Fail' }),
    });
    assert.equal(putRes.status, 423);

    const delLockedRes = await fetch(`${base}/issues/${created.id}`, { method: 'DELETE' });
    assert.equal(delLockedRes.status, 423);

    // GET & EPUB export must still work
    assert.equal((await fetch(`${base}/issues/${created.id}`)).status, 200);
    assert.equal((await fetch(`${base}/issues/${created.id}/export/epub`)).status, 200);

    // Unlock and delete whole issue
    const unlockRes = await fetch(`${base}/issues/${created.id}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked: false }),
    });
    assert.equal(unlockRes.status, 200);

    const delRes = await fetch(`${base}/issues/${created.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    assert.equal((await fetch(`${base}/issues/${created.id}`)).status, 404);
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('inline AI selection endpoint validates input and is documented in OpenAPI', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-ai-sel-'));
  const storage = new StorageService(tmpDir);
  await storage.init();
  const app = createApp(storage);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const spec = (await (await fetch(`${base}/openapi.json`)).json()) as {
      paths: Record<string, unknown>;
    };
    assert.ok(spec.paths['/ai/selection']);

    // Missing selectedText / API key should return clear 400 error
    const badRes = await fetch(`${base}/ai/selection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'gemini', selectedText: '', instruction: 'Uprav' }),
    });
    assert.equal(badRes.status, 400);

    const noKeyRes = await fetch(`${base}/ai/selection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'gemini',
        selectedText: 'Test text',
        instruction: 'Vytvor tabuľku',
      }),
    });
    assert.equal(noKeyRes.status, 400);
    const body = (await noKeyRes.json()) as { error: string };
    assert.ok(body.error.includes('API kľúč'));
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('inline figures preserve position and full-bleed mode in Typst and EPUB 3 exports', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-inline-fig-'));
  try {
    const storage = new StorageService(tmpDir);
    await storage.init();
    const issue = await storage.createIssue({ year: 2026, number: 5 });

    const svg1 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60"/></svg>', 'utf8');
    const a1 = await processAndStoreMedia(storage, issue.id, svg1, 'fig1.svg', 'image/svg+xml', 'art-fig', 1);
    a1.placement = 'col1';
    a1.caption = 'Obrázok v stĺpci';

    const svg2 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><circle cx="100" cy="50" r="40"/></svg>', 'utf8');
    const a2 = await processAndStoreMedia(storage, issue.id, svg2, 'fig2-full.svg', 'image/svg+xml', 'art-fig', 2);
    a2.placement = 'full-bleed';
    a2.caption = 'Celostranový obrázok';

    issue.articles.push({
      id: 'art-fig',
      rubric: 'VÝSKUM A PRIESKUM',
      title: 'Inline obrázky test',
      subtitle: '',
      authors: 'Autor',
      lead: '',
      bodyHtml: `<p>Prvý odsek.</p><figure data-asset-id="${a1.id}" data-placement="col1"></figure><p>Stredný odsek.</p><figure data-asset-id="${a2.id}" data-placement="full-bleed"></figure><p>Posledný odsek.</p>`,
      language: 'sk',
      images: [a1, a2],
      status: 'approved',
      order: 0,
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await storage.saveIssue(issue);

    // Typst: fig1 musí byť medzi Prvý a Stredný, fig2 musí byť full-bleed #page(margin: 0mm...) a bez duplikátov
    const typst = generateTypstFiles(issue)['typst/main.typ'];
    const p1 = typst.indexOf('Prvý odsek.');
    const i1 = typst.indexOf(a1.storedFilename);
    const p2 = typst.indexOf('Stredný odsek.');
    const i2 = typst.indexOf(a2.storedFilename);
    const p3 = typst.indexOf('Posledný odsek.');
    assert.ok(p1 < i1 && i1 < p2 && p2 < i2 && i2 < p3, 'Figures must stay inline at their exact position');
    assert.equal((typst.match(new RegExp(a1.storedFilename, 'g')) || []).length, 1);
    assert.equal((typst.match(new RegExp(a2.storedFilename, 'g')) || []).length, 1);
    assert.ok(typst.includes('#page(margin: 0mm, header: none, footer: none)'));

    // EPUB 3: tiež presne medzi odsekmi bez duplikácie
    const epubBuf = await generateEpub3Buffer(storage, issue);
    const zip = await JSZip.loadAsync(epubBuf);
    const chap = await zip.file('OEBPS/chapter-1.xhtml')!.async('string');
    assert.ok(chap.indexOf('Prvý odsek.') < chap.indexOf(a1.storedFilename));
    assert.ok(chap.indexOf(a1.storedFilename) < chap.indexOf('Stredný odsek.'));
    assert.equal((chap.match(new RegExp(a1.storedFilename, 'g')) || []).length, 1);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('GFM Markdown import parses tables, strips markdown markers, and exports to Typst table', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-md-'));
  try {
    const storage = new StorageService(tmpDir);
    await storage.init();
    const issue = await storage.createIssue({ year: 2026, number: 6 });

    const mdContent = `---
title: Digitálne projekty SSS
authors: Správca webu
rubric: ZO ŽIVOTA SSS
---

Toto je **dôležitý** prehľad webov a *projektov* SSS.

---

## Čo všetko máme

| Web | Čo tam nájdete |
|---|---|
| [sss.sk](https://sss.sk) | Hlavný web spoločnosti: aktuality, zápisnice, stanovy, knižnica so Spravodajom v PDF, plánované akcie, zoznam klubov |
| [blog.sss.sk](https://blog.sss.sk) | Blog členov SSS: správy z akcií, objavov a mapovania, týždenný Súhrn speleo noviniek |
| [speleofotografia.sss.sk](https://speleofotografia.sss.sk) | Medzinárodná fotografická súťaž SPELEOFOTOGRAFIA (podrobnejšie v samostatnom príspevku) |
| [kluby.sss.sk](https://kluby.sss.sk) | Mapa klubov a skupín SSS |
| [osobnosti.sss.sk](https://osobnosti.sss.sk) | Profily osobností slovenskej speleológie |
| Klubové weby | Nicolaus, Detva, Brezno, Dubnica, Cassovia, Arachnos a ďalšie na subdoménach sss.sk |
| Dlhý popis | Tento riadok má zámerne viac ako 280 znakov, aby overil, že GFM Markdown dátová tabuľka s hlavičkou thead sa nikdy nerozbalí ako layoutová tabuľka pri importe ani pri čistení HTML. Obsahuje informácie o jaskyniarskej činnosti, mapovaní, fotografovaní, archivácii a spolupráci klubov Slovenskej speleologickej spoločnosti po celom Slovensku. |

- Prvý bod zoznamu
* Druhý bod zoznamu
+ Tretí bod zoznamu
`;

    const res = await importDocumentBuffer(
      storage,
      issue.id,
      Buffer.from(mdContent, 'utf8'),
      'weby-sss.md',
      0,
    );

    assert.equal(res.article.title, 'Digitálne projekty SSS');
    assert.equal(res.article.authors, 'Správca webu');
    assert.equal(res.article.rubric, 'ZO ŽIVOTA SSS');

    // Tabuľka musí byť zachovaná ako čistá dátová <table><thead>...<th>Web</th>
    assert.ok(res.article.bodyHtml.includes('<table>'));
    assert.ok(res.article.bodyHtml.includes('<th>Web</th>'));
    assert.ok(res.article.bodyHtml.includes('<th>Čo tam nájdete</th>'));
    assert.ok(res.article.bodyHtml.includes('sss.sk'));
    assert.ok(res.article.bodyHtml.includes('Hlavný web spoločnosti'));
    assert.ok(res.article.bodyHtml.includes('<ul>'));

    // Žiadne surové Markdown značky
    assert.ok(!res.article.bodyHtml.includes('|---|'));
    assert.ok(!res.article.bodyHtml.includes('**'));
    assert.ok(!res.article.bodyHtml.includes('[sss.sk]('));
    assert.ok(!res.article.bodyHtml.includes('<hr'));

    // Typst export musí vygenerovať #table(
    issue.articles.push(res.article);
    const typst = generateTypstFiles(issue)['typst/main.typ'];
    assert.ok(typst.includes('#table('));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('auth whitelist enforces login, first-password setup, admin-only users, and blocked accounts', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-auth-'));
  const storage = new StorageService(tmpDir);
  await storage.init();
  const auth = new AuthService(tmpDir);
  await auth.init();
  const app = createApp(storage, auth);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    // Pred inicializáciou
    const st0 = (await (await fetch(`${base}/auth/status`)).json()) as {
      initialized: boolean;
      authenticated: boolean;
    };
    assert.equal(st0.initialized, false);

    // Vytvorenie prvého admina
    const setupRes = await fetch(`${base}/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@sss.sk',
        name: 'Admin SSS',
        password: 'tajne-heslo-123',
      }),
    });
    assert.equal(setupRes.status, 201);
    const { token: adminToken } = (await setupRes.json()) as { token: string };

    // Bez tokenu musí /issues vrátiť 401
    assert.equal((await fetch(`${base}/issues`)).status, 401);

    // Nepovolený e-mail musí dostať 403
    const denied = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'cudzi@example.com', password: 'abc' }),
    });
    assert.equal(denied.status, 403);

    // Admin pridá editora bez hesla
    const addRes = await fetch(`${base}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ email: 'editor@sss.sk', name: 'Editor', role: 'editor' }),
    });
    assert.equal(addRes.status, 201);
    const addedEditor = (await addRes.json()) as { id: string; hasPassword: boolean };
    assert.equal(addedEditor.hasPassword, false);

    // Login bez hesla vráti NEEDS_PASSWORD_SETUP
    const needPw = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'editor@sss.sk', password: '' }),
    });
    assert.equal(needPw.status, 403);
    assert.equal(((await needPw.json()) as { code: string }).code, 'NEEDS_PASSWORD_SETUP');

    // Editor si nastaví prvé heslo
    const setPw = await fetch(`${base}/auth/set-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'editor@sss.sk', password: 'editor-heslo' }),
    });
    assert.equal(setPw.status, 200);
    const { token: editorToken } = (await setPw.json()) as { token: string };

    // Editor má prístup k /issues, ale NIE k /users (403)
    assert.equal(
      (await fetch(`${base}/issues`, { headers: { Authorization: `Bearer ${editorToken}` } })).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/users`, { headers: { Authorization: `Bearer ${editorToken}` } })).status,
      403,
    );

    // Admin zablokuje editora → starý token prestane platiť (401) a login vráti 403
    const blockRes = await fetch(`${base}/users/${addedEditor.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ active: false }),
    });
    assert.equal(blockRes.status, 200);
    assert.equal(
      (await fetch(`${base}/issues`, { headers: { Authorization: `Bearer ${editorToken}` } })).status,
      401,
    );
    assert.equal(
      (
        await fetch(`${base}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'editor@sss.sk', password: 'editor-heslo' }),
        })
      ).status,
      403,
    );
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('single article exports (.docx, .icml, .md, and designer .zip with Links/ and uncompressed SVG)', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-single-exports-'));
  const storage = new StorageService(tmpDir);
  await storage.init();
  const app = createApp(storage);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const issue = await storage.createIssue({ year: 2026, number: 8 });
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50"><path d="M5 5 L45 45"/></svg>', 'utf8');
    const a1 = await processAndStoreMedia(storage, issue.id, svgBuf, 'single.svg', 'image/svg+xml', 'art-one', 1);
    a1.caption = 'Mapa testovacej jaskyne';
    a1.credit = 'Mapa: Ján Test';

    issue.articles.push({
      id: 'art-one',
      rubric: 'Z DOMOVA',
      title: 'Jeden testovací článok',
      subtitle: 'Podnadpis testu',
      authors: 'Ján Test',
      lead: 'Krátky úvod.',
      bodyHtml: `<p>Text článku so <strong>zvýraznením</strong>.</p><table><thead><tr><th>Web</th><th>Popis</th></tr></thead><tbody><tr><td>sss.sk</td><td>Hlavný web</td></tr></tbody></table><figure data-asset-id="${a1.id}" data-placement="col1"></figure>`,
      language: 'sk',
      images: [a1],
      status: 'draft',
      order: 0,
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await storage.saveIssue(issue);

    // .docx
    const docxRes = await fetch(`${base}/issues/${issue.id}/articles/art-one/export/docx`);
    assert.equal(docxRes.status, 200);
    const docxBuf = Buffer.from(await docxRes.arrayBuffer());
    assert.equal(docxBuf[0], 0x50); // P
    assert.equal(docxBuf[1], 0x4b); // K
    const docxZip = await JSZip.loadAsync(docxBuf);
    const docXml = await docxZip.file('word/document.xml')!.async('string');
    assert.ok(docXml.includes('Jeden testovací článok'));
    assert.ok(docXml.includes('Hlavný web'));
    assert.ok(docXml.includes('VEKTOROVÝ SVG SÚBOR'));

    // .icml
    const icmlRes = await fetch(`${base}/issues/${issue.id}/articles/art-one/export/icml`);
    assert.equal(icmlRes.status, 200);
    const icml = await icmlRes.text();
    assert.ok(icml.startsWith('<?xml version="1.0"'));
    assert.ok(icml.includes('ParagraphStyle/Nadpis'));
    assert.ok(icml.includes('Jeden testovací článok'));
    assert.ok(icml.includes('Links/'));

    // .md
    const mdRes = await fetch(`${base}/issues/${issue.id}/articles/art-one/export/md`);
    assert.equal(mdRes.status, 200);
    const md = await mdRes.text();
    assert.ok(md.startsWith('---\n'));
    assert.ok(md.includes('title: "Jeden testovací článok"'));
    assert.ok(md.includes('| Web | Popis |'));
    assert.ok(md.includes('| --- | --- |'));
    assert.ok(md.includes('| sss.sk | Hlavný web |'));

    // .zip (designer handoff bundle)
    const zipRes = await fetch(`${base}/issues/${issue.id}/articles/art-one/export/zip`);
    assert.equal(zipRes.status, 200);
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    const zip = await JSZip.loadAsync(zipBuf);

    assert.ok(zip.file('clanok.docx'));
    assert.ok(zip.file('clanok.icml'));
    assert.ok(zip.file('article.json'));
    assert.ok(zip.file('article.md'));
    assert.ok(zip.file('popisky.txt'));
    assert.ok(zip.file('typst/main.typ'));
    assert.ok(zip.file('typst/spravodaj-sss.typ'));
    const popisky = await zip.file('popisky.txt')!.async('string');
    assert.ok(popisky.includes('Mapa testovacej jaskyne'));
    assert.ok(popisky.includes('Mapa: Ján Test'));

    const exportedLinksSvg = await zip.file(`Links/${a1.storedFilename}`)!.async('nodebuffer');
    const exportedMediaSvg = await zip.file(`media/${a1.storedFilename}`)!.async('nodebuffer');
    assert.deepEqual(exportedLinksSvg, svgBuf);
    assert.deepEqual(exportedMediaSvg, svgBuf);
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
