import fs from 'node:fs/promises';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import {
  DEFAULT_FONT_PRESET_ID,
  SPRAVODAJ_STANDARD,
  calculateVolumeRoman,
  type Article,
  type Issue,
  type MediaAsset,
} from '@spravodaj/shared';

export class StorageService {
  private readonly baseDir: string;

  constructor(dataDir?: string) {
    this.baseDir = path.resolve(dataDir || process.env.DATA_DIR || './data');
  }

  get dataDir(): string {
    return this.baseDir;
  }

  get issuesDir(): string {
    return path.join(this.baseDir, 'issues');
  }

  issueDir(issueId: string): string {
    const safeId = issueId.replace(/[^a-zA-Z0-9_-]/g, '');
    return path.join(this.issuesDir, safeId);
  }

  mediaDir(issueId: string): string {
    return path.join(this.issueDir(issueId), 'media');
  }

  async init(): Promise<void> {
    await fs.mkdir(this.issuesDir, { recursive: true });
    const existing = await this.listIssues();
    if (existing.length === 0) {
      await this.seedDemoIssue();
    }
  }

  private async atomicWrite(filePath: string, content: Buffer | string): Promise<void> {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${uuidv4()}.tmp`;
    await fs.writeFile(tmp, content);
    await fs.rename(tmp, filePath);
  }

  async listIssues(): Promise<Issue[]> {
    await fs.mkdir(this.issuesDir, { recursive: true });
    const entries = await fs.readdir(this.issuesDir, { withFileTypes: true });
    const issues: Issue[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const issue = await this.getIssue(entry.name);
      if (issue) issues.push(issue);
    }
    return issues.sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      return b.number - a.number;
    });
  }

  async getIssue(issueId: string): Promise<Issue | null> {
    const file = path.join(this.issueDir(issueId), 'issue.json');
    try {
      const raw = await fs.readFile(file, 'utf8');
      return JSON.parse(raw) as Issue;
    } catch {
      return null;
    }
  }

  async saveIssue(issue: Issue): Promise<Issue> {
    issue.updatedAt = new Date().toISOString();
    issue.articles.sort((a, b) => a.order - b.order);
    const file = path.join(this.issueDir(issue.id), 'issue.json');
    await this.atomicWrite(file, JSON.stringify(issue, null, 2));
    return issue;
  }

  async createIssue(input: {
    year: number;
    number: number;
    title?: string;
    fontPresetId?: Issue['fontPresetId'];
    paperGsm?: number;
  }): Promise<Issue> {
    const now = new Date().toISOString();
    const numStr = String(input.number).padStart(2, '0');
    const slug = `${input.year}-${numStr}`;
    const id = `${slug}-${uuidv4().slice(0, 6)}`;
    const issue: Issue = {
      id,
      slug,
      year: input.year,
      number: input.number,
      volumeRoman: calculateVolumeRoman(input.year),
      title: input.title || `Spravodaj SSS ${input.number}/${input.year}`,
      fontPresetId: input.fontPresetId || DEFAULT_FONT_PRESET_ID,
      paperGsm: input.paperGsm || SPRAVODAJ_STANDARD.defaultPaperGsm,
      cover: {
        frontCaption: `Spravodaj SSS ${input.number}/${input.year}`,
        frontCredit: '',
        backCaption: '',
        backCredit: '',
        accentColor: '#1f2937',
        issn: SPRAVODAJ_STANDARD.issn,
        showLogo: true,
      },
      colophon: {
        publisher: 'Slovenská speleologická spoločnosť',
        address: 'Hodžova 11, 031 01 Liptovský Mikuláš, Slovenská republika',
        chiefEditor: 'Hlavný redaktor',
        editorialBoard: 'Redakčná rada SSS',
        typesetting: 'Spravodaj SSS Studio (Typst / Web)',
        printHouse: '',
        circulation: '500 ks',
        registration: 'EV 3616/09 · ISSN 1335-5023',
        note: 'Za jazykovú a odbornú stránku príspevkov zodpovedajú autori.',
      },
      articles: [],
      createdAt: now,
      updatedAt: now,
    };
    await fs.mkdir(this.mediaDir(id), { recursive: true });
    return this.saveIssue(issue);
  }

  async deleteIssue(issueId: string): Promise<boolean> {
    const dir = this.issueDir(issueId);
    try {
      await fs.rm(dir, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Uloží surový súbor média na disk.
   * DÔLEŽITÉ: SVG sa ukladá bajt-po-bajte bez akejkoľvek kompresie či úpravy.
   */
  async saveMediaBuffer(
    issueId: string,
    storedFilename: string,
    buffer: Buffer,
  ): Promise<string> {
    const safeName = path.basename(storedFilename);
    const fullPath = path.join(this.mediaDir(issueId), safeName);
    await this.atomicWrite(fullPath, buffer);
    return fullPath;
  }

  async readMediaBuffer(issueId: string, storedFilename: string): Promise<Buffer | null> {
    const safeName = path.basename(storedFilename);
    const fullPath = path.join(this.mediaDir(issueId), safeName);
    try {
      return await fs.readFile(fullPath);
    } catch {
      return null;
    }
  }

  async getMediaPath(issueId: string, storedFilename: string): Promise<string> {
    return path.join(this.mediaDir(issueId), path.basename(storedFilename));
  }

  async seedDemoIssue(): Promise<Issue> {
    const issue = await this.createIssue({
      year: 2026,
      number: 4,
      title: 'Spravodaj SSS 4/2026 (Ukážkové číslo)',
    });

    const now = new Date().toISOString();
    // Vložiť ukážkovú vektorovú SVG jaskynnú mapu (nikdy sa nekomprimuje)
    const sampleSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 320" width="600" height="320">
  <rect width="600" height="320" fill="#f8f7f3" stroke="#374151" stroke-width="1.5"/>
  <path d="M40,220 C90,210 110,160 170,155 C240,150 265,205 330,190 C390,176 420,100 490,95 C525,92 550,115 565,120" fill="none" stroke="#111827" stroke-width="2.5"/>
  <path d="M40,242 C95,232 118,186 175,180 C240,174 265,228 335,212 C395,198 430,122 495,118 C525,116 550,136 565,140" fill="none" stroke="#111827" stroke-width="2.5"/>
  <line x1="170" y1="167" x2="332" y2="201" stroke="#b91c1c" stroke-width="1" stroke-dasharray="4 3"/>
  <circle cx="40" cy="231" r="4" fill="#111827"/>
  <circle cx="172" cy="167" r="3" fill="#b91c1c"/>
  <circle cx="332" cy="201" r="3" fill="#b91c1c"/>
  <circle cx="492" cy="107" r="3" fill="#b91c1c"/>
  <text x="24" y="34" font-family="sans-serif" font-size="14" font-weight="bold" fill="#111827">Ukážkový vektorový pôdorys (SVG bez kompresie)</text>
  <text x="24" y="54" font-family="sans-serif" font-size="11" fill="#4b5563">Meraná dĺžka: 148,5 m · Prevýšenie: -24 m · Polygonový ťah DistoX</text>
  <text x="48" y="264" font-family="sans-serif" font-size="10" fill="#111827">Vchod (742 m n. m.)</text>
  <text x="435" y="84" font-family="sans-serif" font-size="10" fill="#111827">Koncový sifón</text>
  <line x1="40" y1="292" x2="140" y2="292" stroke="#111827" stroke-width="2"/>
  <line x1="40" y1="286" x2="40" y2="298" stroke="#111827" stroke-width="2"/>
  <line x1="140" y1="286" x2="140" y2="298" stroke="#111827" stroke-width="2"/>
  <text x="72" y="285" font-family="sans-serif" font-size="10" fill="#111827">20 m</text>
</svg>`;
    const svgBuf = Buffer.from(sampleSvg, 'utf8');
    const svgId = 'demo-map-svg';
    const svgStored = `${svgId}.svg`;
    await this.saveMediaBuffer(issue.id, svgStored, svgBuf);

    const demoAsset: MediaAsset = {
      id: svgId,
      articleId: 'demo-art-1',
      filename: 'ukazkovy-podorys-jaskyne.svg',
      storedFilename: svgStored,
      mimeType: 'image/svg+xml',
      isSvg: true,
      sizeBytes: svgBuf.length,
      widthPx: 600,
      heightPx: 320,
      svgHasViewBox: true,
      svgHasExternalLinks: false,
      placement: 'col2',
      caption: 'Obr. 1. Zjednodušený vektorový pôdorys objavenej chodby (originálne SVG bez kompresie).',
      credit: 'Mapa: Redakčný tím SSS',
      figureNumber: 1,
      createdAt: now,
    };

    const demoArticle: Article = {
      id: 'demo-art-1',
      rubric: 'VÝSKUM A PRIESKUM',
      title: 'Nové mapovacie práce a presnosť vektorových máp v krasových oblastiach',
      subtitle: 'Ukážka štandardnej dvojstĺpcovej sadzby Spravodaj SSS (155 × 227 mm)',
      authors: 'Ján Novák, Peter Kováč',
      lead: 'Tento ukážkový článok demonštruje čistý formát Spravodaja SSS 2023–2026: zrkadlové okraje 12/8 mm, dvojstĺpcovú mriežku 65,5 + 4 + 65,5 mm a natívny vektorový SVG import bez kompresie.',
      bodyHtml: `<p>V "krasových oblastiach" Slovenska sa v rokoch 2023-2026 výrazne zrýchlilo digitálne zameriavanie jaskýň pomocou prístrojov DistoX a mobilných aplikácií. Dĺžka novozameraných chodieb v mnohých systémoch presiahla 100-250 m v priebehu jednej sezóny.</p>
<p>Pri príprave máp do tlače je kľúčové, aby vektorové súbory SVG zostali v plnej ostrosti bez akejkoľvek rasterizácie alebo kompresie. Na obr. 1 je ukážkový pôdorys s jasnými líniami polygonového ťahu a mierkou.</p>
<h2>Pravidlá sadzby a typografie</h2>
<p>Každý príspevok importovaný z .docx, .odt, e-mailu (.eml) alebo obyčajného textu (.txt) sa automaticky prispôsobí do štandardu Spravodaj SSS: slovenské a maďarské úvodzovky „…“, pomlčky v rozsahoch a nedeliteľné medzery za jednopísmenovými predložkami v a k.</p>
<p>Pri fotografiách JPG a PNG aplikácia stráži efektívne rozlíšenie pre tlač (aspoň 300 DPI pre zvolenú šírku 65,5 mm, 135 mm alebo 161 mm vrátane 3 mm spadávky).</p>`,
      language: 'sk',
      images: [demoAsset],
      status: 'review',
      order: 0,
      notes: 'Skúste kliknúť na „Opraviť SK/CZ/HU typografiu“ a pozrite sa na živý náhľad.',
      sourceFilename: 'ukazka.md',
      createdAt: now,
      updatedAt: now,
    };

    issue.articles.push(demoArticle);
    return this.saveIssue(issue);
  }
}
