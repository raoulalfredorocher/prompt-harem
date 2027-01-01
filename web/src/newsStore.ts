import { collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, setDoc, deleteDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import { SOURCES } from './news-sources';
import SELECTION from '../../news/selection.json';

/** collect = fonte attiva per la raccolta giornaliera; feeds = URL RSS/Atom letti dal job; filterAI = tiene solo notizie AI. */
export interface SourceRow { id: string; order: number; cells: string[]; collect?: boolean; feeds?: string[]; filterAI?: boolean }

const col = collection(db, 'newsSources');
const flag = doc(db, 'config', 'news');
const sid = (n: number) => `s${String(n).padStart(4, '0')}`;

/** Carica una sola volta le 137 fonti iniziali e applica la selezione per la raccolta (news/selection.json) quando cambia versione. */
export async function seedSourcesOnce(): Promise<void> {
  const f = await getDocFromServer(flag);
  const data = f.exists() ? f.data() : {};
  const b = writeBatch(db);
  if (!data?.seeded) SOURCES.forEach((cells, i) => b.set(doc(col, sid(i + 1)), { order: i + 1, cells }));
  const v = Number(data?.selectionVersion) || 0;
  if (v >= SELECTION.version) { if (!data?.seeded) { b.set(flag, { seeded: true }, { merge: true }); await b.commit(); } return; }
  if (data?.seeded && v >= 4) {
    // Dalla versione 4 le scelte sono di Raoul: si correggono solo gli indirizzi dei feed dismessi.
    const fixes = SELECTION.feedFixes as Record<string, string>;
    (await getDocsFromServer(col)).docs.forEach((d) => {
      const feeds = (d.data().feeds as string[] | undefined) ?? [];
      if (feeds.some((u) => u in fixes)) b.set(d.ref, { feeds: [...new Set(feeds.map((u) => fixes[u] ?? u).filter(Boolean))] }, { merge: true });
    });
    b.set(flag, { selectionVersion: SELECTION.version }, { merge: true });
    await b.commit();
    return;
  }
  const chosen = new Map(SELECTION.sources.map((s) => [sid(s.n), s]));
  // Solo righe esistenti (Raoul può averne eliminate). Le fonti scelte diventano attive, le altre restano spente.
  const ids = data?.seeded ? (await getDocsFromServer(col)).docs.map((d) => d.id) : SOURCES.map((_, i) => sid(i + 1));
  ids.forEach((id) => {
    const s = chosen.get(id);
    b.set(doc(col, id), s ? { collect: true, feeds: s.feeds, filterAI: Boolean((s as { filterAI?: boolean }).filterAI) } : { collect: false }, { merge: true });
  });
  // Righe nuove della tabella (per esempio i profili X aggiunti) che Raoul non ha ancora: si creano.
  SELECTION.sources.filter((x) => x.n > 137 && !ids.includes(sid(x.n)) && SOURCES[x.n - 1]).forEach((x) => b.set(doc(col, sid(x.n)), { order: x.n, cells: SOURCES[x.n - 1], collect: true, feeds: x.feeds, filterAI: Boolean((x as { filterAI?: boolean }).filterAI) }));
  b.set(flag, { seeded: true, selectionVersion: SELECTION.version }, { merge: true });
  await b.commit();
}

export function subscribeSources(cb: (rows: SourceRow[]) => void, onErr: (e: Error) => void): Unsubscribe {
  return onSnapshot(col, (s) => cb(s.docs.map((d) => {
    const x = d.data();
    return { id: d.id, order: Number(x.order) || 0, cells: (x.cells as string[]) ?? [], collect: x.collect === true, feeds: (x.feeds as string[]) ?? [], filterAI: x.filterAI === true };
  }).sort((a, b) => a.order - b.order)), onErr);
}

export const saveSource = (r: SourceRow) => setDoc(doc(col, r.id || doc(col).id), {
  order: r.order, cells: r.cells, collect: Boolean(r.collect), feeds: (r.feeds ?? []).map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u)), filterAI: Boolean(r.filterAI)
});
export const deleteSource = (id: string) => deleteDoc(doc(col, id));

/* ---------- notizie raccolte dal job giornaliero ---------- */
export interface NewsItem { id: string; title: string; url: string; source: string; sourceId: string; category: string; market: string; date: string; excerpt: string; image: string; lang?: string; readMin?: number | null; cluster?: string; event?: string; coverage?: number; kwCategories?: string[]; index?: number; inDash?: boolean; ai?: import('./newsAi').NewsAi }
/** Resoconto degli ultimi 7 giorni preparato dal job: ids in ordine di importanza (oltre size ci sono le riserve), brief = righe del sunto. */
export interface NewsDigest { at: string; days: number; size: number; ids: string[]; brief: string[]; briefAt: string; briefBy: 'llm' | 'auto' }
export interface NewsFile { digest?: NewsDigest; picks?: Record<string, string[]>; updatedAt: string; sources: number; added: number; items: NewsItem[]; enrichment?: { at: string; done: number; pending: number; error: string }; report: { source: string; feed: string; ok: boolean; error?: string; added?: number }[] }

export const NEWS_URL = 'https://raw.githubusercontent.com/raoulalfredorocher/prompt-harem/news-data/news.json';

const CACHE = 'ph-news-v2';
/** Ultima copia salvata nel browser: la Dashboard la mostra subito, poi la aggiorna in background. */
export function cachedNews(): NewsFile | null {
  try { return JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { return null; }
}
/** Una sola richiesta ogni 5 minuti per tutte le sezioni; senza parametri nell'URL il browser può ricevere un 304 invece del file intero. */
let shared: { at: number; p: Promise<NewsFile | null> } | undefined;
let stored = '';
export function loadNews(): Promise<NewsFile | null> {
  if (shared && Date.now() - shared.at < 300000) return shared.p;
  const p = fetchNews();
  shared = { at: Date.now(), p };
  p.catch(() => { shared = undefined; });
  return p;
}
async function fetchNews(): Promise<NewsFile | null> {
  const r = await fetch(NEWS_URL, { cache: 'no-cache' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const raw = await r.text();
  const d = JSON.parse(raw) as NewsFile;
  const rev = `${d.updatedAt}|${d.enrichment?.at ?? ''}`;
  if (rev !== stored) { try { localStorage.setItem(CACHE, raw); stored = rev; } catch { /* spazio esaurito: si resta senza cache */ } }
  return d;
}
