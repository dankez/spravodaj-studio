import {
  calculateSpineWidthMm,
  estimateIssuePages,
  getFontPreset,
  type ColophonConfig,
  type CoverConfig,
  type Issue,
} from '@spravodaj/shared';
import { api } from '../api.js';

interface Props {
  issue: Issue;
  locked?: boolean;
  onChange: (patch: Partial<Issue>) => void;
}

export function CoverEditor({ issue, locked = false, onChange }: Props) {
  const preset = getFontPreset(issue.fontPresetId);
  const estPages = estimateIssuePages(issue.articles);
  const spineMm = calculateSpineWidthMm(estPages, issue.paperGsm);
  const totalWidthMm = 155 * 2 + spineMm;
  const allAssets = issue.articles.flatMap((a) => a.images);
  const frontImg = allAssets.find((m) => m.id === issue.cover.frontImageId);
  const backImg = allAssets.find((m) => m.id === issue.cover.backImageId);

  const patchCover = (p: Partial<CoverConfig>) => onChange({ cover: { ...issue.cover, ...p } });
  const patchColophon = (p: Partial<ColophonConfig>) =>
    onChange({ colophon: { ...issue.colophon, ...p } });

  return (
    <div className="flex-1 overflow-y-auto bg-stone-100 p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Živý náhľad rozloženej obálky */}
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-stone-900">Rozložená obálka (4. strana + chrbát + 1. strana)</h2>
              <p className="text-xs text-stone-500">
                Celkový čistý rozmer: <span className="font-mono">{totalWidthMm.toFixed(1)} × 227 mm</span> (s 3 mm bleed:{' '}
                <span className="font-mono">{(totalWidthMm + 6).toFixed(1)} × 233 mm</span>) · Chrbát:{' '}
                <span className="font-mono">{spineMm.toFixed(1)} mm</span> pre cca {estPages} str. ({issue.paperGsm} g/m²)
              </p>
            </div>
          </div>

          <div className="mx-auto flex max-w-3xl overflow-hidden rounded border border-stone-300 shadow-lg" style={{ aspectRatio: `${totalWidthMm} / 227` }}>
            {/* Zadná strana */}
            <div className="relative flex-1 bg-stone-800">
              {backImg && (
                <img
                  src={api.mediaUrl(issue.id, backImg.id, backImg.isSvg ? 'raw' : 'web')}
                  alt="Zadná obálka"
                  className="h-full w-full object-cover"
                />
              )}
              <div
                className="absolute bottom-3 left-3 rounded bg-white/90 px-2 py-1 text-[10px] font-bold text-stone-900"
                style={{ fontFamily: preset.monoFont }}
              >
                ISSN {issue.cover.issn}
              </div>
            </div>

            {/* Chrbát */}
            <div
              className="flex w-7 shrink-0 items-center justify-center text-white"
              style={{ backgroundColor: issue.cover.accentColor || '#1f2937' }}
            >
              <span
                className="-rotate-90 whitespace-nowrap text-[9px] font-bold tracking-wider"
                style={{ fontFamily: preset.sansFont }}
              >
                SPRAVODAJ SSS {issue.number}/{issue.year}
              </span>
            </div>

            {/* Predná strana */}
            <div className="relative flex-1 bg-stone-900">
              {frontImg && (
                <img
                  src={api.mediaUrl(issue.id, frontImg.id, frontImg.isSvg ? 'raw' : 'web')}
                  alt="Predná obálka"
                  className="h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-x-3 top-3 rounded bg-white/90 p-2.5 text-stone-900 backdrop-blur-sm">
                <div
                  className="text-lg font-bold leading-none tracking-[0.08em] sm:text-2xl"
                  style={{ fontFamily: preset.monoFont }}
                >
                  SPRAVODAJ
                </div>
                <div
                  className="mt-1 text-[9px] font-medium tracking-wide text-stone-700 sm:text-[10px]"
                  style={{ fontFamily: preset.monoFont }}
                >
                  slovenskej speleologickej spoločnosti
                </div>
                <div
                  className="mt-1.5 text-[10px] font-bold text-stone-800"
                  style={{ fontFamily: preset.sansFont }}
                >
                  Ročník {issue.volumeRoman} · {issue.number}/{issue.year}
                </div>
              </div>
              {issue.cover.frontCaption && (
                <div className="absolute inset-x-3 bottom-3 rounded bg-black/60 px-2 py-1 text-[10px] text-white">
                  {issue.cover.frontCaption} {issue.cover.frontCredit && `(${issue.cover.frontCredit})`}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Nastavenia obálky a tiráže */}
        <fieldset disabled={locked} className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${locked ? 'opacity-75' : ''}`}>
          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-stone-900">Parametre obálky a papiera</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">Ročník / Rok</label>
                <input
                  type="number"
                  value={issue.year}
                  onChange={(e) => onChange({ year: Number(e.target.value) })}
                  className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">Číslo</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={issue.number}
                  onChange={(e) => onChange({ number: Number(e.target.value) })}
                  className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">Gramáž papiera (g/m²)</label>
                <input
                  type="number"
                  min={70}
                  max={170}
                  value={issue.paperGsm}
                  onChange={(e) => onChange({ paperGsm: Number(e.target.value) })}
                  className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">ISSN</label>
                <input
                  data-preflight-target="cover-issn"
                  type="text"
                  value={issue.cover.issn}
                  onChange={(e) => patchCover({ issn: e.target.value })}
                  className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Foto 1. strany</label>
              <select
                data-preflight-target="cover-front-image"
                value={issue.cover.frontImageId || ''}
                onChange={(e) => patchCover({ frontImageId: e.target.value || undefined })}
                className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">— Bez fotografie —</option>
                {allAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.filename} ({a.isSvg ? 'SVG' : `${a.widthPx}×${a.heightPx}`})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Foto 4. strany (zadná)</label>
              <select
                value={issue.cover.backImageId || ''}
                onChange={(e) => patchCover({ backImageId: e.target.value || undefined })}
                className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
              >
                <option value="">— Bez fotografie —</option>
                {allAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.filename} ({a.isSvg ? 'SVG' : `${a.widthPx}×${a.heightPx}`})
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={issue.cover.frontCaption}
              onChange={(e) => patchCover({ frontCaption: e.target.value })}
              placeholder="Popis titulnej fotografie"
              className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
            />
            <input
              type="text"
              value={issue.cover.frontCredit}
              onChange={(e) => patchCover({ frontCredit: e.target.value })}
              placeholder="Autor titulnej fotografie"
              className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
            />
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm space-y-2.5">
            <h3 className="text-sm font-bold text-stone-900">Tiráž</h3>
            {(
              [
                ['publisher', 'Vydavateľ'],
                ['address', 'Adresa'],
                ['chiefEditor', 'Hlavný redaktor'],
                ['editorialBoard', 'Redakčná rada'],
                ['typesetting', 'Sadzba'],
                ['printHouse', 'Tlačiareň'],
                ['circulation', 'Náklad'],
                ['registration', 'Registrácia / ISSN'],
              ] as Array<[keyof ColophonConfig, string]>
            ).map(([key, label]) => (
              <div key={key}>
                <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">{label}</label>
                <input
                  type="text"
                  value={issue.colophon[key]}
                  onChange={(e) => patchColophon({ [key]: e.target.value })}
                  className="w-full rounded border border-stone-300 px-2.5 py-1 text-xs"
                />
              </div>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
