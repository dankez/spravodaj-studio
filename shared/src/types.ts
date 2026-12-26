export type ArticleStatus = 'draft' | 'review' | 'approved';

export type ImagePlacement = 'col1' | 'col2' | 'full-bleed';

export type TypographyLanguage = 'sk' | 'cs' | 'hu';

export type AiProvider = 'gemini' | 'openai' | 'openrouter';

export type PreflightSeverity = 'error' | 'warning' | 'info';

export type FontPresetId =
  | 'source-serif-4'
  | 'literata'
  | 'newsreader'
  | 'eb-garamond'
  | 'pt-serif';

export interface FontPreset {
  id: FontPresetId;
  name: string;
  description: string;
  isDefault: boolean;
  license: string;
  bodyFont: string;
  bodyTypstName: string;
  sansFont: string;
  sansTypstName: string;
  monoFont: string;
  monoTypstName: string;
  googleFontsUrl: string;
  diacriticsSample: string;
}

export interface MediaAsset {
  id: string;
  articleId?: string;
  filename: string;
  storedFilename: string;
  webFilename?: string;
  mimeType: string;
  isSvg: boolean;
  sizeBytes: number;
  widthPx?: number;
  heightPx?: number;
  svgHasViewBox?: boolean;
  svgHasExternalLinks?: boolean;
  placement: ImagePlacement;
  caption: string;
  credit: string;
  figureNumber?: number;
  createdAt: string;
}

export type CommentStatus = 'open' | 'done' | 'rejected';

export interface ArticleCommentReply {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface ArticleComment {
  id: string;
  quote: string;
  from?: number;
  to?: number;
  author: string;
  text: string;
  status: CommentStatus;
  replies: ArticleCommentReply[];
  createdAt: string;
  updatedAt: string;
}

export interface Article {
  id: string;
  rubric: string;
  title: string;
  subtitle: string;
  authors: string;
  lead: string;
  bodyHtml: string;
  language: TypographyLanguage;
  images: MediaAsset[];
  comments?: ArticleComment[];
  status: ArticleStatus;
  order: number;
  notes: string;
  sourceFilename?: string;
  updatedAt: string;
  createdAt: string;
}

export interface CoverConfig {
  frontImageId?: string;
  backImageId?: string;
  frontCaption: string;
  frontCredit: string;
  backCaption: string;
  backCredit: string;
  accentColor: string;
  issn: string;
  showLogo: boolean;
}

export interface ColophonConfig {
  publisher: string;
  address: string;
  chiefEditor: string;
  editorialBoard: string;
  typesetting: string;
  printHouse: string;
  circulation: string;
  registration: string;
  note: string;
}

export interface Issue {
  id: string;
  slug: string;
  year: number;
  number: number;
  volumeRoman: string;
  title: string;
  fontPresetId: FontPresetId;
  paperGsm: number;
  cover: CoverConfig;
  colophon: ColophonConfig;
  articles: Article[];
  locked?: boolean;
  lockedAt?: string;
  lockedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PreflightIssue {
  id: string;
  severity: PreflightSeverity;
  code: string;
  message: string;
  suggestion?: string;
  articleId?: string;
  articleTitle?: string;
  assetId?: string;
  autoFixable: boolean;
  fixType?: 'typography' | 'svg-viewbox' | 'image-placement';
}

export interface DpiReport {
  placementWidthMm: number;
  dpiX: number | null;
  dpiY: number | null;
  effectiveDpi: number | null;
  status: 'vector' | 'ok' | 'warning' | 'error' | 'unknown';
}

export type AiActionType =
  | 'replace_html'
  | 'update_metadata'
  | 'update_image'
  | 'flag_ambiguity';

export interface AiAction {
  type: AiActionType;
  label: string;
  reason: string;
  newHtml?: string;
  metadata?: Partial<Pick<Article, 'rubric' | 'title' | 'subtitle' | 'authors' | 'lead' | 'notes'>>;
  assetId?: string;
  imageUpdate?: Partial<Pick<MediaAsset, 'placement' | 'caption' | 'credit'>>;
}

export interface AiRequest {
  provider: AiProvider;
  apiKey?: string;
  model?: string;
  task: 'structure' | 'proofread' | 'ambiguities' | 'custom';
  instruction?: string;
  articleId: string;
}

export interface AiResponse {
  summary: string;
  provider: AiProvider;
  model: string;
  actions: AiAction[];
  findings: string[];
}

export interface CollabParticipant {
  clientId: number;
  name: string;
  color: string;
  articleId: string;
}

export type UserRole = 'admin' | 'editor';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  hasPassword: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuthStatus {
  initialized: boolean;
  authenticated: boolean;
  user?: PublicUser;
  demoAutoLogin?: boolean;
}
