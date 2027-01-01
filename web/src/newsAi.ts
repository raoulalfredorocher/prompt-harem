import { collection, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import { normalizeTemplate, renderPrompt, type PromptTemplate } from '../../shared/core';
import CATALOG from '../../seed/news-catalog.json';
import type { NewsItem } from './newsStore';

export const NEWS_CATEGORIES = ['Modelli', 'Governo e Sicurezza', 'Business', 'Nuove capabilities', 'Claude', 'GPT', 'Cina'] as const;
export const SENTIMENTS = ['Fattuale', 'Hype', 'Critico', 'Allarmistico'] as const;

export interface NewsAi {
  titleIt: string; summary: string; categories: string[]; sentiment: string; tldr: string[];
  entities: { name: string; type: string }[]; model?: string; at?: number; v?: number; noText?: boolean;
}
/** Versione della classificazione prodotta dal job (news/enrich.mjs): sotto questa la notizia non si mostra. */
export const AI_V = 2;

/* ---------- Gemini (chiave dell'admin, già in config/gemini) ---------- */
let keyP: Promise<string> | undefined;
export const getKey = () => (keyP ??= getDoc(doc(db, 'config', 'gemini')).then((s) => String(s.data()?.apiKey ?? '')).catch(() => ''));
export const BASE = 'https://generativelanguage.googleapis.com/v1beta';

/** Sceglie il modello Flash-Lite più recente disponibile (poi Flash): gli id cambiano spesso, quindi niente nomi fissi. */
let modelP: Promise<string> | undefined;
export const pickModel = () => (modelP ??= (async () => {
  const cached = JSON.parse(localStorage.getItem('ph-gemini-model') || 'null') as { m: string; t: number } | null;
  if (cached && Date.now() - cached.t < 864e5) return cached.m;
  const key = await getKey();
  if (!key) throw new Error('Chiave Gemini non configurata');
  const r = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!r.ok) throw new Error(`Elenco modelli non riuscito (${r.status})`);
  const all = ((await r.json()).models as { name: string; supportedGenerationMethods?: string[] }[])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && !/preview|exp|tts|image|audio|live|thinking|robotics|computer|native/i.test(m.name))
    .map((m) => m.name.replace(/^models\//, ''));
  const ver = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const best = (re: RegExp) => all.filter((n) => re.test(n) && !/latest/.test(n)).sort((a, b) => ver(b) - ver(a) || a.length - b.length)[0];
  const m = best(/^gemini-[\d.]+-flash-lite/) || best(/^gemini-[\d.]+-flash/) || 'gemini-flash-lite-latest';
  localStorage.setItem('ph-gemini-model', JSON.stringify({ m, t: Date.now() }));
  return m;
})().catch((e) => { modelP = undefined; throw e; }));

export class RateLimited extends Error {}

async function generate(prompt: string, json: boolean): Promise<string> {
  const key = await getKey();
  if (!key) throw new Error('Chiave Gemini non configurata');
  const model = await pickModel();
  const r = await fetch(`${BASE}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, ...(json ? { responseMimeType: 'application/json' } : {}) } })
  });
  if (r.status === 429) throw new RateLimited('Limite di Gemini raggiunto');
  if (!r.ok) throw new Error(`Gemini ${r.status}`);
  const d = await r.json();
  return (d.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim();
}

/* ---------- prompt dal catalogo (modificabili da Raoul), con la versione di seed come riserva ---------- */
const seedById = new Map(CATALOG.items.map((t) => [t.id, t]));
export function template(items: PromptTemplate[], id: string): Pick<PromptTemplate, 'body' | 'variables'> {
  const t = items.find((p) => p.id === id);
  if (t?.body) return t;
  const s = seedById.get(id)!;
  return { body: s.body, variables: s.variables.map((v) => ({ ...v })) };
}
const FALLBACK_TR = `<rules>
- Traduci il significato e l'intento, non le singole parole: il risultato deve sembrare scritto in origine da un madrelingua.
- Mantieni intatti URL, codice, numeri e nomi propri.
- Non aggiungere, omettere o spiegare contenuti.
</rules>`;
/** Regole di traduzione riusate dal template "Traduttore Linguistico" del catalogo. */
function translationRules(items: PromptTemplate[]): string {
  const t = items.find((p) => /traduttore/i.test(p.title));
  if (!t) return FALLBACK_TR;
  const pick = (tag: string) => t.body.match(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`))?.[0] ?? '';
  const out = [pick('rules'), pick('style_constraints')].filter(Boolean).join('\n\n').replace(/\{\{[^}]+\}\}/g, 'la lingua originale');
  return out || FALLBACK_TR;
}

const cats = new Set<string>(NEWS_CATEGORIES);
function clean(x: Partial<NewsAi>, model: string): NewsAi {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return {
    titleIt: str(x.titleIt).slice(0, 300), summary: str(x.summary).slice(0, 1200),
    categories: (Array.isArray(x.categories) ? x.categories : []).map(str).filter((c) => cats.has(c)).slice(0, 3),
    sentiment: (SENTIMENTS as readonly string[]).includes(str(x.sentiment)) ? str(x.sentiment) : 'Fattuale',
    tldr: (Array.isArray(x.tldr) ? x.tldr : []).map(str).filter(Boolean).slice(0, 3),
    entities: (Array.isArray(x.entities) ? x.entities : []).map((e) => ({ name: str(e?.name).slice(0, 60), type: str(e?.type) || 'Topic' })).filter((e) => e.name).slice(0, 6),
    model, at: Date.now()
  };
}

/** Arricchisce un lotto (max ~15) con la capability del catalogo e salva in newsAi/{id}. */
export async function enrichBatch(batch: NewsItem[], items: PromptTemplate[]): Promise<number> {
  const input = batch.map((n) => ({ id: n.id, title: n.title, excerpt: n.excerpt.slice(0, 600), source: n.source, lang: n.lang ?? '' }));
  const { text } = renderPrompt(template(items, 'news-capability-arricchimento'), { regole_traduzione: translationRules(items), notizie: JSON.stringify(input, null, 1) });
  const raw = await generate(text, true);
  const arr = JSON.parse(raw.replace(/^```(?:json)?|```$/g, '')) as (Partial<NewsAi> & { id?: string })[];
  const model = await pickModel();
  const b = writeBatch(db);
  let n = 0;
  arr.forEach((x, k) => {
    const id = batch.find((i) => i.id === x.id)?.id ?? batch[k]?.id;
    if (!id) return;
    const v = clean(x, model);
    if (!v.titleIt) return;
    b.set(doc(db, 'newsAi', id), v); n++;
  });
  await b.commit();
  return n;
}

export function subscribeAi(cb: (m: Map<string, NewsAi>) => void, onErr: (e: Error) => void): Unsubscribe {
  return onSnapshot(collection(db, 'newsAi'), (s) => cb(new Map(s.docs.map((d) => [d.id, d.data() as NewsAi]))), onErr);
}

/* ---------- Azione: messaggio WhatsApp ed email ---------- */
export async function writeMessage(kind: 'whatsapp' | 'email', n: NewsItem, ai: NewsAi | undefined, items: PromptTemplate[]): Promise<string> {
  const id = kind === 'whatsapp' ? 'news-template-whatsapp' : 'news-template-email';
  const { text } = renderPrompt(template(items, id), {
    titolo: ai?.titleIt || n.title, riassunto: ai?.summary || n.excerpt, punti_chiave: (ai?.tldr ?? []).join('; '), fonte: n.source, link: n.url
  });
  return generate(text, false);
}

/* ---------- La tua opinione ---------- */
export const OPINION_MIN = 150;
export async function loadOpinion(id: string): Promise<{ text: string; updatedAt: number } | null> {
  const s = await getDoc(doc(db, 'newsOpinions', id));
  return s.exists() ? (s.data() as { text: string; updatedAt: number }) : null;
}
/* ---------- Notizie eliminate (newsHidden/{id}): non toccano i feedback ---------- */
export async function loadHidden(): Promise<Set<string>> {
  const s = await getDocs(collection(db, 'newsHidden'));
  return new Set(s.docs.map((d) => d.id));
}
export const hideNews = (id: string) => setDoc(doc(db, 'newsHidden', id), { at: Date.now() });

/* ---------- Feedback di Raoul (newsFeedback/{id}): base per ricalibrare Raoul Index e selezione ---------- */
export interface NewsFeedback { news?: 'ok' | 'ko'; index?: 'alto' | 'giusto' | 'basso' }
export async function loadFeedback(id: string): Promise<NewsFeedback> {
  const s = await getDoc(doc(db, 'newsFeedback', id));
  return s.exists() ? (s.data() as NewsFeedback) : {};
}
export function saveFeedback(n: NewsItem, ai: NewsAi | undefined, indexValue: number, fb: NewsFeedback) {
  // Istantanea della notizia: il feedback resta leggibile anche quando la notizia esce dallo storico di 30 giorni.
  return setDoc(doc(db, 'newsFeedback', n.id), {
    ...fb, indexValue, title: ai?.titleIt || n.title, url: n.url, source: n.source, sourceCategory: n.category, date: n.date,
    categories: ai?.categories ?? [], event: (n as NewsItem & { event?: string }).event ?? '', ix: (n as NewsItem & { ix?: unknown }).ix ?? null, updatedAt: Date.now()
  });
}
/** Copia dei feedback in public/newsFeedback, leggibile dal job e da Claude per ricalibrare Index e selezione. */
export async function exportFeedback(): Promise<number> {
  const snap = await getDocs(collection(db, 'newsFeedback'));
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => (x as NewsFeedback).news || (x as NewsFeedback).index);
  await setDoc(doc(db, 'public', 'newsFeedback'), { json: JSON.stringify(items), count: items.length, at: Date.now() });
  return items.length;
}
/** Scarica i feedback in Excel (menu account, solo admin). */
export async function downloadFeedbackXlsx(): Promise<number> {
  const { xlsxBlob, download } = await import('./xlsx');
  const snap = await getDocs(collection(db, 'newsFeedback'));
  type Row = NewsFeedback & { title?: string; url?: string; source?: string; sourceCategory?: string; date?: string; categories?: string[]; event?: string; indexValue?: number; updatedAt?: number; ix?: Record<string, unknown> | null };
  const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Row) })).filter((x) => x.news || x.index)
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const ixv = (x: Row, k: string) => (typeof x.ix?.[k] === 'number' ? (x.ix[k] as number) : '');
  const day = (t?: string | number) => (t ? new Date(t).toLocaleString('it-IT', { timeZone: 'Europe/Rome' }) : '');
  const rows: (string | number)[][] = [
    ['Data voto', 'Titolo', 'Fonte', 'Tipo fonte', 'Data notizia', 'Categorie', 'Evento', 'Raoul Index', 'Voto notizia', 'Voto Index', 'Impatto', 'Novità', 'Rilevanza', 'Hype', 'Lancio', 'Link', 'Id'],
    ...list.map((x) => [day(x.updatedAt), x.title ?? '', x.source ?? '', x.sourceCategory ?? '', day(x.date), (x.categories ?? []).join(', '), x.event ?? '',
      x.indexValue ?? '', x.news ?? '', x.index ?? '', ixv(x, 'impact'), ixv(x, 'novelty'), ixv(x, 'relevance'), ixv(x, 'hype'),
      x.ix?.launch === true ? 'sì' : x.ix?.launch === false ? 'no' : '', x.url ?? '', x.id])
  ];
  download(xlsxBlob('Feedback', rows), `feedback-raoul-news-${new Date().toISOString().slice(0, 10)}.xlsx`);
  return list.length;
}
export const saveOpinion = (id: string, text: string) => setDoc(doc(db, 'newsOpinions', id), { text, updatedAt: Date.now() });

/* ---------- Raoul Index (formula provvisoria: i criteri definitivi si decideranno con Raoul) ---------- */
export function raoulIndex(n: NewsItem, ai?: NewsAi): number {
  if (typeof n.index === 'number') return n.index; // calcolato dall'agente Raoul Index
  let v = 45;
  if (/lab|istitut/i.test(n.category)) v += 15; else if (/testate|newsletter|blog/i.test(n.category)) v += 8;
  v += Math.min(20, ((n.coverage ?? 1) - 1) * 7);
  if (ai) v += ({ Fattuale: 12, Critico: 6, Hype: -12, Allarmistico: -15 } as Record<string, number>)[ai.sentiment] ?? 0;
  if (ai?.categories.some((c) => c === 'Modelli' || c === 'Nuove capabilities')) v += 5;
  const age = (Date.now() - Date.parse(n.date)) / 864e5;
  v -= Math.min(10, Math.floor(age / 3));
  return Math.max(1, Math.min(100, Math.round(v)));
}
export const indexColor = (v: number) => `hsl(${Math.round((v - 1) * 1.2)}, 62%, 42%)`;

/* ---------- Agente, capability e template di Raoul News AI 24 nel catalogo (creati dall'app, solo admin) ---------- */
/** Crea a ogni apertura gli elementi mancanti; con una versione nuova aggiorna quelli esistenti salvando la precedente nello storico. */
export async function seedNewsCatalog(existing: PromptTemplate[], save: (p: PromptTemplate) => Promise<void>, saveVersion: (prev: PromptTemplate, next: PromptTemplate, note: string) => Promise<void>): Promise<number> {
  const flag = doc(db, 'config', 'news');
  const v = Number((await getDoc(flag)).data()?.catalogVersion) || 0;
  let n = 0;
  for (const s of CATALOG.items) {
    const now = Date.now();
    const next = normalizeTemplate(s.id, { ...s, favorite: false, usageCount: 0, createdAt: now, updatedAt: now });
    const prev = existing.find((p) => p.id === s.id);
    if (!prev) { await save(next); n++; }
    else if (v > 0 && v < CATALOG.version && prev.body !== next.body) { await saveVersion(prev, { ...next, createdAt: prev.createdAt, usageCount: prev.usageCount, favorite: prev.favorite }, `Aggiornamento automatico v${CATALOG.version}`); n++; }
  }
  if (v < CATALOG.version) await setDoc(flag, { catalogVersion: CATALOG.version }, { merge: true });
  return n;
}

/** Copia pubblica dei prompt usati dal job notturno (public/newsPrompts): così il job usa il testo del catalogo, anche dopo le modifiche di Raoul. */
let lastPublished = '';
export async function publishNewsPrompts(items: PromptTemplate[]): Promise<boolean> {
  const body = (id: string) => items.find((p) => p.id === id)?.body ?? '';
  const data = {
    capability: body('news-capability-arricchimento'), index: body('news-agente-raoul-index'), selection: body('news-agente-selezione'), digest: body('news-agente-resoconto'), whatsapp: body('news-template-whatsapp'), email: body('news-template-email'),
    translationRules: translationRules(items), translatorTitle: items.find((p) => /traduttore/i.test(p.title))?.title ?? ''
  };
  if (!data.capability) return false;
  const json = JSON.stringify(data);
  if (json === lastPublished) return false;
  const cur = (await getDoc(doc(db, 'public', 'newsPrompts'))).data();
  if (cur && JSON.stringify({ capability: cur.capability, index: cur.index, selection: cur.selection, digest: cur.digest, whatsapp: cur.whatsapp, email: cur.email, translationRules: cur.translationRules, translatorTitle: cur.translatorTitle }) === json) { lastPublished = json; return false; }
  await setDoc(doc(db, 'public', 'newsPrompts'), { ...data, updatedAt: Date.now() });
  lastPublished = json;
  return true;
}
