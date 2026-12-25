import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FilePlus2,
  FileUp,
  Trash2,
  CheckCircle2,
  Clock,
  FileEdit,
} from 'lucide-react';
import type { Article, ArticleStatus } from '@spravodaj/shared';

interface Props {
  articles: Article[];
  selectedId: string | null;
  locked?: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onImport: (file: File) => Promise<void>;
  onDelete: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
}

const STATUS_BADGE: Record<ArticleStatus, { label: string; cls: string; icon: typeof FileEdit }> = {
  draft: { label: 'Koncept', cls: 'bg-stone-200 text-stone-700', icon: FileEdit },
  review: { label: 'Korektúra', cls: 'bg-amber-100 text-amber-800', icon: Clock },
  approved: { label: 'Schválené', cls: 'bg-emerald-100 text-emerald-800', icon: CheckCircle2 },
};

export function ArticleSidebar({
  articles,
  selectedId,
  locked = false,
  onSelect,
  onCreate,
  onImport,
  onDelete,
  onMove,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImporting(true);
    try {
      for (const file of Array.from(files)) {
        await onImport(file);
      }
    } finally {
      setImporting(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <aside className="sss-sidebar flex h-full w-72 shrink-0 flex-col border-r border-stone-300">
      <div className="border-b border-stone-300 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-600">
            Články čísla ({articles.length})
          </h2>
          <button
            onClick={onCreate}
            disabled={locked}
            className="inline-flex items-center gap-1 rounded bg-sss-700 px-2 py-1 text-xs font-semibold text-white hover:bg-sss-800 disabled:cursor-not-allowed disabled:opacity-40"
            title="Nový prázdny článok"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Nový
          </button>
        </div>

        <div
          data-preflight-target="import-dropzone"
          onDragOver={(e) => {
            if (locked) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            if (locked) return;
            e.preventDefault();
            setDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => !locked && inputRef.current?.click()}
          className={`rounded-lg border-2 border-dashed p-3 text-center transition ${
            locked
              ? 'cursor-not-allowed border-stone-200 bg-stone-100 opacity-60'
              : dragging
                ? 'cursor-pointer border-sss-600 bg-sss-50'
                : 'cursor-pointer border-stone-300 bg-white hover:border-sss-600'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".docx,.doc,.odt,.eml,.txt,.md,.markdown,.html,.htm"
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <FileUp className="mx-auto mb-1 h-4 w-4 text-sss-700" />
          <div className="text-xs font-semibold text-stone-700">
            {importing ? 'Importujem...' : 'Importovať článok'}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500">
            .docx, .odt, .eml, .txt, .md, .html
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {articles.length === 0 ? (
          <p className="p-4 text-center text-xs text-stone-600">
            Zatiaľ žiadne články. Pretiahnite súbor hore alebo vytvorte nový.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {articles.map((art, idx) => {
              const badge = STATUS_BADGE[art.status];
              const Icon = badge.icon;
              const isSelected = art.id === selectedId;
              return (
                <li
                  key={art.id}
                  onClick={() => onSelect(art.id)}
                  className={`group cursor-pointer rounded-lg border p-2.5 transition ${
                    isSelected
                      ? 'border-sss-600/50 border-l-[3px] border-l-sss-700 bg-sss-50 shadow-sm'
                      : 'border-stone-300 bg-white hover:bg-stone-100'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <span
                      className={`truncate text-[10px] font-bold uppercase tracking-wider ${
                        isSelected ? 'text-sss-800' : 'text-stone-600'
                      }`}
                    >
                      {art.rubric || 'BEZ RUBRIKY'}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                    >
                      <Icon className="h-2.5 w-2.5" />
                      {badge.label}
                    </span>
                  </div>
                  <div className="line-clamp-2 text-xs font-semibold text-stone-900">
                    {art.title}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-500">
                    <span className="truncate">{art.authors || 'Bez autora'}</span>
                    {!locked && (
                      <div
                        className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => onMove(art.id, -1)}
                          disabled={idx === 0}
                          className="rounded p-0.5 hover:bg-stone-200 disabled:opacity-30"
                          title="Posunúť hore"
                          aria-label="Posunúť článok hore"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => onMove(art.id, 1)}
                          disabled={idx === articles.length - 1}
                          className="rounded p-0.5 hover:bg-stone-200 disabled:opacity-30"
                          title="Posunúť dole"
                          aria-label="Posunúť článok dole"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => onDelete(art.id)}
                          className="rounded p-0.5 text-red-600 hover:bg-red-50"
                          title="Odstrániť článok"
                          aria-label="Vymazať článok"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
