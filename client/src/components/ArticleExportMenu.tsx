import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Download,
  FileCode2,
  FileText,
  FileType2,
  Printer,
} from 'lucide-react';
import type { Article } from '@spravodaj/shared';
import { api } from '../api.js';

interface Props {
  issueId: string;
  article: Article;
  onPrintPdf: () => void;
  variant?: 'default' | 'primary';
  align?: 'left' | 'right';
}

export function ArticleExportMenu({
  issueId,
  article,
  onPrintPdf,
  variant = 'default',
  align = 'right',
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const basePath = `/api/v1/issues/${issueId}/articles/${article.id}/export`;

  const buttonClass =
    variant === 'primary'
      ? 'inline-flex items-center gap-1.5 rounded bg-sss-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sss-800'
      : 'inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800 shadow-sm hover:bg-stone-50';

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={buttonClass}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Exportovať iba tento zvolený článok"
      >
        <Download className="h-3.5 w-3.5" />
        Exportovať článok
        <ChevronDown className={`h-3 w-3 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} z-40 mt-1.5 w-80 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl`}
        >
          <div className="border-b border-stone-100 bg-stone-50 px-3 py-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
              Export zvoleného článku
            </div>
            <div className="truncate text-xs font-semibold text-stone-800" title={article.title}>
              {article.title}
            </div>
          </div>

          <div className="divide-y divide-stone-100 py-1">
            <a
              role="menuitem"
              href={api.downloadUrl(`${basePath}/zip`)}
              onClick={() => setOpen(false)}
              className="flex items-start gap-2.5 px-3 py-2.5 transition hover:bg-sss-50"
            >
              <Archive className="mt-0.5 h-4 w-4 shrink-0 text-sss-700" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900">
                  Balík pre grafika (.zip)
                  <span className="rounded bg-sss-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sss-800">
                    Odporúčané
                  </span>
                </div>
                <div className="text-[11px] leading-snug text-stone-500">
                  Obsahuje .docx, .icml, .md, popisky.txt a priečinok Links/ (originálne fotky +
                  nekomprimované SVG).
                </div>
              </div>
            </a>

            <a
              role="menuitem"
              href={api.downloadUrl(`${basePath}/docx`)}
              onClick={() => setOpen(false)}
              className="flex items-start gap-2.5 px-3 py-2 transition hover:bg-stone-50"
            >
              <FileType2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-900">
                  Word / Affinity / Scribus (.docx)
                </div>
                <div className="text-[11px] leading-snug text-stone-500">
                  Štruktúrovaný dokument (155×227 mm) so štýlmi, tabuľkami a vloženými JPG/PNG.
                </div>
              </div>
            </a>

            <a
              role="menuitem"
              href={api.downloadUrl(`${basePath}/icml`)}
              onClick={() => setOpen(false)}
              className="flex items-start gap-2.5 px-3 py-2 transition hover:bg-stone-50"
            >
              <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-pink-700" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-900">
                  Adobe InDesign / InCopy (.icml)
                </div>
                <div className="text-[11px] leading-snug text-stone-500">
                  Natívny XML formát pre priame File → Place so sémantickými štýlmi odsekov.
                </div>
              </div>
            </a>

            <a
              role="menuitem"
              href={api.downloadUrl(`${basePath}/md`)}
              onClick={() => setOpen(false)}
              className="flex items-start gap-2.5 px-3 py-2 transition hover:bg-stone-50"
            >
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-900">Markdown (.md)</div>
                <div className="text-[11px] leading-snug text-stone-500">
                  Čistý prenosný text s YAML metadátami, GFM tabuľkami a odkazmi na obrázky.
                </div>
              </div>
            </a>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onPrintPdf();
              }}
              className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition hover:bg-stone-50"
            >
              <Printer className="mt-0.5 h-4 w-4 shrink-0 text-stone-700" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-900">
                  PDF článku (155×227 mm)
                </div>
                <div className="text-[11px] leading-snug text-stone-500">
                  Otvorí tlačový dialóg prehliadača pre uloženie iba tohto článku do PDF.
                </div>
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
