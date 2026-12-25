import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import compression from 'compression';
import cors from 'cors';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import {
  FONT_PRESETS,
  SPRAVODAJ_RUBRICS,
  SPRAVODAJ_STANDARD,
  calculateSpineWidthMm,
  calculateVolumeRoman,
  estimateIssuePages,
  fixHtmlTypography,
  runIssuePreflight,
  type Article,
  type Issue,
  type PublicUser,
} from '@spravodaj/shared';
import { StorageService } from './storage.js';
import { AuthError, AuthService } from './auth.js';
import { cleanArticleHtml, importDocumentBuffer, processAndStoreMedia } from './importers.js';
import { generateTypstFiles } from './exporters/typst.js';
import { generateEpub3Buffer } from './exporters/epub.js';
import { generateOpenArchiveZip, generateSingleArticleZip } from './exporters/archive.js';
import {
  articleFileSlug,
  articleToMarkdown,
  generateArticleDocxBuffer,
  generateArticleIcmlString,
} from './exporters/articleExports.js';
import { runAiEditor, runAiSelectionTransform } from './ai.js';
import { syncIssueToGitHub } from './github.js';
import { attachCollabWebSocket } from './collab.js';
import { buildOpenApiSpec } from './openapi.js';
import { addCustomWord, checkTextSpellingAndTypography, getCustomWords, suggestWord } from './spellcheck.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function checkBinary(name: string): Promise<boolean> {
  try {
    await execFileAsync('which', [name]);
    return true;
  } catch {
    return false;
  }
}

export function createApp(storage: StorageService, auth?: AuthService) {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB limit
  });

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' ws: wss: https://fonts.googleapis.com https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    next();
  });

  const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const devOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.length > 0) {
          callback(null, allowedOrigins.includes(origin));
          return;
        }
        callback(null, devOrigins.has(origin));
      },
    }),
  );
  app.use(express.json({ limit: '15mb' }));

  const apiToken = process.env.API_TOKEN?.trim() || '';

  const extractToken = (req: Request): string => {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) return authHeader.slice(7).trim();
    if (typeof req.query.token === 'string') return req.query.token.trim();
    return '';
  };

  const getRequestUser = (req: Request): PublicUser | null => {
    if (!auth) return null;
    const token = extractToken(req);
    return token ? auth.verifyToken(token) : null;
  };

  const ensureUnlocked = (issue: Issue, res: Response): boolean => {
    if (issue.locked) {
      res.status(423).json({
        error: 'Spravodaj je uzamknutý pre tlač. Najprv ho odomknite.',
      });
      return false;
    }
    return true;
  };

  const authMiddleware = (req: Request, res: Response, next: NextFunction): void => {
    if (
      req.path === '/health' ||
      req.path === '/openapi.json' ||
      req.path.startsWith('/auth/')
    ) {
      next();
      return;
    }

    const token = extractToken(req);
    // Strojový Bearer API_TOKEN (voliteľný pre externé integrácie)
    if (apiToken && token === apiToken) {
      next();
      return;
    }

    // Prihlásenie užívateľa (e-mail + heslo whitelist)
    if (auth && auth.isInitialized()) {
      const user = token ? auth.verifyToken(token) : null;
      if (user) {
        (req as Request & { user?: PublicUser }).user = user;
        next();
        return;
      }
      res.status(401).json({ error: 'Vyžaduje sa prihlásenie povoleným e-mailom.' });
      return;
    }

    // Ak ešte nie je vytvorený žiadny admin ani API_TOKEN, pustiť len lokálne neinicializované API
    if (!apiToken) {
      next();
      return;
    }

    res.status(401).json({ error: 'Neautorizovaný prístup. Zadajte platný Bearer API_TOKEN.' });
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction): void => {
    if (!auth) {
      res.status(501).json({ error: 'Správa užívateľov nie je aktívna.' });
      return;
    }
    const user = (req as Request & { user?: PublicUser }).user;
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Táto akcia vyžaduje práva správcu (admin).' });
      return;
    }
    next();
  };

  const api = express.Router();
  api.use(authMiddleware);

  const isDemoLoginAllowed = () => {
    const isProd = process.env.NODE_ENV === 'production';
    return isProd
      ? process.env.ALLOW_DEMO_LOGIN === 'true'
      : process.env.ALLOW_DEMO_LOGIN !== 'false';
  };

  // --- AUTH ---
  api.get('/auth/status', (req, res) => {
    if (!auth) {
      res.json({ initialized: false, authenticated: true });
      return;
    }
    const user = getRequestUser(req);
    res.json({
      initialized: auth.isInitialized(),
      authenticated: Boolean(user),
      user: user || undefined,
      demoAutoLogin: isDemoLoginAllowed(),
    });
  });

  api.post('/auth/setup', async (req, res) => {
    if (!auth) {
      res.status(501).json({ error: 'Auth nie je aktívne.' });
      return;
    }
    try {
      const result = await auth.setupFirstAdmin(
        String(req.body?.email || ''),
        String(req.body?.name || ''),
        String(req.body?.password || ''),
      );
      res.status(201).json(result);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  api.post('/auth/login', async (req, res) => {
    if (!auth) {
      res.status(501).json({ error: 'Auth nie je aktívne.' });
      return;
    }
    try {
      const result = await auth.login(
        String(req.body?.email || ''),
        String(req.body?.password || ''),
      );
      res.json(result);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 400;
      const code = err instanceof AuthError ? err.code : undefined;
      res.status(status).json({ error: (err as Error).message, code });
    }
  });

  api.post('/auth/set-password', async (req, res) => {
    if (!auth) {
      res.status(501).json({ error: 'Auth nie je aktívne.' });
      return;
    }
    try {
      const result = await auth.completeFirstPassword(
        String(req.body?.email || ''),
        String(req.body?.password || ''),
      );
      res.json(result);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // DOČASNÉ: Demo / Test vstup (v produkcii vypnutý, pokiaľ nie je ALLOW_DEMO_LOGIN=true)
  api.post('/auth/demo', async (_req, res) => {
    if (!auth) {
      res.status(501).json({ error: 'Auth nie je aktívne.' });
      return;
    }
    if (!isDemoLoginAllowed()) {
      res.status(403).json({ error: 'Demo prihlásenie je vypnuté.' });
      return;
    }
    try {
      const result = await auth.demoLogin();
      res.json(result);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // --- USERS (ADMIN ONLY) ---
  api.get('/users', requireAdmin, (_req, res) => {
    res.json({ users: auth!.listUsers() });
  });

  api.post('/users', requireAdmin, async (req, res) => {
    try {
      const user = await auth!.addUser({
        email: String(req.body?.email || ''),
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        role: req.body?.role === 'admin' ? 'admin' : 'editor',
        password: typeof req.body?.password === 'string' ? req.body.password : undefined,
      });
      res.status(201).json(user);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  api.put('/users/:userId', requireAdmin, async (req, res) => {
    try {
      const user = await auth!.updateUser(String(req.params.userId), {
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        role: req.body?.role,
        active: typeof req.body?.active === 'boolean' ? req.body.active : undefined,
        password:
          req.body?.password === null
            ? null
            : typeof req.body?.password === 'string'
              ? req.body.password
              : undefined,
      });
      res.json(user);
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  api.delete('/users/:userId', requireAdmin, async (req, res) => {
    try {
      const ok = await auth!.deleteUser(String(req.params.userId));
      res.json({ ok });
    } catch (err) {
      const status = err instanceof AuthError ? err.status : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  api.get('/openapi.json', (_req, res) => {
    res.json(buildOpenApiSpec());
  });

  api.get('/health', async (_req, res) => {
    const [hasTypst, hasGs] = await Promise.all([checkBinary('typst'), checkBinary('gs')]);
    res.json({
      ok: true,
      service: 'spravodaj-sss-api',
      version: '1.0.0',
      capabilities: {
        typst: hasTypst,
        ghostscript: hasGs,
        cmykServerExport: hasTypst && hasGs,
        epub3: true,
        openArchiveZip: true,
        svgPassthrough: true,
        yjsCollab: true,
      },
      authRequired: Boolean(apiToken) || Boolean(auth?.isInitialized()),
      authInitialized: Boolean(auth?.isInitialized()),
    });
  });

  api.get('/meta/standard', (_req, res) => {
    res.json({
      standard: SPRAVODAJ_STANDARD,
      rubrics: SPRAVODAJ_RUBRICS,
      fontPresets: FONT_PRESETS,
    });
  });

  // --- ISSUES ---
  api.get('/issues', async (_req, res) => {
    const issues = await storage.listIssues();
    res.json(
      issues.map((i) => {
        const estimatedPages = estimateIssuePages(i.articles);
        return {
          ...i,
          estimatedPages,
          spineWidthMm: calculateSpineWidthMm(estimatedPages, i.paperGsm),
        };
      }),
    );
  });

  api.post('/issues', async (req, res) => {
    try {
      const year = Number(req.body?.year) || new Date().getFullYear();
      const number = Number(req.body?.number) || 1;
      const issue = await storage.createIssue({
        year,
        number,
        title: req.body?.title,
        fontPresetId: req.body?.fontPresetId,
        paperGsm: req.body?.paperGsm ? Number(req.body.paperGsm) : undefined,
      });
      res.status(201).json(issue);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.get('/issues/:issueId', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const estimatedPages = estimateIssuePages(issue.articles);
    res.json({
      ...issue,
      estimatedPages,
      spineWidthMm: calculateSpineWidthMm(estimatedPages, issue.paperGsm),
      preflight: runIssuePreflight(issue),
    });
  });

  api.put('/issues/:issueId', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    const body = req.body as Partial<Issue>;
    if (typeof body.title === 'string') issue.title = body.title;
    if (typeof body.year === 'number') {
      issue.year = body.year;
      issue.volumeRoman = calculateVolumeRoman(body.year);
    }
    if (typeof body.number === 'number') issue.number = body.number;
    if (body.fontPresetId) issue.fontPresetId = body.fontPresetId;
    if (typeof body.paperGsm === 'number') issue.paperGsm = body.paperGsm;
    if (body.cover) issue.cover = { ...issue.cover, ...body.cover };
    if (body.colophon) issue.colophon = { ...issue.colophon, ...body.colophon };
    if (Array.isArray(body.articles)) issue.articles = body.articles;

    const saved = await storage.saveIssue(issue);
    res.json(saved);
  });

  api.delete('/issues/:issueId', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    const ok = await storage.deleteIssue(req.params.issueId);
    res.json({ ok });
  });

  api.post('/issues/:issueId/lock', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const locked = Boolean(req.body?.locked);
    issue.locked = locked;
    if (locked) {
      issue.lockedAt = new Date().toISOString();
      issue.lockedBy =
        typeof req.body?.lockedBy === 'string' && req.body.lockedBy.trim()
          ? req.body.lockedBy.trim()
          : 'Redaktor SSS';
    } else {
      issue.lockedAt = undefined;
      issue.lockedBy = undefined;
    }
    const saved = await storage.saveIssue(issue);
    res.json(saved);
  });

  api.get('/issues/:issueId/preflight', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const findings = runIssuePreflight(issue);
    res.json({
      errors: findings.filter((f) => f.severity === 'error').length,
      warnings: findings.filter((f) => f.severity === 'warning').length,
      infos: findings.filter((f) => f.severity === 'info').length,
      findings,
    });
  });

  // --- ARTICLES ---
  api.post('/issues/:issueId/articles', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    const now = new Date().toISOString();
    const article: Article = {
      id: `art-${uuidv4().slice(0, 8)}`,
      rubric: req.body?.rubric || 'Z DOMOVA',
      title: req.body?.title || 'Nový článok',
      subtitle: req.body?.subtitle || '',
      authors: req.body?.authors || '',
      lead: req.body?.lead || '',
      bodyHtml: req.body?.bodyHtml || '<p>Začnite písať alebo importujte text...</p>',
      language: req.body?.language || 'sk',
      images: [],
      status: req.body?.status || 'draft',
      order: issue.articles.length,
      notes: req.body?.notes || '',
      createdAt: now,
      updatedAt: now,
    };
    issue.articles.push(article);
    await storage.saveIssue(issue);
    res.status(201).json(article);
  });

  api.post('/issues/:issueId/articles/import', upload.single('file'), async (req, res) => {
    const issueId = String(req.params.issueId);
    const issue = await storage.getIssue(issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    if (!req.file) {
      res.status(400).json({ error: 'Chýba nahraný súbor (pole „file“).' });
      return;
    }
    try {
      const result = await importDocumentBuffer(
        storage,
        issue.id,
        req.file.buffer,
        Buffer.from(req.file.originalname, 'latin1').toString('utf8'),
        issue.articles.length,
      );
      issue.articles.push(result.article);
      await storage.saveIssue(issue);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.put('/issues/:issueId/articles/:articleId', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    const idx = issue.articles.findIndex((a) => a.id === req.params.articleId);
    if (idx === -1) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    const updated: Article = {
      ...issue.articles[idx],
      ...req.body,
      id: issue.articles[idx].id,
      updatedAt: new Date().toISOString(),
    };
    issue.articles[idx] = updated;
    await storage.saveIssue(issue);
    res.json(updated);
  });

  api.delete('/issues/:issueId/articles/:articleId', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    issue.articles = issue.articles
      .filter((a) => a.id !== req.params.articleId)
      .map((a, i) => ({ ...a, order: i }));
    await storage.saveIssue(issue);
    res.json({ ok: true });
  });

  api.post('/issues/:issueId/articles/:articleId/strip-formatting', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    const article = issue.articles.find((a) => a.id === req.params.articleId);
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    const cleaned = cleanArticleHtml(article.bodyHtml, article.images);
    article.bodyHtml = cleaned.bodyHtml;
    if (!article.lead && cleaned.lead) {
      article.lead = cleaned.lead;
    }
    article.updatedAt = new Date().toISOString();
    await storage.saveIssue(issue);
    res.json(article);
  });

  api.post('/issues/:issueId/articles/:articleId/fix-typography', async (req, res) => {
    const issueId = String(req.params.issueId);
    const issue = await storage.getIssue(issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    const articleId = String(req.params.articleId);
    const article = issue.articles.find((a) => a.id === articleId);
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    article.bodyHtml = fixHtmlTypography(article.bodyHtml, article.language || 'sk');
    article.title = fixHtmlTypography(article.title, article.language || 'sk');
    article.subtitle = fixHtmlTypography(article.subtitle, article.language || 'sk');
    article.lead = fixHtmlTypography(article.lead, article.language || 'sk');
    article.updatedAt = new Date().toISOString();
    await storage.saveIssue(issue);
    res.json(article);
  });

  // --- MEDIA ---
  api.post('/issues/:issueId/articles/:articleId/media', upload.single('file'), async (req, res) => {
    const issueId = String(req.params.issueId);
    const issue = await storage.getIssue(issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    if (!ensureUnlocked(issue, res)) return;
    const articleId = String(req.params.articleId);
    const article = issue.articles.find((a) => a.id === articleId);
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Chýba nahraný obrázok.' });
      return;
    }
    const origName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const asset = await processAndStoreMedia(
      storage,
      issue.id,
      req.file.buffer,
      origName,
      req.file.mimetype,
      article.id,
      article.images.length + 1,
    );
    article.images.push(asset);
    article.updatedAt = new Date().toISOString();
    await storage.saveIssue(issue);
    res.status(201).json(asset);
  });

  api.get('/issues/:issueId/media/:assetId/:variant', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const asset = issue.articles
      .flatMap((a) => a.images)
      .find((m) => m.id === req.params.assetId);
    if (!asset) {
      res.status(404).json({ error: 'Médium sa nenašlo.' });
      return;
    }
    // SVG sa VŽDY servuje ako originál bez kompresie!
    const useWeb = req.params.variant === 'web' && !asset.isSvg && Boolean(asset.webFilename);
    const filename = useWeb ? asset.webFilename! : asset.storedFilename;
    const buf = await storage.readMediaBuffer(issue.id, filename);
    if (!buf) {
      res.status(404).json({ error: 'Súbor na disku chýba.' });
      return;
    }
    res.setHeader('Content-Type', useWeb ? 'image/jpeg' : asset.mimeType);
    if (asset.isSvg) {
      res.setHeader('X-Spravodaj-Svg-Uncompressed', 'true');
    }
    res.send(buf);
  });

  // --- EXPORTS ---
  api.get('/issues/:issueId/export/typst', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    res.json(generateTypstFiles(issue));
  });

  api.get('/issues/:issueId/export/epub', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const buf = await generateEpub3Buffer(storage, issue);
    res.setHeader('Content-Type', 'application/epub+zip');
    res.setHeader('Content-Disposition', `attachment; filename="spravodaj-sss-${issue.slug}.epub"`);
    res.send(buf);
  });

  api.get('/issues/:issueId/articles/:articleId/export/docx', async (req, res) => {
    const issue = await storage.getIssue(String(req.params.issueId));
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const article = issue.articles.find((a) => a.id === String(req.params.articleId));
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    const buf = await generateArticleDocxBuffer(storage, issue, article);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    res.setHeader('Content-Disposition', `attachment; filename="clanok-${articleFileSlug(article)}.docx"`);
    res.send(buf);
  });

  api.get('/issues/:issueId/articles/:articleId/export/icml', async (req, res) => {
    const issue = await storage.getIssue(String(req.params.issueId));
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const article = issue.articles.find((a) => a.id === String(req.params.articleId));
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    const xml = generateArticleIcmlString(article);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="clanok-${articleFileSlug(article)}.icml"`);
    res.send(Buffer.from(xml, 'utf8'));
  });

  api.get('/issues/:issueId/articles/:articleId/export/md', async (req, res) => {
    const issue = await storage.getIssue(String(req.params.issueId));
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const article = issue.articles.find((a) => a.id === String(req.params.articleId));
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    const md = articleToMarkdown(article);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="clanok-${articleFileSlug(article)}.md"`);
    res.send(Buffer.from(md, 'utf8'));
  });

  api.get('/issues/:issueId/articles/:articleId/export/pdf', async (req, res) => {
    const issue = await storage.getIssue(String(req.params.issueId));
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const article = issue.articles.find((a) => a.id === String(req.params.articleId));
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    const mode = req.query.mode === 'print' ? 'print' : 'web';
    const hasTypst = await checkBinary('typst');
    if (!hasTypst) {
      res.status(501).json({
        error:
          'Na tomto serveri nie je nainštalovaná binárka Typst. Použite tlačidlo „PDF článku (155×227 mm)“ pre priamu tlač/uloženie do PDF v prehliadači, alebo stiahnite ZIP balík.',
      });
      return;
    }
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-art-typst-'));
    try {
      const singleIssue: Issue = { ...issue, articles: [article] };
      const typstFiles = generateTypstFiles(singleIssue);
      await fs.mkdir(path.join(tmpDir, 'typst'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'media'), { recursive: true });
      for (const [rel, txt] of Object.entries(typstFiles)) {
        await fs.writeFile(path.join(tmpDir, rel), txt, 'utf8');
      }
      for (const asset of article.images) {
        const buf = await storage.readMediaBuffer(issue.id, asset.storedFilename);
        if (buf) await fs.writeFile(path.join(tmpDir, 'media', asset.storedFilename), buf);
      }
      const rawPdf = path.join(tmpDir, 'out.pdf');
      await execFileAsync('typst', [
        'compile',
        '--root',
        tmpDir,
        '--input',
        `mode=${mode}`,
        path.join(tmpDir, 'typst/main.typ'),
        rawPdf,
      ]);
      const pdfBuf = await fs.readFile(rawPdf);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="clanok-${articleFileSlug(article)}-${mode}.pdf"`,
      );
      res.send(pdfBuf);
    } catch (err) {
      res.status(500).json({ error: `Chyba Typst kompilácie: ${(err as Error).message}` });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  api.get('/issues/:issueId/articles/:articleId/export/zip', async (req, res) => {
    const issue = await storage.getIssue(String(req.params.issueId));
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const article = issue.articles.find((a) => a.id === String(req.params.articleId));
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    const buf = await generateSingleArticleZip(storage, issue, article);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="clanok-${articleFileSlug(article)}.zip"`);
    res.send(buf);
  });

  api.get('/issues/:issueId/export/archive', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const buf = await generateOpenArchiveZip(storage, issue);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="spravodaj-sss-${issue.slug}-archive.zip"`);
    res.send(buf);
  });

  api.get('/issues/:issueId/export/pdf', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const mode = req.query.mode === 'print' ? 'print' : 'web';
    const hasTypst = await checkBinary('typst');
    if (!hasTypst) {
      res.status(501).json({
        error:
          'Na tomto serveri (napr. WebSupport shared hosting) nie je nainštalovaná binárka Typst. Použite buď okamžitý tlačový náhľad PDF v prehliadači, alebo stiahnite otvorený ZIP archív / 1-klik GitHub Sync pre automatický CMYK PDF/X-4 build.',
      });
      return;
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spravodaj-typst-'));
    try {
      const typstFiles = generateTypstFiles(issue);
      await fs.mkdir(path.join(tmpDir, 'typst'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'media'), { recursive: true });
      for (const [rel, txt] of Object.entries(typstFiles)) {
        await fs.writeFile(path.join(tmpDir, rel), txt, 'utf8');
      }
      for (const asset of issue.articles.flatMap((a) => a.images)) {
        const buf = await storage.readMediaBuffer(issue.id, asset.storedFilename);
        if (buf) await fs.writeFile(path.join(tmpDir, 'media', asset.storedFilename), buf);
      }
      const rawPdf = path.join(tmpDir, 'out.pdf');
      await execFileAsync('typst', [
        'compile',
        '--root',
        tmpDir,
        '--input',
        `mode=${mode}`,
        path.join(tmpDir, 'typst/main.typ'),
        rawPdf,
      ]);
      const pdfBuf = await fs.readFile(rawPdf);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="spravodaj-sss-${issue.slug}-${mode}.pdf"`);
      res.send(pdfBuf);
    } catch (err) {
      res.status(500).json({ error: `Chyba Typst kompilácie: ${(err as Error).message}` });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  // --- SPELLCHECK (SK priority + CZ fallback) ---
  api.post('/spellcheck', (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const language =
      req.body?.language === 'cs' || req.body?.language === 'hu' ? req.body.language : 'sk';
    const findings = checkTextSpellingAndTypography(text, language);
    res.json({
      language,
      count: findings.length,
      findings,
    });
  });

  api.get('/spellcheck/suggest', (req, res) => {
    const word = typeof req.query.word === 'string' ? req.query.word.trim() : '';
    const language =
      req.query.language === 'cs' || req.query.language === 'hu' ? req.query.language : 'sk';
    const suggestions = word ? suggestWord(word, language) : [];
    res.json({ word, language, suggestions });
  });

  api.post('/spellcheck/ignore', (req, res) => {
    const word = typeof req.body?.word === 'string' ? req.body.word.trim() : '';
    if (!word) {
      res.status(400).json({ error: 'Chýba slovo na pridanie do slovníka.' });
      return;
    }
    const words = addCustomWord(word);
    res.json({ ok: true, word, customCount: words.length });
  });

  api.get('/spellcheck/dictionary', (_req, res) => {
    res.json({ words: getCustomWords() });
  });

  // --- AI ASSISTANT ---
  api.post('/ai/selection', async (req, res) => {
    try {
      const provider =
        req.body?.provider === 'openai' || req.body?.provider === 'openrouter'
          ? req.body.provider
          : 'gemini';
      const result = await runAiSelectionTransform({
        provider,
        apiKey: req.body?.apiKey,
        model: req.body?.model,
        selectedText: typeof req.body?.selectedText === 'string' ? req.body.selectedText : '',
        instruction: typeof req.body?.instruction === 'string' ? req.body.instruction : '',
        language:
          req.body?.language === 'cs' || req.body?.language === 'hu' ? req.body.language : 'sk',
        articleTitle: typeof req.body?.articleTitle === 'string' ? req.body.articleTitle : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.post('/issues/:issueId/ai', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    const article = issue.articles.find((a) => a.id === req.body?.articleId);
    if (!article) {
      res.status(404).json({ error: 'Článok sa nenašiel.' });
      return;
    }
    try {
      const result = await runAiEditor(article, req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- GITHUB SYNC ---
  api.post('/issues/:issueId/sync/github', async (req, res) => {
    const issue = await storage.getIssue(req.params.issueId);
    if (!issue) {
      res.status(404).json({ error: 'Číslo sa nenašlo.' });
      return;
    }
    try {
      const result = await syncIssueToGitHub(storage, issue, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.use('/api/v1', api);

  // Statické servírovanie produkčného React buildu (WebSupport)
  const clientDist = path.resolve(__dirname, '../../client/dist');
  app.use(
    '/assets',
    express.static(path.join(clientDist, 'assets'), {
      maxAge: '1y',
      immutable: true,
    }),
  );
  app.use(
    express.static(clientDist, {
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );
  app.get('*', async (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
      next();
      return;
    }
    if (/\.(ico|txt|png|jpg|jpeg|svg|webp|js|css|map|woff2?|xml|json)$/i.test(req.path)) {
      res.status(404).end();
      return;
    }
    try {
      const indexPath = path.join(clientDist, 'index.html');
      await fs.access(indexPath);
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexPath);
    } catch {
      res.status(200).send('Spravodaj SSS API beží. Spustite frontend dev server alebo `npm run build`.');
    }
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3055;
  const storage = new StorageService();
  await storage.init();
  const auth = new AuthService(storage.dataDir);
  await auth.init();
  const app = createApp(storage, auth);
  const server = http.createServer(app);
  attachCollabWebSocket(server);

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${port} je už obsadený. Nastavte iný port cez env premennú PORT (napr. PORT=3056 npm run dev).`);
      process.exit(1);
    }
    throw err;
  });

  server.listen(port, () => {
    console.log(`Spravodaj SSS API + Yjs WS beží na http://localhost:${port}`);
  });
}
