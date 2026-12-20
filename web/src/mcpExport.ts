// Copia del catalogo per il connettore Claude (exports/{eid}/items), letta dal Worker senza credenziali.
import { collection, doc, getDocFromServer, getDocsFromServer, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import type { PromptTemplate } from '../../shared/core';

const cfg = doc(db, 'config', 'mcp');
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

export async function getExportId(): Promise<string> {
  // Sempre dal server: una lettura dalla cache offline potrebbe far credere che l'id non esista e rigenerarlo.
  const snap = await getDocFromServer(cfg);
  const id = snap.data()?.exportId;
  if (typeof id === 'string' && id.length >= 32) return id;
  const fresh = randomId();
  await setDoc(cfg, { exportId: fresh });
  return fresh;
}

async function commitInChunks(ops: ((b: ReturnType<typeof writeBatch>) => void)[]) {
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => op(b));
    await b.commit();
  }
}

/** Allinea l'export al catalogo; `known` memorizza l'ultimo stato scritto (id → JSON). */
export async function syncExport(eid: string, items: PromptTemplate[]): Promise<number> {
  // Confronto sempre con lo stato reale dell'export sul server: nessuna cache locale che possa restare indietro.
  const itemsCol = collection(db, 'exports', eid, 'items');
  const prev = new Map<string, string>();
  const existing = await getDocsFromServer(itemsCol);
  existing.forEach((d) => prev.set(d.id, stable(d.data())));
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
  ops.push((b) => b.set(doc(db, 'exports', eid), { updatedAt: Date.now(), count: items.length }));
  await commitInChunks(ops);
  return changed;
}

/** Nuovo id: il vecchio link smette di funzionare. */
export async function rotateExport(oldId: string): Promise<string> {
  const fresh = randomId();
  await setDoc(cfg, { exportId: fresh });
  const old = await getDocsFromServer(collection(db, 'exports', oldId, 'items'));
  await commitInChunks([...old.docs.map((d) => (b: ReturnType<typeof writeBatch>) => b.delete(d.ref)), (b) => b.delete(doc(db, 'exports', oldId))]);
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
