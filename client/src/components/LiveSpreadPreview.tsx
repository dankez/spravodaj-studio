import { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, Printer, Scissors } from 'lucide-react';
import {
  getFontPreset,
  type Article,
  type ArticleComment,
  type Issue,
  type MediaAsset,
} from '@spravodaj/shared';
import { api } from '../api.js';
import { sanitizeHtml } from '../sanitize.js';
import type { CommentDraft } from './CommentsPanel.js';

interface Props {
  issue: Issue;
  singleArticleOnly?: boolean;
  locked?: boolean;
  activeCommentId?: string | null;
  focusCommentRequest?: { id: string; seq: number } | null;
  onStartComment?: (draft: CommentDraft, articleId?: string) => void;
  onSelectComment?: (commentId: string, articleId?: string) => void;
}

function normalizeWithMap(raw: string): { norm: string; toRaw: number[] } {
  const chars: string[] = [];
  const toRaw: number[] = [];
  let inSpace = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (/\s/.test(ch)) {
      if (!inSpace && chars.length > 0) {
        chars.push(' ');
        toRaw.push(i);
        inSpace = true;
      }
    } else {
      chars.push(ch);
      toRaw.push(i);
      inSpace = false;
    }
  }
  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    toRaw.pop();
  }
  return { norm: chars.join(''), toRaw };
}

function findTextMatchRange(fullText: string, rawQuote: string): [number, number] | null {
  const quote = rawQuote.trim();
  if (!quote) return null;

  const exactIdx = fullText.indexOf(quote);
  if (exactIdx !== -1) {
    return [exactIdx, exactIdx + quote.length];
  }

  const { norm, toRaw } = normalizeWithMap(fullText);
  const normQuote = quote.replace(/\s+/g, ' ').trim();
  if (normQuote) {
    const normIdx = norm.indexOf(normQuote);
    if (normIdx !== -1) {
      const startRaw = toRaw[normIdx];
      const endNormIdx = normIdx + normQuote.length - 1;
      const endRaw = (toRaw[endNormIdx] ?? startRaw) + 1;
      if (endRaw > startRaw) return [startRaw, endRaw];
    }

    const prefix = normQuote.slice(0, Math.min(normQuote.length, 48));
    if (prefix.length >= 4) {
      const pIdx = norm.indexOf(prefix);
      if (pIdx !== -1) {
        const startRaw = toRaw[pIdx];
        const endNormIdx = Math.min(norm.length - 1, pIdx + normQuote.length - 1);
        const endRaw = Math.min(fullText.length, (toRaw[endNormIdx] ?? startRaw) + 1);
        if (endRaw > startRaw) return [startRaw, endRaw];
      }
    }
  }

  return null;
}

const BLOCK_TAG_SELECTOR = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th,figcaption';

/**
 * Vloží zvýraznenie komentárov (`<mark class="sss-comment-highlight">`) len do
 * zobrazeného náhľadu — nikdy nemodifikuje `article.bodyHtml` ani tlačený výstup.
 */
function injectCommentHighlightsIntoHtml(
  sanitizedHtml: string,
  articleId: string,
  comments: ArticleComment[] | undefined,
  activeCommentId?: string | null,
): string {
  if (!comments?.length || typeof document === 'undefined' || !sanitizedHtml) {
    return sanitizedHtml;
  }

  const container = document.createElement('div');
  container.innerHTML = sanitizedHtml;

  for (const comment of comments) {
    const quote = (comment.quote || '').trim();
    if (!quote) continue;

    const nodes: Array<{ node: Text; start: number; end: number }> = [];
    let fullText = '';
    let prevBlock: Element | null = null;

    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      const textNode = current as Text;
      const parentEl = textNode.parentElement;
      if (textNode.nodeValue && textNode.nodeValue.length > 0 && !parentEl?.closest('mark[data-comment-id]')) {
        const block = parentEl?.closest(BLOCK_TAG_SELECTOR) ?? null;
        if (prevBlock && block && block !== prevBlock && fullText.length > 0 && !/\s$/.test(fullText)) {
          fullText += ' ';
        }
        prevBlock = block;
        const start = fullText.length;
        fullText += textNode.nodeValue;
        nodes.push({ node: textNode, start, end: fullText.length });
      }
      current = walker.nextNode();
    }

    const range = findTextMatchRange(fullText, quote);
    if (!range) continue;
    const [matchStart, matchEnd] = range;

    const isActive = comment.id === activeCommentId;
    const isResolved = comment.status === 'done' || comment.status === 'rejected';
    const classes = ['sss-comment-highlight'];
    if (isResolved) classes.push('sss-comment-highlight-resolved');
    if (isActive) classes.push('sss-comment-highlight-active');
    const className = classes.join(' ');
    const title = `${comment.author}: ${comment.text}`;

    // Spracovať od konca, aby splitText nezneplatnil predchádzajúce pozície
    for (let i = nodes.length - 1; i >= 0; i--) {
      const entry = nodes[i];
      if (entry.end <= matchStart || entry.start >= matchEnd) continue;
      const localStart = Math.max(0, matchStart - entry.start);
      const localEnd = Math.min(entry.node.nodeValue?.length ?? 0, matchEnd - entry.start);
      if (localEnd <= localStart) continue;

      let target = entry.node;
      if (localEnd < (target.nodeValue?.length ?? 0)) {
        target.splitText(localEnd);
      }
      if (localStart > 0) {
        target = target.splitText(localStart);
      }
      const mark = document.createElement('mark');
      mark.className = className;
      mark.setAttribute('data-comment-id', comment.id);
      mark.setAttribute('data-article-id', articleId);
      mark.setAttribute('title', title);
      target.parentNode?.insertBefore(mark, target);
      mark.appendChild(target);
    }
  }

  return container.innerHTML;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type PreviewSegment =
  | { kind: 'html'; html: string }
  | { kind: 'fullBleed'; asset: MediaAsset };

/**
 * Defenzívne rozbalí prípadné staré layoutové tabuľky v náhľade, aby sa okolo
 * stĺpcov textu nikdy nekreslili čiary ani rámčeky.
 */
function unwrapLayoutTablesForPreview(html: string): string {
  return html.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (full, inner: string) => {
    const plainCells = Array.from(inner.matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)).map(
      (m) => m[1],
    );
    const rowCount = (inner.match(/<tr\b/gi) || []).length;
    const hasHeading = plainCells.some((cell) => /<(?:h1|h2|h3|figure|img)\b/i.test(cell));
    // Jednoriadkové tabuľky s dlhým textom sú Word layout tabuľky (aj keď majú <th>)
    const isSingleRowLong =
      rowCount === 1 &&
      plainCells.some((cell) => {
        const textLen = cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;
        const pCount = (cell.match(/<p\b/gi) || []).length;
        return textLen > 120 || pCount >= 2;
      });
    // Skutočné dátové tabuľky (s <thead> alebo <th> a ≥ 2 riadkami) vždy zachovať
    if (!hasHeading && !isSingleRowLong && rowCount >= 2 && /<(?:thead|th)\b/i.test(inner)) {
      return full;
    }
    const isLayout = plainCells.some((cell) => {
      const textLen = cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;
      const pCount = (cell.match(/<p\b/gi) || []).length;
      return textLen > 260 || (plainCells.length <= 2 && pCount >= 2);
    });
    if (!hasHeading && !isSingleRowLong && !isLayout) return full;
    return plainCells
      .map((cell) => {
        const trimmed = cell.trim();
        if (!trimmed) return '';
        return /<(?:p|h[1-6]|ul|ol|blockquote|figure)\b/i.test(trimmed)
          ? trimmed
          : `<p>${trimmed}</p>`;
      })
      .join('\n');
  });
}

function buildArticlePreviewSegments(
  issueId: string,
  article: Article,
): { segments: PreviewSegment[]; trailingAssets: MediaAsset[] } {
  const imageById = new Map(article.images.map((m) => [m.id, m]));
  const placedIds = new Set<string>();
  const segments: PreviewSegment[] = [];

  const cleaned = unwrapLayoutTablesForPreview((article.bodyHtml || '').replace(/<img[^>]*>/gi, ''));
  const figRegex = /<figure\b[^>]*data-asset-id="([^"]+)"[^>]*>[\s\S]*?<\/figure>/gi;

  let lastIndex = 0;
  let currentHtml = '';
  let match: RegExpExecArray | null;

  while ((match = figRegex.exec(cleaned)) !== null) {
    currentHtml += cleaned.slice(lastIndex, match.index);
    const id = match[1];
    const asset = imageById.get(id);
    if (asset) {
      placedIds.add(asset.id);
      if (asset.placement === 'full-bleed') {
        if (currentHtml.trim()) {
          segments.push({ kind: 'html', html: currentHtml });
          currentHtml = '';
        }
        segments.push({ kind: 'fullBleed', asset });
      } else {
        const src = api.mediaUrl(issueId, asset.id, asset.isSvg ? 'raw' : 'web');
        const cls = asset.placement === 'col2' ? 'sss-inline-fig-col2' : 'sss-inline-fig-col1';
        const caption = [asset.caption, asset.credit].filter(Boolean).map(escapeHtml).join(' ');
        currentHtml += `<figure class="sss-inline-fig ${cls}"><img src="${src}" alt="${escapeHtml(asset.caption || asset.filename)}" />${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
      }
    }
    lastIndex = match.index + match[0].length;
  }

  currentHtml += cleaned.slice(lastIndex);
  if (currentHtml.trim()) {
    segments.push({ kind: 'html', html: currentHtml });
  }

  const trailingAssets = article.images.filter((m) => !placedIds.has(m.id));
  return { segments, trailingAssets };
}

export function LiveSpreadPreview({
  issue,
  singleArticleOnly = false,
  locked = false,
  activeCommentId = null,
  focusCommentRequest = null,
  onStartComment,
  onSelectComment,
}: Props) {
  const [showBleed, setShowBleed] = useState(false);
  const [selectionPill, setSelectionPill] = useState<{
    x: number;
    y: number;
    quote: string;
    articleId: string;
  } | null>(null);
  const previewRootRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const preset = getFontPreset(issue.fontPresetId);

  useEffect(() => {
    if (!focusCommentRequest?.id) return;
    const root = previewRootRef.current;
    if (!root) return;
    const selectorId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(focusCommentRequest.id)
        : focusCommentRequest.id.replace(/["\\]/g, '\\$&');
    const target = root.querySelector<HTMLElement>(`[data-comment-id="${selectorId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusCommentRequest]);

  useEffect(() => {
    if (!selectionPill) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (pillRef.current?.contains(e.target as Node)) return;
      setSelectionPill(null);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [selectionPill]);

  const updateSelectionPill = () => {
    if (locked || !onStartComment) {
      setSelectionPill(null);
      return;
    }
    const root = previewRootRef.current;
    const sel = window.getSelection();
    if (!root || !sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionPill(null);
      return;
    }
    const quote = sel.toString().replace(/\s+/g, ' ').trim();
    if (quote.length < 2) {
      setSelectionPill(null);
      return;
    }
    const anchorEl =
      sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement ?? null;
    if (!anchorEl || !root.contains(anchorEl)) {
      setSelectionPill(null);
      return;
    }
    const articleSection = anchorEl.closest<HTMLElement>('[data-preview-article-id]');
    const articleId = articleSection?.getAttribute('data-preview-article-id') || '';
    if (!articleId) {
      setSelectionPill(null);
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelectionPill(null);
      return;
    }
    setSelectionPill({
      x: Math.min(Math.max(rect.left + rect.width / 2, 72), window.innerWidth - 72),
      y: Math.max(56, rect.top - 42),
      quote,
      articleId,
    });
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSelectComment) return;
    const selText = window.getSelection()?.toString().trim() ?? '';
    if (selText.length > 0) return;
    const mark = (e.target as HTMLElement).closest<HTMLElement>('[data-comment-id]');
    if (!mark) return;
    const cid = mark.getAttribute('data-comment-id');
    const aid = mark.getAttribute('data-article-id') || undefined;
    if (cid) {
      onSelectComment(cid, aid);
    }
  };

  let runningPageNum = singleArticleOnly ? 0 : 1;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-stone-200">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-stone-300 bg-white px-4 py-2">
        <div className="text-xs text-stone-600">
          <span className="font-bold text-stone-900">1:1 Náhľad Spravodaj SSS</span> · Formát{' '}
          <span className="font-mono">155 × 227 mm</span> · Okraje{' '}
          <span className="font-mono">12/8 mm</span> · 2 stĺpce (
          <span className="font-mono">65,5 + 4 + 65,5 mm</span>) · Font:{' '}
          <span className="font-semibold">{preset.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowBleed((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold ${
              showBleed
                ? 'border-sss-700 bg-sss-50 text-sss-800'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            {showBleed ? 'Skryť spadávku 3 mm' : 'Zobraziť spadávku 3 mm'}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded bg-sss-700 px-3 py-1 text-xs font-semibold text-white hover:bg-sss-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Tlačiť / Uložiť PDF
          </button>
        </div>
      </div>

      <div
        ref={previewRootRef}
        data-split-scroll="right"
        className="print-only-container flex-1 overflow-auto p-6"
        onMouseUp={updateSelectionPill}
        onKeyUp={updateSelectionPill}
        onScroll={() => {
          if (selectionPill) setSelectionPill(null);
        }}
        onClick={handlePreviewClick}
      >
        <div className="mx-auto flex flex-col items-center gap-8">
          {/* Úvodná strana s tirážou a obsahom (skrytá v Simple móde pre 1 článok) */}
          {!singleArticleOnly && (
          <section
            className={`sss-page-sheet flex flex-col justify-between ${showBleed ? 'with-bleed border border-dashed border-red-400' : ''}`}
            style={{
              fontFamily: preset.bodyFont,
              padding: showBleed ? '13.8mm 11mm 15mm 15mm' : '10.8mm 8mm 12mm 12mm',
            }}
          >
            <div>
              <div className="border-b border-stone-900 pb-2" style={{ fontFamily: preset.monoFont }}>
                <div className="text-xl font-bold tracking-wider">SPRAVODAJ</div>
                <div className="text-[8.5pt] tracking-wide text-stone-700">
                  slovenskej speleologickej spoločnosti
                </div>
              </div>
              <div
                className="mt-2 text-[8pt] font-semibold text-stone-600"
                style={{ fontFamily: preset.sansFont }}
              >
                Ročník {issue.volumeRoman} · Číslo {issue.number}/{issue.year} ·{' '}
                {issue.colophon.registration}
              </div>

              <h2
                className="mt-5 border-b border-stone-300 pb-1 text-[9pt] font-bold uppercase tracking-wider"
                style={{ fontFamily: preset.sansFont }}
              >
                Obsah čísla
              </h2>
              <ul className="mt-2 space-y-1.5 text-[8.5pt]">
                {issue.articles.map((art, idx) => (
                  <li key={art.id} className="flex items-baseline justify-between gap-2">
                    <span>
                      <span
                        className="mr-1.5 text-[7pt] font-bold uppercase text-stone-500"
                        style={{ fontFamily: preset.sansFont }}
                      >
                        {art.rubric}
                      </span>
                      <span className="font-semibold">{art.title}</span>
                      {art.authors && (
                        <span className="italic text-stone-600"> — {art.authors}</span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-[7.5pt] text-stone-500">
                      {idx + 2}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-stone-300 pt-2 text-[6.8pt] leading-snug text-stone-600">
              <div>
                <strong>Vydavateľ:</strong> {issue.colophon.publisher}, {issue.colophon.address}
              </div>
              <div>
                <strong>Hlavný redaktor:</strong> {issue.colophon.chiefEditor} ·{' '}
                <strong>Sadzba:</strong> {issue.colophon.typesetting}
              </div>
              <div>
                <strong>Náklad:</strong> {issue.colophon.circulation} · {issue.colophon.note}
              </div>
              <div
                className="mt-2 flex items-center justify-between border-t border-stone-500 pt-1 text-[7.5pt]"
                style={{ fontFamily: preset.sansFont }}
              >
                <span>
                  Spravodaj SSS {issue.number}/{issue.year}
                </span>
                <span className="font-bold">1</span>
              </div>
            </div>
          </section>
          )}

          {/* Strany článkov */}
          {issue.articles.flatMap((art) => {
            const { segments, trailingAssets } = buildArticlePreviewSegments(issue.id, art);
            const trailingGrid = trailingAssets.filter((m) => m.placement !== 'full-bleed');
            const trailingFullBleed = trailingAssets.filter((m) => m.placement === 'full-bleed');
            const pages: JSX.Element[] = [];

            const renderHeaderFooter = (pageNum: number, isFirst: boolean, bodyNode: JSX.Element) => {
              const isOdd = pageNum % 2 === 1;
              const padLeft = (isOdd ? 12 : 8) + (showBleed ? 3 : 0);
              const padRight = (isOdd ? 8 : 12) + (showBleed ? 3 : 0);
              const padTop = 10.8 + (showBleed ? 3 : 0);
              const padBottom = 12 + (showBleed ? 3 : 0);

              return (
                <section
                  key={`${art.id}-p-${pageNum}`}
                  data-preview-article-id={art.id}
                  className={`sss-page-sheet flex flex-col justify-between ${showBleed ? 'with-bleed border border-dashed border-red-400' : ''}`}
                  style={{
                    fontFamily: preset.bodyFont,
                    padding: `${padTop}mm ${padRight}mm ${padBottom}mm ${padLeft}mm`,
                  }}
                >
                  <div>
                    <div
                      className={`border-b border-stone-900 pb-0.5 text-[7pt] font-semibold uppercase tracking-[0.09em] text-stone-600 ${
                        isOdd ? 'text-right' : 'text-left'
                      }`}
                      style={{ fontFamily: preset.sansFont }}
                    >
                      {art.rubric || 'Z DOMOVA'}
                    </div>
                    {isFirst && (
                      <div className="mt-2.5 mb-2">
                        <h1 className="text-[14.5pt] font-bold leading-tight text-stone-950">
                          {art.title}
                        </h1>
                        {art.subtitle && (
                          <div className="mt-1 text-[9.5pt] italic text-stone-700">
                            {art.subtitle}
                          </div>
                        )}
                        {art.authors && (
                          <div
                            className="mt-1 text-[8pt] font-semibold text-stone-800"
                            style={{ fontFamily: preset.sansFont }}
                          >
                            {art.authors}
                          </div>
                        )}
                        {art.lead && (
                          <p
                            className="mt-1.5 text-[8.5pt] font-semibold leading-snug text-stone-800"
                            dangerouslySetInnerHTML={{
                              __html: injectCommentHighlightsIntoHtml(
                                sanitizeHtml(escapeHtml(art.lead)),
                                art.id,
                                art.comments,
                                activeCommentId,
                              ),
                            }}
                          />
                        )}
                      </div>
                    )}
                    {bodyNode}
                  </div>
                  <div
                    className="mt-4 flex items-center justify-between border-t border-stone-500 pt-1 text-[7.5pt] text-stone-700"
                    style={{ fontFamily: preset.sansFont }}
                  >
                    {isOdd ? (
                      <>
                        <span>
                          Spravodaj SSS {issue.number}/{issue.year}
                        </span>
                        <span className="font-bold">{pageNum}</span>
                      </>
                    ) : (
                      <>
                        <span className="font-bold">{pageNum}</span>
                        <span>
                          Spravodaj SSS {issue.number}/{issue.year}
                        </span>
                      </>
                    )}
                  </div>
                </section>
              );
            };

            const renderFullBleedPage = (asset: MediaAsset, pageNum: number) => {
              const src = api.mediaUrl(issue.id, asset.id, asset.isSvg ? 'raw' : 'web');
              return (
                <section
                  key={`${art.id}-fb-${asset.id}-${pageNum}`}
                  className={`sss-page-sheet overflow-hidden ${showBleed ? 'with-bleed border border-dashed border-red-400' : ''}`}
                  style={{ padding: 0, height: showBleed ? '233mm' : '227mm' }}
                >
                  <img
                    src={src}
                    alt={asset.caption || asset.filename}
                    className="h-full w-full object-cover"
                  />
                  {(asset.caption || asset.credit) && (
                    <div
                      className="absolute inset-x-0 bottom-0 bg-black/60 px-4 py-2 text-[7.2pt] italic text-white"
                      style={{ fontFamily: preset.sansFont }}
                    >
                      {asset.caption} {asset.credit && <span>{asset.credit}</span>}
                    </div>
                  )}
                </section>
              );
            };

            let emittedFirstHeader = false;
            segments.forEach((seg, sIdx) => {
              runningPageNum += 1;
              if (seg.kind === 'fullBleed') {
                pages.push(renderFullBleedPage(seg.asset, runningPageNum));
              } else {
                const isLastHtml =
                  sIdx === segments.length - 1 ||
                  segments.slice(sIdx + 1).every((s) => s.kind === 'fullBleed');
                const isFirst = !emittedFirstHeader;
                emittedFirstHeader = true;
                pages.push(
                  renderHeaderFooter(
                    runningPageNum,
                    isFirst,
                    <>
                      <div
                        className="sss-two-col text-[8.4pt] leading-[1.35]"
                        lang={art.language || 'sk'}
                        dangerouslySetInnerHTML={{
                          __html: injectCommentHighlightsIntoHtml(
                            sanitizeHtml(seg.html),
                            art.id,
                            art.comments,
                            activeCommentId,
                          ),
                        }}
                      />
                      {isLastHtml && trailingGrid.length > 0 && (
                        <div className="mt-3 grid grid-cols-2 gap-[4mm]">
                          {trailingGrid.map((img) => {
                            const spanFull = img.placement === 'col2';
                            const src = api.mediaUrl(issue.id, img.id, img.isSvg ? 'raw' : 'web');
                            return (
                              <figure
                                key={img.id}
                                className={spanFull ? 'col-span-2' : 'col-span-1'}
                              >
                                <img
                                  src={src}
                                  alt={img.caption || img.filename}
                                  className="w-full rounded-[1px] border border-stone-200 bg-white"
                                />
                                {(img.caption || img.credit) && (
                                  <figcaption
                                    className="mt-1 text-[7pt] italic leading-tight text-stone-700"
                                    style={{ fontFamily: preset.sansFont }}
                                  >
                                    {img.caption} {img.credit && <span>{img.credit}</span>}
                                  </figcaption>
                                )}
                              </figure>
                            );
                          })}
                        </div>
                      )}
                    </>,
                  ),
                );
              }
            });

            if (segments.length === 0) {
              runningPageNum += 1;
              pages.push(
                renderHeaderFooter(
                  runningPageNum,
                  true,
                  <div className="text-[8.4pt] text-stone-600">Prázdny článok</div>,
                ),
              );
            }

            for (const fb of trailingFullBleed) {
              runningPageNum += 1;
              pages.push(renderFullBleedPage(fb, runningPageNum));
            }

            return pages;
          })}
        </div>
      </div>

      {selectionPill && onStartComment && !locked && (
        <div
          ref={pillRef}
          className="no-print fixed z-50 -translate-x-1/2"
          style={{ left: selectionPill.x, top: selectionPill.y }}
        >
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={() => {
              onStartComment(
                { quote: selectionPill.quote, from: 0, to: 0 },
                selectionPill.articleId,
              );
              setSelectionPill(null);
              window.getSelection()?.removeAllRanges();
            }}
            className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 shadow-lg transition hover:scale-105 hover:bg-amber-100"
            title="Pridať komentár k označenému textu"
            aria-label="Pridať komentár k označenému textu"
          >
            <MessageSquarePlus className="h-3 w-3" />
            Komentár
          </button>
        </div>
      )}
    </div>
  );
}
