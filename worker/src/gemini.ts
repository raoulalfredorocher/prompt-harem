import { EMBEDDING_DIM, EMBEDDING_MODEL } from '../../shared/core';
import type { Env } from './env';

export type TaskType = 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT';

export async function embed(env: Env, text: string, taskType: TaskType): Promise<number[]> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      content: { parts: [{ text: text.slice(0, 8000) }] },
      taskType,
      outputDimensionality: EMBEDDING_DIM
    })
  });
  if (!res.ok) throw new HttpError(res.status === 429 ? 429 : 502, `Gemini: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { embedding: { values: number[] } };
  return data.embedding.values;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
