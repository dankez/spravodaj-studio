import nspell, { type NSpell } from 'nspell';
import skDict from 'dictionary-sk';
import csDict from 'dictionary-cs';

export interface LintFinding {
  type: 'spelling' | 'typography';
  word: string;
  message: string;
  suggestions: string[];
  source?: 'sk' | 'cs' | 'typography';
}

const DEFAULT_CUSTOM_WORDS = [
  'SSS',
  'DistoX',
  'Speleofotografia',
  'Speleofotografiou',
  'Speleofotografie',
  'Speleofotografii',
  'Speleomoment',
  'speleofotografia',
  'speleologia',
  'speleologický',
  'speleologickej',
  'speleologická',
  'jaskyniarstvo',
  'jaskyniarsky',
  'jaskyniarskej',
  'jaskyniarskeho',
  'jaskyniari',
  'jaskyniarov',
  'krasový',
  'krasových',
  'krasovej',
  'aragonit',
  'aragonitu',
  'sinter',
  'sintrový',
  'sifón',
  'sifónu',
  'Demänovská',
  'Demänovskej',
  'Demänovského',
  'Domica',
  'Domice',
  'Liptovský',
  'Liptovského',
  'Mikuláš',
  'Mikuláši',
  'Mikuláša',
  'Mendipe',
  'Watts',
  'Straub',
  'Straubovom',
  'Biela',
  'Bartek',
  'Rainer',
  'Dave',
  'Monica',
  'Bollani',
  'Fern',
  'Hill',
  'Galeria',
  'Brasil',
  'Aragonite',
  'Island',
  'spadávka',
  'spadávky',
  'dvojhárok',
  'CMYK',
  'FOGRA39',
  'SVG',
  'EPUB',
  'PDF',
  'DOCX',
  'ODT',
  'JPG',
  'PNG',
  'DPI',
  'ISSN',
  'ISBN',
  'Typst',
  'Facebook',
  'Facebooku',
  'Instagram',
  'Instagrame',
  'speleof',
  'dvojstĺpcový',
  'dvojstĺpcovej',
  'dvojstĺpcovú',
  'medzinadpis',
  'perex',
  'tiráž',
  'tiráže',
  'preflight',
  'hyphenácia',
];

let skSpell: NSpell | null = null;
let csSpell: NSpell | null = null;
const customWords = new Set<string>(DEFAULT_CUSTOM_WORDS.map((w) => w.toLowerCase()));
const suggestionCache = new Map<string, string[]>();

function ensureLoaded(): { sk: NSpell; cs: NSpell } {
  if (!skSpell) {
    skSpell = nspell(skDict);
    for (const w of DEFAULT_CUSTOM_WORDS) skSpell.add(w);
  }
  if (!csSpell) {
    csSpell = nspell(csDict);
    for (const w of DEFAULT_CUSTOM_WORDS) csSpell.add(w);
  }
  return { sk: skSpell, cs: csSpell };
}

export function addCustomWord(word: string): string[] {
  const clean = word.trim();
  if (!clean) return Array.from(customWords);
  customWords.add(clean.toLowerCase());
  const { sk, cs } = ensureLoaded();
  sk.add(clean);
  cs.add(clean);
  suggestionCache.clear();
  return Array.from(customWords);
}

export function getCustomWords(): string[] {
  return Array.from(customWords).sort();
}

function stripUrlsAndEmails(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, ' ')
    .replace(/\b[a-z0-9-]+\.(?:sk|cz|eu|com|org|net|info)(?:\/\S*)?/gi, ' ')
    .replace(/@[a-z0-9_.-]+/gi, ' ');
}

function uniqueSuggestions(skList: string[], csList: string[], limit = 5): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of skList.slice(0, 4)) {
    const key = s.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(s);
    }
  }
  for (const s of csList) {
    if (out.length >= limit) break;
    const key = s.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(s);
    }
  }
  return out;
}

/**
 * Vráti návrhy opravy pre jedno konkrétne slovo (s cache) — neblokuje kontrolu celého textu.
 */
export function suggestWord(
  rawWord: string,
  language: 'sk' | 'cs' | 'hu' = 'sk',
): string[] {
  const word = rawWord.trim();
  if (!word) return [];
  const cacheKey = `${language}:${word}`;
  const cached = suggestionCache.get(cacheKey);
  if (cached) return cached;

  const { sk, cs } = ensureLoaded();
  const skSug = sk.suggest(word);
  const csSug = cs.suggest(word);
  const suggestions =
    language === 'cs'
      ? uniqueSuggestions(csSug, skSug, 5)
      : uniqueSuggestions(skSug, csSug, 5);
  if (suggestionCache.size > 500) suggestionCache.clear();
  suggestionCache.set(cacheKey, suggestions);
  return suggestions;
}

/**
 * Rýchla kontrola pravopisu (SK priorita + CZ fallback) a základných typografických chýb.
 * Používa iba O(1) correct(); návrhy opravy sa načítavajú na vyžiadanie cez suggestWord().
 */
export function checkTextSpellingAndTypography(
  rawText: string,
  language: 'sk' | 'cs' | 'hu' = 'sk',
): LintFinding[] {
  const { sk, cs } = ensureLoaded();
  const cleaned = stripUrlsAndEmails(rawText);
  const findings: LintFinding[] = [];
  const checkedWords = new Map<string, boolean>();

  // 1. Pravopisná kontrola slov (Unicode písmená)
  const wordRegex = /\p{L}+/gu;
  let m: RegExpExecArray | null;
  while ((m = wordRegex.exec(cleaned)) !== null) {
    const word = m[0];
    if (word.length <= 1) continue;
    // Ignorovať skratky ALL-CAPS (max 5 znakov), napr. SSS, CMYK, SVG, PDF
    if (word.length <= 5 && word === word.toUpperCase()) continue;
    const lower = word.toLowerCase();
    if (customWords.has(lower)) continue;
    if (checkedWords.has(word)) continue;

    let ok = false;
    if (language === 'cs') {
      ok = cs.correct(word) || cs.correct(lower) || sk.correct(word) || sk.correct(lower);
    } else {
      // Priorita slovenčina + český fallback
      ok = sk.correct(word) || sk.correct(lower) || cs.correct(word) || cs.correct(lower);
    }

    checkedWords.set(word, ok);
    if (!ok) {
      findings.push({
        type: 'spelling',
        word,
        message:
          language === 'cs'
            ? `Slovo „${word}“ nie je v CZ/SK slovníku.`
            : `Slovo „${word}“ nie je v SK/CZ slovníku.`,
        suggestions: [],
        source: language === 'cs' ? 'cs' : 'sk',
      });
    }
  }

  // 2. Typografické chyby (na rýchle zvýraznenie modrou vlnovkou ako vo Worde)
  if (/"/.test(rawText)) {
    findings.push({
      type: 'typography',
      word: '"',
      message: 'Rovná úvodzovka — použite slovenské „…“.',
      suggestions: ['„', '“'],
      source: 'typography',
    });
  }
  if (/ {2,}/.test(rawText)) {
    findings.push({
      type: 'typography',
      word: '  ',
      message: 'Zdvojená medzera — nahraďte jednou medzerou.',
      suggestions: [' '],
      source: 'typography',
    });
  }
  const rangeMatches = rawText.match(/\b\d{1,4}\s*-\s*\d{1,4}\b/g);
  if (rangeMatches) {
    const uniqRanges = [...new Set(rangeMatches)];
    for (const r of uniqRanges.slice(0, 10)) {
      findings.push({
        type: 'typography',
        word: r,
        message: `Číselný rozsah so spojovníkom — použite pomlčku (–).`,
        suggestions: [r.replace(/\s*-\s*/, '–')],
        source: 'typography',
      });
    }
  }
  if (/ [,.!?;:]/.test(rawText)) {
    findings.push({
      type: 'typography',
      word: ' ,',
      message: 'Medzera pred interpunkčným znamienkom.',
      suggestions: [],
      source: 'typography',
    });
  }

  return findings;
}
