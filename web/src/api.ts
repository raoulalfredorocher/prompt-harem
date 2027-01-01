import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { encodeEmbedding, decodeEmbedding, EMBEDDING_DIM, EMBEDDING_MODEL } from '../../shared/core';

// La chiave Gemini non è nel codice: sta in Firestore (config/gemini), leggibile solo dal proprietario,
// ed è limitata ai domini dell'app e alla sola Generative Language API.
let keyPromise: Promise<string> | undefined;
/** Una sola lettura per sessione; se la lettura non riesce o la chiave manca, al prossimo uso si riprova. */
export const getKey = (): Promise<string> =>
  (keyPromise ??= getDoc(doc(db, 'config', 'gemini')).then((s) => String(s.data()?.apiKey ?? '')).catch(() => '')
    .then((k) => { if (!k) keyPromise = undefined; return k; }));

export const semanticEnabled = true;

const queryCache = new Map<string, Float32Array>();

async function embed(text: string, taskType: 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT'): Promise<string> {
  const key = await getKey();
  if (!key) throw new Error('Chiave Gemini non configurata');
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ content: { parts: [{ text: text.slice(0, 8000) }] }, taskType, outputDimensionality: EMBEDDING_DIM })
  });
  if (!res.ok) throw new Error(`Embedding non riuscito (${res.status})`);
  const data = (await res.json()) as { embedding: { values: number[] } };
  return encodeEmbedding(data.embedding.values);
}

export const embedDocument = (text: string) => embed(text, 'RETRIEVAL_DOCUMENT');

export async function embedQuery(text: string): Promise<Float32Array> {
  const k = text.trim().toLowerCase();
  const hit = queryCache.get(k);
  if (hit) return hit;
  const v = decodeEmbedding(await embed(text, 'RETRIEVAL_QUERY'));
  queryCache.set(k, v);
  return v;
}
