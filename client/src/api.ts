import type {
  AiRequest,
  AiResponse,
  Article,
  AuthStatus,
  Issue,
  MediaAsset,
  PreflightIssue,
  PublicUser,
  UserRole,
} from '@spravodaj/shared';
import { loadSettings } from './settings.js';

const AUTH_TOKEN_KEY = 'spravodaj_auth_token_v1';

export function getSessionToken(): string {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionToken(token: string): void {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearSessionToken(): void {
  setSessionToken('');
}

export interface IssueWithComputed extends Issue {
  estimatedPages?: number;
  spineWidthMm?: number;
  preflight?: PreflightIssue[];
}

export interface LintFinding {
  type: 'spelling' | 'typography';
  word: string;
  message: string;
  suggestions: string[];
  source?: 'sk' | 'cs' | 'typography';
}

export interface HealthStatus {
  ok: boolean;
  capabilities: {
    typst: boolean;
    ghostscript: boolean;
    cmykServerExport: boolean;
    epub3: boolean;
    openArchiveZip: boolean;
    svgPassthrough: boolean;
    yjsCollab: boolean;
  };
  authRequired: boolean;
}

function activeBearerToken(): string {
  const sessionToken = getSessionToken().trim();
  if (sessionToken) return sessionToken;
  return loadSettings().apiToken.trim();
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = activeBearerToken();
  const headers: Record<string, string> = { ...(extra || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(init?.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => reqJson<HealthStatus>('/api/v1/health'),
  authStatus: () => reqJson<AuthStatus>('/api/v1/auth/status'),
  async authSetup(payload: { email: string; name: string; password: string }) {
    const res = await reqJson<{ token: string; user: PublicUser }>('/api/v1/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionToken(res.token);
    return res;
  },
  async authLogin(payload: { email: string; password: string }): Promise<{ token: string; user: PublicUser }> {
    const res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({ error: res.statusText }))) as {
        error?: string;
        code?: string;
      };
      const err = new Error(body.error || `HTTP ${res.status}`) as Error & { code?: string };
      err.code = body.code;
      throw err;
    }
    const data = (await res.json()) as { token: string; user: PublicUser };
    setSessionToken(data.token);
    return data;
  },
  async authSetPassword(payload: { email: string; password: string }) {
    const res = await reqJson<{ token: string; user: PublicUser }>('/api/v1/auth/set-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionToken(res.token);
    return res;
  },
  async authDemoLogin() {
    const res = await reqJson<{ token: string; user: PublicUser }>('/api/v1/auth/demo', {
      method: 'POST',
    });
    setSessionToken(res.token);
    return res;
  },
  listUsers: () => reqJson<{ users: PublicUser[] }>('/api/v1/users'),
  addUser: (payload: { email: string; name?: string; role: UserRole; password?: string }) =>
    reqJson<PublicUser>('/api/v1/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (
    userId: string,
    patch: { name?: string; role?: UserRole; active?: boolean; password?: string | null },
  ) =>
    reqJson<PublicUser>(`/api/v1/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  deleteUser: (userId: string) =>
    reqJson<{ ok: boolean }>(`/api/v1/users/${userId}`, { method: 'DELETE' }),
  listIssues: () => reqJson<IssueWithComputed[]>('/api/v1/issues'),
  getIssue: (issueId: string) => reqJson<IssueWithComputed>(`/api/v1/issues/${issueId}`),
  createIssue: (data: { year: number; number: number; title?: string }) =>
    reqJson<IssueWithComputed>('/api/v1/issues', { method: 'POST', body: JSON.stringify(data) }),
  updateIssue: (issueId: string, patch: Partial<Issue>) =>
    reqJson<Issue>(`/api/v1/issues/${issueId}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteIssue: (issueId: string) =>
    reqJson<{ ok: boolean }>(`/api/v1/issues/${issueId}`, { method: 'DELETE' }),
  setIssueLock: (issueId: string, locked: boolean, lockedBy?: string) =>
    reqJson<Issue>(`/api/v1/issues/${issueId}/lock`, {
      method: 'POST',
      body: JSON.stringify({ locked, lockedBy }),
    }),
  createArticle: (issueId: string, patch?: Partial<Article>) =>
    reqJson<Article>(`/api/v1/issues/${issueId}/articles`, {
      method: 'POST',
      body: JSON.stringify(patch || {}),
    }),
  updateArticle: (issueId: string, articleId: string, patch: Partial<Article>) =>
    reqJson<Article>(`/api/v1/issues/${issueId}/articles/${articleId}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  deleteArticle: (issueId: string, articleId: string) =>
    reqJson<{ ok: boolean }>(`/api/v1/issues/${issueId}/articles/${articleId}`, {
      method: 'DELETE',
    }),
  stripFormatting: (issueId: string, articleId: string) =>
    reqJson<Article>(`/api/v1/issues/${issueId}/articles/${articleId}/strip-formatting`, {
      method: 'POST',
    }),
  fixTypography: (issueId: string, articleId: string) =>
    reqJson<Article>(`/api/v1/issues/${issueId}/articles/${articleId}/fix-typography`, {
      method: 'POST',
    }),
  async importFile(
    issueId: string,
    file: File,
  ): Promise<{ article: Article; warnings: string[]; extractedMediaCount: number }> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`/api/v1/issues/${issueId}/articles/import`, {
      method: 'POST',
      headers: authHeaders(),
      body: fd,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(body.error || `HTTP ${res.status}`);
    }
    return res.json();
  },
  async uploadMedia(issueId: string, articleId: string, file: File): Promise<MediaAsset> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`/api/v1/issues/${issueId}/articles/${articleId}/media`, {
      method: 'POST',
      headers: authHeaders(),
      body: fd,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(body.error || `HTTP ${res.status}`);
    }
    return res.json();
  },
  runAi: (issueId: string, payload: AiRequest) =>
    reqJson<AiResponse>(`/api/v1/issues/${issueId}/ai`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runAiSelection: (payload: {
    provider: 'gemini' | 'openai' | 'openrouter';
    apiKey?: string;
    model?: string;
    selectedText: string;
    instruction: string;
    language?: 'sk' | 'cs' | 'hu';
    articleTitle?: string;
  }) =>
    reqJson<{
      provider: string;
      model: string;
      summary: string;
      replacementHtml: string;
    }>('/api/v1/ai/selection', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  spellcheck: (text: string, language: 'sk' | 'cs' | 'hu' = 'sk') =>
    reqJson<{ language: string; count: number; findings: LintFinding[] }>('/api/v1/spellcheck', {
      method: 'POST',
      body: JSON.stringify({ text, language }),
    }),
  spellcheckSuggest: (word: string, language: 'sk' | 'cs' | 'hu' = 'sk') =>
    reqJson<{ word: string; language: string; suggestions: string[] }>(
      `/api/v1/spellcheck/suggest?word=${encodeURIComponent(word)}&language=${encodeURIComponent(language)}`,
    ),
  ignoreWord: (word: string) =>
    reqJson<{ ok: boolean; word: string; customCount: number }>('/api/v1/spellcheck/ignore', {
      method: 'POST',
      body: JSON.stringify({ word }),
    }),
  syncGitHub: (
    issueId: string,
    payload: { token: string; repo: string; branch: string; commitMessage?: string },
  ) =>
    reqJson<{ repo: string; branch: string; commitSha: string; filesUploaded: number; url: string }>(
      `/api/v1/issues/${issueId}/sync/github`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  downloadUrl(path: string): string {
    const token = activeBearerToken();
    if (!token) return path;
    const sep = path.includes('?') ? '&' : '?';
    return `${path}${sep}token=${encodeURIComponent(token)}`;
  },
  mediaUrl(issueId: string, assetId: string, variant: 'raw' | 'web'): string {
    return api.downloadUrl(`/api/v1/issues/${issueId}/media/${assetId}/${variant}`);
  },
};
