import {
  applyFilters, rankByQuery, renderPrompt, sortItems, encodeEmbedding, decodeEmbedding,
  type Filters, type PromptTemplate
} from '../../shared/core';
import { listPrompts } from './firestore';
import { embed } from './gemini';
import type { Env } from './env';

export interface SearchParams extends Filters {
  query?: string;
  limit?: number;
}

/** Vista pubblica di un template: senza embedding. */
export function publicView(p: PromptTemplate) {
  const { embedding: _e, embeddingModel: _m, ...rest } = p;
  return rest;
}

export function summary(p: PromptTemplate) {
  return {
    id: p.id, name: p.slug, title: p.title, description: p.description, type: p.type,
    framework: p.framework, category: p.category, tags: p.tags, status: p.status,
    variables: p.variables.map((v) => v.name)
  };
}

export async function search(env: Env, params: SearchParams) {
  const all = await listPrompts(env);
  const filtered = applyFilters(all, params);
  const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
  const q = params.query?.trim();
  if (!q) return { mode: 'none', results: sortItems(filtered, 'recent').slice(0, limit).map((p) => ({ score: null, ...summary(p) })) };
  let queryVec: Float32Array | undefined;
  let mode = 'keyword';
  if (env.GEMINI_API_KEY && filtered.some((p) => p.embedding)) {
    try {
      queryVec = decodeEmbedding(encodeEmbedding(await embed(env, q, 'RETRIEVAL_QUERY')));
      mode = 'hybrid';
    } catch {
      // Quota Gemini esaurita o errore di rete: si ripiega sulla ricerca testuale.
    }
  }
  const ranked = rankByQuery(filtered, q, queryVec).slice(0, limit);
  return { mode, results: ranked.map((r) => ({ score: Number(r.score.toFixed(4)), ...summary(r.item) })) };
}

/** Trova per id o per nome (slug), come lo espone MCP. */
export async function findPrompt(env: Env, ref: string): Promise<PromptTemplate | undefined> {
  const all = await listPrompts(env);
  return all.find((p) => p.id === ref) ?? all.find((p) => p.slug === ref) ?? all.find((p) => mcpNames(all).get(p.id) === ref);
}

/** Nomi univoci per MCP: slug, con suffisso dell'id se due titoli coincidono. */
export function mcpNames(all: PromptTemplate[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const p of all) counts.set(p.slug, (counts.get(p.slug) ?? 0) + 1);
  return new Map(all.map((p) => [p.id, (counts.get(p.slug) ?? 0) > 1 ? `${p.slug}-${p.id.slice(0, 6)}` : p.slug]));
}

export function render(p: PromptTemplate, values: Record<string, string> = {}) {
  return renderPrompt(p, values);
}

export async function facets(env: Env) {
  const all = await listPrompts(env);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  return {
    total: all.length,
    types: uniq(all.map((p) => p.type)),
    categories: uniq(all.map((p) => p.category)),
    frameworks: uniq(all.map((p) => p.framework)),
    tags: uniq(all.flatMap((p) => p.tags))
  };
}
