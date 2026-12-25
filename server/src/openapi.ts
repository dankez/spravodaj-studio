import { SPRAVODAJ_STANDARD } from '@spravodaj/shared';

export function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Spravodaj SSS Studio REST API',
      version: '1.0.0',
      description:
        `API pre redakčný a sadzačský systém Spravodaj SSS (štandard ${SPRAVODAJ_STANDARD.trimWidthMm} × ${SPRAVODAJ_STANDARD.trimHeightMm} mm, 2 stĺpce, nekomprimované SVG).`,
    },
    servers: [{ url: '/api/v1' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
        },
      },
    },
    paths: {
      '/health': {
        get: {
          summary: 'Stav servera a dostupných exportných nástrojov (Typst, Ghostscript)',
          responses: { '200': { description: 'OK' } },
        },
      },
      '/auth/status': {
        get: { summary: 'Stav inicializácie a prihlásenia', responses: { '200': { description: 'OK' } } },
      },
      '/auth/setup': {
        post: { summary: 'Vytvoriť prvého admina (len ak ešte neexistujú užívatelia)', responses: { '201': { description: 'Vytvorené' } } },
      },
      '/auth/login': {
        post: { summary: 'Prihlásenie povoleným e-mailom a heslom', responses: { '200': { description: 'OK' }, '403': { description: 'E-mail nie je povolený alebo nemá heslo' } } },
      },
      '/auth/set-password': {
        post: { summary: 'Nastavenie prvého hesla pre povolený e-mail', responses: { '200': { description: 'OK' } } },
      },
      '/users': {
        get: { summary: 'Zoznam povolených užívateľov (len admin)', responses: { '200': { description: 'OK' } } },
        post: { summary: 'Pridať povolený e-mail do whitelistu (len admin)', responses: { '201': { description: 'Pridaný' } } },
      },
      '/users/{userId}': {
        put: { summary: 'Upraviť užívateľa, rolu, blokovanie alebo reset hesla (len admin)', responses: { '200': { description: 'OK' } } },
        delete: { summary: 'Odstrániť povolený e-mail (len admin)', responses: { '200': { description: 'OK' } } },
      },
      '/meta/standard': {
        get: {
          summary: 'Štandard Spravodaj SSS, povolené rubriky a free fontové sady',
          responses: { '200': { description: 'OK' } },
        },
      },
      '/issues': {
        get: { summary: 'Zoznam všetkých čísel Spravodaja', responses: { '200': { description: 'OK' } } },
        post: { summary: 'Vytvoriť nové číslo', responses: { '201': { description: 'Vytvorené' } } },
      },
      '/issues/{issueId}': {
        get: { summary: 'Detail čísla vrátane článkov a médií', responses: { '200': { description: 'OK' } } },
        put: { summary: 'Upraviť metadáta čísla (fonty, obálka, tiráž, gramáž)', responses: { '200': { description: 'OK' }, '423': { description: 'Uzamknuté' } } },
        delete: { summary: 'Vymazať celé číslo (vyžaduje odomknutie)', responses: { '200': { description: 'OK' }, '423': { description: 'Uzamknuté' } } },
      },
      '/issues/{issueId}/lock': {
        post: { summary: 'Uzamknúť alebo odomknúť číslo pre tlač (read-only lock)', responses: { '200': { description: 'OK' } } },
      },
      '/issues/{issueId}/preflight': {
        get: { summary: 'Preflight kontrola celého čísla (DPI, SVG, typografia, popisky)', responses: { '200': { description: 'OK' } } },
      },
      '/issues/{issueId}/articles': {
        post: { summary: 'Pridať nový článok', responses: { '201': { description: 'Vytvorený' } } },
      },
      '/issues/{issueId}/articles/import': {
        post: { summary: 'Importovať súbor (.docx, .odt, .eml, .txt, .md, .html) ako článok', responses: { '201': { description: 'Importovaný' } } },
      },
      '/issues/{issueId}/articles/{articleId}': {
        put: { summary: 'Aktualizovať článok', responses: { '200': { description: 'OK' } } },
        delete: { summary: 'Vymazať článok', responses: { '200': { description: 'OK' } } },
      },
      '/issues/{issueId}/articles/{articleId}/strip-formatting': {
        post: { summary: '1. krok: zbaviť článok cudzieho formátovania, layoutových tabuliek, hlavičiek a piet', responses: { '200': { description: 'OK' } } },
      },
      '/issues/{issueId}/articles/{articleId}/fix-typography': {
        post: { summary: 'Automaticky opraviť SK/CZ/HU typografiu článku', responses: { '200': { description: 'OK' } } },
      },
      '/issues/{issueId}/articles/{articleId}/media': {
        post: { summary: 'Nahrať obrázok (JPG, PNG, SVG — SVG sa nikdy nekomprimuje)', responses: { '201': { description: 'Nahraný' } } },
      },
      '/issues/{issueId}/media/{assetId}/raw': {
        get: { summary: 'Originálny súbor média bez kompresie (tlač / SVG)', responses: { '200': { description: 'Binárne dáta' } } },
      },
      '/issues/{issueId}/media/{assetId}/web': {
        get: { summary: 'Web-optimalizovaná kópia média (~150 DPI sRGB; pre SVG vždy originál)', responses: { '200': { description: 'Binárne dáta' } } },
      },
      '/issues/{issueId}/export/epub': {
        get: { summary: 'Stiahnuť EPUB 3 s čistými SVG', responses: { '200': { description: 'EPUB 3' } } },
      },
      '/issues/{issueId}/articles/{articleId}/export/docx': {
        get: { summary: 'Export jedného článku do Word/InDesign/Affinity/Scribus (.docx)', responses: { '200': { description: 'DOCX' } } },
      },
      '/issues/{issueId}/articles/{articleId}/export/icml': {
        get: { summary: 'Export jedného článku do Adobe InDesign / InCopy (.icml)', responses: { '200': { description: 'ICML XML' } } },
      },
      '/issues/{issueId}/articles/{articleId}/export/md': {
        get: { summary: 'Export jedného článku do GFM Markdown (.md)', responses: { '200': { description: 'Markdown' } } },
      },
      '/issues/{issueId}/articles/{articleId}/export/pdf': {
        get: { summary: 'Kompilovať jeden článok do PDF cez Typst (155×227 mm, ak je Typst na serveri)', responses: { '200': { description: 'PDF' }, '501': { description: 'Typst nie je na serveri' } } },
      },
      '/issues/{issueId}/articles/{articleId}/export/zip': {
        get: { summary: 'Stiahnuť kompletný ZIP balík pre grafika (.docx, .icml, .md, popisky.txt, Links/ + nekomprimované SVG)', responses: { '200': { description: 'ZIP' } } },
      },
      '/issues/{issueId}/export/archive': {
        get: { summary: 'Stiahnuť otvorený ZIP archív (JSON, Markdown, Typst, médiá)', responses: { '200': { description: 'ZIP' } } },
      },
      '/issues/{issueId}/export/typst': {
        get: { summary: 'Stiahnuť vygenerované Typst súbory (main.typ, cover.typ, spravodaj-sss.typ)', responses: { '200': { description: 'JSON' } } },
      },
      '/issues/{issueId}/export/pdf': {
        get: { summary: 'Kompilovať PDF cez Typst (ak je nainštalovaný na serveri)', responses: { '200': { description: 'PDF' } } },
      },
      '/issues/{issueId}/sync/github': {
        post: { summary: 'Synchronizovať celé číslo na GitHub (spustí CI build CMYK PDF/X-4)', responses: { '200': { description: 'OK' } } },
      },
      '/issues/{issueId}/ai': {
        post: { summary: 'Spustiť AI asistenta editora (Gemini / OpenAI / OpenRouter)', responses: { '200': { description: 'OK' } } },
      },
      '/ai/selection': {
        post: { summary: 'Inline AI úprava označeného textu (tabuľka, preštylizovanie, optimalizácia)', responses: { '200': { description: 'OK' } } },
      },
      '/spellcheck': {
        post: { summary: 'SK/CZ kontrola pravopisu (priorita slovenčina) a typografie', responses: { '200': { description: 'OK' } } },
      },
      '/spellcheck/ignore': {
        post: { summary: 'Pridať slovo do vlastného redakčného slovníka SSS', responses: { '200': { description: 'OK' } } },
      },
    },
  };
}
