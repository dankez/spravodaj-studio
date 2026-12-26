import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  Columns2,
  Download,
  Eye,
  FileText,
  Settings,
  Sparkles,
  Users,
  Plus,
  Lock,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Unlock,
  Trash2,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import {
  getFontPreset,
  runIssuePreflight,
  type AiAction,
  type Article,
  type ArticleComment,
  type CommentStatus,
  type FontPresetId,
  type Issue,
  type PreflightIssue,
  type PublicUser,
} from '@spravodaj/shared';
import { api, clearSessionToken, type HealthStatus, type IssueWithComputed } from './api.js';
import { loadSettings, type AppSettings } from './settings.js';
import { ArticleSidebar } from './components/ArticleSidebar.js';
import { LoginScreen } from './components/LoginScreen.js';
import { SplitScrollView } from './components/SplitScrollView.js';
import { ThemeToggleButton } from './components/ThemeToggleButton.js';
import type { CommentDraft } from './components/CommentsPanel.js';

const ArticleEditor = lazy(() =>
  import('./components/ArticleEditor.js').then((m) => ({ default: m.ArticleEditor })),
);
const LiveSpreadPreview = lazy(() =>
  import('./components/LiveSpreadPreview.js').then((m) => ({ default: m.LiveSpreadPreview })),
);
const CoverEditor = lazy(() =>
  import('./components/CoverEditor.js').then((m) => ({ default: m.CoverEditor })),
);
const PreflightPanel = lazy(() =>
  import('./components/PreflightPanel.js').then((m) => ({ default: m.PreflightPanel })),
);
const AiAssistantPanel = lazy(() =>
  import('./components/AiAssistantPanel.js').then((m) => ({ default: m.AiAssistantPanel })),
);
const CommentsPanel = lazy(() =>
  import('./components/CommentsPanel.js').then((m) => ({ default: m.CommentsPanel })),
);
const ExportPanel = lazy(() =>
  import('./components/ExportPanel.js').then((m) => ({ default: m.ExportPanel })),
);
const SettingsPanel = lazy(() =>
  import('./components/SettingsPanel.js').then((m) => ({ default: m.SettingsPanel })),
);
const UsersPanel = lazy(() =>
  import('./components/UsersPanel.js').then((m) => ({ default: m.UsersPanel })),
);
const SimpleArticleMode = lazy(() =>
  import('./components/SimpleArticleMode.js').then((m) => ({ default: m.SimpleArticleMode })),
);

type Tab = 'editor' | 'split' | 'cover' | 'preview' | 'export' | 'settings' | 'users';
type RightPanel = 'preflight' | 'comments' | 'ai';
type AppMode = 'full' | 'simple';

function getInitialAppMode(): AppMode {
  try {
    const param = new URLSearchParams(window.location.search).get('mode');
    if (param === 'simple' || param === 'full') return param;
    const saved = localStorage.getItem('spravodaj_app_mode_v1');
    if (saved === 'simple' || saved === 'full') return saved;
  } catch {
    // ignore
  }
  return 'full';
}

export function App() {
  const [appMode, setAppModeState] = useState<AppMode>(getInitialAppMode);
  const [authReady, setAuthReady] = useState(false);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [issues, setIssues] = useState<IssueWithComputed[]>([]);
  const [activeIssue, setActiveIssue] = useState<IssueWithComputed | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('editor');
  const [rightPanel, setRightPanel] = useState<RightPanel>('preflight');
  const [editorSidebarOpen, setEditorSidebarOpen] = useState(true);
  const [splitSidebarOpen, setSplitSidebarOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('spravodaj_split_sidebar_v1');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // ignore
    }
    return typeof window !== 'undefined' ? window.innerWidth >= 1280 : false;
  });
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ignoredPreflightIds, setIgnoredPreflightIds] = useState<string[]>([]);
  const [participants, setParticipants] = useState<Array<{ name: string; color: string }>>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [printSingleArticleId, setPrintSingleArticleId] = useState<string | null>(null);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [pendingCommentDraft, setPendingCommentDraft] = useState<CommentDraft | null>(null);
  const [focusCommentRequest, setFocusCommentRequest] = useState<{ id: string; seq: number } | null>(
    null,
  );
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onAfterPrint = () => setPrintSingleArticleId(null);
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  const handlePrintSingleArticle = useCallback((articleId: string) => {
    setPrintSingleArticleId(articleId);
    window.setTimeout(() => window.print(), 180);
  }, []);

  const setAppMode = useCallback((mode: AppMode) => {
    setAppModeState(mode);
    try {
      localStorage.setItem('spravodaj_app_mode_v1', mode);
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshIssue = useCallback(async (issueId: string) => {
    const loaded = await api.getIssue(issueId);
    setActiveIssue(loaded);
    setIssues((prev) => prev.map((i) => (i.id === loaded.id ? loaded : i)));
  }, []);

  const loadIssuesData = useCallback(async () => {
    setLoadError(null);
    try {
      const [h, list] = await Promise.all([api.health(), api.listIssues()]);
      setHealth(h);
      setIssues(list);
      if (list.length > 0) {
        const full = await api.getIssue(list[0].id);
        setActiveIssue(full);
        if (full.articles.length > 0) setSelectedArticleId(full.articles[0].id);
      } else {
        setActiveIssue(null);
        setSelectedArticleId(null);
      }
    } catch (err) {
      const msg = (err as Error).message || 'Backend API neodpovedá.';
      setLoadError(msg);
      showToast(`Chyba načítania API: ${msg}`);
    }
  }, [showToast]);

  const loadInitial = useCallback(async () => {
    setLoadError(null);
    try {
      const status = await api.authStatus();
      setAuthInitialized(status.initialized);
      if (status.authenticated && status.user) {
        setCurrentUser(status.user);
        setAuthReady(true);
        await loadIssuesData();
      } else if (status.demoAutoLogin) {
        try {
          const demo = await api.authDemoLogin();
          setCurrentUser(demo.user);
          setAuthReady(true);
          await loadIssuesData();
        } catch {
          setCurrentUser(null);
          setAuthReady(true);
        }
      } else {
        setCurrentUser(null);
        setAuthReady(true);
      }
    } catch (err) {
      const msg = (err as Error).message || 'Backend API neodpovedá.';
      setLoadError(msg);
      setAuthReady(true);
    }
  }, [loadIssuesData]);

  const handleAuthenticated = useCallback(
    async (user: PublicUser) => {
      setAuthInitialized(true);
      setCurrentUser(user);
      setTab('editor');
      await loadIssuesData();
    },
    [loadIssuesData],
  );

  const handleLogout = useCallback(() => {
    clearSessionToken();
    setCurrentUser(null);
    setActiveIssue(null);
    setIssues([]);
    setSelectedArticleId(null);
    setTab('editor');
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // Načítať ignorované preflight námietky pre aktívne číslo z localStorage
  useEffect(() => {
    if (!activeIssue?.id) {
      setIgnoredPreflightIds([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`spravodaj_ignored_${activeIssue.id}`);
      setIgnoredPreflightIds(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setIgnoredPreflightIds([]);
    }
  }, [activeIssue?.id]);

  // Dynamické načítanie vybranej Google Fonts sady
  useEffect(() => {
    if (!activeIssue) return;
    const preset = getFontPreset(activeIssue.fontPresetId);
    const link = document.getElementById('spravodaj-font-link') as HTMLLinkElement | null;
    if (link && link.href !== preset.googleFontsUrl) {
      link.href = preset.googleFontsUrl;
    }
  }, [activeIssue?.fontPresetId]);

  // Real-time presence cez WebSocket (Yjs collab room)
  useEffect(() => {
    if (!activeIssue || !selectedArticleId) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/collab/${activeIssue.id}/${selectedArticleId}?name=${encodeURIComponent(currentUser?.name || settings.editorName || 'Redaktor')}&color=%232f5d3f`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type: string;
            participants?: Array<{ name: string; color: string }>;
          };
          if (msg.type === 'presence' && Array.isArray(msg.participants)) {
            setParticipants(msg.participants);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // offline fallback
    }
    return () => {
      ws?.close();
    };
  }, [activeIssue?.id, selectedArticleId, currentUser?.name, settings.editorName]);

  const selectedArticle = useMemo(
    () => activeIssue?.articles.find((a) => a.id === selectedArticleId) ?? null,
    [activeIssue, selectedArticleId],
  );

  const preflight = useMemo(
    () => (activeIssue ? runIssuePreflight(activeIssue) : []),
    [activeIssue],
  );

  const activePreflight = useMemo(() => {
    const ign = new Set(ignoredPreflightIds);
    return preflight.filter((f) => !ign.has(f.id));
  }, [preflight, ignoredPreflightIds]);

  const errorCount = activePreflight.filter((f) => f.severity === 'error').length;

  const scheduleIssueSave = useCallback(
    (next: Issue) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void api.updateIssue(next.id, next).catch((err) => {
          showToast(`Chyba ukladania: ${(err as Error).message}`);
        });
      }, 450);
    },
    [showToast],
  );

  const handleIssueChange = useCallback(
    (patch: Partial<Issue>) => {
      setActiveIssue((prev) => {
        if (!prev || prev.locked) return prev;
        const updated: IssueWithComputed = { ...prev, ...patch };
        scheduleIssueSave(updated);
        return updated;
      });
    },
    [scheduleIssueSave],
  );

  const handleArticleChange = useCallback(
    (patch: Partial<Article>) => {
      if (!selectedArticleId) return;
      setActiveIssue((prev) => {
        if (!prev || prev.locked) return prev;
        const updatedArticles = prev.articles.map((a) =>
          a.id === selectedArticleId
            ? { ...a, ...patch, updatedAt: new Date().toISOString() }
            : a,
        );
        const updatedIssue: IssueWithComputed = { ...prev, articles: updatedArticles };
        scheduleIssueSave(updatedIssue);
        return updatedIssue;
      });
    },
    [selectedArticleId, scheduleIssueSave],
  );

  const handleToggleLock = async () => {
    if (!activeIssue) return;
    const nextLocked = !activeIssue.locked;
    if (
      nextLocked &&
      !window.confirm(
        `Uzamknúť „${activeIssue.title}“ pre tlač?\nPo uzamknutí nebude možné číslo upravovať ani zmazať, až kým ho znova neodomknete.`,
      )
    ) {
      return;
    }
    try {
      const saved = await api.setIssueLock(activeIssue.id, nextLocked, currentUser?.name || settings.editorName);
      setActiveIssue((prev) => (prev ? { ...prev, ...saved } : saved));
      setIssues((prev) => prev.map((i) => (i.id === saved.id ? { ...i, ...saved } : i)));
      showToast(
        nextLocked
          ? 'Spravodaj bol uzamknutý pre tlač.'
          : 'Spravodaj bol odomknutý na úpravy.',
      );
    } catch (err) {
      showToast(`Chyba: ${(err as Error).message}`);
    }
  };

  const handleDeleteIssue = async () => {
    if (!activeIssue) return;
    if (activeIssue.locked) {
      showToast('Uzamknutý spravodaj nie je možné zmazať. Najprv ho odomknite.');
      return;
    }
    if (
      !window.confirm(
        `Naozaj chcete natrvalo zmazať celý „${activeIssue.title}“ vrátane všetkých článkov a médií (${activeIssue.articles.length} čl.)?`,
      )
    ) {
      return;
    }
    try {
      await api.deleteIssue(activeIssue.id);
      const remaining = issues.filter((i) => i.id !== activeIssue.id);
      setIssues(remaining);
      if (remaining.length > 0) {
        const nextFull = await api.getIssue(remaining[0].id);
        setActiveIssue(nextFull);
        setSelectedArticleId(nextFull.articles[0]?.id ?? null);
      } else {
        setActiveIssue(null);
        setSelectedArticleId(null);
      }
      showToast(`Zmazané číslo: ${activeIssue.title}`);
    } catch (err) {
      showToast(`Chyba mazania: ${(err as Error).message}`);
    }
  };

  const handleCreateIssue = async () => {
    const year = new Date().getFullYear();
    const num = (issues[0]?.number ?? 0) + 1;
    const created = await api.createIssue({ year, number: num });
    setIssues((prev) => [created, ...prev]);
    setActiveIssue(created);
    setSelectedArticleId(null);
    showToast(`Vytvorené číslo ${created.title}`);
  };

  const handleCreateArticle = async () => {
    if (!activeIssue) return;
    const art = await api.createArticle(activeIssue.id, { title: 'Nový článok' });
    await refreshIssue(activeIssue.id);
    setSelectedArticleId(art.id);
    setTab('editor');
  };

  const handleImportFile = async (file: File) => {
    if (!activeIssue) return;
    try {
      const res = await api.importFile(activeIssue.id, file);
      await refreshIssue(activeIssue.id);
      setSelectedArticleId(res.article.id);
      setTab('editor');
      showToast(
        `Importované: ${res.article.title}${res.extractedMediaCount > 0 ? ` (+${res.extractedMediaCount} médií)` : ''}`,
      );
    } catch (err) {
      showToast(`Chyba importu: ${(err as Error).message}`);
    }
  };

  const handleDeleteArticle = async (articleId: string) => {
    if (!activeIssue) return;
    await api.deleteArticle(activeIssue.id, articleId);
    await refreshIssue(activeIssue.id);
    if (selectedArticleId === articleId) {
      setSelectedArticleId(null);
    }
  };

  const handleMoveArticle = (articleId: string, dir: -1 | 1) => {
    if (!activeIssue) return;
    const list = [...activeIssue.articles].sort((a, b) => a.order - b.order);
    const idx = list.findIndex((a) => a.id === articleId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(target, 0, moved);
    const reordered = list.map((a, i) => ({ ...a, order: i }));
    handleIssueChange({ articles: reordered });
  };

  const handleStripFormatting = async () => {
    if (!activeIssue || !selectedArticle) return;
    await api.stripFormatting(activeIssue.id, selectedArticle.id);
    await refreshIssue(activeIssue.id);
    showToast('Formátovanie, layoutové tabuľky, hlavičky a päty odstránené.');
  };

  const handleFixTypography = async () => {
    if (!activeIssue || !selectedArticle) return;
    const updated = await api.fixTypography(activeIssue.id, selectedArticle.id);
    await refreshIssue(activeIssue.id);
    showToast(`Typografia opravená (${updated.language.toUpperCase()}).`);
  };

  const handleUploadMedia = async (file: File) => {
    if (!activeIssue || !selectedArticle) return;
    const asset = await api.uploadMedia(activeIssue.id, selectedArticle.id, file);
    await refreshIssue(activeIssue.id);
    showToast(
      asset.isSvg
        ? `SVG „${asset.filename}“ pridané bez kompresie.`
        : `Obrázok „${asset.filename}“ pridaný.`,
    );
  };

  const handleFocusPreflightIssue = useCallback((item: PreflightIssue, focusInput = true) => {
    let nextTab: Tab = 'editor';
    let targetKey = '';

    switch (item.code) {
      case 'COVER_NO_FRONT_IMAGE':
        nextTab = 'cover';
        targetKey = 'cover-front-image';
        break;
      case 'MISSING_ISSN':
        nextTab = 'cover';
        targetKey = 'cover-issn';
        break;
      case 'EMPTY_ISSUE':
        nextTab = 'editor';
        targetKey = 'import-dropzone';
        break;
      case 'MISSING_RUBRIC':
        nextTab = 'editor';
        targetKey = 'article-rubric';
        break;
      case 'MISSING_AUTHOR':
        nextTab = 'editor';
        targetKey = 'article-authors';
        break;
      case 'TYPOGRAPHY_ISSUES':
      case 'FIG_REF_MISSING':
      case 'FIG_COUNT_MISMATCH':
        nextTab = 'editor';
        targetKey = 'article-editor';
        break;
      case 'IMAGE_MISSING_CAPTION':
        nextTab = 'editor';
        targetKey = item.assetId ? `asset-${item.assetId}-caption` : '';
        break;
      case 'IMAGE_MISSING_CREDIT':
        nextTab = 'editor';
        targetKey = item.assetId ? `asset-${item.assetId}-credit` : '';
        break;
      case 'IMAGE_LOW_DPI':
      case 'IMAGE_MARGINAL_DPI':
      case 'SVG_MISSING_VIEWBOX':
      case 'SVG_EXTERNAL_LINK':
        nextTab = 'editor';
        targetKey = item.assetId ? `asset-${item.assetId}` : '';
        break;
      default:
        nextTab = 'editor';
        targetKey = item.assetId ? `asset-${item.assetId}` : 'article-editor';
    }

    if (item.articleId) {
      setSelectedArticleId(item.articleId);
    }
    setTab(nextTab);

    if (!targetKey) return;

    const triggerFlash = (attemptsLeft: number) => {
      const el = document.querySelector<HTMLElement>(`[data-preflight-target="${targetKey}"]`);
      if (!el) {
        if (attemptsLeft > 0) {
          window.setTimeout(() => triggerFlash(attemptsLeft - 1), 60);
        }
        return;
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('sss-flash-highlight');
      // Force reflow so the 3x blink animation replays reliably on repeated clicks
      void el.offsetWidth;
      el.classList.add('sss-flash-highlight');
      if (focusInput && el.matches('input, select, textarea')) {
        el.focus({ preventScroll: true });
      }
      window.setTimeout(() => {
        el.classList.remove('sss-flash-highlight');
      }, 1600);
    };

    window.setTimeout(() => triggerFlash(5), 90);
  }, []);

  const handleIgnorePreflight = useCallback(
    (id: string) => {
      if (!activeIssue?.id) return;
      setIgnoredPreflightIds((prev) => {
        const next = prev.includes(id) ? prev : [...prev, id];
        localStorage.setItem(`spravodaj_ignored_${activeIssue.id}`, JSON.stringify(next));
        return next;
      });
    },
    [activeIssue?.id],
  );

  const handleRestoreIgnoredPreflight = useCallback(() => {
    if (!activeIssue?.id) return;
    setIgnoredPreflightIds([]);
    localStorage.removeItem(`spravodaj_ignored_${activeIssue.id}`);
    showToast('Ignorované námietky boli obnovené.');
  }, [activeIssue?.id, showToast]);

  const handleResolvePreflightField = useCallback(
    async (item: PreflightIssue, value: string) => {
      if (!activeIssue || activeIssue.locked) return;
      if (item.code === 'MISSING_ISSN') {
        const saved = await api.updateIssue(activeIssue.id, {
          cover: { ...activeIssue.cover, issn: value },
        });
        setActiveIssue((prev) => (prev ? { ...prev, ...saved } : saved));
        showToast('ISSN doplnené.');
        return;
      }
      if (!item.articleId) return;
      const art = activeIssue.articles.find((a) => a.id === item.articleId);
      if (!art) return;

      if (item.code === 'MISSING_AUTHOR') {
        await api.updateArticle(activeIssue.id, art.id, { authors: value });
        await refreshIssue(activeIssue.id);
        showToast('Autor článku doplnený.');
      } else if (item.code === 'MISSING_RUBRIC') {
        await api.updateArticle(activeIssue.id, art.id, { rubric: value });
        await refreshIssue(activeIssue.id);
        showToast('Rubrika nastavená.');
      } else if (item.code === 'IMAGE_MISSING_CAPTION' && item.assetId) {
        const nextImages = art.images.map((m) =>
          m.id === item.assetId ? { ...m, caption: value } : m,
        );
        await api.updateArticle(activeIssue.id, art.id, { images: nextImages });
        await refreshIssue(activeIssue.id);
        showToast('Popis obrázka doplnený.');
      } else if (item.code === 'IMAGE_MISSING_CREDIT' && item.assetId) {
        const nextImages = art.images.map((m) =>
          m.id === item.assetId ? { ...m, credit: value } : m,
        );
        await api.updateArticle(activeIssue.id, art.id, { images: nextImages });
        await refreshIssue(activeIssue.id);
        showToast('Kredit obrázka doplnený.');
      }
    },
    [activeIssue, refreshIssue, showToast],
  );

  const handleQuickFix = async (item: PreflightIssue) => {
    if (!activeIssue || !item.articleId) return;
    if (item.fixType === 'typography') {
      await api.fixTypography(activeIssue.id, item.articleId);
      await refreshIssue(activeIssue.id);
      showToast('Typografia automaticky opravená.');
    } else if (item.fixType === 'image-placement' && item.assetId) {
      const art = activeIssue.articles.find((a) => a.id === item.articleId);
      if (!art) return;
      const nextImages = art.images.map((m) =>
        m.id === item.assetId ? { ...m, placement: 'col1' as const } : m,
      );
      await api.updateArticle(activeIssue.id, art.id, { images: nextImages });
      await refreshIssue(activeIssue.id);
      showToast('Šírka obrázka zmenšená na 1 stĺpec (65,5 mm) pre vyššie DPI.');
    }
  };

  const handleApplyAiAction = (action: AiAction) => {
    if (!selectedArticle) return;
    if (action.type === 'replace_html' && action.newHtml) {
      handleArticleChange({ bodyHtml: action.newHtml });
      showToast(`AI zásah aplikovaný: ${action.label}`);
    } else if (action.type === 'update_metadata' && action.metadata) {
      handleArticleChange(action.metadata);
      showToast(`Metadáta aktualizované: ${action.label}`);
    } else if (action.type === 'update_image' && action.assetId && action.imageUpdate) {
      const nextImages = selectedArticle.images.map((m) =>
        m.id === action.assetId ? { ...m, ...action.imageUpdate } : m,
      );
      handleArticleChange({ images: nextImages });
      showToast(`Obrázok upravený: ${action.label}`);
    }
  };

  const handleChangeFontPreset = async (fontPresetId: FontPresetId) => {
    if (!activeIssue) return;
    handleIssueChange({ fontPresetId });
    showToast(`Fontová sada zmenená.`);
  };

  const selectedComments: ArticleComment[] = selectedArticle?.comments || [];
  const openCommentsCount = selectedComments.filter((c) => c.status === 'open').length;

  const isRightSidebarOpen = tab === 'split' ? splitSidebarOpen : editorSidebarOpen;

  const setRightSidebarOpen = useCallback(
    (open: boolean) => {
      if (tab === 'split') {
        setSplitSidebarOpen(open);
        try {
          localStorage.setItem('spravodaj_split_sidebar_v1', open ? '1' : '0');
        } catch {
          // ignore
        }
      } else {
        setEditorSidebarOpen(open);
      }
    },
    [tab],
  );

  const handleStartComment = (draft: CommentDraft) => {
    setPendingCommentDraft(draft);
    setActiveCommentId(null);
    setRightPanel('comments');
    setRightSidebarOpen(true);
  };

  const handleSelectComment = (commentId: string) => {
    setActiveCommentId(commentId);
    setFocusCommentRequest((prev) => ({ id: commentId, seq: (prev?.seq ?? 0) + 1 }));
    setRightPanel('comments');
    setRightSidebarOpen(true);
  };

  const handleCreateComment = (draft: CommentDraft, text: string) => {
    if (!selectedArticle || activeIssue?.locked) return;
    const now = new Date().toISOString();
    const id = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nextComment: ArticleComment = {
      id,
      quote: draft.quote,
      from: draft.from,
      to: draft.to,
      author: currentUser?.name || currentUser?.email || 'Redaktor',
      text,
      status: 'open',
      replies: [],
      createdAt: now,
      updatedAt: now,
    };
    handleArticleChange({ comments: [...selectedComments, nextComment] });
    setPendingCommentDraft(null);
    setActiveCommentId(id);
    showToast('Komentár pridaný.');
  };

  const handleReplyComment = (commentId: string, text: string) => {
    if (!selectedArticle || activeIssue?.locked) return;
    const now = new Date().toISOString();
    const next = selectedComments.map((c) =>
      c.id === commentId
        ? {
            ...c,
            updatedAt: now,
            replies: [
              ...(c.replies || []),
              {
                id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                author: currentUser?.name || currentUser?.email || 'Redaktor',
                text,
                createdAt: now,
              },
            ],
          }
        : c,
    );
    handleArticleChange({ comments: next });
  };

  const handleSetCommentStatus = (commentId: string, status: CommentStatus) => {
    if (!selectedArticle || activeIssue?.locked) return;
    const now = new Date().toISOString();
    const next = selectedComments.map((c) =>
      c.id === commentId ? { ...c, status, updatedAt: now } : c,
    );
    handleArticleChange({ comments: next });
    showToast(
      status === 'done'
        ? 'Komentár označený ako hotový.'
        : status === 'rejected'
          ? 'Komentár odmietnutý.'
          : 'Komentár znovu otvorený.',
    );
  };

  const handleDeleteComment = (commentId: string) => {
    if (!selectedArticle || activeIssue?.locked) return;
    handleArticleChange({ comments: selectedComments.filter((c) => c.id !== commentId) });
    if (activeCommentId === commentId) setActiveCommentId(null);
    showToast('Komentár odstránený.');
  };

  if (!authReady) {
    return (
      <main className="flex h-screen items-center justify-center bg-stone-100 text-sm text-stone-600">
        Načítavam Spravodaj SSS Studio...
      </main>
    );
  }

  if (loadError && !currentUser) {
    return (
      <main className="flex h-screen items-center justify-center bg-stone-100 p-4">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <div className="text-sm font-bold text-red-700">Nepodarilo sa pripojiť k serveru</div>
          <p className="mt-1 text-xs text-stone-600">{loadError}</p>
          <button
            onClick={() => void loadInitial()}
            className="mt-3 rounded-md bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sss-800"
          >
            Skúsiť znova
          </button>
        </div>
      </main>
    );
  }

  if (!currentUser) {
    return (
      <LoginScreen
        initialized={authInitialized}
        onAuthenticated={(user) => void handleAuthenticated(user)}
      />
    );
  }

  const viewFallback = (
    <div className="flex flex-1 items-center justify-center bg-stone-50 text-sm text-stone-600">
      Načítavam pohľad...
    </div>
  );

  if (appMode === 'simple' && activeIssue) {
    return (
      <>
        <Suspense fallback={<main className="flex h-screen items-center justify-center bg-stone-100 text-sm text-stone-600">Načítavam režim 1 článok...</main>}>
          <SimpleArticleMode
          issue={activeIssue}
          article={selectedArticle}
          currentUser={currentUser}
          ignoredIds={ignoredPreflightIds}
          onSwitchToFull={() => setAppMode('full')}
          onLogout={handleLogout}
          onCreateArticle={handleCreateArticle}
          onImportFile={handleImportFile}
          onArticleChange={handleArticleChange}
          onStripFormatting={handleStripFormatting}
          onFixTypography={handleFixTypography}
          onUploadMedia={handleUploadMedia}
          onFocusIssue={handleFocusPreflightIssue}
          onQuickFix={handleQuickFix}
          onResolveField={handleResolvePreflightField}
          onIgnore={handleIgnorePreflight}
          onRestoreIgnored={handleRestoreIgnoredPreflight}
          onApplyAiAction={handleApplyAiAction}
          activeCommentId={activeCommentId}
          pendingCommentDraft={pendingCommentDraft}
          focusCommentRequest={focusCommentRequest}
          onStartComment={handleStartComment}
          onSelectComment={handleSelectComment}
          onCancelCommentDraft={() => setPendingCommentDraft(null)}
          onCreateComment={handleCreateComment}
          onReplyComment={handleReplyComment}
          onSetCommentStatus={handleSetCommentStatus}
          onDeleteComment={handleDeleteComment}
        />
        </Suspense>
        {toast && (
          <div className="no-print fixed bottom-4 right-4 z-50 rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <>
    <div className={`flex h-screen flex-col overflow-hidden bg-stone-100 ${printSingleArticleId ? 'no-print' : ''}`}>
      <a
        href="#main-content"
        className="no-print sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-sss-700 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Preskočiť na hlavný obsah
      </a>
      {/* Horná lišta */}
      <header className="no-print flex h-13 shrink-0 items-center justify-between border-b border-stone-200 bg-white px-4 py-2 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="sss-brand-badge rounded px-2 py-0.5 font-mono text-xs font-bold tracking-wider">
              SPRAVODAJ SSS
            </span>
          </div>

          <select
            value={activeIssue?.id || ''}
            onChange={async (e) => {
              const full = await api.getIssue(e.target.value);
              setActiveIssue(full);
              setSelectedArticleId(full.articles[0]?.id ?? null);
            }}
            className="rounded border border-stone-300 bg-stone-50 px-2 py-1 text-xs font-semibold text-stone-800"
          >
            {issues.map((i) => (
              <option key={i.id} value={i.id}>
                {i.locked ? '🔒 ' : ''}{i.title} ({i.articles.length} čl.)
              </option>
            ))}
          </select>

          <button
            onClick={() => void handleCreateIssue()}
            className="inline-flex items-center gap-1 rounded border border-stone-300 px-2 py-1 text-xs text-stone-700 hover:bg-stone-100"
            title="Vytvoriť nové číslo"
            aria-label="Vytvoriť nové číslo"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          {activeIssue && (
            <>
              <button
                onClick={() => void handleToggleLock()}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold transition ${
                  activeIssue.locked
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                }`}
                title={
                  activeIssue.locked
                    ? 'Odomknúť spravodaj na úpravy'
                    : 'Uzamknúť spravodaj (pripravený na tlač)'
                }
              >
                {activeIssue.locked ? (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Uzamknuté</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Uzamknúť</span>
                  </>
                )}
              </button>

              <button
                onClick={() => void handleDeleteIssue()}
                disabled={Boolean(activeIssue.locked)}
                className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                title={
                  activeIssue.locked
                    ? 'Uzamknutý spravodaj nemožno zmazať — najprv ho odomknite'
                    : 'Zmazať celý spravodaj'
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Zmazať</span>
              </button>
            </>
          )}
        </div>

        {/* Navigácia režimov */}
        <nav className="flex items-center gap-1">
          {(
            [
              ['editor', 'Editor', FileText],
              ['split', 'Split', Columns2],
              ['cover', 'Obálka & Tiráž', BookMarked],
              ['preview', 'Náhľad 155×227', Eye],
              ['export', 'Export & API', Download],
              ['settings', 'Fonty & AI', Settings],
              ...(currentUser.role === 'admin'
                ? ([['users', 'Užívatelia', ShieldCheck]] as Array<[Tab, string, typeof FileText]>)
                : []),
            ] as Array<[Tab, string, typeof FileText]>
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                tab === key
                  ? 'bg-sss-700 text-white'
                  : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{label}</span>
            </button>
          ))}
        </nav>

        {/* Online redaktori a odhlásenie */}
        <div className="flex items-center gap-2 text-xs text-stone-600">
          <button
            type="button"
            onClick={() => setAppMode('simple')}
            className="rounded border border-sss-600 bg-sss-50 px-2 py-1 text-[11px] font-semibold text-sss-800 hover:bg-sss-100"
            title="Zjednodušený režim pre úpravu jedného článku"
          >
            1 článok
          </button>
          <span
            className="hidden max-w-[120px] truncate text-[11px] font-semibold text-stone-700 lg:inline"
            title={currentUser.email}
          >
            {currentUser.name}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"
            title={participants.map((p) => p.name).join(', ') || currentUser.name}
          >
            <Users className="h-3 w-3" />
            {Math.max(1, participants.length)}
          </span>
          <ThemeToggleButton />
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
            title="Odhlásiť sa"
            aria-label="Odhlásiť sa"
          >
            <LogOut className="h-3 w-3" />
          </button>
        </div>
      </header>

      {/* Banner pre uzamknutý spravodaj pripravený na tlač */}
      {activeIssue?.locked && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-emerald-300 bg-emerald-50 px-4 py-1.5 text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-semibold">
            <Lock className="h-3.5 w-3.5" />
            <span>
              Spravodaj je uzamknutý a pripravený na tlač — úpravy a mazanie sú zakázané
              {activeIssue.lockedBy ? ` (${activeIssue.lockedBy})` : ''}.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('export')}
              className="rounded bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
            >
              Exportovať
            </button>
            <button
              onClick={() => void handleToggleLock()}
              className="rounded border border-emerald-600 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Odomknúť
            </button>
          </div>
        </div>
      )}

      {/* Hlavný obsah */}
      <main id="main-content" className="flex flex-1 overflow-hidden">
      <Suspense fallback={viewFallback}>
      {!activeIssue ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-stone-600">
          {loadError ? (
            <div className="max-w-md rounded-xl border border-red-200 bg-white p-5 shadow-sm">
              <div className="text-sm font-bold text-red-700">Nepodarilo sa pripojiť k serveru</div>
              <p className="mt-1 text-xs text-stone-600">{loadError}</p>
              <button
                onClick={() => void loadInitial()}
                className="mt-3 rounded-md bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sss-800"
              >
                Skúsiť znova
              </button>
            </div>
          ) : issues.length === 0 && health ? (
            <div className="max-w-md rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="text-sm font-bold text-stone-900">Zatiaľ nemáte žiadny spravodaj</div>
              <p className="mt-1 text-xs text-stone-600">
                Vytvorte nové číslo a môžete začať importovať články.
              </p>
              <button
                onClick={() => void handleCreateIssue()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-sss-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sss-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Vytvoriť nové číslo
              </button>
            </div>
          ) : (
            'Načítavam Spravodaj SSS Studio...'
          )}
        </div>
      ) : tab === 'editor' || tab === 'split' ? (
        <div className="flex min-w-0 flex-1 overflow-hidden">
          <ArticleSidebar
            articles={activeIssue.articles}
            selectedId={selectedArticleId}
            locked={Boolean(activeIssue.locked)}
            onSelect={setSelectedArticleId}
            onCreate={() => void handleCreateArticle()}
            onImport={handleImportFile}
            onDelete={(id) => void handleDeleteArticle(id)}
            onMove={handleMoveArticle}
          />

          {selectedArticle ? (
            tab === 'split' ? (
              <SplitScrollView
                left={
                  <ArticleEditor
                    issueId={activeIssue.id}
                    article={selectedArticle}
                    locked={Boolean(activeIssue.locked)}
                    onChange={handleArticleChange}
                    onStripFormatting={handleStripFormatting}
                    onFixTypography={handleFixTypography}
                    onUploadMedia={handleUploadMedia}
                    onOpenAi={() => {
                      setRightPanel('ai');
                      setRightSidebarOpen(true);
                    }}
                    onPrintPdf={() => handlePrintSingleArticle(selectedArticle.id)}
                    activeCommentId={activeCommentId}
                    focusCommentRequest={focusCommentRequest}
                    onStartComment={handleStartComment}
                    onSelectComment={handleSelectComment}
                  />
                }
                right={
                  <LiveSpreadPreview
                    issue={{ ...activeIssue, articles: [selectedArticle] }}
                    singleArticleOnly
                  />
                }
              />
            ) : (
              <ArticleEditor
                issueId={activeIssue.id}
                article={selectedArticle}
                locked={Boolean(activeIssue.locked)}
                onChange={handleArticleChange}
                onStripFormatting={handleStripFormatting}
                onFixTypography={handleFixTypography}
                onUploadMedia={handleUploadMedia}
                onOpenAi={() => {
                  setRightPanel('ai');
                  setRightSidebarOpen(true);
                }}
                onPrintPdf={() => handlePrintSingleArticle(selectedArticle.id)}
                activeCommentId={activeCommentId}
                focusCommentRequest={focusCommentRequest}
                onStartComment={handleStartComment}
                onSelectComment={handleSelectComment}
              />
            )
          ) : (
            <div className="flex flex-1 items-center justify-center bg-stone-50 text-sm text-stone-600">
              Vyberte článok vľavo alebo importujte súbor (.docx, .odt, .eml, .txt).
            </div>
          )}

          {/* Pravý panel: Kompaktné ikonové záložky Kontrola / Komentáre / AI (v Split režime zbaliteľný do bočnej lišty) */}
          {(tab === 'editor' || tab === 'split') &&
            (isRightSidebarOpen ? (
              <aside className="sss-sidebar flex w-72 shrink-0 flex-col border-l border-stone-300">
                <div className="flex border-b border-stone-300" role="tablist" aria-label="Pravý panel">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightPanel === 'preflight'}
                    aria-label={`Kontrola (${activePreflight.length})`}
                    title={`Kontrola (${errorCount > 0 ? `${errorCount} chýb` : `${activePreflight.length} položiek`})`}
                    onClick={() => setRightPanel('preflight')}
                    className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition ${
                      rightPanel === 'preflight'
                        ? 'border-b-2 border-sss-700 bg-white text-sss-800'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    <AlertTriangle className={`h-4 w-4 ${errorCount > 0 ? 'text-red-600' : ''}`} />
                    <span className="font-mono text-[11px] tabular-nums">
                      {errorCount > 0 ? `${errorCount}!` : activePreflight.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightPanel === 'comments'}
                    aria-label={`Komentáre (${openCommentsCount})`}
                    title={`Komentáre (${openCommentsCount} otvorených / ${selectedComments.length} spolu)`}
                    onClick={() => setRightPanel('comments')}
                    className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition ${
                      rightPanel === 'comments'
                        ? 'border-b-2 border-sss-700 bg-white text-sss-800'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    <MessageSquare className={`h-4 w-4 ${openCommentsCount > 0 ? 'text-amber-600' : ''}`} />
                    <span className="font-mono text-[11px] tabular-nums">{openCommentsCount}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightPanel === 'ai'}
                    aria-label="AI Redaktor"
                    title="AI Redaktor"
                    onClick={() => setRightPanel('ai')}
                    className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition ${
                      rightPanel === 'ai'
                        ? 'border-b-2 border-sss-700 bg-white text-sss-800'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    <Sparkles className="sss-ai-icon h-4 w-4" />
                    <span className="text-[11px]">AI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightSidebarOpen(false)}
                    title="Skryť pravý panel"
                    aria-label="Skryť pravý panel"
                    className="flex w-9 shrink-0 items-center justify-center border-l border-stone-200 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
                  >
                    <PanelRightClose className="h-4 w-4" />
                  </button>
                </div>

                {rightPanel === 'preflight' ? (
                  <PreflightPanel
                    findings={preflight}
                    ignoredIds={ignoredPreflightIds}
                    locked={Boolean(activeIssue.locked)}
                    onSelectArticle={(id) => setSelectedArticleId(id)}
                    onFocusIssue={handleFocusPreflightIssue}
                    onQuickFix={(item) => handleQuickFix(item)}
                    onResolveField={handleResolvePreflightField}
                    onIgnore={handleIgnorePreflight}
                    onRestoreIgnored={handleRestoreIgnoredPreflight}
                    onGoToExport={() => setTab('export')}
                  />
                ) : rightPanel === 'comments' ? (
                  <CommentsPanel
                    comments={selectedComments}
                    activeCommentId={activeCommentId}
                    pendingDraft={pendingCommentDraft}
                    locked={Boolean(activeIssue.locked)}
                    onSelectComment={handleSelectComment}
                    onCancelDraft={() => setPendingCommentDraft(null)}
                    onCreateComment={handleCreateComment}
                    onReplyComment={handleReplyComment}
                    onSetStatus={handleSetCommentStatus}
                    onDeleteComment={handleDeleteComment}
                  />
                ) : (
                  <AiAssistantPanel
                    issueId={activeIssue.id}
                    article={selectedArticle}
                    locked={Boolean(activeIssue.locked)}
                    onApplyAction={handleApplyAiAction}
                  />
                )}
              </aside>
            ) : (
              <aside
                className="sss-sidebar flex w-10 shrink-0 flex-col items-center gap-2 border-l border-stone-300 py-2"
                aria-label="Pravý panel (zbalený)"
              >
                <button
                  type="button"
                  onClick={() => setRightSidebarOpen(true)}
                  title="Rozbaliť pravý panel"
                  aria-label="Rozbaliť pravý panel"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
                >
                  <PanelRightOpen className="h-4 w-4" />
                </button>
                <div className="h-px w-6 bg-stone-200" />
                <button
                  type="button"
                  onClick={() => {
                    setRightPanel('preflight');
                    setRightSidebarOpen(true);
                  }}
                  title={`Kontrola (${errorCount > 0 ? `${errorCount} chýb` : `${activePreflight.length} položiek`})`}
                  aria-label={`Otvoriť kontrolu (${activePreflight.length})`}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-md transition ${
                    rightPanel === 'preflight'
                      ? 'bg-sss-50 text-sss-800'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <AlertTriangle className={`h-4 w-4 ${errorCount > 0 ? 'text-red-600' : ''}`} />
                  {activePreflight.length > 0 && (
                    <span
                      className={`absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full px-0.5 font-mono text-[9px] font-bold leading-none text-white ${
                        errorCount > 0 ? 'bg-red-600' : 'bg-stone-600'
                      }`}
                    >
                      {errorCount > 0 ? errorCount : activePreflight.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRightPanel('comments');
                    setRightSidebarOpen(true);
                  }}
                  title={`Komentáre (${openCommentsCount} otvorených / ${selectedComments.length} spolu)`}
                  aria-label={`Otvoriť komentáre (${openCommentsCount})`}
                  className={`relative flex h-8 w-8 items-center justify-center rounded-md transition ${
                    rightPanel === 'comments'
                      ? 'bg-sss-50 text-sss-800'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <MessageSquare className={`h-4 w-4 ${openCommentsCount > 0 ? 'text-amber-600' : ''}`} />
                  {openCommentsCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-amber-600 px-0.5 font-mono text-[9px] font-bold leading-none text-white">
                      {openCommentsCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRightPanel('ai');
                    setRightSidebarOpen(true);
                  }}
                  title="AI Redaktor"
                  aria-label="Otvoriť AI Redaktor"
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition ${
                    rightPanel === 'ai'
                      ? 'bg-sss-50 text-sss-800'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <Sparkles className="sss-ai-icon h-4 w-4" />
                </button>
              </aside>
            ))}
        </div>
      ) : tab === 'cover' ? (
        <CoverEditor
          issue={activeIssue}
          locked={Boolean(activeIssue.locked)}
          onChange={handleIssueChange}
        />
      ) : tab === 'preview' ? (
        <LiveSpreadPreview issue={activeIssue} />
      ) : tab === 'export' ? (
        <ExportPanel
          issue={activeIssue}
          health={health}
          onGoToPreview={() => setTab('preview')}
        />
      ) : tab === 'users' && currentUser.role === 'admin' ? (
        <UsersPanel currentUser={currentUser} />
      ) : (
        <SettingsPanel
          issue={activeIssue}
          locked={Boolean(activeIssue.locked)}
          onChangeFontPreset={(id) => void handleChangeFontPreset(id)}
          onSettingsSaved={setSettings}
        />
      )}
      </Suspense>
      </main>

      {/* Toast notifikácia */}
      {toast && (
        <div className="no-print fixed bottom-4 right-4 z-50 rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>

    {/* Tlačový náhľad iba jedného článku (155×227 mm) */}
    {printSingleArticleId && activeIssue && (() => {
      const target = activeIssue.articles.find((a) => a.id === printSingleArticleId);
      if (!target) return null;
      return (
        <div className="hidden print:block">
          <Suspense fallback={null}>
            <LiveSpreadPreview
              issue={{ ...activeIssue, articles: [target] }}
              singleArticleOnly
            />
          </Suspense>
        </div>
      );
    })()}
    </>
  );
}
