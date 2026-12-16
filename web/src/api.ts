import { auth } from './firebase';
import { encodeEmbedding, decodeEmbedding } from '../../shared/core';

const WORKER_URL = (import.meta.env.VITE_WORKER_URL ?? '').replace(/\/$/, '');
export const semanticEnabled = Boolean(WORKER_URL);

const queryCache = new Map<string, Float32Array>();

/** Calcola un embedding tramite il Worker (la chiave Gemini resta lato server). */
async function embed(text: string, task: 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT'): Promise<string> {
  const user = auth.currentUser;
  if (!user || !WORKER_URL) throw new Error('Ricerca semantica non configurata');
  const token = await user.getIdToken();
  const res = await fetch(`${WORKER_URL}/api/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text, taskType: task })
  });
  if (!res.ok) throw new Error(`Embedding non riuscito (${res.status})`);
  const data = (await res.json()) as { values: number[] };
  return encodeEmbedding(data.values);
}

export async function embedDocument(text: string): Promise<string> {
  return embed(text, 'RETRIEVAL_DOCUMENT');
}

export async function embedQuery(text: string): Promise<Float32Array> {
  const key = text.trim().toLowerCase();
  const hit = queryCache.get(key);
  if (hit) return hit;
  const v = decodeEmbedding(await embed(text, 'RETRIEVAL_QUERY'));
  queryCache.set(key, v);
  return v;
}
