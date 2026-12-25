import { useState } from 'react';
import {
  Archive,
  BookOpen,
  Code2,
  FileDown,
  GitBranch,
  Loader2,
  Printer,
  CheckCircle2,
} from 'lucide-react';
import type { Issue } from '@spravodaj/shared';
import { api, type HealthStatus } from '../api.js';
import { loadSettings } from '../settings.js';

interface Props {
  issue: Issue;
  health: HealthStatus | null;
  onGoToPreview: () => void;
}

export function ExportPanel({ issue, health, onGoToPreview }: Props) {
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const handleGitHubSync = async () => {
    const settings = loadSettings();
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    try {
      const res = await api.syncGitHub(issue.id, {
        token: settings.githubToken,
        repo: settings.githubRepo,
        branch: settings.githubBranch || 'main',
      });
      setSyncResult(
        `Nahraných ${res.filesUploaded} súborov na ${res.repo} (${res.branch}). Commit: ${res.commitSha.slice(0, 7)}`,
      );
    } catch (err) {
      setSyncError((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-stone-100 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-stone-900">
            Export čísla: {issue.title}
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Všetky exporty zachovávajú vektorové súbory <strong>SVG bez kompresie</strong>.
            Tlačové PDF (PDF/X-4 CMYK Coated FOGRA39, 300 DPI, 3 mm spadávka) je možné zostaviť
            priamo cez Typst alebo automaticky cez GitHub Actions.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Živý tlačový náhľad / PDF */}
            <div className="flex flex-col justify-between rounded-lg border border-stone-200 bg-stone-50 p-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Printer className="h-4 w-4 text-sss-700" />
                  Rýchle PDF (Web / Kontrola)
                </div>
                <p className="mt-1 text-xs text-stone-600">
                  Okamžité uloženie cez prehliadač v presnom rozmere 155 × 227 mm s inline SVG a SK/CZ/HU písmami.
                </p>
              </div>
              <button
                onClick={onGoToPreview}
                className="mt-3 w-full rounded-md bg-stone-900 px-3 py-2 text-xs font-semibold text-white hover:bg-stone-700"
              >
                Otvoriť náhľad a tlačiť
              </button>
            </div>

            {/* EPUB 3 */}
            <div className="flex flex-col justify-between rounded-lg border border-stone-200 bg-stone-50 p-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <BookOpen className="h-4 w-4 text-sss-700" />
                  EPUB 3 (otvorený e-book)
                </div>
                <p className="mt-1 text-xs text-stone-600">
                  Validný EPUB 3 s navigáciou, kapitolami a nekomprimovanými vektorovými SVG mapami.
                </p>
              </div>
              <a
                href={api.downloadUrl(`/api/v1/issues/${issue.id}/export/epub`)}
                className="mt-3 block w-full rounded-md bg-sss-700 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-sss-800"
              >
                Stiahnuť .epub
              </a>
            </div>

            {/* Otvorený archívny balík */}
            <div className="flex flex-col justify-between rounded-lg border border-stone-200 bg-stone-50 p-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Archive className="h-4 w-4 text-sss-700" />
                  Otvorený ZIP (Typst + MD + originály)
                </div>
                <p className="mt-1 text-xs text-stone-600">
                  Kompletné šablóny Typst (main.typ, cover.typ), issue.json, Markdown texty a originálne SVG/JPG/PNG.
                </p>
              </div>
              <a
                href={api.downloadUrl(`/api/v1/issues/${issue.id}/export/archive`)}
                className="mt-3 block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-center text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                Stiahnuť archívny .zip
              </a>
            </div>

            {/* Serverový Typst PDF (ak je dostupný) */}
            <div className="flex flex-col justify-between rounded-lg border border-stone-200 bg-stone-50 p-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <FileDown className="h-4 w-4 text-sss-700" />
                  Typst Print PDF (3 mm bleed)
                </div>
                <p className="mt-1 text-xs text-stone-600">
                  {health?.capabilities.typst
                    ? 'Server má nainštalovaný Typst — priama kompilácia je dostupná.'
                    : 'Na WebSupport hostingu Typst chýba — použite GitHub Sync nižšie pre automatické CMYK PDF.'}
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                <a
                  href={api.downloadUrl(`/api/v1/issues/${issue.id}/export/pdf?mode=print`)}
                  className={`block flex-1 rounded-md px-3 py-2 text-center text-xs font-semibold ${
                    health?.capabilities.typst
                      ? 'bg-stone-900 text-white hover:bg-stone-700'
                      : 'pointer-events-none bg-stone-200 text-stone-500'
                  }`}
                >
                  Print PDF
                </a>
                <a
                  href={api.downloadUrl(`/api/v1/issues/${issue.id}/export/pdf?mode=web`)}
                  className={`block flex-1 rounded-md px-3 py-2 text-center text-xs font-semibold ${
                    health?.capabilities.typst
                      ? 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
                      : 'pointer-events-none bg-stone-200 text-stone-500'
                  }`}
                >
                  Web PDF
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* GitHub Sync pre CMYK PDF/X-4 a verzie */}
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                <GitBranch className="h-4 w-4 text-sss-700" />
                1-klik GitHub Sync & automatické CMYK PDF/X-4
              </h3>
              <p className="mt-0.5 text-xs text-stone-600">
                Odošle celé číslo (texty, Typst šablóny, originálne obrázky a SVG) do vášho GitHub repozitára.
                Pribalený workflow <code>.github/workflows/build-spravodaj.yml</code> automaticky vygeneruje tlačové CMYK PDF.
              </p>
            </div>
            <button
              disabled={syncing}
              onClick={() => void handleGitHubSync()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-sss-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sss-800 disabled:opacity-50"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <GitBranch className="h-3.5 w-3.5" />
              )}
              Sync na GitHub
            </button>
          </div>
          {syncResult && (
            <div className="mt-3 flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              {syncResult}
            </div>
          )}
          {syncError && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {syncError}
            </div>
          )}
        </div>

        {/* REST API */}
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                <Code2 className="h-4 w-4 text-sss-700" />
                REST API aplikácie (pre AI agentov a integrácie)
              </h3>
              <p className="mt-0.5 text-xs text-stone-600">
                Plne zdokumentované OpenAPI 3.1 rozhranie na{' '}
                <code className="rounded bg-stone-100 px-1 py-0.5">/api/v1/openapi.json</code>.
              </p>
            </div>
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="rounded border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              Otvoriť OpenAPI JSON
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
