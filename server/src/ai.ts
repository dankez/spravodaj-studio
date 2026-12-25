import type { AiAction, AiProvider, AiRequest, AiResponse, Article } from '@spravodaj/shared';
import { SPRAVODAJ_RUBRICS } from '@spravodaj/shared';

const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  openrouter: 'openai/gpt-4o-mini',
};

function resolveApiKey(provider: AiProvider, fromRequest?: string): string {
  if (fromRequest?.trim()) return fromRequest.trim();
  if (provider === 'gemini') return process.env.GEMINI_API_KEY || '';
  if (provider === 'openai') return process.env.OPENAI_API_KEY || '';
  return process.env.OPENROUTER_API_KEY || '';
}

function buildSystemPrompt(): string {
  return `Si skúsený redaktor a typograf časopisu Spravodaj SSS (Slovenská speleologická spoločnosť, formát 155 × 227 mm, 2 stĺpce, SK/CZ/HU jazyk).
Povolené rubriky: ${SPRAVODAJ_RUBRICS.join(', ')}.
Vždy odpovedaj VÝHRADNE platným JSON objektom bez markdown obalu v tejto štruktúre:
{
  "summary": "stručné zhrnutie čo si navrhol (po slovensky)",
  "findings": ["konkrétne nejasnosti, chyby alebo upozornenia pre editora"],
  "actions": [
    {
      "type": "replace_html" | "update_metadata" | "update_image" | "flag_ambiguity",
      "label": "krátky názov akcie",
      "reason": "prečo sa táto zmena odporúča",
      "newHtml": "celé upravené bodyHtml (len pre replace_html)",
      "metadata": { "rubric": "...", "title": "...", "subtitle": "...", "authors": "...", "lead": "...", "notes": "..." },
      "assetId": "id obrázka (len pre update_image)",
      "imageUpdate": { "placement": "col1" | "col2" | "full-bleed", "caption": "...", "credit": "..." }
    }
  ]
}
Pravidlá:
- Zachovaj faktickú presnosť, mená, hĺbky, dĺžky jaskýň a odborné termíny.
- Používaj slovenské úvodzovky „…“, pomlčky – v rozsahoch.
- Nikdy neodstraňuj ani nemeň odkazy na obrázky (obr. 1, obr. 2…).`;
}

function buildUserPrompt(article: Article, req: AiRequest): string {
  const taskMap: Record<AiRequest['task'], string> = {
    structure:
      'Štruktúruj článok do formátu Spravodaj SSS: urč vhodnú rubriku, vyčisti nadpis/podnadpis/autora, vytvor krátky perex (lead) a zjednoť HTML štruktúru textu.',
    proofread:
      'Urob dôkladnú jazykovú a typografickú korektúru (SK/CZ/HU), oprav preklepy, čiarky, zbytočné opakovania a vráť opravené HTML cez akciu replace_html.',
    ambiguities:
      'Skontroluj nejasnosti, chýbajúce údaje (dátumy, autori, popisky fotografií, chýbajúce odkazy na obr. N, nekonzistentné jednotky) a uveď ich do findings.',
    custom: req.instruction || 'Skontroluj článok a navrhni vylepšenia.',
  };

  return `ÚLOHA: ${taskMap[req.task]}
${req.instruction && req.task !== 'custom' ? `DOPLŇUJÚCI POKYN: ${req.instruction}` : ''}

AKTUÁLNY ČLÁNOK:
- Rubrika: ${article.rubric}
- Nadpis: ${article.title}
- Podnadpis: ${article.subtitle}
- Autori: ${article.authors}
- Perex: ${article.lead}
- Jazyk: ${article.language}
- Obrázky: ${JSON.stringify(
    article.images.map((i) => ({
      id: i.id,
      filename: i.filename,
      isSvg: i.isSvg,
      placement: i.placement,
      caption: i.caption,
      credit: i.credit,
    })),
  )}
- Text (HTML):
${article.bodyHtml}`;
}

function parseJsonFromLlm(rawText: string): { summary: string; findings: string[]; actions: AiAction[] } {
  const trimmed = rawText.trim();
  const jsonText = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = jsonText.indexOf('{');
  const end = jsonText.lastIndexOf('}');
  const slice = start >= 0 && end > start ? jsonText.slice(start, end + 1) : jsonText;
  const parsed = JSON.parse(slice) as Partial<{
    summary: string;
    findings: string[];
    actions: AiAction[];
  }>;

  return {
    summary: typeof parsed.summary === 'string' ? parsed.summary : 'AI analýza dokončená.',
    findings: Array.isArray(parsed.findings) ? parsed.findings.map(String) : [],
    actions: Array.isArray(parsed.actions) ? parsed.actions : [],
  };
}

async function callLlmJson(
  provider: AiProvider,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini API chyba (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  const endpoint =
    provider === 'openai'
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://sss.sk';
    headers['X-Title'] = 'Spravodaj SSS Studio';
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`${provider.toUpperCase()} API chyba (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content || '';
}

function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const jsonText = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = jsonText.indexOf('{');
  const end = jsonText.lastIndexOf('}');
  const slice = start >= 0 && end > start ? jsonText.slice(start, end + 1) : jsonText;
  return JSON.parse(slice) as T;
}

export async function runAiEditor(article: Article, req: AiRequest): Promise<AiResponse> {
  const apiKey = resolveApiKey(req.provider, req.apiKey);
  if (!apiKey) {
    throw new Error(
      `Chýba API kľúč pre ${req.provider.toUpperCase()}. Zadajte ho v Nastaveniach alebo v .env na serveri.`,
    );
  }
  const model = req.model?.trim() || DEFAULT_MODELS[req.provider];
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(article, req);
  const rawOutput = await callLlmJson(req.provider, apiKey, model, systemPrompt, userPrompt);

  const parsed = parseJsonFromLlm(rawOutput);
  return {
    provider: req.provider,
    model,
    summary: parsed.summary,
    findings: parsed.findings,
    actions: parsed.actions,
  };
}

export interface AiSelectionRequest {
  provider: AiProvider;
  apiKey?: string;
  model?: string;
  selectedText: string;
  instruction: string;
  language?: 'sk' | 'cs' | 'hu';
  articleTitle?: string;
}

export interface AiSelectionResponse {
  provider: AiProvider;
  model: string;
  summary: string;
  replacementHtml: string;
}

/**
 * Lokálna AI úprava označeného úseku textu (preštylizovanie, skrátenie, tabuľka, oprava...).
 */
export async function runAiSelectionTransform(
  req: AiSelectionRequest,
): Promise<AiSelectionResponse> {
  if (!req.selectedText?.trim()) {
    throw new Error('Nie je označený žiadny text.');
  }
  if (!req.instruction?.trim()) {
    throw new Error('Zadajte pokyn pre AI úpravu.');
  }
  const apiKey = resolveApiKey(req.provider, req.apiKey);
  if (!apiKey) {
    throw new Error(
      `Chýba API kľúč pre ${req.provider.toUpperCase()}. Zadajte ho v Nastaveniach (Fonty & AI) alebo v .env.`,
    );
  }
  const model = req.model?.trim() || DEFAULT_MODELS[req.provider];
  const langLabel = req.language === 'cs' ? 'čeština' : req.language === 'hu' ? 'maďarčina' : 'slovenčina';

  const systemPrompt = `Si precízny redaktor a sadzač časopisu Spravodaj SSS.
Upravíš VÝHRADNE označený úsek textu podľa pokynu používateľa.
Jazyk: ${langLabel}.
Vráť VÝHRADNE platný JSON bez markdown obalu:
{
  "summary": "krátke 1-vetové zhrnutie zmeny",
  "replacementHtml": "čisté výsledné HTML"
}
Povolené HTML tagy: <p>, <strong>, <em>, <h2>, <h3>, <ul>, <ol>, <li>, <blockquote>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
Ak používateľ žiada tabuľku, použi čistú štruktúru <table><thead><tr><th>...</th></tr></thead><tbody><tr><td>...</td></tr></tbody></table> bez inline štýlov.
Dodržuj typografiu („…“ úvodzovky, pomlčky – v rozsahoch) a zachovaj všetky fakty, mená a čísla.`;

  const userPrompt = `${req.articleTitle ? `ČLÁNOK: ${req.articleTitle}\n` : ''}POKYN: ${req.instruction.trim()}

OZNACENY TEXT:
${req.selectedText.trim()}`;

  const rawOutput = await callLlmJson(req.provider, apiKey, model, systemPrompt, userPrompt);
  const parsed = extractJsonObject<{ summary?: string; replacementHtml?: string }>(rawOutput);
  if (!parsed.replacementHtml || typeof parsed.replacementHtml !== 'string') {
    throw new Error('AI nevrátilo platné výsledné HTML.');
  }

  return {
    provider: req.provider,
    model,
    summary: typeof parsed.summary === 'string' ? parsed.summary : 'Navrhovaná AI úprava',
    replacementHtml: parsed.replacementHtml.trim(),
  };
}
