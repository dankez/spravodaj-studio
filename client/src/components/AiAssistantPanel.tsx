import { useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import type { AiAction, AiResponse, Article } from '@spravodaj/shared';
import { api } from '../api.js';
import { activeAiKeyAndModel, loadSettings } from '../settings.js';

interface Props {
  issueId: string;
  article: Article | null;
  locked?: boolean;
  onApplyAction: (action: AiAction) => void;
}

export function AiAssistantPanel({ issueId, article, locked = false, onApplyAction }: Props) {
  const [instruction, setInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiResponse | null>(null);
  const [dismissed, setDismissed] = useState<Record<number, boolean>>({});

  const settings = loadSettings();
  const active = activeAiKeyAndModel(settings);

  const runTask = async (task: 'structure' | 'proofread' | 'ambiguities' | 'custom') => {
    if (!article) return;
    setLoading(true);
    setError(null);
    setDismissed({});
    try {
      const res = await api.runAi(issueId, {
        provider: active.provider,
        apiKey: active.apiKey || undefined,
        model: active.model || undefined,
        task,
        instruction: instruction.trim() || undefined,
        articleId: article.id,
      });
      setResult(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (!article) {
    return (
      <div className="p-4 text-xs text-stone-500">
        Vyberte článok, na ktorom má AI redaktor pracovať.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="space-y-2 border-b border-stone-200 p-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-stone-900">
            <Sparkles className="h-3.5 w-3.5 text-sss-700" />
            AI Asistent editora
          </span>
          <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] uppercase text-stone-600">
            {active.provider}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            disabled={loading}
            onClick={() => void runTask('structure')}
            className="rounded border border-stone-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Štruktúrovať import
          </button>
          <button
            disabled={loading}
            onClick={() => void runTask('proofread')}
            className="rounded border border-stone-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Korektúra & štýl
          </button>
          <button
            disabled={loading}
            onClick={() => void runTask('ambiguities')}
            className="col-span-2 rounded border border-stone-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            Nájsť nejasnosti a chýbajúce údaje
          </button>
        </div>

        <textarea
          rows={2}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="Vlastný príkaz (napr. skráť perex na 2 vety, zmeň rubriku...)"
          className="w-full rounded border border-stone-300 px-2 py-1.5 text-xs focus:border-sss-600 focus:outline-none"
        />
        <button
          disabled={loading || !instruction.trim()}
          onClick={() => void runTask('custom')}
          className="flex w-full items-center justify-center gap-1.5 rounded bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sss-800 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          Vykonať zásah
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        {result && (
          <>
            <div className="rounded-lg border border-sss-100 bg-sss-50 p-2.5 text-xs text-stone-800">
              <div className="font-semibold text-sss-800">{result.summary}</div>
              <div className="mt-0.5 text-[10px] text-stone-500">
                Model: {result.model}
              </div>
            </div>

            {result.findings.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Zistenia a upozornenia
                </div>
                {result.findings.map((f, i) => (
                  <div
                    key={i}
                    className="rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900"
                  >
                    {f}
                  </div>
                ))}
              </div>
            )}

            {result.actions.length > 0 && (
              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Navrhované zásahy ({result.actions.length})
                </div>
                {result.actions.map((act, idx) => {
                  if (dismissed[idx]) return null;
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-stone-200 bg-white p-2.5 text-xs shadow-sm"
                    >
                      <div className="font-bold text-stone-900">{act.label}</div>
                      <div className="mt-0.5 text-[11px] text-stone-600">{act.reason}</div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          disabled={locked}
                          onClick={() => {
                            onApplyAction(act);
                            setDismissed((prev) => ({ ...prev, [idx]: true }));
                          }}
                          className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Check className="h-3 w-3" />
                          Použiť zásah
                        </button>
                        <button
                          onClick={() => setDismissed((prev) => ({ ...prev, [idx]: true }))}
                          className="inline-flex items-center gap-1 rounded border border-stone-300 px-2 py-1 text-[11px] text-stone-600 hover:bg-stone-100"
                        >
                          <X className="h-3 w-3" />
                          Zamietnuť
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
