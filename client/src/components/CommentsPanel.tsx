import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  MessageSquarePlus,
  Reply,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { ArticleComment, CommentStatus } from '@spravodaj/shared';

export interface CommentDraft {
  quote: string;
  from: number;
  to: number;
}

interface Props {
  comments: ArticleComment[];
  activeCommentId: string | null;
  pendingDraft: CommentDraft | null;
  locked?: boolean;
  onSelectComment: (id: string) => void;
  onCancelDraft: () => void;
  onCreateComment: (draft: CommentDraft, text: string) => void;
  onReplyComment: (commentId: string, text: string) => void;
  onSetStatus: (commentId: string, status: CommentStatus) => void;
  onDeleteComment: (commentId: string) => void;
  onRequestNewAtCursor?: () => void;
}

type FilterMode = 'all' | CommentStatus;

const STATUS_META: Record<CommentStatus, { label: string; cls: string }> = {
  open: {
    label: 'Otvorený',
    cls: 'border-amber-300 bg-amber-50 text-amber-800',
  },
  done: {
    label: 'Hotovo',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  },
  rejected: {
    label: 'Odmietnutý',
    cls: 'border-red-300 bg-red-50 text-red-800',
  },
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('sk-SK', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function CommentsPanel({
  comments,
  activeCommentId,
  pendingDraft,
  locked = false,
  onSelectComment,
  onCancelDraft,
  onCreateComment,
  onReplyComment,
  onSetStatus,
  onDeleteComment,
  onRequestNewAtCursor,
}: Props) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [draftText, setDraftText] = useState('');
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const draftInputRef = useRef<HTMLTextAreaElement>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (pendingDraft) {
      setDraftText('');
      window.setTimeout(() => draftInputRef.current?.focus(), 40);
    }
  }, [pendingDraft]);

  useEffect(() => {
    if (activeCommentId && cardRefs.current[activeCommentId]) {
      cardRefs.current[activeCommentId]?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [activeCommentId]);

  const counts = useMemo(() => {
    let open = 0;
    let done = 0;
    let rejected = 0;
    for (const c of comments) {
      if (c.status === 'done') done++;
      else if (c.status === 'rejected') rejected++;
      else open++;
    }
    return { all: comments.length, open, done, rejected };
  }, [comments]);

  const filtered = useMemo(
    () => (filter === 'all' ? comments : comments.filter((c) => c.status === filter)),
    [comments, filter],
  );

  const activeIdx = useMemo(
    () => filtered.findIndex((c) => c.id === activeCommentId),
    [filtered, activeCommentId],
  );

  const jumpRelative = (delta: -1 | 1) => {
    if (filtered.length === 0) return;
    const base = activeIdx === -1 ? (delta === 1 ? -1 : 0) : activeIdx;
    const nextIdx = (base + delta + filtered.length) % filtered.length;
    onSelectComment(filtered[nextIdx].id);
  };

  const submitDraft = () => {
    if (!pendingDraft || !draftText.trim() || locked) return;
    onCreateComment(pendingDraft, draftText.trim());
    setDraftText('');
  };

  const submitReply = (commentId: string) => {
    if (!replyText.trim() || locked) return;
    onReplyComment(commentId, replyText.trim());
    setReplyText('');
    setReplyingToId(null);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Horná lišta filtra a navigácie Prev / Next (ako v MS Word) */}
      <div className="space-y-2 border-b border-stone-300 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => jumpRelative(-1)}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              title="Predchádzajúci komentár"
              aria-label="Predchádzajúci komentár"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => jumpRelative(1)}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40"
              title="Ďalší komentár"
              aria-label="Ďalší komentár"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="ml-1 font-mono text-[11px] font-semibold text-stone-600 tabular-nums">
              {filtered.length === 0 ? '0 / 0' : `${activeIdx === -1 ? 1 : activeIdx + 1} / ${filtered.length}`}
            </span>
          </div>

          {onRequestNewAtCursor && !locked && (
            <button
              type="button"
              onClick={onRequestNewAtCursor}
              className="inline-flex items-center gap-1 rounded bg-sss-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sss-800"
              title="Pridať komentár na pozícii kurzora / označeného textu"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Nový
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1 text-[11px] font-semibold">
          {(
            [
              ['all', `Všetky (${counts.all})`],
              ['open', `Otvorené (${counts.open})`],
              ['done', `Hotové (${counts.done})`],
              ['rejected', `Odmiet. (${counts.rejected})`],
            ] as Array<[FilterMode, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded border px-2 py-0.5 transition ${
                filter === key
                  ? 'border-sss-700 bg-sss-50 text-sss-800'
                  : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Zoznam komentárov + formulár nového komentára */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {pendingDraft && !locked && (
          <div className="rounded-lg border-2 border-sss-600 bg-white p-2.5 shadow-sm">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sss-800">
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Nový komentár
              </span>
              <button
                type="button"
                onClick={onCancelDraft}
                aria-label="Zrušiť komentár"
                className="rounded p-0.5 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {pendingDraft.quote && (
              <div className="mb-2 rounded border-l-2 border-amber-400 bg-amber-50 px-2 py-1 text-[11px] italic text-stone-700">
                „{pendingDraft.quote.length > 140 ? `${pendingDraft.quote.slice(0, 140)}…` : pendingDraft.quote}“
              </div>
            )}
            <textarea
              ref={draftInputRef}
              rows={3}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  submitDraft();
                } else if (e.key === 'Escape') {
                  onCancelDraft();
                }
              }}
              placeholder="Napíšte komentár (Ctrl+Enter pre uloženie)..."
              className="w-full rounded border border-stone-300 px-2 py-1.5 text-xs focus:border-sss-600 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={onCancelDraft}
                className="rounded border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
              >
                Zrušiť
              </button>
              <button
                type="button"
                disabled={!draftText.trim()}
                onClick={submitDraft}
                className="rounded bg-sss-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sss-800 disabled:opacity-40"
              >
                Uložiť komentár
              </button>
            </div>
          </div>
        )}

        {filtered.length === 0 && !pendingDraft ? (
          <div className="rounded-lg border border-dashed border-stone-300 bg-white p-4 text-center text-xs text-stone-600">
            <MessageSquare className="mx-auto mb-1.5 h-5 w-5 text-stone-500" />
            <div className="font-semibold text-stone-800">Žiadne komentáre</div>
            <p className="mt-1 text-[11px]">
              Označte text v článku alebo umiestnite kurzor a kliknite na ikonu komentára.
            </p>
          </div>
        ) : (
          filtered.map((comment) => {
            const isActive = comment.id === activeCommentId;
            const meta = STATUS_META[comment.status] ?? STATUS_META.open;
            const isReplying = replyingToId === comment.id;

            return (
              <div
                key={comment.id}
                ref={(el) => {
                  cardRefs.current[comment.id] = el;
                }}
                onClick={() => onSelectComment(comment.id)}
                className={`cursor-pointer rounded-lg border p-2.5 text-xs transition ${
                  isActive
                    ? 'border-l-[3px] border-stone-300 border-l-sss-700 bg-white shadow-md ring-1 ring-sss-600/30'
                    : 'border-stone-300 bg-white hover:bg-stone-50'
                } ${comment.status !== 'open' ? 'opacity-80' : ''}`}
              >
                <div className="mb-1 flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="truncate font-bold text-stone-900">{comment.author}</div>
                    <div className="text-[10px] text-stone-600">{formatTime(comment.createdAt)}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${meta.cls}`}>
                      {meta.label}
                    </span>
                    {!locked && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteComment(comment.id);
                        }}
                        title="Vymazať komentár"
                        aria-label="Vymazať komentár"
                        className="rounded p-0.5 text-stone-600 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {comment.quote && (
                  <div className="mb-1.5 rounded border-l-2 border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] italic text-stone-700 line-clamp-2">
                    „{comment.quote}“
                  </div>
                )}

                <p className="whitespace-pre-wrap leading-snug text-stone-900">{comment.text}</p>

                {/* Vlákno odpovedí */}
                {comment.replies && comment.replies.length > 0 && (
                  <div className="mt-2 space-y-1.5 border-l-2 border-stone-200 pl-2.5">
                    {comment.replies.map((rep) => (
                      <div key={rep.id} className="rounded bg-stone-50 p-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-stone-800">{rep.author}</span>
                          <span className="text-[10px] text-stone-600">{formatTime(rep.createdAt)}</span>
                        </div>
                        <p className="mt-0.5 whitespace-pre-wrap text-stone-700">{rep.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Inline odpoveď */}
                {isReplying && !locked && (
                  <div
                    className="mt-2 space-y-1.5 border-t border-stone-200 pt-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <textarea
                      rows={2}
                      autoFocus
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          submitReply(comment.id);
                        } else if (e.key === 'Escape') {
                          setReplyingToId(null);
                          setReplyText('');
                        }
                      }}
                      placeholder="Napíšte odpoveď..."
                      className="w-full rounded border border-stone-300 px-2 py-1 text-[11px] focus:border-sss-600 focus:outline-none"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingToId(null);
                          setReplyText('');
                        }}
                        className="rounded border border-stone-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        Zrušiť
                      </button>
                      <button
                        type="button"
                        disabled={!replyText.trim()}
                        onClick={() => submitReply(comment.id)}
                        className="rounded bg-sss-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-sss-800 disabled:opacity-40"
                      >
                        Odoslať
                      </button>
                    </div>
                  </div>
                )}

                {/* Spodná lišta akcií: Done / Reply / Odmietnuť + šípky Prev/Next */}
                <div
                  className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-stone-200 pt-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex flex-wrap items-center gap-1">
                    {!locked && comment.status === 'open' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onSetStatus(comment.id, 'done')}
                          className="inline-flex items-center gap-0.5 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                          title="Označiť ako hotové (vyriešené)"
                        >
                          <Check className="h-3 w-3" />
                          Hotovo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingToId(isReplying ? null : comment.id);
                            setReplyText('');
                          }}
                          className="inline-flex items-center gap-0.5 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 hover:bg-stone-100"
                          title="Odpovedať na komentár"
                        >
                          <Reply className="h-3 w-3" />
                          Odpovedať
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetStatus(comment.id, 'rejected')}
                          className="inline-flex items-center gap-0.5 rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-800 hover:bg-red-100"
                          title="Odmietnuť pripomienku"
                        >
                          <XCircle className="h-3 w-3" />
                          Odmietnuť
                        </button>
                      </>
                    ) : !locked ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onSetStatus(comment.id, 'open')}
                          className="inline-flex items-center gap-0.5 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 hover:bg-stone-100"
                          title="Znovu otvoriť komentár"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Znovu otvoriť
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingToId(isReplying ? null : comment.id);
                            setReplyText('');
                          }}
                          className="inline-flex items-center gap-0.5 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 hover:bg-stone-100"
                        >
                          <Reply className="h-3 w-3" />
                          Odpovedať
                        </button>
                      </>
                    ) : null}
                  </div>

                  {isActive && filtered.length > 1 && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => jumpRelative(-1)}
                        className="rounded border border-stone-300 bg-white p-0.5 text-stone-700 hover:bg-stone-100"
                        title="Predchádzajúci"
                        aria-label="Predchádzajúci komentár"
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpRelative(1)}
                        className="rounded border border-stone-300 bg-white p-0.5 text-stone-700 hover:bg-stone-100"
                        title="Ďalší"
                        aria-label="Ďalší komentár"
                      >
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
