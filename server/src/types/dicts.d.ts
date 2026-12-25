declare module 'nspell' {
  interface NSpell {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string): NSpell;
  }
  export default function nspell(dict: { aff: Buffer | string; dic: Buffer | string }): NSpell;
}

declare module 'dictionary-sk' {
  const dict: { aff: Buffer; dic: Buffer };
  export default dict;
}

declare module 'dictionary-cs' {
  const dict: { aff: Buffer; dic: Buffer };
  export default dict;
}
