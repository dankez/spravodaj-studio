import type { AiProvider } from '@spravodaj/shared';

export interface AppSettings {
  apiToken: string;
  editorName: string;
  aiProvider: AiProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  openrouterApiKey: string;
  openrouterModel: string;
  githubToken: string;
  githubRepo: string;
  githubBranch: string;
}

const STORAGE_KEY = 'spravodaj_sss_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  apiToken: '',
  editorName: 'Redaktor SSS',
  aiProvider: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  openrouterApiKey: '',
  openrouterModel: 'openai/gpt-4o-mini',
  githubToken: '',
  githubRepo: '',
  githubBranch: 'main',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(next: AppSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function activeAiKeyAndModel(settings: AppSettings): {
  provider: AiProvider;
  apiKey: string;
  model: string;
} {
  if (settings.aiProvider === 'gemini') {
    return {
      provider: 'gemini',
      apiKey: settings.geminiApiKey,
      model: settings.geminiModel,
    };
  }
  if (settings.aiProvider === 'openai') {
    return {
      provider: 'openai',
      apiKey: settings.openaiApiKey,
      model: settings.openaiModel,
    };
  }
  return {
    provider: 'openrouter',
    apiKey: settings.openrouterApiKey,
    model: settings.openrouterModel,
  };
}
