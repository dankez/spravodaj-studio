import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { ArticleComment } from '@spravodaj/shared';

export const wordCommentPluginKey = new PluginKey<{
  comments: ArticleComment[];
  activeId: string | null;
  decorations: DecorationSet;
}>('wordComment');

/**
 * Nájde presný rozsah [from, to] v ProseMirror dokumente podľa quote (alebo pozície hint).
 */
export function findCommentRange(
  doc: PmNode,
  comment: Pick<ArticleComment, 'quote' | 'from' | 'to'>,
): { from: number; to: number } | null {
  const quote = (comment.quote || '').trim();
  const maxPos = doc.content.size;

  // 1. Ak sedí pôvodná pozícia hint s textom quote, použi ju hneď
  if (
    quote &&
    typeof comment.from === 'number' &&
    typeof comment.to === 'number' &&
    comment.from >= 0 &&
    comment.to > comment.from &&
    comment.to <= maxPos
  ) {
    try {
      const slice = doc.textBetween(comment.from, comment.to, ' ');
      if (slice.trim() === quote) {
        return { from: comment.from, to: comment.to };
      }
    } catch {
      // fall through to search
    }
  }

  // 2. Vyhľadaj zhodný text quote v textových uzloch dokumentu
  if (quote) {
    const candidates: Array<{ from: number; to: number }> = [];
    const snippet = quote.length > 160 ? quote.slice(0, 160) : quote;
    doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      const idx = node.text.indexOf(snippet);
      if (idx !== -1) {
        candidates.push({ from: pos + idx, to: pos + idx + snippet.length });
      }
    });
    if (candidates.length > 0) {
      if (typeof comment.from === 'number') {
        candidates.sort(
          (a, b) => Math.abs(a.from - comment.from!) - Math.abs(b.from - comment.from!),
        );
      }
      return candidates[0];
    }

    // 3. Fallback: normalizovať medzery/zalomenia a nájsť zhodu naprieč inline formátovaním v jednom bloku
    const normalizeBlock = (raw: string): { norm: string; toRaw: number[] } => {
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
    };

    let found: { from: number; to: number } | null = null;
    const normQuote = quote.replace(/\s+/g, ' ').trim();
    const prefix = normQuote.slice(0, Math.min(normQuote.length, 48));
    doc.descendants((node, pos) => {
      if (found || !node.isBlock || !node.isTextblock) return;
      const blockText = node.textContent;
      const { norm, toRaw } = normalizeBlock(blockText);
      const exactNormIdx = norm.indexOf(normQuote);
      if (exactNormIdx !== -1) {
        const startRaw = toRaw[exactNormIdx];
        const endRaw = (toRaw[exactNormIdx + normQuote.length - 1] ?? startRaw) + 1;
        const start = pos + 1 + startRaw;
        const end = Math.min(pos + 1 + blockText.length, pos + 1 + endRaw);
        if (end > start) {
          found = { from: start, to: end };
          return;
        }
      }
      if (prefix.length >= 4) {
        const pIdx = norm.indexOf(prefix);
        if (pIdx !== -1) {
          const startRaw = toRaw[pIdx];
          const endNormIdx = Math.min(norm.length - 1, pIdx + normQuote.length - 1);
          const endRaw = (toRaw[endNormIdx] ?? startRaw) + 1;
          const start = pos + 1 + startRaw;
          const end = Math.min(pos + 1 + blockText.length, pos + 1 + endRaw);
          if (end > start) {
            found = { from: start, to: end };
          }
        }
      }
    });
    if (found) return found;
  }

  // 4. Posledný fallback na uloženú pozíciu (ak sa rozsah zmenšil/upravil)
  if (
    typeof comment.from === 'number' &&
    typeof comment.to === 'number' &&
    comment.from >= 1 &&
    comment.to > comment.from &&
    comment.to <= maxPos
  ) {
    return { from: comment.from, to: comment.to };
  }

  return null;
}

function buildCommentDecorations(
  doc: PmNode,
  comments: ArticleComment[],
  activeId: string | null,
): DecorationSet {
  if (!comments || comments.length === 0) return DecorationSet.empty;

  const decorations: Decoration[] = [];
  for (const comment of comments) {
    const range = findCommentRange(doc, comment);
    if (!range || range.to <= range.from) continue;
    const isActive = comment.id === activeId;
    const isResolved = comment.status === 'done' || comment.status === 'rejected';
    const classes = ['sss-comment-highlight'];
    if (isResolved) classes.push('sss-comment-highlight-resolved');
    if (isActive) classes.push('sss-comment-highlight-active');

    decorations.push(
      Decoration.inline(range.from, range.to, {
        class: classes.join(' '),
        'data-comment-id': comment.id,
        title: `${comment.author}: ${comment.text}`,
      }),
    );
  }

  return DecorationSet.create(doc, decorations);
}

export const WordCommentExtension = Extension.create({
  name: 'wordComment',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: wordCommentPluginKey,
        state: {
          init: () => ({
            comments: [] as ArticleComment[],
            activeId: null as string | null,
            decorations: DecorationSet.empty,
          }),
          apply(tr, prev) {
            const meta = tr.getMeta(wordCommentPluginKey) as
              | { comments?: ArticleComment[]; activeId?: string | null }
              | undefined;
            const comments = meta?.comments !== undefined ? meta.comments : prev.comments;
            const activeId = meta?.activeId !== undefined ? meta.activeId : prev.activeId;
            if (meta || tr.docChanged) {
              return {
                comments,
                activeId,
                decorations: buildCommentDecorations(tr.doc, comments, activeId),
              };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return wordCommentPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
