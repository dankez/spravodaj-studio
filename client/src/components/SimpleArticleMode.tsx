import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Columns2,
  Eye,
  FileEdit,
  FilePlus2,
  FileUp,
  LogOut,
  Sparkles,
} from 'lucide-react';
import {
  runArticlePreflight,
  type AiAction,
  type Article,
  type Issue,
  type PreflightIssue,
  type PublicUser,
} from '@spravodaj/shared';
import { ArticleEditor } from './ArticleEditor.js';
import { ArticleExportMenu } from './ArticleExportMenu.js';
import { SplitScrollView } from './SplitScrollView.js';
import { ThemeToggleButton } from './ThemeToggleButton.js';
import { LiveSpreadPreview } from './LiveSpreadPreview.js';
import { PreflightPanel } from './PreflightPanel.js';
import { AiAssistantPanel } from './AiAssistantPanel.js';

interface Props {
  issue: Issue;
  article: Article | null;
  currentUser: PublicUser;
  ignoredIds: string[];
  onSwitchToFull: () => void;
  onLogout: () => void;
  onCreateArticle: () => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  onArticleChange: (patch: Partial<Article>) => void;
  onStripFormatting: () => Promise<void>;
  onFixTypography: () => Promise<void>;
  onUploadMedia: (file: File) => Promise<void>;
  onFocusIssue: (item: PreflightIssue, focusInput?: boolean) => void;
  onQuickFix: (item: PreflightIssue) => Promise<void>;
  onResolveField: (item: PreflightIssue, value: string) => Promise<void>;
  onIgnore: (id: string) => void;
  onRestoreIgnored: () => void;
  onApplyAiAction: (action: AiAction) => void;
}

type SimpleView = 'editor' | 'split' | 'preview';
type DrawerTab = 'preflight' | 'ai' | null;

export function SimpleArticleMode({
  issue,
  article,
  currentUser,
  ignoredIds,
  onSwitchToFull,
  onLogout,
  onCreateArticle,
  onImportFile,
  onArticleChange,
  onStripFormatting,
  onFixTypography,
  onUploadMedia,
  onFocusIssue,
  onQuickFix,
  onResolveField,
  onIgnore,
  onRestoreIgnored,
  onApplyAiAction,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<SimpleView>('split');
  const [drawer, setDrawer] = useState<DrawerTab>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);

  const articlePreflight = useMemo(
    () => (article ? runArticlePreflight(article) : []),
    [article],
  );
  const activeCount = useMemo(() => {
    const ign = new Set(ignoredIds);
    return articlePreflight.filter((f) => !ign.has(f.id)).length;
  }, [articlePreflight, ignoredIds]);

  const singleIssuePreview: Issue = useMemo(
    () => ({
      ...issue,
      articles: article ? [article] : [],
    }),
    [issue, article],
  );

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImporting(true);
    try {
      await onImportFile(files[0]);
    } finally {
      setImporting(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-stone-100">
      {/* Minimalistická horná lišta Simple módu */}
      <header className="no-print flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-2 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="rounded bg-sss-700 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-white">
            1 ČLÁNOK
          </span>
          <button
            type="button"
            onClick={onSwitchToFull}
            className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            title="Prepnúť do plného redakčného režimu (celý Spravodaj)"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Celý Spravodaj
          </button>

          <input
            ref={inputRef}
            type="file"
            accept=".docx,.doc,.odt,.eml,.txt,.md,.markdown,.html,.htm"
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={Boolean(issue.locked) || importing}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded bg-stone-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-stone-700 disabled:opacity-40"
          >
            <FileUp className="h-3.5 w-3.5" />
            {importing ? 'Importujem...' : 'Importovať súbor'}
          </button>
        </div>

        {/* Prepínač pohľadu */}
        {article && (
          <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 p-0.5">
            {(
              [
                ['editor', 'Editor', FileEdit],
                ['split', 'Split', Columns2],
                ['preview', 'Náhľad 155×227', Eye],
              ] as Array<[SimpleView, string, typeof FileEdit]>
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setView(k)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  view === k
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                } ${k === 'split' ? 'hidden xl:inline-flex' : ''}`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Akcie pre 1 článok */}
        <div className="flex items-center gap-1.5">
          {article && (
            <>
              <button
                type="button"
                onClick={() => setDrawer((d) => (d === 'preflight' ? null : 'preflight'))}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold ${
                  drawer === 'preflight'
                    ? 'border-sss-700 bg-sss-50 text-sss-800'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Kontrola ({activeCount})
              </button>

              <button
                type="button"
                onClick={() => setDrawer((d) => (d === 'ai' ? null : 'ai'))}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold ${
                  drawer === 'ai'
                    ? 'border-sss-700 bg-sss-50 text-sss-800'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                }`}
                title="AI Redaktor"
                aria-label="AI Redaktor"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </button>

              <ArticleExportMenu
                issueId={issue.id}
                article={article}
                variant="primary"
                onPrintPdf={() => {
                  if (view === 'editor') setView('preview');
                  window.setTimeout(() => window.print(), 180);
                }}
              />
            </>
          )}

          <ThemeToggleButton />
          <button
            type="button"
            onClick={onLogout}
            className="ml-1 inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-600 hover:bg-stone-100"
            title={`Odhlásiť sa (${currentUser.name})`}
            aria-label={`Odhlásiť sa (${currentUser.name})`}
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Hlavná plocha */}
      {!article ? (
        <main className="flex flex-1 items-center justify-center p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`w-full max-w-lg rounded-2xl border-2 border-dashed bg-white p-10 text-center shadow-sm transition ${
              dragging ? 'border-sss-600 bg-sss-50' : 'border-stone-300'
            }`}
          >
            <FileUp className="mx-auto mb-3 h-10 w-10 text-sss-700" />
            <h1 className="text-lg font-bold text-stone-900">
              Upravte jeden článok pre Spravodaj SSS
            </h1>
            <p className="mt-1.5 text-xs text-stone-500">
              Pretiahnite sem súbor <strong>.docx, .odt, .md, .eml, .txt, .html</strong>.
              Aplikácia ho zbaví cudzieho formátovania a upraví na presný formát{' '}
              <strong>155 × 227 mm</strong> (2 stĺpce).
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sss-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sss-800"
              >
                <FileUp className="h-4 w-4" />
                Vybrať súbor
              </button>
              <button
                type="button"
                onClick={() => void onCreateArticle()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                <FilePlus2 className="h-4 w-4" />
                Začať písať od nuly
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="flex flex-1 overflow-hidden">
          {view === 'split' ? (
            <SplitScrollView
              rightHiddenBelowXl
              left={
                <ArticleEditor
                  issueId={issue.id}
                  article={article}
                  locked={Boolean(issue.locked)}
                  onChange={onArticleChange}
                  onStripFormatting={onStripFormatting}
                  onFixTypography={onFixTypography}
                  onUploadMedia={onUploadMedia}
                  onOpenAi={() => setDrawer('ai')}
                />
              }
              right={<LiveSpreadPreview issue={singleIssuePreview} singleArticleOnly />}
            />
          ) : view === 'editor' ? (
            <div className="flex min-w-0 flex-1 overflow-hidden">
              <ArticleEditor
                issueId={issue.id}
                article={article}
                locked={Boolean(issue.locked)}
                onChange={onArticleChange}
                onStripFormatting={onStripFormatting}
                onFixTypography={onFixTypography}
                onUploadMedia={onUploadMedia}
                onOpenAi={() => setDrawer('ai')}
              />
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 overflow-hidden">
              <LiveSpreadPreview issue={singleIssuePreview} singleArticleOnly />
            </div>
          )}

          {drawer && (
            <aside className="no-print flex w-72 shrink-0 flex-col border-l border-stone-200 bg-white">
              {drawer === 'preflight' ? (
                <PreflightPanel
                  findings={articlePreflight}
                  ignoredIds={ignoredIds}
                  locked={Boolean(issue.locked)}
                  onFocusIssue={onFocusIssue}
                  onQuickFix={onQuickFix}
                  onResolveField={onResolveField}
                  onIgnore={onIgnore}
                  onRestoreIgnored={onRestoreIgnored}
                />
              ) : (
                <AiAssistantPanel
                  issueId={issue.id}
                  article={article}
                  locked={Boolean(issue.locked)}
                  onApplyAction={onApplyAiAction}
                />
              )}
            </aside>
          )}
        </main>
      )}
    </div>
  );
}
