import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Info,
  Play,
  RotateCcw,
  Wand2,
  X,
} from 'lucide-react';
import {
  SPRAVODAJ_RUBRICS,
  SPRAVODAJ_STANDARD,
  type PreflightIssue,
  type PreflightSeverity,
} from '@spravodaj/shared';

interface Props {
  findings: PreflightIssue[];
  ignoredIds: string[];
  locked?: boolean;
  onSelectArticle?: (articleId: string) => void;
  onFocusIssue?: (item: PreflightIssue, focusInput?: boolean) => void;
  onQuickFix?: (item: PreflightIssue) => Promise<void> | void;
  onResolveField?: (item: PreflightIssue, value: string) => Promise<void> | void;
  onIgnore?: (id: string) => void;
  onRestoreIgnored?: () => void;
  onGoToExport?: () => void;
}

type FilterMode = 'all' | PreflightSeverity;

const INLINE_RESOLVABLE_CODES = new Set([
  'MISSING_AUTHOR',
  'MISSING_RUBRIC',
  'IMAGE_MISSING_CAPTION',
  'IMAGE_MISSING_CREDIT',
  'MISSING_ISSN',
]);

const SEVERITY_ORDER: Record<PreflightSeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
};

export function PreflightPanel({
  findings,
  ignoredIds,
  locked = false,
  onSelectArticle,
  onFocusIssue,
  onQuickFix,
  onResolveField,
  onIgnore,
  onRestoreIgnored,
  onGoToExport,
}: Props) {
  const [activeFilter, setActiveFilter] = useState<FilterMode>('all');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardIdx, setWizardIdx] = useState(0);
  const [fieldValue, setFieldValue] = useState('');
  const [busy, setBusy] = useState(false);

  const ignoredSet = useMemo(() => new Set(ignoredIds), [ignoredIds]);
  const activeFindings = useMemo(
    () => findings.filter((f) => !ignoredSet.has(f.id)),
    [findings, ignoredSet],
  );
  const ignoredCount = findings.length - activeFindings.length;

  const wizardQueue = useMemo(
    () =>
      [...activeFindings].sort(
        (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
      ),
    [activeFindings],
  );

  const safeWizardIdx =
    wizardQueue.length === 0 ? 0 : Math.min(wizardIdx, wizardQueue.length - 1);
  const currentWizardItem = wizardQueue[safeWizardIdx] ?? null;

  // Predvyplniť inline hodnotu a skočiť (3× zablikanie) na aktuálny krok Wizarda
  useEffect(() => {
    if (!wizardOpen || !currentWizardItem) return;
    if (currentWizardItem.code === 'MISSING_ISSN') {
      setFieldValue(SPRAVODAJ_STANDARD.issn);
    } else if (currentWizardItem.code === 'MISSING_RUBRIC') {
      setFieldValue(SPRAVODAJ_RUBRICS[0]);
    } else {
      setFieldValue('');
    }
    const hasInlineInput =
      !locked && INLINE_RESOLVABLE_CODES.has(currentWizardItem.code);
    onFocusIssue?.(currentWizardItem, !hasInlineInput);
  }, [wizardOpen, currentWizardItem?.id]);

  // Zavrieť Wizarda cez klávesu Esc
  useEffect(() => {
    if (!wizardOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWizardOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wizardOpen]);

  const errors = activeFindings.filter((f) => f.severity === 'error');
  const warnings = activeFindings.filter((f) => f.severity === 'warning');
  const infos = activeFindings.filter((f) => f.severity === 'info');

  const filtered =
    activeFilter === 'all'
      ? activeFindings
      : activeFindings.filter((f) => f.severity === activeFilter);

  const toggleFilter = (mode: PreflightSeverity) => {
    setActiveFilter((prev) => (prev === mode ? 'all' : mode));
  };

  // --- REŽIM SPRIEVODCA (WIZARD) ---
  if (wizardOpen) {
    const total = wizardQueue.length;
    const progressPct = total === 0 ? 100 : Math.round(((safeWizardIdx + 1) / total) * 100);

    const handleInlineSave = async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!currentWizardItem || !onResolveField || !fieldValue.trim() || locked) return;
      setBusy(true);
      try {
        await onResolveField(currentWizardItem, fieldValue.trim());
        setFieldValue('');
      } finally {
        setBusy(false);
      }
    };

    const handleAutoFixNext = async () => {
      if (!currentWizardItem || !onQuickFix || locked) return;
      setBusy(true);
      try {
        await onQuickFix(currentWizardItem);
      } finally {
        setBusy(false);
      }
    };

    const handleIgnoreCurrent = () => {
      if (!currentWizardItem || !onIgnore) return;
      onIgnore(currentWizardItem.id);
    };

    return (
      <div className="flex h-full flex-col overflow-hidden bg-stone-50">
        {/* Hlavička Wizarda */}
        <div className="border-b border-stone-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-stone-900">
              {total === 0 ? 'Sprievodca hotový' : `Krok ${safeWizardIdx + 1} / ${total}`}
            </span>
            <button
              type="button"
              onClick={() => setWizardOpen(false)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-stone-500 hover:bg-stone-100 hover:text-stone-800"
              title="Zavrieť sprievodcu (Esc)"
            >
              <X className="h-3.5 w-3.5" />
              Zoznam
            </button>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
            <div
              className="h-full rounded-full bg-sss-700 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Telo aktuálneho kroku (bez scrollovania) */}
        <div className="flex flex-1 flex-col justify-between p-3">
          {!currentWizardItem ? (
            <div className="my-auto rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-emerald-700" />
              <div className="text-sm font-bold text-emerald-900">
                Hotovo! Všetky námietky vybavené.
              </div>
              <p className="mt-1 text-xs text-emerald-700">
                Číslo je pripravené na náhľad a export pre tlačiareň.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                {onGoToExport && (
                  <button
                    type="button"
                    onClick={onGoToExport}
                    className="w-full rounded-md bg-sss-700 px-3 py-2 text-xs font-semibold text-white hover:bg-sss-800"
                  >
                    Prejsť na Export
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWizardOpen(false)}
                  className="w-full rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Zavrieť sprievodcu
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {/* Karta aktuálnej námietky */}
                <div
                  className={`rounded-xl border p-3.5 text-xs shadow-sm ${
                    currentWizardItem.severity === 'error'
                      ? 'border-red-200 bg-red-50 text-red-900'
                      : currentWizardItem.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-sky-200 bg-sky-50 text-sky-900'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider">
                      {currentWizardItem.severity === 'error' ? (
                        <AlertCircle className="h-3.5 w-3.5" />
                      ) : currentWizardItem.severity === 'warning' ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : (
                        <Info className="h-3.5 w-3.5" />
                      )}
                      {currentWizardItem.severity === 'error'
                        ? 'Chyba'
                        : currentWizardItem.severity === 'warning'
                          ? 'Varovanie'
                          : 'Tip'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onFocusIssue?.(currentWizardItem, false)}
                      className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 hover:bg-white"
                      title="Znova zvýrazniť miesto na stránke"
                    >
                      Ukázať znova
                    </button>
                  </div>

                  {currentWizardItem.articleTitle && (
                    <div className="mb-1 text-[10px] font-bold uppercase opacity-75">
                      {currentWizardItem.articleTitle}
                    </div>
                  )}
                  <div className="text-[13px] font-semibold leading-snug">
                    {currentWizardItem.message}
                  </div>
                  {currentWizardItem.suggestion && (
                    <div className="mt-1.5 text-[11px] opacity-80">
                      {currentWizardItem.suggestion}
                    </div>
                  )}
                </div>

                {/* Priamy inline formulár na rýchlu opravu */}
                {!locked && INLINE_RESOLVABLE_CODES.has(currentWizardItem.code) && onResolveField && (
                  <form
                    onSubmit={(e) => void handleInlineSave(e)}
                    className="space-y-2 rounded-xl border border-stone-200 bg-white p-3 shadow-sm"
                  >
                    <label className="block text-[11px] font-bold text-stone-700">
                      {currentWizardItem.code === 'MISSING_AUTHOR'
                        ? 'Doplniť autora článku'
                        : currentWizardItem.code === 'MISSING_RUBRIC'
                          ? 'Vybrať rubriku'
                          : currentWizardItem.code === 'IMAGE_MISSING_CAPTION'
                            ? 'Doplniť popis obrázka'
                            : currentWizardItem.code === 'IMAGE_MISSING_CREDIT'
                              ? 'Doplniť kredit (Foto: / Mapa:)'
                              : 'Doplniť ISSN'}
                    </label>

                    {currentWizardItem.code === 'MISSING_RUBRIC' ? (
                      <select
                        value={fieldValue}
                        onChange={(e) => setFieldValue(e.target.value)}
                        className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-xs focus:border-sss-600 focus:outline-none"
                      >
                        {SPRAVODAJ_RUBRICS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        autoFocus
                        type="text"
                        value={fieldValue}
                        onChange={(e) => setFieldValue(e.target.value)}
                        placeholder={
                          currentWizardItem.code === 'MISSING_AUTHOR'
                            ? 'napr. Ján Novák'
                            : currentWizardItem.code === 'IMAGE_MISSING_CAPTION'
                              ? 'Krátky popis obrázka...'
                              : currentWizardItem.code === 'IMAGE_MISSING_CREDIT'
                                ? 'Foto: Meno Priezvisko'
                                : SPRAVODAJ_STANDARD.issn
                        }
                        className="w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-xs focus:border-sss-600 focus:outline-none"
                      />
                    )}

                    <button
                      type="submit"
                      disabled={busy || !fieldValue.trim()}
                      className="w-full rounded-md bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sss-800 disabled:opacity-50"
                    >
                      Uložiť & Ďalej
                    </button>
                  </form>
                )}

                {/* Automatická 1-klik oprava (typografia / nízke DPI) */}
                {!locked && currentWizardItem.autoFixable && onQuickFix && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAutoFixNext()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sss-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sss-800 disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Opraviť automaticky & Ďalej
                  </button>
                )}
              </div>

              {/* Spodná navigácia Wizarda */}
              <div className="space-y-2 border-t border-stone-200 pt-3">
                <button
                  type="button"
                  onClick={handleIgnoreCurrent}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  Ignorovať túto námietku
                </button>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={safeWizardIdx === 0}
                    onClick={() => setWizardIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Späť
                  </button>
                  <button
                    type="button"
                    disabled={safeWizardIdx >= total - 1}
                    onClick={() => setWizardIdx((i) => Math.min(total - 1, i + 1))}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                  >
                    Preskočiť
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // --- KLASICKÝ ZOZNAM S RÝCHLYM FILTROM ---
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="space-y-2 border-b border-stone-300 p-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold tabular-nums">
          <button
            type="button"
            onClick={() => toggleFilter('error')}
            className={`rounded bg-red-600 px-2 py-0.5 text-white transition hover:opacity-90 ${
              activeFilter === 'error' ? 'ring-2 ring-red-700 ring-offset-1' : ''
            }`}
            title="Zobraziť iba chyby"
          >
            {errors.length} chýb
          </button>
          <button
            type="button"
            onClick={() => toggleFilter('warning')}
            className={`rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-800 transition hover:bg-amber-100 ${
              activeFilter === 'warning' ? 'ring-2 ring-amber-600 ring-offset-1' : ''
            }`}
            title="Zobraziť iba varovania"
          >
            {warnings.length} varovaní
          </button>
          <button
            type="button"
            onClick={() => toggleFilter('info')}
            className={`rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-blue-800 transition hover:bg-blue-100 ${
              activeFilter === 'info' ? 'ring-2 ring-blue-600 ring-offset-1' : ''
            }`}
            title="Zobraziť iba tipy"
          >
            {infos.length} tipov
          </button>
          {activeFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className="ml-auto rounded border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
            >
              Všetko
            </button>
          )}
        </div>

        {activeFindings.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setWizardIdx(0);
              setWizardOpen(true);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-md bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-sss-800"
          >
            <Play className="h-3.5 w-3.5" />
            Sprievodca ({activeFindings.length})
          </button>
        )}
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {activeFindings.length === 0 ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center">
            <CheckCircle2 className="mx-auto mb-1 h-5 w-5 text-emerald-700" />
            <div className="text-xs font-bold text-emerald-900">Všetko vyzerá čisté!</div>
            <div className="mt-0.5 text-[11px] text-emerald-700">
              {ignoredCount > 0
                ? `Všetky aktívne námietky vybavené (${ignoredCount} ignorovaných).`
                : 'Žiadne chyby DPI, SVG ani typografie.'}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 text-center">
            <CheckCircle2 className="mx-auto mb-1 h-5 w-5 text-emerald-700" />
            <div className="text-xs font-bold text-stone-800">
              Žiadne {activeFilter === 'error' ? 'chyby' : activeFilter === 'warning' ? 'varovania' : 'tipy'} v tomto filtri
            </div>
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className="mt-2 rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
            >
              Zobraziť všetky položky ({activeFindings.length})
            </button>
          </div>
        ) : (
          filtered.map((item) => {
            const Icon =
              item.severity === 'error'
                ? AlertCircle
                : item.severity === 'warning'
                  ? AlertTriangle
                  : Info;
            const colorCls =
              item.severity === 'error'
                ? 'border-red-300 bg-red-50 text-red-900'
                : item.severity === 'warning'
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-blue-300 bg-blue-50 text-blue-700';

            return (
              <div
                key={item.id}
                onClick={() => onFocusIssue?.(item)}
                className={`cursor-pointer rounded-lg border p-2.5 text-xs transition hover:shadow-md ${colorCls}`}
                title="Kliknutím prejsť na miesto chyby a zvýrazniť"
              >
                <div className="flex items-start gap-1.5">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div className="flex-1">
                    {item.articleTitle && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onFocusIssue) onFocusIssue(item);
                          else if (item.articleId) onSelectArticle?.(item.articleId);
                        }}
                        className="mb-0.5 block text-left text-[10px] font-bold uppercase tracking-wide underline-offset-2 opacity-75 hover:underline"
                      >
                        {item.articleTitle}
                      </button>
                    )}
                    <div className="font-medium leading-snug">{item.message}</div>
                    {item.suggestion && (
                      <div className="mt-1 text-[11px] opacity-80">{item.suggestion}</div>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {item.autoFixable && onQuickFix && !locked && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onQuickFix(item);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-sss-600/40 bg-sss-50 px-2 py-0.5 text-[11px] font-semibold text-sss-800 hover:bg-sss-100"
                        >
                          <Wand2 className="h-3 w-3" />
                          Opraviť automaticky
                        </button>
                      )}
                      {onIgnore && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onIgnore(item.id);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-stone-700 hover:bg-stone-100"
                          title="Ignorovať túto námietku"
                        >
                          <EyeOff className="h-3 w-3" />
                          Ignorovať
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {ignoredCount > 0 && onRestoreIgnored && (
        <div className="border-t border-stone-200 bg-stone-50 px-3 py-2 text-center">
          <button
            type="button"
            onClick={onRestoreIgnored}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600 hover:text-stone-900"
          >
            <RotateCcw className="h-3 w-3" />
            Obnoviť ignorované ({ignoredCount})
          </button>
        </div>
      )}
    </div>
  );
}
