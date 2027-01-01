// Copia del catalogo per il connettore Claude (exports/{eid}/items), letta dal Worker senza credenziali.
import { collection, doc, getDoc, getDocFromServer, getDocsFromServer, onSnapshot, runTransaction, setDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import type { PromptTemplate } from '../../shared/core';

const cfg = doc(db, 'config', 'mcp');
const shared = doc(db, 'connector', 'current');
const valid = (id: unknown): id is string => typeof id === 'string' && id.length >= 32;
const WORKER_URL_SRC = 'https://raw.githubusercontent.com/raoulalfredorocher/prompt-harem/main/worker-url.txt';

function randomId(): string {
  return (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
}

function strip(p: PromptTemplate): Record<string, unknown> {
  const { id: _id, embedding: _e, embeddingModel: _m, embeddingKey: _k, ...rest } = p;
  const out = rest as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** Id segreto dell'export. Creato in transazione: due aperture insieme non possono più generare due id diversi. */
export async function getExportId(): Promise<string> {
  const id = await runTransaction(db, async (tx) => {
    const cur = (await tx.get(cfg)).data()?.exportId;
    if (valid(cur)) return cur;
    const fresh = randomId();
    tx.set(cfg, { exportId: fresh, createdAt: Date.now() });
    return fresh;
  });
  // Gli editor leggono l'id da qui, per tenere allineato il connettore anche senza l'admin.
  if ((await getDoc(shared).catch(() => undefined))?.data()?.exportId !== id) await setDoc(shared, { exportId: id }).catch(() => undefined);
  return id;
}

/** Segue l'id in uso: dopo "Rigenera link" anche le altre finestre passano subito a quello nuovo. */
export function watchExportId(isAdmin: boolean, cb: (id: string, createdAt?: number) => void): Unsubscribe {
  return onSnapshot(isAdmin ? cfg : shared, (s) => { const d = s.data(); if (valid(d?.exportId)) cb(d.exportId, Number(d.createdAt) || undefined); }, () => undefined);
}

let target = '';
/** Export in cui le modifiche al catalogo vengono copiate nella stessa scrittura. Stringa vuota: nessuno. */
export function setExportTarget(eid: string): void { target = eid; }
export const hasExportTarget = (): boolean => target !== '';

type Batch = ReturnType<typeof writeBatch>;
/**
 * Scrive nel catalogo e, nello stesso lotto, nella copia per il connettore: il template è esposto appena salvato, anche se l'app si chiude subito.
 * Se la copia non è permessa (link appena rigenerato, regole non aggiornate) si salva comunque il catalogo: la copia la riallinea syncExport.
 */
export async function commitWithExport(build: (b: Batch) => void, saved: PromptTemplate[], deleted: string[] = []): Promise<void> {
  const plain = async () => { const b = writeBatch(db); build(b); await b.commit(); };
  const eid = target;
  if (!eid) return plain();
  const items = collection(db, 'exports', eid, 'items');
  const data = saved.map((p) => [p.id, strip(p)] as const);
  const b = writeBatch(db);
  build(b);
  for (const [id, d] of data) b.set(doc(items, id), d);
  for (const id of deleted) b.delete(doc(items, id));
  b.set(doc(db, 'exports', eid), { updatedAt: Date.now() }, { merge: true });
  try { await b.commit(); } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') throw e;
    return plain();
  }
  last = undefined; // il prossimo allineamento riconfronta tutto
}

async function commitInChunks(ops: ((b: ReturnType<typeof writeBatch>) => void)[]) {
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => op(b));
    await b.commit();
  }
}

/** Ultimo stato scritto o verificato da questa scheda: vale solo finché la testata dell'export sul server porta ancora la stessa data. */
let last: { eid: string; at: number; docs: Map<string, string> } | undefined;

let queue: Promise<unknown> = Promise.resolve();
let latest = 0;
/** Allinea l'export al catalogo. Le sincronizzazioni vanno in fila e quelle superate si saltano: l'ultimo catalogo vince sempre. */
export function syncExport(eid: string, items: PromptTemplate[]): Promise<number> {
  const turn = ++latest;
  const run = queue.then(() => (turn === latest ? doSync(eid, items) : 0));
  queue = run.catch(() => undefined);
  return run;
}
async function doSync(eid: string, items: PromptTemplate[]): Promise<number> {
  // Link rigenerato da un altro dispositivo: non si ricrea l'export revocato.
  if ((await getDocFromServer(cfg)).data()?.exportId !== eid) throw new Error('il link è stato rigenerato: ricarica la pagina');
  // Una lettura basta se nessun altro dispositivo ha scritto dopo di noi; altrimenti si confrontano tutti gli elementi.
  const itemsCol = collection(db, 'exports', eid, 'items');
  const head = doc(db, 'exports', eid);
  const at = Number((await getDocFromServer(head)).data()?.updatedAt) || 0;
  let prev: Map<string, string>;
  if (last && at && last.eid === eid && last.at === at) prev = last.docs;
  else {
    prev = new Map();
    (await getDocsFromServer(itemsCol)).forEach((d) => { prev.set(d.id, stable(d.data())); });
  }
  const next = new Map<string, string>();
  const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const p of items) {
    const data = strip(p);
    const json = stable(data);
    next.set(p.id, json);
    if (prev.get(p.id) !== json) ops.push((b) => b.set(doc(itemsCol, p.id), data));
  }
  for (const id of prev.keys()) if (!next.has(id)) ops.push((b) => b.delete(doc(itemsCol, id)));
  const changed = ops.length;
  if (!changed && at) { last = { eid, at, docs: next }; return 0; }
  const now = Math.max(Date.now(), at + 1);
  last = undefined; // se la scrittura fallisce a metà, il prossimo giro riparte dal confronto completo
  ops.push((b) => b.set(head, { updatedAt: now, count: items.length }));
  await commitInChunks(ops);
  last = { eid, at: now, docs: next };
  return changed;
}

/** Nuovo id: il vecchio link smette di funzionare. */
export async function rotateExport(oldId: string): Promise<string> {
  const fresh = randomId();
  await setDoc(cfg, { exportId: fresh, createdAt: Date.now() });
  target = '';
  await setDoc(shared, { exportId: fresh }).catch(() => undefined);
  latest++; // le sincronizzazioni in attesa verso il vecchio id non valgono più
  await queue;
  // Prima la testata: senza exports/{oldId} il Worker risponde 401 anche se la pulizia si interrompe.
  // Il nuovo link vale già: un errore nella pulizia non deve sembrare una rigenerazione fallita.
  try {
    const old = await getDocsFromServer(collection(db, 'exports', oldId, 'items'));
    await commitInChunks([(b) => b.delete(doc(db, 'exports', oldId)), ...old.docs.map((d) => (b: ReturnType<typeof writeBatch>) => b.delete(d.ref))]);
  } catch (e) { console.warn('Pulizia del vecchio export non completata', e); }
  return fresh;
}

export async function getWorkerUrl(): Promise<string | null> {
  try {
    const r = await fetch(`${WORKER_URL_SRC}?t=${Date.now()}`);
    if (!r.ok) return null;
    const u = (await r.text()).trim();
    return /^https:\/\/[\w.-]+\.workers\.dev$/.test(u) ? u : null;
  } catch {
    return null;
  }
}
