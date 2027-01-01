// Backup completo: template con storico e, per l'admin, fonti, pareri, feedback e Cabina social.
import { collection, doc, getDocs, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import type { PromptTemplate } from '../../shared/core';

type Raw = Record<string, unknown>;
const ADMIN_DATA = ['newsSources', 'newsOpinions', 'newsFeedback', 'newsHidden', 'socialItems', 'socialStyle'] as const;

export interface Backup { app: 'prompt-harem'; format: 2; createdAt: string; templates: Raw[]; history: Record<string, Record<string, Raw>>; data: Record<string, Record<string, Raw>> }

const byId = async (...path: [string, ...string[]]) => Object.fromEntries((await getDocs(collection(db, ...path))).docs.map((d) => [d.id, d.data() as Raw]));

export async function createBackup(items: PromptTemplate[], isAdmin: boolean): Promise<Backup> {
  const templates = items.map(({ embedding: _e, embeddingModel: _m, embeddingKey: _k, ...rest }) => rest as unknown as Raw);
  const history = Object.fromEntries((await Promise.all(items.map(async (p) => [p.id, await byId('prompts', p.id, 'versions')] as const))).filter(([, v]) => Object.keys(v).length));
  const data = isAdmin ? Object.fromEntries(await Promise.all(ADMIN_DATA.map(async (c) => [c, await byId(c)] as const))) : {};
  return { app: 'prompt-harem', format: 2, createdAt: new Date().toISOString(), templates, history, data };
}

/** Legge sia il backup completo sia il vecchio formato (un elenco di template). */
export function parseBackup(text: string): Pick<Backup, 'templates' | 'history' | 'data'> {
  const raw = JSON.parse(text) as unknown;
  const isObj = (x: unknown): x is Raw => !!x && typeof x === 'object' && !Array.isArray(x);
  const list = Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.templates) ? raw.templates : null;
  if (!list) throw new Error('il file deve contenere un elenco di template o un backup di Prompt Harem');
  const bad = list.findIndex((t) => !isObj(t) || typeof t.title !== 'string' || !t.title.trim() || typeof t.body !== 'string' || !t.body.trim());
  if (bad >= 0) throw new Error(`l'elemento ${bad + 1} non ha titolo o testo`);
  const nested = (x: unknown) => Object.fromEntries(Object.entries(isObj(x) ? x : {}).filter(([, v]) => isObj(v))) as Record<string, Record<string, Raw>>;
  const ids = (list as Raw[]).map((t) => t.id).filter((id) => id !== undefined);
  if (ids.some((id) => typeof id !== 'string' || !id || id.includes('/') || id === '.' || id === '..')) throw new Error('un template ha un id non valido');
  return { templates: list as Raw[], history: isObj(raw) ? nested(raw.history) : {}, data: isObj(raw) ? nested(raw.data) : {} };
}

/** Ripristina storico e dati dell'admin, solo per ciò che manca: quello che c'è già non viene toccato. */
export async function restoreExtras(b: Pick<Backup, 'history' | 'data'>, isAdmin: boolean): Promise<number> {
  const groups: [[string, ...string[]], Record<string, Raw>][] = Object.entries(b.history).map(([id, v]) => [['prompts', id, 'versions'], v]);
  if (isAdmin) for (const c of ADMIN_DATA) if (b.data[c]) groups.push([[c], b.data[c]]);
  let n = 0;
  for (const [path, docs] of groups) {
    const have = new Set((await getDocs(collection(db, ...path))).docs.map((d) => d.id));
    const missing = Object.entries(docs).filter(([id]) => !have.has(id));
    for (let i = 0; i < missing.length; i += 200) {
      const w = writeBatch(db);
      for (const [id, d] of missing.slice(i, i + 200)) w.set(doc(db, path.join('/'), id), d);
      await w.commit();
    }
    n += missing.length;
  }
  return n;
}
