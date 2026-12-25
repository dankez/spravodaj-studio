import type { TypographyLanguage } from './types.js';

const NBSP = '\u00A0';

/** Aplikuje slovenské/české/maďarské typografické pravidlá na čistý textový segment */
export function fixPlainTypography(
  input: string,
  lang: TypographyLanguage = 'sk',
): string {
  let text = input;

  // 1. Odstránenie zdvojených obyčajných medzier
  text = text.replace(/ {2,}/g, ' ');

  // 2. Tri bodky → výpustok …
  text = text.replace(/\.{3}/g, '…');

  // 3. Rovné úvodzovky "..." → „…“ (SK / CS / HU)
  const openQuote = '„';
  const closeQuote = lang === 'hu' ? '”' : '“';
  text = text.replace(/"([^"\n]+)"/g, `${openQuote}$1${closeQuote}`);

  // 4. Spojovník s medzerami → pomlčka en-dash ( – )
  text = text.replace(/ - /g, ' – ');
  // Číselné rozsahy: 10-15, 2023-2026, s. 12-18 (ale nie dátumy typu 2026-03-18)
  text = text.replace(/(?<!\d-)(\b\d{1,4})\s*-\s*(\d{1,4}\b)(?!-\d)/g, '$1–$2');

  // 5. Nedeliteľná medzera po jednopísmenových predložkách a spojkách (SK/CS/HU)
  const singleLetters = lang === 'hu' ? 'aAkKsSzZvViIoOuU' : 'vVzZsSkKaAiIoOuU';
  const prepRegex = new RegExp(`(^|[\\s„(\\[] )([${singleLetters}])\\s+`, 'g');
  // Použiť spoľahlivejšie zachytenie na začiatku alebo po oddeľovači
  void prepRegex;
  text = text.replace(
    new RegExp(`(^|[\\s„(\\[])([${singleLetters}]) `, 'g'),
    `$1$2${NBSP}`,
  );
  // Opakovať pre sekvenčné jednopísmenové slová (napr. "a v ")
  text = text.replace(
    new RegExp(`(^|[\\s„(\\[])([${singleLetters}]) `, 'g'),
    `$1$2${NBSP}`,
  );

  // 6. Nedeliteľná medzera za bežnými skratkami
  text = text.replace(
    /\b(č|obr|Obr|tab|Tab|str|s|napr|tzv|resp|sv|Sv|prof|doc|Mgr|Ing|RNDr|PhDr|MUDr|Dr)\.\s+/g,
    `$1.${NBSP}`,
  );

  // 7. Nedeliteľná medzera pred jednotkami a m n. m.
  text = text.replace(/(\d)\s+(m\s*n\.\s*m\.)/g, `$1${NBSP}m${NBSP}n.${NBSP}m.`);
  text = text.replace(
    /(\d)\s+(mm|cm|dm|km|m|kg|g|l|ml|ha|hod|min|s|%|°C|Kč|€|EUR)\b/g,
    `$1${NBSP}$2`,
  );

  return text;
}

/**
 * Aplikuje typografické opravy len na textové uzly HTML (nikdy nemení HTML tagy ani atribúty).
 */
export function fixHtmlTypography(
  html: string,
  lang: TypographyLanguage = 'sk',
): string {
  // Rozdeliť HTML na tagy a textové uzly
  const parts = html.split(/(<[^>]+>)/g);
  let insideSkipTag = false;
  const fixed = parts.map((part) => {
    if (!part) return part;
    if (part.startsWith('<')) {
      const lower = part.toLowerCase();
      if (/^<(code|pre|script|style|svg)\b/.test(lower)) insideSkipTag = true;
      else if (/^<\/(code|pre|script|style|svg)\b/.test(lower)) insideSkipTag = false;
      return part;
    }
    if (insideSkipTag) return part;
    return fixPlainTypography(part, lang);
  });

  // Odstrániť prázdne odseky <p></p> alebo <p>&nbsp;</p> / <p><br></p>
  return fixed
    .join('')
    .replace(/<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, '')
    .trim();
}

/** Deteguje pravdepodobný počet typografických nedostatkov v HTML */
export function countTypographyIssues(html: string): {
  straightQuotes: number;
  doubleSpaces: number;
  badRanges: number;
} {
  const plain = html.replace(/<[^>]+>/g, ' ');
  const straightQuotes = (plain.match(/"/g) || []).length;
  const doubleSpaces = (plain.match(/ {2,}/g) || []).length;
  const badRanges = (plain.match(/\b\d{1,4}\s*-\s*\d{1,4}\b/g) || []).length;
  return { straightQuotes, doubleSpaces, badRanges };
}
