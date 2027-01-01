// Logica condivisa tra web app e Worker: modello dati, variabili, embedding, ricerca.

export type PromptType = 'prompt' | 'system' | 'skill' | 'capability' | 'agent';
export const TYPE_VALUES: PromptType[] = ['prompt', 'system', 'skill', 'capability', 'agent'];
export type PromptStatus = 'bozza' | 'validato';

export interface PromptVariable {
  name: string;
  description?: string;
  default?: string;
}

export interface PromptTemplate {
  id: string;
  slug: string;
  title: string;
  description: string;
  body: string;
  type: PromptType;
  framework: string;
  category: string;
  tags: string[];
  variables: PromptVariable[];
  /** Link esterni (es. file su Google Drive). */
  attachments: { label: string; url: string }[];
  targetModel: string;
  language: string;
  exampleInput: string;
  exampleOutput: string;
  version: string;
  status: PromptStatus;
  favorite: boolean;
  usageCount: number;
  createdAt: number;
  updatedAt: number;
  /** Embedding quantizzato int8, codificato base64 (vedi encodeEmbedding). */
  embedding?: string;
  embeddingModel?: string;
  /** Impronta del testo indicizzato: se cambia, l'indice va ricalcolato. */
  embeddingKey?: string;
}

export const FRAMEWORKS = ['RTF', 'RISEN', 'CO-STAR', 'CRISPE', 'RACE', 'CARE', 'TAG', 'APE', 'ReAct', 'CoT', 'Few-shot', 'Altro'] as const;
export const TYPES: { value: PromptType; label: string }[] = [
  { value: 'prompt', label: 'Prompt Template' },
  { value: 'system', label: 'Prompt di sistema' },
  { value: 'skill', label: 'Skills' },
  { value: 'capability', label: 'Tools' },
  { value: 'agent', label: 'Agents' }
];
export const EMBEDDING_MODEL = 'gemini-embedding-001';
export const EMBEDDING_DIM = 768;

// ---------- Variabili {{nome}} ----------

const VAR_RE = /\{\{\s*([\p{L}_][\p{L}\p{M}\p{N}_.-]*)\s*\}\}/gu;

export function extractVariableNames(body: string): string[] {
  const names = new Set<string>();
  for (const m of body.matchAll(VAR_RE)) names.add(m[1]);
  return [...names];
}

/** Allinea le variabili dichiarate a quelle presenti nel testo, conservando descrizioni e default. */
export function syncVariables(body: string, current: PromptVariable[]): PromptVariable[] {
  const byName = new Map(current.map((v) => [v.name, v]));
  return extractVariableNames(body).map((name) => byName.get(name) ?? { name, description: '', default: '' });
}

export function renderPrompt(
  tpl: Pick<PromptTemplate, 'body' | 'variables'>,
  values: Record<string, string | undefined> = {}
): { text: string; missing: string[] } {
  const defaults = new Map(tpl.variables.map((v) => [v.name, v.default ?? '']));
  const missing = new Set<string>();
  const text = tpl.body.replace(VAR_RE, (whole, name: string) => {
    const v = values[name];
    if (v !== undefined && v !== null && v !== '') return String(v);
    const d = defaults.get(name);
    if (d) return d;
    missing.add(name);
    return whole;
  });
  return { text, missing: [...missing] };
}

/** Incrementa la versione principale: "1.2" → "2.0", "3" → "4.0". */
export function bumpVersion(v: string): string {
  const major = parseInt(v, 10);
  return `${Number.isFinite(major) ? major + 1 : 2}.0`;
}

export function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'prompt';
}

// ---------- Embedding ----------

/** Testo indicizzato per la ricerca semantica. */
export function embeddingText(p: Pick<PromptTemplate, 'title' | 'description' | 'category' | 'tags' | 'body' | 'type' | 'framework'>): string {
  return [
    p.title,
    p.description,
    `Tipo: ${p.type}. Categoria: ${p.category}. Framework: ${p.framework}.`,
    p.tags.length ? `Tag: ${p.tags.join(', ')}` : '',
    p.body
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 8000);
}

function normalize(v: ArrayLike<number>): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

/** Normalizza e quantizza in int8 (768 byte, ~1 KB in base64): riduce letture e CPU. */
export function encodeEmbedding(v: ArrayLike<number>): string {
  const n = normalize(v);
  const q = new Int8Array(n.length);
  for (let i = 0; i < n.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round(n[i] * 127)));
  return toBase64(new Uint8Array(q.buffer));
}

export function decodeEmbedding(b64: string): Float32Array {
  const s = atob(b64);
  const out = new Float32Array(s.length);
  let n = 0;
  for (let i = 0; i < s.length; i++) { const v = (s.charCodeAt(i) << 24) >> 24; out[i] = v; n += v * v; }
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < out.length; i++) out[i] = out[i] / n;
  return out;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < len; i++) s += a[i] * b[i];
  return s;
}

// ---------- Filtri e ricerca ----------

export interface Filters {
  type?: string;
  category?: string;
  framework?: string;
  status?: string;
  tags?: string[];
  favoritesOnly?: boolean;
}

export type SortKey = 'relevance' | 'recent' | 'usage' | 'title' | 'favorites';

export function applyFilters<T extends PromptTemplate>(items: T[], f: Filters): T[] {
  return items.filter(
    (p) =>
      (!f.type || p.type === f.type) &&
      (!f.category || p.category === f.category) &&
      (!f.framework || p.framework === f.framework) &&
      (!f.status || p.status === f.status) &&
      (!f.favoritesOnly || p.favorite) &&
      (!f.tags?.length || f.tags.every((t) => p.tags.includes(t)))
  );
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Vero se il termine è l'inizio di una parola del testo (evita che "ai" trovi "mai"). */
function hasWord(text: string, term: string): boolean {
  let i = text.indexOf(term);
  while (i !== -1) {
    if (i === 0 || !/[a-z0-9]/.test(text[i - 1])) return true;
    i = text.indexOf(term, i + 1);
  }
  return false;
}

/** Punteggio 0..1 per corrispondenza testuale, solo su titolo (1) e descrizione (0.8). */
export function keywordScore(p: PromptTemplate, query: string): number {
  const terms = fold(query).split(/\s+/).filter((t) => t.length > 1);
  if (!terms.length) return 0;
  const title = fold(p.title);
  const desc = fold(p.description);
  let score = 0;
  for (const t of terms) {
    if (hasWord(title, t)) score += 1;
    else if (hasWord(desc, t)) score += 0.8;
  }
  return score / terms.length;
}

export interface Ranked<T> {
  item: T;
  score: number;
  semantic?: number;
  keyword: number;
}

/**
 * Ricerca ibrida. Gli embedding Gemini danno similarità alte anche tra testi scollegati (0,55-0,70),
 * quindi la soglia semantica è relativa: un risultato passa solo se si stacca dalla media del catalogo
 * ed è vicino al migliore. Le corrispondenze di parole chiave (solo su titolo e descrizione) passano sempre e vengono prima.
 */
export function rankByQuery<T extends PromptTemplate>(
  items: T[],
  query: string,
  queryEmbedding?: Float32Array,
  decoded?: Map<string, Float32Array>
): Ranked<T>[] {
  const q = query.trim();
  if (!q) return items.map((item) => ({ item, score: 0, keyword: 0 }));
  const ranked: Ranked<T>[] = items.map((item) => {
    const keyword = keywordScore(item, q);
    let semantic: number | undefined;
    if (queryEmbedding && item.embedding) {
      semantic = cosine(queryEmbedding, decoded?.get(item.id) ?? decodeEmbedding(item.embedding));
    }
    return { item, keyword, semantic, score: 0 };
  });
  const sems = ranked.map((r) => r.semantic).filter((x): x is number => x !== undefined);
  const best = sems.length ? Math.max(...sems) : 0;
  const mean = sems.length ? sems.reduce((a, b) => a + b, 0) / sems.length : 0;
  const std = sems.length > 1 ? Math.sqrt(sems.reduce((a, b) => a + (b - mean) ** 2, 0) / sems.length) : 0;
  const shortQuery = q.split(/\s+/).length <= 2;
  const strongKeyword = ranked.some((r) => r.keyword >= 0.7);
  // Query brevi con corrispondenze esplicite: la parte semantica tiene solo risultati quasi pari al migliore.
  const semThreshold = shortQuery && strongKeyword ? best - 0.02 : Math.max(best - 0.08, mean + std);
  const out: Ranked<T>[] = [];
  for (const r of ranked) {
    const semOk = r.semantic !== undefined && sems.length > 1 && r.semantic >= semThreshold;
    const keep = r.keyword >= 0.7 || semOk || (r.keyword > 0 && !sems.length);
    if (!keep) continue;
    r.score = (r.keyword >= 0.7 ? 1 : 0) + r.keyword + (r.semantic ?? 0);
    out.push(r);
  }
  return out.sort((a, b) => b.score - a.score);
}

export function sortItems<T extends PromptTemplate>(items: T[], key: SortKey): T[] {
  const arr = [...items];
  switch (key) {
    case 'recent':
      return arr.sort((a, b) => b.updatedAt - a.updatedAt);
    case 'usage':
      return arr.sort((a, b) => b.usageCount - a.usageCount);
    case 'title':
      return arr.sort((a, b) => a.title.localeCompare(b.title, 'it'));
    case 'favorites':
      return arr.sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt);
    default:
      return arr;
  }
}

/** Accetta anche sinonimi e plurali nell'import JSON. */
export function normalizeType(raw: string): PromptType {
  const t = raw.trim().toLowerCase();
  if ((TYPE_VALUES as string[]).includes(t)) return t as PromptType;
  if (/^(system|sistema|prompt di sistema|system prompt)/.test(t)) return 'system';
  if (/^skill/.test(t)) return 'skill';
  if (/^(capabilit|tool)/.test(t)) return 'capability';
  if (/^agent/.test(t)) return 'agent';
  return 'prompt';
}

/** Normalizza un documento grezzo (Firestore o import JSON) nel modello completo. */
export function normalizeTemplate(id: string, d: Record<string, unknown>): PromptTemplate {
  const str = (k: string, def = '') => (typeof d[k] === 'string' ? (d[k] as string) : def);
  const num = (k: string, def = 0) => (typeof d[k] === 'number' ? (d[k] as number) : Number(d[k] ?? def) || def);
  const title = str('title', 'Senza titolo');
  return {
    id,
    slug: str('slug') || slugify(title),
    title,
    description: str('description'),
    body: str('body'),
    type: normalizeType(str('type')),
    framework: str('framework', 'Altro'),
    category: str('category'),
    tags: Array.isArray(d.tags) ? (d.tags as unknown[]).map(String) : [],
    variables: Array.isArray(d.variables)
      ? (d.variables as Record<string, unknown>[]).filter((v) => v && typeof v === 'object').map((v) => ({
          name: String(v.name ?? ''),
          description: String(v.description ?? ''),
          default: String(v.default ?? '')
        }))
      : [],
    attachments: Array.isArray(d.attachments)
      ? (d.attachments as Record<string, unknown>[]).filter((a) => a && typeof a === 'object')
          .map((a) => ({ label: String(a.label ?? a.url ?? ''), url: String(a.url ?? '') }))
          .filter((a) => /^https?:\/\//.test(a.url))
      : [],
    targetModel: str('targetModel'),
    language: str('language', 'it'),
    exampleInput: str('exampleInput'),
    exampleOutput: str('exampleOutput'),
    version: str('version', '1.0'),
    status: str('status') === 'validato' ? 'validato' : 'bozza',
    favorite: d.favorite === true,
    usageCount: num('usageCount'),
    createdAt: num('createdAt', Date.now()),
    updatedAt: num('updatedAt', Date.now()),
    embedding: str('embedding') || undefined,
    embeddingModel: str('embeddingModel') || undefined,
    embeddingKey: str('embeddingKey') || undefined
  };
}

/** Impronta breve (FNV-1a) del testo usato per l'indice semantico. */
export function embeddingKeyOf(p: Pick<PromptTemplate, 'title' | 'description' | 'body' | 'tags' | 'category' | 'type' | 'framework'>): string {
  const t = embeddingText(p as PromptTemplate);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${EMBEDDING_MODEL}:${(h >>> 0).toString(36)}`;
}

/** Vero se l'elemento non ha indice o il testo è cambiato dall'ultima indicizzazione. */
export const needsEmbedding = (p: PromptTemplate) => !p.embedding || p.embeddingModel !== EMBEDDING_MODEL || p.embeddingKey !== embeddingKeyOf(p);

/** Scheda "Traduttore Linguistico", scelta per id: un altro template con un titolo simile non può finire nei prompt del job. */
export const TRANSLATOR_ID = 'wqRZSlk8ccocPCIrgUAW';
/** Prompt che il job delle notizie esegue: li modifica solo l'admin (stessa regola in firestore.rules). */
export const isJobPrompt = (id: string) => id.startsWith('news-') || id === TRANSLATOR_ID;
