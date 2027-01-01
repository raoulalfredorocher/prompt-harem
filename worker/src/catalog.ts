import { applyFilters, rankByQuery, renderPrompt, sortItems, type Filters, type PromptTemplate } from '../../shared/core';
import { listPrompts } from './firestore';
import type { Source } from './env';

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
    variables: p.variables.map((v) => v.name),
    attachments: p.attachments
  };
}

export async function search(src: Source, params: SearchParams) {
  const all = await listPrompts(src);
  const filtered = applyFilters(all, params);
  const asked = Math.trunc(Number(params.limit ?? 20));
  const limit = Math.min(Math.max(Number.isFinite(asked) ? asked : 20, 1), 100);
  const q = params.query?.trim();
  const list = q ? rankByQuery(filtered, q).map((r) => r.item) : sortItems(filtered, 'recent');
  return { results: list.slice(0, limit).map(summary) };
}

/** Trova per id o per nome (slug), come lo espone MCP. */
export async function findPrompt(src: Source, ref: string): Promise<PromptTemplate | undefined> {
  const all = await listPrompts(src);
  const direct = all.find((p) => p.id === ref) ?? all.find((p) => p.slug === ref);
  if (direct) return direct;
  const names = mcpNames(all);
  return all.find((p) => names.get(p.id) === ref);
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

export async function facets(src: Source) {
  const all = await listPrompts(src);
  const names = mcpNames(all);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  return {
    total: all.length,
    templates: all.map((p) => ({ id: p.id, name: names.get(p.id)!, title: p.title, description: p.description, type: p.type })),
    types: uniq(all.map((p) => p.type)),
    categories: uniq(all.map((p) => p.category)),
    frameworks: uniq(all.map((p) => p.framework)),
    tags: uniq(all.flatMap((p) => p.tags))
  };
}

// Ricerca tollerante per "/prompt-harem: <nome>": nome parziale, sinonimi, tutti i tipi.
const SYNONYMS: Record<string, string[]> = {
  pii: ['dati personali', 'anonimizzazione', 'anonimizza', 'gdpr', 'privacy', 'sensibili'],
  ppt: ['powerpoint', 'slide', 'presentazione', 'deck'],
  powerpoint: ['ppt', 'slide', 'presentazione', 'deck'],
  slide: ['powerpoint', 'ppt', 'presentazione', 'deck'],
  verbale: ['riunione', 'meeting', 'minuta', 'trascrizione'],
  meeting: ['riunione', 'verbale'],
  traduci: ['traduzione', 'traduttore'],
  traduttore: ['traduzione', 'traduci'],
  email: ['mail', 'posta'],
  sistema: ['system'],
  agente: ['agent'],
  skill: ['skills']
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'una', 'di', 'da', 'per', 'con', 'e', 'del', 'della', 'template', 'prompt', 'harem', 'usa']);

export async function fuzzyFind(src: Source, ref: string, limit = 5) {
  const all = await listPrompts(src);
  const tokens = norm(ref).split(' ').filter((t) => t && !STOP.has(t));
  if (!tokens.length) return [];
  const scored = all.map((p) => {
    const title = norm(`${p.title} ${p.slug}`).split(' ');
    const other = norm(`${p.description} ${p.tags.join(' ')} ${p.category} ${p.type}`).split(' ');
    let score = 0;
    for (const t of tokens) {
      const alts = [t, ...(SYNONYMS[t] ?? []).flatMap((a) => a.split(' '))];
      const hit = (words: string[]) => alts.some((a) => words.some((w) => w.startsWith(a) || (a.length >= 5 && a.startsWith(w) && w.length >= 4)));
      score += hit(title) ? 1 : hit(other) ? 0.5 : 0;
    }
    return { p, score: score / tokens.length };
  }).filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score);
  if (!scored.length) return [];
  // Se il migliore stacca nettamente gli altri, è l'unico candidato.
  if (scored.length === 1 || scored[0].score - scored[1].score >= 0.3) return [scored[0].p];
  return scored.filter((x) => x.score >= scored[0].score - 0.25).slice(0, limit).map((x) => x.p);
}
