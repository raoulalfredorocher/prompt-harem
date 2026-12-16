import { normalizeTemplate, type PromptTemplate } from '../../shared/core';
import { getAccessToken } from './google-auth';
import type { Env } from './env';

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

const base = (env: Env) =>
  `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;

// Cache per isolate: riduce le letture Firestore (quota Spark 50.000/giorno).
let cache: { at: number; items: PromptTemplate[] } | undefined;
const TTL_MS = 60_000;

export async function listPrompts(env: Env, fresh = false): Promise<PromptTemplate[]> {
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache.items;
  const token = await getAccessToken(env);
  const items: PromptTemplate[] = [];
  let pageToken = '';
  do {
    const url = new URL(`${base(env)}/prompts`);
    url.searchParams.set('pageSize', '300');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Firestore: ${res.status} ${await res.text()}`);
    const data = (await res.json()) as { documents?: { name: string; fields?: Record<string, FsValue> }[]; nextPageToken?: string };
    for (const d of data.documents ?? []) {
      items.push(normalizeTemplate(d.name.split('/').pop()!, fromFields(d.fields ?? {})));
    }
    pageToken = data.nextPageToken ?? '';
  } while (pageToken);
  cache = { at: Date.now(), items };
  return items;
}

export async function incrementUsage(env: Env, id: string): Promise<void> {
  const token = await getAccessToken(env);
  const name = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/prompts/${id}`;
  await fetch(`${base(env)}:commit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [{ transform: { document: name, fieldTransforms: [{ fieldPath: 'usageCount', increment: { integerValue: '1' } }] } }]
    })
  });
}
