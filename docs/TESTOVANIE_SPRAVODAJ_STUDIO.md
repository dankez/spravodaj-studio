# Spravodaj SSS Studio — Testovanie a sprievodca

**Živá testovacia aplikácia:** https://studio.sss.sk/ *(dočasne bez prihlasovania priamo v testovacom móde)*  
**Zdrojový kód:** https://github.com/dankez/spravodaj-studio

---

## E-mail pre redakciu / testerov

**Predmet:** Testovanie Spravodaj SSS Studio — jednoduchšie zalamovanie, fotky a export pre grafika

> Ahojte,
>
> spustili sme testovaciu verziu webovej aplikácie **Spravodaj SSS Studio** na uľahčenie prípravy a zalamovania článkov do nášho Spravodaja (presný formát **155 × 227 mm**, 2 stĺpce, okraje 12/8 mm).
>
> **Odkaz na vyskúšanie:** https://studio.sss.sk/  
> *(dočasne bez prihlasovania priamo v testovacom móde — login zapneme neskôr)*
>
> **Čo hlavne uľahčuje pri zalamovaní:**
> - **Rýchly import a čistenie textu:** stačí pretiahnuť `.docx`, `.odt`, `.md`, `.eml`, `.html` alebo `.txt` — jedným klikom odstráni cudzie formátovanie, tabuľkové čiary, hlavičky/päty a opraví SK/CZ/HU typografiu.
> - **Presné umiestňovanie fotiek a máp:** fotky sa dajú vložiť priamo medzi odseky na presné rozmery Spravodaja — **1 stĺpec (`65,5 mm`)**, **celá šírka (`135 mm`)** alebo **celá strana so spadávkou (`161 mm`)**, s automatickou kontrolou **300 DPI**. Vektorové mapy **SVG sa nikdy nekomprimujú ani nerasterizujú**.
> - **Živý náhľad pri úpravách:** v režime **Split** vidíte vedľa editora rovno zalomené strany 155 × 227 mm (s prepojeným scrollovaním cez ikonu reťaze) a vpravo **Sprievodcu kontrolou** (chýbajúci autor, popisky, DPI, typografia). K dispozícii je aj zjednodušený režim **1 článok** a prepínač svetlej/tmavej témy (slnko / mesiac).
> - **Export pre grafika aj tlačiareň:** každý článok (aj celé číslo) sa dá vyexportovať priamo do:
>   - **`.zip` balíka pre grafika** (`.docx` + `.icml` + `.md` + `popisky.txt` + priečinok `Links/` s originálnymi fotkami a nekomprimovanými SVG),
>   - **`.docx`** (Word / Affinity Publisher / Scribus),
>   - **`.icml`** (priamy import do Adobe InDesign so štýlmi),
>   - **`.md`** (Markdown) a **PDF (`155 × 227 mm`)** / **EPUB 3**.
>
> Budem rád, ak si to vyskúšate na reálnom článku. Ak narazíte na chybu, niečo vám tam bude chýbať alebo budete potrebovať doplniť konkrétnu funkciu či formát, pokojne mi napíšte — doladíme to podľa vašich potrieb.
>
> Ďakujem!

---

## Krátky post (FB / WhatsApp / Signal / skupina)

> **Testujeme novú webovku Spravodaj SSS Studio**
>
> Máme prvú skúšobnú verziu nástroja, ktorý uľahčuje zalamovanie do formátu **Spravodaja SSS (155 × 227 mm, 2 stĺpce)** — z `.docx` / `.odt` / `.md` / `.eml` / `.txt` odstráni cudzie formátovanie, dovolí vkladať fotky presne na **1 stĺpec (`65,5 mm`)**, **celú šírku (`135 mm`)** alebo **celú stranu (`161 mm`)**, drží **SVG bez kompresie** a vyexportuje článok pre grafika aj tlačiareň (`.zip` s `Links/`, `.docx`, `.icml` pre InDesign, `.md`, PDF).
>
> Vyskúšať môžete rovno bez prihlasovania: **https://studio.sss.sk/**
>
> Ak budete niečo potrebovať doplniť alebo nájdete chybu, pokojne napíšte!

---

## Ukážky aplikácie (screenshoty)

### 1. Hlavný editor (svetlá téma Daylight Editorial)
Čistenie formátovania, SK/CZ/HU typografia, inline AI redaktor a pravý panel s kontrolou chýb a **Sprievodcom**.

![Hlavný editor Spravodaj SSS Studio — svetlá téma](./screenshots/01-editor-svetla.png)

### 2. Export jedného článku pre grafika a tlačiareň
Jedným klikom: kompletný **`.zip` balík** (`Links/` s originálmi a nekomprimovaným SVG + `popisky.txt`), **`.docx`**, **`.icml`** (InDesign), **`.md`** alebo **PDF `155 × 227 mm`**.

![Menu exportu jedného článku](./screenshots/02-export-menu.png)

### 3. Split režim so živým náhľadom 155 × 227 mm a reťazovým scrollovaním
Vľavo úprava článku, vpravo okamžitý náhľad dvojstĺpcovej sadzby. Tlačidlo **reťaze** uprostred zapína/vypína spoločné scrollovanie.

![Split režim s náhľadom 155×227 mm a reťazou](./screenshots/03-split-retaz.png)

### 4. Tmavá téma (Dark Editorial)
Prepínač slnko / mesiac vpravo hore. Tlačový papier `155 × 227 mm` ostáva vždy čisto biely pre vernú predstavu pred tlačou.

![Tmavá téma Dark Editorial s bielym náhľadom 155×227 mm](./screenshots/04-tmava-tema.png)

### 5. Zjednodušený režim „1 článok“
Rýchle naformátovanie a export jediného príspevku bez zoznamu celého čísla.

![Zjednodušený režim 1 článok](./screenshots/05-rezim-1-clanok.png)
