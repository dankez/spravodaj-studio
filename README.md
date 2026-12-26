# Spravodaj SSS Studio

Webová redakčná a sadzačská aplikácia pre časopis **Spravodaj Slovenskej speleologickej spoločnosti** (štandard 2023–2026).

Beží **lokálne / na VPS (Node.js)** aj priamo na **štandardnom WebSupport hostingu (PHP 8 backend)**.

**Živá testovacia inštancia:** https://studio.sss.sk/ *(dočasne otvorená v Demo móde bez prihlásenia)*

## Štandard sadzby (overený z PDF 2023–2026)

- **Formát strany:** `155 × 227 mm` (+ `3 mm` spadávka pre tlač = `161 × 233 mm`)
- **Zrkadlové okraje:** vnútorný `12 mm`, vonkajší `8 mm`, horný `10,8 mm`, spodný `12 mm`
- **Mriežka:** 2 stĺpce po `65,5 mm`, medzera `4 mm` (celková šírka sadzby `135 mm`)
- **Obálka:** `2 × 155 mm + chrbát` × `227 mm` (automatický výpočet chrbta podľa počtu strán a gramáže papiera)
- **ISSN:** `1335-5023`
- **Fonty (100 % free SIL OFL, SK / CZ / HU diakritika):**
  - **Default:** `Source Serif 4` + `Source Sans 3` + `IBM Plex Mono`
  - Prepínateľné: `Literata`, `Newsreader`, `EB Garamond`, `PT Serif`
- **Obrázky:**
  - **SVG sa NIKDY nekomprimuje ani nerasterizuje** (1:1 passthrough do náhľadu, PDF, EPUB 3 aj ZIP balíka).
  - **JPG / PNG:** originál zachovaný pre tlač (kontrola `≥ 300 DPI`), web kópia (`~150 DPI` sRGB) pre rýchly náhľad.

## Funkcie a režimy

- **Plné redakčné štúdio** + zjednodušený mód **1 článok** (`?mode=simple`).
- **Split režim** (Editor + živý náhľad `155 × 227 mm`) s prepínateľným **reťazovým prepojením scrollovania (Chain)** a zbaliteľným pravým panelom (`Kontrola` / `Komentáre` / `AI`): na širokých obrazovkách (`≥ 1440 px`) sa otvorí automaticky, na užších sa zbalí do `40 px` ikonovej lišty vpravo a stav ukladá do `localStorage`.
- **Plávajúci (sticky) toolbar editora:** Undo/Redo, odsek/zarážka (`Tab` / `Shift+Tab`), nadpisy, zoznamy, citáty, **Komentár**, **Zbaviť formátovania** (odstránenie layoutových tabuliek, hlavičiek a piet).
- **Komentáre v štýle MS Word:** pridanie komentára k označenému textu (plávajúca ikona pri výbere aj tlačidlo v toolbare), vlákna odpovedí, stavy `Hotovo` / `Odmietnuť` / `Znovu otvoriť`, navigácia šípkami `Predchádzajúci` / `Ďalší`, kompaktné ikonové záložky v pravom paneli; komentáre sa ukladajú oddelene od textu článku, takže nezasahujú do exportov.
- **Automatická detekcia perexu a čistenie importov:** prvý textový odsek sa pri importe a čistení automaticky povýši na **Perex**, odstraňujú sa layoutové Word tabuľky aj opakované hlavičky/päty.
- **Inline obrázky:** vkladanie priamo medzi odseky s voľbou `1 stĺpec` / `Celá šírka` / `Celá strana max`.
- **Kontrola chýb (Preflight):** filter závažností, kliknutie na chybu s presunom a **3× zvýrazneným bliknutím**, krokový **Sprievodca (Wizard)**.
- **SK/CZ/HU pravopis a typografia:** podčiarkovanie v štýle Wordu (Node.js verzia s `nspell` SK prioritou + CZ fallbackom + vlastný slovník SSS).
- **AI asistent editora:** Google Gemini, OpenAI GPT, OpenRouter — celočlánkový asistent aj **inline úprava označeného textu** (tabuľka, preštylizovanie, optimalizácia).
- **Svetlá a tmavá téma (Google Stitch):** default *Daylight Editorial* (`#ECEAE4` pozadie, `#F8F7F4` panely, `#FFFFFF` karty, `#1F5134` lesná zelená) + *Dark Editorial* cez prepínač **slnko / mesiac** v hornej lište (`155 × 227 mm` tlačový náhľad ostáva vždy biely papier).
- **Bezpečnosť a správa prístupu:** whitelist e-mail + heslo (rola `admin` / `editor`), voliteľný okamžitý **Demo auto-login** na testovanie (`ALLOW_DEMO_LOGIN=true`), uzamknutie čísla pre tlač (`423 Locked`), zmazanie čísla, CSP + bezpečnostné HTTP hlavičky, sanitizácia HTML cez `DOMPurify`.

## Importy a exporty

### Import
- `.docx`, `.odt`, `.eml` (vrátane príloh), `.md` / `.markdown` (YAML frontmatter + GFM tabuľky), `.txt`, `.html`, `.jpg`, `.png`, `.svg`.

### Export jedného článku (pre grafika a tlačiareň)
- **Balík pre grafika (`.zip`)** *(odporúčané)*: `clanok.docx`, `clanok.icml`, `article.md`, `article.json`, `popisky.txt`, `typst/`, `Links/` (originálne fotky + nekomprimované SVG) a `media/`.
- **Word / Affinity / Scribus (`.docx`)**: štruktúrovaný dokument (`155 × 227 mm`) so štýlmi a tabuľkami.
- **Adobe InDesign / InCopy (`.icml`)**: natívne XML so sémantickými štýlmi odsekov (`File → Place`).
- **Markdown (`.md`)**: čistý GFM text s tabuľkami a metadátami.
- **PDF článku (`155 × 227 mm`)**: okamžitá tlač / uloženie cez prehliadač (alebo cez `typst`, ak je nainštalovaný na serveri).

### Export celého čísla
- Tlačový / web PDF náhľad (`155 × 227 mm`), **EPUB 3** (s čistým SVG), **Typst** šablóny, **Otvorený ZIP archív**.
- Automatický **CMYK PDF/X-4** build cez `.github/workflows/build-spravodaj.yml` (1-klik Sync na GitHub).

## Lokálne spustenie (Node.js)

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- API + WebSocket: `http://localhost:3055`
- OpenAPI 3.1 špecifikácia: `http://localhost:3055/api/v1/openapi.json`

## Build a testy

```bash
npm run typecheck
npm run build
npm test
```

## Nasadenie na WebSupport

### 1. Štandardný PHP 8 webhosting (odporúčané pre WebSupport shared hosting)

```bash
npm run build:websupport:php
```

Obsah vygenerovaného priečinka `dist-php/` nahrajte do cieľového priečinka subdomény (napr. `sss.sk/sub/studio/`):
- Obsahuje produkčný React frontend, `.htaccess`, `api/` (čistý PHP 8 backend bez externých závislostí) a chránený `data/.htaccess`.
- Potrebné PHP rozšírenia: `zip`, `gd`, `dom`, `xml`, `curl`, `mbstring`, `openssl`.
- Pri prvom otvorení vytvorte správcovský účet (e-mail + heslo).
- Voliteľne v `.env`:
  ```env
  ALLOW_DEMO_LOGIN=true   # len na testovanie (okamžitý vstup bez loginu); v produkcii vynechať alebo false
  GEMINI_API_KEY=...
  OPENAI_API_KEY=...
  OPENROUTER_API_KEY=...
  ```

### 2. Node.js hosting / VPS

```bash
npm run build:websupport
```

Nahrajte obsah `dist/` na Node.js 20+ hosting, spustite `npm install --omit=dev`, nastavte `.env` podľa `.env.example` a spustite `npm start` (`node server/dist/index.js`).

## Štruktúra repozitára

```text
shared/        # Zdieľané typy, štandard SSS, fonty, typografia, preflight
server/        # Node.js / Express API, importéry, exportéry, Yjs WS, testy
client/        # React + Vite + Tailwind + TipTap frontend
php-backend/   # Čistý PHP 8 backend pre WebSupport (rovnaké /api/v1/* API)
scripts/       # Build skripty pre WebSupport (dist/ a dist-php/)
docs/          # Sprievodca testovaním (TESTOVANIE_SPRAVODAJ_STUDIO.md) a screenshoty
.github/       # GitHub Actions workflow pre CMYK PDF/X-4 cez Typst + Ghostscript
```
