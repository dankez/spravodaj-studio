import { useState } from 'react';
import {
  Check,
  List,
  Loader2,
  MessageSquarePlus,
  Plus,
  Sparkles,
  Table2,
  Wand2,
  X,
  SpellCheck,
  Minimize2,
} from 'lucide-react';
import { api } from '../api.js';
import { activeAiKeyAndModel, loadSettings } from '../settings.js';
import { sanitizeHtml } from '../sanitize.js';

interface Props {
  selectedText: string;
  language: 'sk' | 'cs' | 'hu';
  articleTitle: string;
  x: number;
  y: number;
  onReplace: (html: string) => void;
  onInsertAfter: (html: string) => void;
  onAddComment?: () => void;
  onExpandChange?: (expanded: boolean) => void;
  onClose: () => void;
}

const QUICK_PROMPTS: Array<{ label: string; instruction: string; icon: typeof Table2 }> = [
  {
    label: 'Vytvoriť tabuľku',
    instruction:
      'Vytvor z označeného textu prehľadnú čistú dátovú tabuľku HTML (<table><thead><tr><th>...</th></tr></thead><tbody>...</tbody></table>) bez zbytočných riadkov.',
    icon: Table2,
  },
  {
    label: 'Preštylizovať',
    instruction:
      'Preštylizuj označený text do čistého, vecného a čitateľného redakčného štýlu časopisu Spravodaj SSS pri zachovaní všetkých faktov.',
    icon: Wand2,
  },
  {
    label: 'Optimalizovať / skrátiť',
    instruction:
      'Skráť a zhusti označený text tak, aby bol svižný a bez opakovania, ale zachoval všetky kľúčové fakty a čísla.',
    icon: Minimize2,
  },
  {
    label: 'Opraviť pravopis',
    instruction:
      'Oprav pravopis, gramatiku, čiarky a typografiu (úvodzovky „…“, pomlčky – v rozsahoch) bez zmeny štýlu a obsahu.',
    icon: SpellCheck,
  },
  {
    label: 'Na odrážky',
    instruction: 'Preveď označený text do prehľadného odrážkového zoznamu (<ul><li>...</li></ul>).',
    icon: List,
  },
];

export function InlineAiMenu({
  selectedText,
  language,
  articleTitle,
  x,
  y,
  onReplace,
  onInsertAfter,
  onAddComment,
  onExpandChange,
  onClose,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ summary: string; replacementHtml: string; model: string } | null>(
    null,
  );

  const settings = loadSettings();
  const active = activeAiKeyAndModel(settings);

  const runTransform = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.runAiSelection({
        provider: active.provider,
        apiKey: active.apiKey || undefined,
        model: active.model || undefined,
        selectedText,
        instruction: clean,
        language,
        articleTitle,
      });
      setResult({
        summary: res.summary,
        replacementHtml: res.replacementHtml,
        model: res.model,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (!expanded) {
    return (
      <div
        className="fixed z-50 inline-flex items-center gap-1"
        style={{
          left: Math.min(window.innerWidth - 170, Math.max(8, x + 8)),
          top: Math.max(8, y - 34),
        }}
      >
        <button
          type="button"
          onMouseDown={(e) => {
            // Neodobrať výber textu v editore pri kliknutí na AI ikonku
            e.preventDefault();
          }}
          onClick={() => {
            setExpanded(true);
            onExpandChange?.(true);
          }}
          className="inline-flex items-center gap-1 rounded-full border border-sss-700 bg-sss-700 px-2.5 py-1 text-[11px] font-bold text-white shadow-lg transition hover:scale-105 hover:bg-sss-800"
          title="Upraviť označený text pomocou AI"
        >
          <Sparkles className="h-3 w-3" />
          AI
        </button>
        {onAddComment && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={() => {
              onAddComment();
              onClose();
            }}
            className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 shadow-lg transition hover:scale-105 hover:bg-amber-100"
            title="Pridať komentár k označenému textu"
            aria-label="Pridať komentár k označenému textu"
          >
            <MessageSquarePlus className="h-3 w-3" />
            Komentár
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="fixed z-50 w-96 max-w-[calc(100vw-24px)] rounded-xl border border-stone-300 bg-white p-3 text-xs shadow-2xl"
      style={{
        left: Math.min(window.innerWidth - 400, Math.max(12, x)),
        top: Math.min(window.innerHeight - 360, Math.max(12, y + 8)),
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-stone-900">
          <Sparkles className="h-3.5 w-3.5 text-sss-700" />
          AI úprava označeného textu
          <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] uppercase text-stone-500">
            {active.provider}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zavrieť AI menu"
          className="rounded p-0.5 text-stone-600 hover:bg-stone-100 hover:text-stone-900"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mb-2 max-h-14 overflow-y-auto rounded bg-stone-50 px-2 py-1 text-[11px] italic text-stone-500">
        „{selectedText.length > 160 ? `${selectedText.slice(0, 160)}…` : selectedText}“
      </div>

      {/* Rýchle 1-klik akcie */}
      <div className="mb-2 flex flex-wrap gap-1">
        {QUICK_PROMPTS.map((qp) => {
          const Icon = qp.icon;
          return (
            <button
              key={qp.label}
              type="button"
              disabled={loading}
              onClick={() => void runTransform(qp.instruction)}
              className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-2 py-1 text-[10px] font-semibold text-stone-700 hover:border-sss-600 hover:bg-sss-50 hover:text-sss-800 disabled:opacity-50"
            >
              <Icon className="h-3 w-3" />
              {qp.label}
            </button>
          );
        })}
      </div>

      {/* Vlastný príkaz */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runTransform(instruction);
        }}
        className="flex gap-1.5"
      >
        <input
          type="text"
          autoFocus
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="Napr. zmeň na tabuľku, preštylizuj, skráť..."
          className="flex-1 rounded-md border border-stone-300 px-2.5 py-1.5 text-xs focus:border-sss-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !instruction.trim()}
          className="inline-flex items-center gap-1 rounded-md bg-sss-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sss-800 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Upraviť'}
        </button>
      </form>

      {error && (
        <div className="mt-2 rounded-md border border-red-200 bg-red-50 p-2 text-[11px] text-red-800">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-2.5 space-y-2 border-t border-stone-200 pt-2">
          <div className="text-[11px] font-semibold text-sss-800">{result.summary}</div>
          <div
            className="ProseMirror max-h-44 overflow-y-auto rounded-md border border-stone-200 bg-stone-50 p-2 text-[12px]"
            style={{ minHeight: 0 }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(result.replacementHtml) }}
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onReplace(sanitizeHtml(result.replacementHtml));
                onClose();
              }}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
            >
              <Check className="h-3.5 w-3.5" />
              Nahradiť výber
            </button>
            <button
              type="button"
              onClick={() => {
                onInsertAfter(sanitizeHtml(result.replacementHtml));
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Vložiť pod
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-2 py-1.5 text-[11px] text-stone-500 hover:bg-stone-100"
            >
              Zrušiť
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
