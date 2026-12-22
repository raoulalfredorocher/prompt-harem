import { collection, doc, getDoc, onSnapshot, setDoc, updateDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import { renderPrompt, type PromptTemplate } from '../../shared/core';
import { BASE, getKey, template, type NewsAi } from './newsAi';
import type { NewsItem } from './newsStore';
import type { CardSpec } from './socialCard';
import { parsePost, unverifiedNumbers } from './socialText';

export type Channel = 'linkedin' | 'instagram' | 'medium';
export const CHANNELS: { k: Channel; label: string; create: string }[] = [
  { k: 'linkedin', label: 'Post LinkedIn', create: 'Crea post LinkedIn' },
  { k: 'instagram', label: 'Post Instagram', create: 'Crea post Instagram' },
  { k: 'medium', label: 'Post Medium', create: 'Crea post Medium' }
];

export interface SocialPost { text: string; title?: string; subtitle?: string; tags?: string[]; card: CardSpec; model: string; at: number; edited?: boolean; check?: string[] }
/** Solo in sviluppo, con ?demo: dati in memoria, senza Firestore. */
const DEMO = import.meta.env.DEV && location.search.includes('demo');
let mem: SocialItem[] = []; let memStyle: SocialStyle = { guide: 'demo', examples: 'demo' }; let memCb: ((l: SocialItem[]) => void) | undefined;
const setMem = (l: SocialItem[]) => { mem = [...l].sort((a, b) => b.at - a.at); memCb?.(mem); };

/** Istantanea della notizia: resta leggibile anche quando esce dallo storico di 30 giorni. */
export interface SocialItem {
  id: string; title: string; summary: string; tldr: string[]; url: string; source: string; date: string; index: number;
  opinion: string; at: number; posts?: Partial<Record<Channel, SocialPost>>;
}

/** Porta la notizia con il parere in Cabina social. Se c'è già, aggiorna il parere e tiene i contenuti creati. */
export async function sendToCabin(n: NewsItem, ai: NewsAi | undefined, opinion: string): Promise<void> {
  const d = {
    title: ai?.titleIt || n.title, summary: ai?.summary || n.excerpt || '', tldr: ai?.tldr ?? [], url: n.url, source: n.source, date: n.date,
    index: n.index ?? 0, opinion, at: Date.now()
  };
  if (DEMO) { setMem([...mem.filter((x) => x.id !== n.id), { ...mem.find((x) => x.id === n.id), ...d, id: n.id }]); return; }
  await setDoc(doc(db, 'socialItems', n.id), d, { merge: true });
}

export function subscribeCabin(cb: (l: SocialItem[]) => void, onErr: (e: Error) => void): Unsubscribe {
  if (DEMO) { memCb = cb; cb(mem); return () => { memCb = undefined; }; }
  return onSnapshot(collection(db, 'socialItems'), (s) => cb(s.docs.map((d) => ({ ...(d.data() as Omit<SocialItem, 'id'>), id: d.id })).sort((a, b) => b.at - a.at)), onErr);
}
export async function savePost(id: string, ch: Channel, p: SocialPost): Promise<void> {
  if (DEMO) { setMem(mem.map((x) => (x.id === id ? { ...x, posts: { ...x.posts, [ch]: p } } : x))); return; }
  // Firestore rifiuta i campi undefined: il passaggio in JSON li toglie.
  await updateDoc(doc(db, 'socialItems', id), { [`posts.${ch}`]: JSON.parse(JSON.stringify(p)) });
}

/* ---------- stile dell'autore (socialStyle/main, solo proprietario) ---------- */
export interface SocialStyle { guide: string; examples: string; updatedAt?: number }
export async function loadStyle(): Promise<SocialStyle> {
  if (DEMO) return memStyle;
  const s = await getDoc(doc(db, 'socialStyle', 'main'));
  return s.exists() ? (s.data() as SocialStyle) : { guide: '', examples: '' };
}
export async function saveStyle(s: SocialStyle): Promise<void> {
  if (DEMO) { memStyle = s; return; }
  await setDoc(doc(db, 'socialStyle', 'main'), { guide: s.guide, examples: s.examples, updatedAt: Date.now() });
}

/* ---------- generazione ---------- */
/** Per scrivere serve qualità: prima i Flash più recenti, i Flash-Lite solo come riserva (il piano gratuito dà spesso 429 o 503). */
const apiKey = async () => (DEMO ? 'demo' : getKey());
let ladderP: Promise<string[]> | undefined;
const ladder = () => (ladderP ??= (async () => {
  const r = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': await apiKey() } });
  if (!r.ok) throw new Error(`Elenco modelli non riuscito (${r.status})`);
  const names = ((await r.json()).models as { name: string; supportedGenerationMethods?: string[] }[])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n));
  const ver = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const by = (lite: boolean) => names.filter((n) => n.endsWith('-lite') === lite).sort((a, b) => ver(b) - ver(a));
  const l = [...by(false).slice(0, 2), ...by(true).slice(0, 2)];
  return l.length ? l : ['gemini-flash-latest', 'gemini-flash-lite-latest'];
})().catch((e) => { ladderP = undefined; throw e; }));

async function call(model: string, prompt: string, readPage: boolean): Promise<string> {
  const r = await fetch(`${BASE}/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': await apiKey() }, signal: AbortSignal.timeout(90000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      // Con url_context il modello legge l'articolo intero; la modalità JSON non è compatibile con gli strumenti su tutti i modelli.
      ...(readPage ? { tools: [{ url_context: {} }] } : { generationConfig: { responseMimeType: 'application/json' } })
    })
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}`);
  const d = await r.json();
  return (d.candidates?.[0]?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('');
}

export async function createPost(it: SocialItem, ch: Channel, catalog: PromptTemplate[], others: SocialItem[]): Promise<SocialPost> {
  if (!(await apiKey())) throw new Error('chiave Gemini non configurata');
  const style = await loadStyle();
  if (!style.guide || !style.examples) throw new Error('manca il tuo stile: caricalo in "Il mio stile"');
  // I testi corretti da Raoul sullo stesso canale sono gli esempi migliori della sua voce.
  const mine = others.filter((o) => o.id !== it.id && o.posts?.[ch]?.edited).sort((a, b) => b.posts![ch]!.at - a.posts![ch]!.at).slice(0, 3).map((o) => o.posts![ch]!.text.slice(0, 2500));
  const { text } = renderPrompt(template(catalog, `news-template-${ch}`), {
    titolo: it.title, riassunto: it.summary || 'non indicato', punti_chiave: it.tldr.join('; ') || 'non indicati', fonte: it.source, link: it.url,
    data: new Date(it.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }), parere: it.opinion, guida_stile: style.guide,
    post_esempio: [...mine, style.examples].join('\n\n---\n\n')
  });
  let last: unknown;
  for (const model of await ladder()) for (const readPage of [true, false]) {
    try {
      const p = parsePost(await call(model, text, readPage), ch);
      const known = [it.title, it.summary, it.tldr.join(' '), it.opinion, it.date, it.url].join(' ');
      return { ...p, model, at: Date.now(), check: unverifiedNumbers([p.title, p.subtitle, p.text, JSON.stringify(p.card)].join(' '), known) };
    } catch (e) {
      last = e;
      if (/ (429|503|404)$/.test(String((e as Error).message))) break; // quota o modello non disponibile: passa al successivo
    }
  }
  throw last instanceof Error ? last : new Error('nessun modello disponibile');
}
