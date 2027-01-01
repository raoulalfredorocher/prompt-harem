// Lettura dell'export pubblico-ma-segreto exports/{eid}/items: nessuna credenziale nel Worker.
// L'id dell'export (128 bit casuali) è la chiave di accesso; le regole Firestore vietano di elencare gli export.
import { normalizeTemplate, type PromptTemplate } from '../../shared/core';
import type { Source } from './env';

type FsValue = Record<string, unknown>;

function fromValue(v: FsValue): unknown {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(String(v.timestampValue));
  if ('arrayValue' in v) return ((v.arrayValue as { values?: FsValue[] }).values ?? []).map(fromValue);
  if ('mapValue' in v) return fromFields((v.mapValue as { fields?: Record<string, FsValue> }).fields ?? {});
  return undefined;
}

function fromFields(fields: Record<string, FsValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromValue(v);
  return out;
}

const base = (s: Source) =>
  `https://firestore.googleapis.com/v1/projects/${s.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/exports/${encodeURIComponent(s.eid)}`;

const cache = new Map<string, { at: number; rev: string; items: PromptTemplate[] }>();
const TTL_MS = 30_000;

export class NotFound extends Error {}

/** Restituisce il catalogo dell'export; NotFound se l'id non esiste. */
export async function listPrompts(s: Source): Promise<PromptTemplate[]> {
  const hit = cache.get(s.eid);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.items;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(s.eid)) throw new NotFound();
  const head = await fetch(base(s));
  if (head.status === 404 || head.status === 403) throw new NotFound();
  if (!head.ok) throw new Error(`Firestore: ${head.status}`);
  // Il documento dell'export viene riscritto a ogni modifica del catalogo: se non è cambiato, gli elementi in memoria valgono ancora.
  const rev = ((await head.json()) as { updateTime?: string }).updateTime ?? '';
  if (hit && rev && hit.rev === rev) { hit.at = Date.now(); return hit.items; }
  const items: PromptTemplate[] = [];
  let pageToken = '';
  do {
    const url = new URL(`${base(s)}/items`);
    url.searchParams.set('pageSize', '300');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Firestore: ${res.status}`);
    const data = (await res.json()) as { documents?: { name: string; fields?: Record<string, FsValue> }[]; nextPageToken?: string };
    for (const d of data.documents ?? []) items.push(normalizeTemplate(d.name.split('/').pop()!, fromFields(d.fields ?? {})));
    pageToken = data.nextPageToken ?? '';
  } while (pageToken);
  cache.set(s.eid, { at: Date.now(), rev, items });
  return items;
}
