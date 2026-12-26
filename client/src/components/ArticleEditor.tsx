import { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import ImageExtension from '@tiptap/extension-image';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Sparkles,
  ImagePlus,
  Trash2,
  Wand2,
  ShieldCheck,
  AlertTriangle,
  SpellCheck,
  Eraser,
  CornerDownLeft,
  Undo2,
  Redo2,
  IndentIncrease,
  IndentDecrease,
  MessageSquarePlus,
  X,
} from 'lucide-react';
import {
  SPRAVODAJ_RUBRICS,
  calculateAssetDpi,
  type Article,
  type ImagePlacement,
  type MediaAsset,
} from '@spravodaj/shared';
import { api, type LintFinding } from '../api.js';
import { WordLintExtension, wordLintPluginKey } from './WordLintExtension.js';
import {
  WordCommentExtension,
  findCommentRange,
  wordCommentPluginKey,
} from './WordCommentExtension.js';
import type { CommentDraft } from './CommentsPanel.js';
import { InlineAiMenu } from './InlineAiMenu.js';
import { SssFigureExtension, type SssFigureStorage } from './SssFigureExtension.js';
import { ArticleExportMenu } from './ArticleExportMenu.js';

interface ActiveLintPopover {
  finding: LintFinding;
  from: number;
  to: number;
  x: number;
  y: number;
}

interface SelectionAiState {
  from: number;
  to: number;
  text: string;
  x: number;
  y: number;
}

interface Props {
  issueId: string;
  article: Article;
  locked?: boolean;
  onChange: (patch: Partial<Article>) => void;
  onStripFormatting: () => Promise<void>;
  onFixTypography: () => Promise<void>;
  onUploadMedia: (file: File) => Promise<void>;
  onOpenAi: () => void;
  onPrintPdf?: () => void;
  activeCommentId?: string | null;
  focusCommentRequest?: { id: string; seq: number } | null;
  onStartComment?: (draft: CommentDraft) => void;
  onSelectComment?: (commentId: string) => void;
}

export function ArticleEditor({
  issueId,
  article,
  locked = false,
  onChange,
  onStripFormatting,
  onFixTypography,
  onUploadMedia,
  onOpenAi,
  onPrintPdf,
  activeCommentId = null,
  focusCommentRequest = null,
  onStartComment,
  onSelectComment,
}: Props) {
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const lastArticleIdRef = useRef(article.id);
  const skipNextUpdateRef = useRef(false);
  const spellTimerRef = useRef<number | null>(null);
  const aiExpandedRef = useRef(false);
  const [lintEnabled, setLintEnabled] = useState(true);
  const [lintFindings, setLintFindings] = useState<LintFinding[]>([]);
  const [popover, setPopover] = useState<ActiveLintPopover | null>(null);
  const [selectionAi, setSelectionAi] = useState<SelectionAiState | null>(null);

  const editor = useEditor({
    editable: !locked,
    extensions: [
      StarterKit,
      ImageExtension.configure({ inline: false, allowBase64: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      WordLintExtension,
      WordCommentExtension,
      SssFigureExtension,
    ],
    content: article.bodyHtml,
    editorProps: {
      handleKeyDown: (view, event) => {
        if (event.key !== 'Tab' || locked) return false;
        event.preventDefault();
        const { state, dispatch } = view;
        const { $from } = state.selection;
        // V zozname použiť vstavané vnorenie / vynorenie odrážky
        if (editor) {
          if (event.shiftKey) {
            if (editor.commands.liftListItem('listItem')) return true;
          } else {
            if (editor.commands.sinkListItem('listItem')) return true;
          }
        }
        const blockStart = $from.start();
        if (event.shiftKey) {
          const lineStart = state.doc.textBetween(blockStart, Math.min(state.doc.content.size, blockStart + 4));
          if (lineStart.startsWith('\u2003') || lineStart.startsWith('\t')) {
            dispatch(state.tr.delete(blockStart, blockStart + 1));
            return true;
          }
          if (lineStart.startsWith('  ')) {
            dispatch(state.tr.delete(blockStart, blockStart + 2));
            return true;
          }
          return true;
        }
        // Vložiť typografickú zarážku (em-space)
        dispatch(state.tr.insertText('\u2003', state.selection.from, state.selection.to));
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (skipNextUpdateRef.current) {
        skipNextUpdateRef.current = false;
        return;
      }
      onChange({ bodyHtml: ed.getHTML() });
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (aiExpandedRef.current) return;
      if (locked) {
        setSelectionAi(null);
        return;
      }
      const { from, to, empty } = ed.state.selection;
      if (empty || to - from < 2) {
        setSelectionAi(null);
        return;
      }
      const text = ed.state.doc.textBetween(from, to, '\n').trim();
      if (!text) {
        setSelectionAi(null);
        return;
      }
      try {
        const coords = ed.view.coordsAtPos(to);
        setSelectionAi({ from, to, text, x: coords.right, y: coords.top });
      } catch {
        setSelectionAi(null);
      }
    },
  });

  useEffect(() => {
    if (editor) {
      editor.setEditable(!locked);
      const figStorage = editor.storage.sssFigure as SssFigureStorage | undefined;
      if (figStorage) {
        figStorage.issueId = issueId;
        figStorage.images = article.images;
        figStorage.locked = locked;
        figStorage.onUpdatePlacement = (assetId: string, placement: ImagePlacement) => {
          const nextImages = article.images.map((m) =>
            m.id === assetId ? { ...m, placement } : m,
          );
          onChange({ images: nextImages });
        };
      }
    }
  }, [editor, locked, issueId, article.images]);

  const runSpellcheckNow = (text: string) => {
    if (!editor) return;
    void api
      .spellcheck(text, article.language || 'sk')
      .then((res) => {
        setLintFindings(res.findings);
        editor.view.dispatch(
          editor.state.tr.setMeta(wordLintPluginKey, {
            findings: res.findings,
            enabled: lintEnabled,
          }),
        );
      })
      .catch(() => {
        // Ignorovať sieťové chyby pri priebežnej kontrole
      });
  };

  useEffect(() => {
    if (!editor) return;
    if (lastArticleIdRef.current !== article.id || editor.getHTML() !== article.bodyHtml) {
      skipNextUpdateRef.current = true;
      editor.commands.setContent(article.bodyHtml || '<p></p>', false);
      lastArticleIdRef.current = article.id;
      setPopover(null);
      setSelectionAi(null);
    }
  }, [article.id, article.bodyHtml, editor]);

  // Debounced SK/CZ kontrola pravopisu a typografie (Word-style vlnovky)
  useEffect(() => {
    if (!editor) return;
    if (!lintEnabled) {
      editor.view.dispatch(
        editor.state.tr.setMeta(wordLintPluginKey, { enabled: false }),
      );
      return;
    }
    if (spellTimerRef.current) window.clearTimeout(spellTimerRef.current);
    spellTimerRef.current = window.setTimeout(() => {
      runSpellcheckNow(editor.getText({ blockSeparator: '\n' }));
    }, 600);
    return () => {
      if (spellTimerRef.current) window.clearTimeout(spellTimerRef.current);
    };
  }, [article.id, article.bodyHtml, article.language, lintEnabled, editor]);

  // Synchronizácia komentárov a aktívneho komentára do ProseMirror dekorácií
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(
      editor.state.tr.setMeta(wordCommentPluginKey, {
        comments: article.comments || [],
        activeId: activeCommentId,
      }),
    );
  }, [editor, article.id, article.comments, activeCommentId]);

  // Skok a zvýraznenie vybraného komentára v texte článku
  useEffect(() => {
    if (!editor || !focusCommentRequest) return;
    const target = (article.comments || []).find((c) => c.id === focusCommentRequest.id);
    if (!target) return;
    const range = findCommentRange(editor.state.doc, target);
    if (!range) return;
    try {
      const domAt = editor.view.domAtPos(range.from);
      const el =
        (domAt.node instanceof HTMLElement ? domAt.node : domAt.node.parentElement) || null;
      const marked = editor.view.dom.querySelector<HTMLElement>(
        `[data-comment-id="${target.id}"]`,
      );
      (marked || el)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {
      // ignore scroll errors
    }
  }, [editor, focusCommentRequest, article.comments]);

  const handleStartCommentAtCursor = () => {
    if (!editor || !onStartComment || locked) return;
    const { state } = editor;
    const { from, to, empty } = state.selection;
    let cFrom = from;
    let cTo = to;
    let quote = '';
    if (!empty && to > from) {
      quote = state.doc.textBetween(from, to, ' ').trim();
    } else {
      // Rovnaké správanie ako MS Word: ak nie je nič označené, zober aktuálne slovo alebo začiatok odseku
      const $pos = state.selection.$from;
      const parentText = $pos.parent.textContent;
      const offset = $pos.parentOffset;
      if (parentText.trim().length > 0) {
        const leftPart = parentText.slice(0, offset);
        const rightPart = parentText.slice(offset);
        const wordLeft = leftPart.match(/[^\s.,;:!?()„“"–—]+$/)?.[0] || '';
        const wordRight = rightPart.match(/^[^\s.,;:!?()„“"–—]+/)?.[0] || '';
        const word = wordLeft + wordRight;
        if (word.length > 0) {
          cFrom = $pos.start() + offset - wordLeft.length;
          cTo = cFrom + word.length;
          quote = word;
        } else {
          const snippetLen = Math.min(parentText.length, 60);
          cFrom = $pos.start();
          cTo = $pos.start() + snippetLen;
          quote = parentText.slice(0, snippetLen).trim();
        }
      }
    }
    onStartComment({ quote, from: cFrom, to: cTo });
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const commentEl = (e.target as HTMLElement)?.closest('[data-comment-id]') as HTMLElement | null;
    if (commentEl && onSelectComment) {
      const cid = commentEl.getAttribute('data-comment-id');
      if (cid) onSelectComment(cid);
    }
    const target = (e.target as HTMLElement)?.closest('[data-lint-word]') as HTMLElement | null;
    if (!target) {
      setPopover(null);
      return;
    }
    const word = target.getAttribute('data-lint-word') || '';
    const type = target.getAttribute('data-lint-type') as 'spelling' | 'typography';
    const from = Number(target.getAttribute('data-lint-from'));
    const to = Number(target.getAttribute('data-lint-to'));
    const found =
      lintFindings.find((f) => f.word === word && f.type === type) ||
      lintFindings.find((f) => f.word === word);
    if (!found || !Number.isFinite(from) || !Number.isFinite(to)) {
      setPopover(null);
      return;
    }
    const rect = target.getBoundingClientRect();
    setPopover({
      finding: found,
      from,
      to,
      x: Math.min(window.innerWidth - 260, Math.max(12, rect.left)),
      y: Math.min(window.innerHeight - 180, rect.bottom + 6),
    });

    // Načítať návrhy opravy až po kliknutí na konkrétne slovo (neblokuje celý editor)
    if (found.type === 'spelling' && found.suggestions.length === 0) {
      void api
        .spellcheckSuggest(found.word, article.language || 'sk')
        .then((res) => {
          setPopover((prev) => {
            if (!prev || prev.finding.word !== found.word || prev.from !== from) return prev;
            return {
              ...prev,
              finding: { ...prev.finding, suggestions: res.suggestions },
            };
          });
        })
        .catch(() => {
          // ignorovať chybu návrhov
        });
    }
  };

  const handleIndent = (outdent: boolean) => {
    if (!editor || locked) return;
    if (outdent) {
      if (editor.chain().focus().liftListItem('listItem').run()) return;
      const { state, view } = editor;
      const blockStart = state.selection.$from.start();
      const head = state.doc.textBetween(blockStart, Math.min(state.doc.content.size, blockStart + 4));
      if (head.startsWith('\u2003') || head.startsWith('\t')) {
        view.dispatch(state.tr.delete(blockStart, blockStart + 1));
      } else if (head.startsWith('  ')) {
        view.dispatch(state.tr.delete(blockStart, blockStart + 2));
      }
      return;
    }
    if (editor.chain().focus().sinkListItem('listItem').run()) return;
    editor.chain().focus().insertContent('\u2003').run();
  };

  const applyLintReplacement = (replacement: string) => {
    if (!editor || !popover) return;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: popover.from, to: popover.to }, replacement)
      .run();
    setPopover(null);
  };

  const ignoreLintWord = async (word: string) => {
    await api.ignoreWord(word);
    setPopover(null);
    if (editor) runSpellcheckNow(editor.getText({ blockSeparator: '\n' }));
  };

  const updateImage = (assetId: string, patch: Partial<MediaAsset>) => {
    const nextImages = article.images.map((m) => (m.id === assetId ? { ...m, ...patch } : m));
    onChange({ images: nextImages });
    // Ak sa zmenila veľkosť z galérie, okamžite prepnúť atribút priamo na inline uzle cez transakciu
    if (patch.placement && editor) {
      const tr = editor.state.tr;
      let changed = false;
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'sssFigure' && node.attrs.assetId === assetId) {
          tr.setNodeMarkup(pos, undefined, { ...node.attrs, placement: patch.placement });
          changed = true;
        }
      });
      if (changed) {
        editor.view.dispatch(tr);
      }
    }
  };

  const insertImageAtCursor = (asset: MediaAsset) => {
    if (!editor || locked) return;
    // Najprv odstrániť prípadný starý výskyt toho istého assetu, aby nebol duplikovaný
    const tr = editor.state.tr;
    const toDelete: Array<{ from: number; to: number }> = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'sssFigure' && node.attrs.assetId === asset.id) {
        toDelete.push({ from: pos, to: pos + node.nodeSize });
      }
    });
    if (toDelete.length > 0) {
      for (const r of toDelete.reverse()) {
        tr.delete(r.from, r.to);
      }
      editor.view.dispatch(tr);
    }
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'sssFigure',
        attrs: { assetId: asset.id, placement: asset.placement },
      })
      .run();
  };

  const removeImage = (assetId: string) => {
    const escId = assetId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nextBody = article.bodyHtml.replace(
      new RegExp(`<figure\\b[^>]*data-asset-id="${escId}"[^>]*>[\\s\\S]*?<\\/figure>`, 'gi'),
      '',
    );
    onChange({ images: article.images.filter((m) => m.id !== assetId), bodyHtml: nextBody });
  };

  return (
    <div data-split-scroll="left" className="min-w-0 flex-1 overflow-y-auto bg-stone-100 p-5">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Metadáta článku */}
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
          {onPrintPdf && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-600">
                Metadáta článku
              </div>
              <ArticleExportMenu
                issueId={issueId}
                article={article}
                onPrintPdf={onPrintPdf}
              />
            </div>
          )}
          <fieldset disabled={locked} className={locked ? 'opacity-80' : ''}>
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Rubrika
              </label>
              <select
                data-preflight-target="article-rubric"
                value={article.rubric}
                onChange={(e) => onChange({ rubric: e.target.value })}
                className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm focus:border-sss-600 focus:outline-none"
              >
                {SPRAVODAJ_RUBRICS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Stav článku
              </label>
              <select
                value={article.status}
                onChange={(e) => onChange({ status: e.target.value as Article['status'] })}
                className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm focus:border-sss-600 focus:outline-none"
              >
                <option value="draft">Koncept</option>
                <option value="review">Korektúra</option>
                <option value="approved">Schválené do sadzby</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Jazyk typografie
              </label>
              <select
                value={article.language}
                onChange={(e) => onChange({ language: e.target.value as Article['language'] })}
                className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm focus:border-sss-600 focus:outline-none"
              >
                <option value="sk">Slovenčina („…“)</option>
                <option value="cs">Čeština („…“)</option>
                <option value="hu">Maďarčina („…”)</option>
              </select>
            </div>
          </div>

          <input
            type="text"
            value={article.title}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="Nadpis článku"
            className="mb-2 w-full rounded-md border border-transparent bg-stone-50 px-2.5 py-1.5 text-xl font-bold text-stone-900 focus:border-stone-300 focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={article.subtitle}
            onChange={(e) => onChange({ subtitle: e.target.value })}
            placeholder="Podnadpis (voliteľný)"
            className="mb-2 w-full rounded-md border border-transparent bg-stone-50 px-2.5 py-1 text-sm italic text-stone-700 focus:border-stone-300 focus:bg-white focus:outline-none"
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              data-preflight-target="article-authors"
              type="text"
              value={article.authors}
              onChange={(e) => onChange({ authors: e.target.value })}
              placeholder="Autori (napr. Ján Novák, Peter Kováč)"
              className="rounded-md border border-stone-200 px-2.5 py-1.5 text-sm focus:border-sss-600 focus:outline-none"
            />
            <input
              type="text"
              value={article.notes}
              onChange={(e) => onChange({ notes: e.target.value })}
              placeholder="Interná poznámka pre redakciu"
              className="rounded-md border border-stone-200 px-2.5 py-1.5 text-sm text-stone-600 focus:border-sss-600 focus:outline-none"
            />
          </div>
          <textarea
            rows={2}
            value={article.lead}
            onChange={(e) => onChange({ lead: e.target.value })}
            placeholder="Perex / krátky úvod článku (voliteľný)"
            className="mt-2 w-full rounded-md border border-stone-200 px-2.5 py-1.5 text-sm focus:border-sss-600 focus:outline-none"
          />
          </fieldset>
        </div>

        {/* TipTap WYSIWYG Editor */}
        <div className="rounded-xl border border-stone-200 bg-white shadow-sm">
          <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-stone-300 bg-stone-50 px-3 py-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={locked || !editor?.can().undo()}
                onClick={() => editor?.chain().focus().undo().run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:cursor-not-allowed disabled:opacity-35"
                title="Späť (Ctrl+Z)"
                aria-label="Späť"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked || !editor?.can().redo()}
                onClick={() => editor?.chain().focus().redo().run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:cursor-not-allowed disabled:opacity-35"
                title="Dopredu (Ctrl+Y / Ctrl+Shift+Z)"
                aria-label="Dopredu"
              >
                <Redo2 className="h-4 w-4" />
              </button>
              <span className="mx-1 h-5 w-px bg-stone-300" />
              <button
                type="button"
                disabled={locked}
                onClick={() => editor?.chain().focus().toggleBold().run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Tučné"
                aria-label="Tučné"
              >
                <Bold className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => editor?.chain().focus().toggleItalic().run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Kurzíva"
                aria-label="Kurzíva"
              >
                <Italic className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Medzinadpis H2"
                aria-label="Medzinadpis H2"
              >
                <Heading2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Medzinadpis H3"
                aria-label="Medzinadpis H3"
              >
                <Heading3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => editor?.chain().focus().toggleBulletList().run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Odrážky"
                aria-label="Odrážky"
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => editor?.chain().focus().toggleOrderedList().run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Číslovaný zoznam"
                aria-label="Číslovaný zoznam"
              >
                <ListOrdered className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => editor?.chain().focus().toggleBlockquote().run()}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Citát"
                aria-label="Citát"
              >
                <Quote className="h-4 w-4" />
              </button>
              <span className="mx-1 h-5 w-px bg-stone-300" />
              <button
                type="button"
                disabled={locked}
                onClick={() => handleIndent(false)}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Odsek / zarážka (Tab)"
                aria-label="Zväčšiť odsadenie"
              >
                <IndentIncrease className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => handleIndent(true)}
                className="rounded p-1.5 hover:bg-stone-200 disabled:opacity-35"
                title="Zrušiť zarážku (Shift+Tab)"
                aria-label="Zmenšiť odsadenie"
              >
                <IndentDecrease className="h-4 w-4" />
              </button>
              {onStartComment && (
                <>
                  <span className="mx-1 h-5 w-px bg-stone-300" />
                  <button
                    type="button"
                    disabled={locked}
                    onClick={handleStartCommentAtCursor}
                    className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 p-1.5 text-amber-800 hover:bg-amber-100 disabled:opacity-35"
                    title="Pridať komentár k označenému textu alebo kurzoru"
                    aria-label="Pridať komentár"
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={locked}
                onClick={() => void onStripFormatting()}
                className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                title="1. krok: odstrániť cudzie formátovanie, layoutové tabuľky s čiarami, hlavičky a päty"
              >
                <Eraser className="h-3.5 w-3.5 text-stone-600" />
                Zbaviť formátovania
              </button>
              <button
                type="button"
                onClick={() => setLintEnabled((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                  lintEnabled
                    ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                    : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-100'
                }`}
                title="Zapnúť/vypnúť červené a modré podčiarkovanie chýb (SK/CZ slovník)"
              >
                <SpellCheck className="h-3.5 w-3.5" />
                SK/CZ kontrola ({lintFindings.length})
              </button>
              <button
                disabled={locked}
                onClick={() => void onFixTypography()}
                className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Wand2 className="h-3.5 w-3.5 text-sss-700" />
                Opraviť SK/CZ/HU typografiu
              </button>
              <button
                onClick={onOpenAi}
                className="sss-ai-btn inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI Redaktor
              </button>
            </div>
          </div>
          <div data-preflight-target="article-editor" className="p-4" onClick={handleEditorClick}>
            <EditorContent editor={editor} />
          </div>
        </div>

        {/* Plávajúca AI ikonka / popover vedľa označeného textu */}
        {selectionAi && !locked && editor && (
          <InlineAiMenu
            selectedText={selectionAi.text}
            language={article.language || 'sk'}
            articleTitle={article.title}
            x={selectionAi.x}
            y={selectionAi.y}
            onReplace={(html) => {
              editor
                .chain()
                .focus()
                .insertContentAt({ from: selectionAi.from, to: selectionAi.to }, html)
                .run();
              aiExpandedRef.current = false;
              setSelectionAi(null);
            }}
            onInsertAfter={(html) => {
              editor.chain().focus().insertContentAt(selectionAi.to, html).run();
              aiExpandedRef.current = false;
              setSelectionAi(null);
            }}
            onAddComment={
              onStartComment
                ? () =>
                    onStartComment({
                      quote: selectionAi.text,
                      from: selectionAi.from,
                      to: selectionAi.to,
                    })
                : undefined
            }
            onExpandChange={(exp) => {
              aiExpandedRef.current = exp;
            }}
            onClose={() => {
              aiExpandedRef.current = false;
              setSelectionAi(null);
            }}
          />
        )}

        {/* Kontextový popover pre podčiarknuté slovo / chybu (ako vo Worde) */}
        {popover && (
          <div
            className="fixed z-50 w-64 rounded-lg border border-stone-300 bg-white p-3 text-xs shadow-xl"
            style={{ left: popover.x, top: popover.y }}
          >
            <div className="mb-1.5 flex items-start justify-between gap-2">
              <div className="font-bold text-stone-900">
                {popover.finding.type === 'spelling' ? 'Pravopis (SK/CZ)' : 'Typografia'}
              </div>
              <button
                type="button"
                onClick={() => setPopover(null)}
                aria-label="Zavrieť"
                className="rounded p-0.5 text-stone-600 hover:bg-stone-100 hover:text-stone-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mb-2 text-[11px] text-stone-600">{popover.finding.message}</p>

            {popover.finding.suggestions.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1">
                {popover.finding.suggestions.map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => applyLintReplacement(sug)}
                    className="rounded border border-sss-600 bg-sss-50 px-2 py-0.5 text-[11px] font-semibold text-sss-800 hover:bg-sss-100"
                  >
                    {sug === ' ' ? '1 medzera' : sug}
                  </button>
                ))}
              </div>
            )}

            {popover.finding.word === ' ,' && (
              <button
                type="button"
                onClick={() => applyLintReplacement('')}
                className="mb-2 rounded border border-sss-600 bg-sss-50 px-2 py-0.5 text-[11px] font-semibold text-sss-800 hover:bg-sss-100"
              >
                Odstrániť medzeru
              </button>
            )}

            {popover.finding.type === 'spelling' && (
              <button
                type="button"
                onClick={() => void ignoreLintWord(popover.finding.word)}
                className="w-full rounded border border-stone-300 bg-stone-50 px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
              >
                Pridať „{popover.finding.word}“ do slovníka
              </button>
            )}
          </div>
        )}

        {/* Obrázky, mapy a SVG */}
        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Obrázky, fotografie a vektorové mapy ({article.images.length})
              </h3>
              <p className="text-xs text-stone-500">
                JPG/PNG: originál zachovaný pre tlač (300 DPI). SVG: nikdy sa nekomprimuje ani nerasterizuje.
              </p>
            </div>
            <div>
              <input
                ref={mediaInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/svg+xml,.svg,.jpg,.jpeg,.png"
                className="hidden"
                onChange={async (e) => {
                  const files = e.target.files;
                  if (!files) return;
                  for (const f of Array.from(files)) {
                    await onUploadMedia(f);
                  }
                  if (mediaInputRef.current) mediaInputRef.current.value = '';
                }}
              />
              <button
                disabled={locked}
                onClick={() => mediaInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sss-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                Pridať JPG / PNG / SVG
              </button>
            </div>
          </div>

          {article.images.length === 0 ? (
            <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-6 text-center text-xs text-stone-600">
              Žiadne obrázky. Nahrajte fotografie (JPG/PNG) alebo jaskynné mapy (SVG).
            </div>
          ) : (
            <div className="space-y-3">
              {article.images.map((asset, idx) => {
                const dpi = calculateAssetDpi(asset);
                const isPlacedInText = new RegExp(`data-asset-id="${asset.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(article.bodyHtml);
                const imgUrl = api.mediaUrl(issueId, asset.id, asset.isSvg ? 'raw' : 'web');
                return (
                  <div
                    key={asset.id}
                    data-preflight-target={`asset-${asset.id}`}
                    className="flex flex-col gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3 sm:flex-row"
                  >
                    <div className="flex h-28 w-full shrink-0 items-center justify-center overflow-hidden rounded border border-stone-200 bg-white sm:w-36">
                      <img
                        src={imgUrl}
                        alt={asset.filename}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-stone-800">
                            Obr. {idx + 1}: {asset.filename}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isPlacedInText
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-stone-200 text-stone-600'
                            }`}
                          >
                            {isPlacedInText ? 'V texte' : 'Na konci'}
                          </span>
                          {asset.isSvg ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              <ShieldCheck className="h-3 w-3" />
                              SVG VEKTOR (bez kompresie)
                            </span>
                          ) : dpi.status === 'ok' ? (
                            <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              {dpi.effectiveDpi} DPI OK ({asset.widthPx}×{asset.heightPx} px)
                            </span>
                          ) : dpi.status === 'warning' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              <AlertTriangle className="h-3 w-3" />
                              {dpi.effectiveDpi} DPI (hraničné)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                              <AlertTriangle className="h-3 w-3" />
                              {dpi.effectiveDpi ?? '?'} DPI (nízke pre tlač!)
                            </span>
                          )}
                        </div>
                        {!locked && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => insertImageAtCursor(asset)}
                              className="inline-flex items-center gap-1 rounded border border-sss-600 bg-sss-50 px-2 py-0.5 text-[10px] font-semibold text-sss-800 hover:bg-sss-100"
                              title="Vložiť alebo presunúť obrázok na pozíciu kurzora v texte"
                            >
                              <CornerDownLeft className="h-3 w-3" />
                              {isPlacedInText ? 'Presunúť na kurzor' : 'Vložiť na kurzor'}
                            </button>
                            <button
                              onClick={() => removeImage(asset.id)}
                              className="rounded p-1 text-red-600 hover:bg-red-50"
                              title="Odstrániť obrázok"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <select
                          disabled={locked}
                          value={asset.placement}
                          onChange={(e) =>
                            updateImage(asset.id, { placement: e.target.value as ImagePlacement })
                          }
                          className="rounded border border-stone-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                        >
                          <option value="col1">Do stĺpca (65,5 mm)</option>
                          <option value="col2">Celá šírka strany (135 mm)</option>
                          <option value="full-bleed">Celá strana maximálne (155×227 / 161×233 mm)</option>
                        </select>
                        <input
                          data-preflight-target={`asset-${asset.id}-caption`}
                          type="text"
                          disabled={locked}
                          value={asset.caption}
                          onChange={(e) => updateImage(asset.id, { caption: e.target.value })}
                          placeholder="Popis obrázka..."
                          className="rounded border border-stone-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                        />
                        <input
                          data-preflight-target={`asset-${asset.id}-credit`}
                          type="text"
                          disabled={locked}
                          value={asset.credit}
                          onChange={(e) => updateImage(asset.id, { credit: e.target.value })}
                          placeholder="Foto: / Mapa: Meno"
                          className="rounded border border-stone-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
