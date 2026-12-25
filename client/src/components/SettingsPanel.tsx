import { useState } from 'react';
import { Check, KeyRound, Type } from 'lucide-react';
import { FONT_PRESETS, type AiProvider, type FontPresetId, type Issue } from '@spravodaj/shared';
import { loadSettings, saveSettings, type AppSettings } from '../settings.js';

interface Props {
  issue: Issue;
  locked?: boolean;
  onChangeFontPreset: (presetId: FontPresetId) => void;
  onSettingsSaved: (next: AppSettings) => void;
}

export function SettingsPanel({ issue, locked = false, onChangeFontPreset, onSettingsSaved }: Props) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [savedNotice, setSavedNotice] = useState(false);

  const update = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = () => {
    saveSettings(settings);
    onSettingsSaved(settings);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-stone-100 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Výber free fontovej sady */}
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900">
            <Type className="h-4 w-4 text-sss-700" />
            Voľné fontové sady (SIL OFL — 100 % SK / CZ / HU diakritika)
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Predvolená sada <strong>Source Serif 4</strong> je najbližšia pôvodnému komerčnému písmu ITC Legacy Serif.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FONT_PRESETS.map((preset) => {
              const active = issue.fontPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  disabled={locked}
                  onClick={() => onChangeFontPreset(preset.id)}
                  className={`rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    active
                      ? 'border-sss-700 bg-sss-50 ring-1 ring-sss-700'
                      : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-900">{preset.name}</span>
                    {active && (
                      <span className="rounded bg-sss-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Aktívna
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-600">{preset.description}</div>
                  <div
                    className="mt-2 rounded bg-stone-50 px-2 py-1 text-xs text-stone-800"
                    style={{ fontFamily: preset.bodyFont }}
                  >
                    {preset.diacriticsSample}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* AI a GitHub kľúče */}
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                <KeyRound className="h-4 w-4 text-sss-700" />
                Redakčné nastavenia, AI API a GitHub
              </h3>
              <p className="mt-0.5 text-xs text-stone-500">
                API kľúče sú uložené lokálne vo vašom prehliadači (localStorage) — nikdy sa nezapisujú do Git repozitára.
              </p>
            </div>
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-md bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sss-800"
            >
              <Check className="h-3.5 w-3.5" />
              {savedNotice ? 'Uložené!' : 'Uložiť nastavenia'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Vaše meno (pre spoluprácu)
              </label>
              <input
                type="text"
                value={settings.editorName}
                onChange={(e) => update({ editorName: e.target.value })}
                className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Server API_TOKEN (ak je zapnutý na hostingu)
              </label>
              <input
                type="password"
                value={settings.apiToken}
                onChange={(e) => update({ apiToken: e.target.value })}
                placeholder="Voliteľný Bearer token"
                className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="border-t border-stone-200 pt-3">
            <label className="mb-1 block text-xs font-bold text-stone-700">
              Predvolený AI provider
            </label>
            <select
              value={settings.aiProvider}
              onChange={(e) => update({ aiProvider: e.target.value as AiProvider })}
              className="mb-3 w-full rounded border border-stone-300 px-2.5 py-1.5 text-sm sm:w-64"
            >
              <option value="gemini">Google Gemini API</option>
              <option value="openai">OpenAI GPT API</option>
              <option value="openrouter">OpenRouter API</option>
            </select>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="password"
                value={settings.geminiApiKey}
                onChange={(e) => update({ geminiApiKey: e.target.value })}
                placeholder="Google Gemini API Key"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={settings.geminiModel}
                onChange={(e) => update({ geminiModel: e.target.value })}
                placeholder="Gemini model (napr. gemini-2.5-flash)"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="password"
                value={settings.openaiApiKey}
                onChange={(e) => update({ openaiApiKey: e.target.value })}
                placeholder="OpenAI API Key"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={settings.openaiModel}
                onChange={(e) => update({ openaiModel: e.target.value })}
                placeholder="OpenAI model (napr. gpt-4o-mini)"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="password"
                value={settings.openrouterApiKey}
                onChange={(e) => update({ openrouterApiKey: e.target.value })}
                placeholder="OpenRouter API Key"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={settings.openrouterModel}
                onChange={(e) => update({ openrouterModel: e.target.value })}
                placeholder="OpenRouter model (napr. openai/gpt-4o-mini)"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="border-t border-stone-200 pt-3">
            <div className="mb-2 text-xs font-bold text-stone-700">GitHub Sync</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="password"
                value={settings.githubToken}
                onChange={(e) => update({ githubToken: e.target.value })}
                placeholder="GitHub Personal Access Token"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={settings.githubRepo}
                onChange={(e) => update({ githubRepo: e.target.value })}
                placeholder="owner/repo"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="text"
                value={settings.githubBranch}
                onChange={(e) => update({ githubBranch: e.target.value })}
                placeholder="main"
                className="rounded border border-stone-300 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
