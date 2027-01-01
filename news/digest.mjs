// Resoconto: le notizie principali degli ultimi 7 giorni, una per evento. Solo logica pura (provata in shared/digest.test.ts):
// la chiamata al modello per il sunto sta in news/enrich.mjs.
const COMPANIES = [
  ['OpenAI', /openai|chatgpt|\bgpt\b/i], ['Anthropic', /anthropic|claude/i], ['Google', /google|deepmind|gemini/i], ['xAI', /\bxai\b|grok|spacex/i],
  ['Meta', /\bmeta\b|llama/i], ['Alibaba', /alibaba|qwen/i], ['Moonshot', /moonshot|kimi/i], ['Mistral', /mistral/i], ['DeepSeek', /deepseek/i],
  ['Microsoft', /microsoft|copilot/i], ['NVIDIA', /nvidia/i], ['Apple', /\bapple\b/i], ['Amazon', /amazon|\baws\b/i]
];
/** Azienda protagonista: la prima citata nel titolo, poi la fonte, poi le entità. Stringa vuota se non c'è. */
export function companyOf(n) {
  for (const text of [n.ai?.titleIt ?? '', n.title ?? '', n.source ?? '']) {
    const hit = COMPANIES.map(([c, re]) => [c, text.search(re)]).filter(([, p]) => p >= 0).sort((a, b) => a[1] - b[1])[0];
    if (hit) return hit[0];
  }
  const e = (n.ai?.entities ?? []).find((x) => /azienda/i.test(x.type))?.name ?? '';
  return COMPANIES.find(([, re]) => re.test(e))?.[0] ?? e;
}

/** Tutte le aziende citate da titolo, fonte ed entità. */
export function companiesOf(n) {
  const names = (n.ai?.entities ?? []).filter((x) => /azienda/i.test(x.type)).map((x) => x.name);
  const text = [n.ai?.titleIt, n.title, n.source, ...names].filter(Boolean).join(' | ');
  const known = COMPANIES.filter(([, re]) => re.test(text)).map(([c]) => c);
  return new Set([...known, ...names.filter((x) => !COMPANIES.some(([, re]) => re.test(x))).map((x) => x.toLowerCase().trim())]);
}

const GENERIC = new Set(['ai', 'n', 'a', 'the', 'of', 'and', 'for', 'model', 'models', 'new']);
const tokens = (n) => new Set(String(n.event ?? '').toLowerCase().split(/[^a-z0-9.]+/).filter((t) => t && !GENERIC.has(t)));
/** Stesso evento: stesso nome o stesso gruppo di titoli; per la stessa azienda basta un nome contenuto nell'altro ("audio 4" e "audio 4 live"). */
function sameEvent(a, b) {
  if ((a.cluster && a.cluster === b.cluster)) return true;
  const x = tokens(a), y = tokens(b);
  if (!x.size || !y.size) return false;
  const co = companyOf(a), same = co === companyOf(b);
  const inter = [...x].filter((t) => y.has(t)).length;
  if (inter === x.size && inter === y.size) return same || x.size > 1;
  return Boolean(same && co) && (inter === Math.min(x.size, y.size) || inter / (x.size + y.size - inter) >= 0.5);
}

/**
 * Ordine: Raoul Index, poi a parità numero di fonti, impatto, rilevanza, novità, data più recente.
 * Una notizia per evento, al massimo rules.maxPerCompany per azienda. Le riserve in coda coprono le notizie che Raoul elimina tra un giro e l'altro.
 */
export function pickDigest(items, rules = {}, now = Date.now()) {
  const { days = 7, size = 10, spare = 5, maxPerCompany = 3 } = rules;
  const since = now - days * 864e5;
  const list = items.filter((n) => n.inDash && (n.ai?.v ?? 0) >= 2 && n.ai.titleIt && typeof n.index === 'number' && Date.parse(n.date) >= since && Date.parse(n.date) <= now + 36e5);
  const parent = list.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (find(i) !== find(j) && sameEvent(list[i], list[j])) parent[find(j)] = find(i);
  const groups = new Map();
  list.forEach((n, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), n]); });
  const prim = (n) => (/Lab Primari/i.test(n.category ?? '') ? 1 : 0);
  const ranked = [...groups.values()].map((g) => {
    const rep = [...g].sort((a, b) => b.index - a.index || prim(b) - prim(a) || a.date.localeCompare(b.date))[0];
    return { rep, sources: Math.max(new Set(g.map((x) => x.source)).size, ...g.map((x) => x.evCoverage ?? x.coverage ?? 1)) };
  }).sort((a, b) => b.rep.index - a.rep.index || b.sources - a.sources || (b.rep.ix?.impact ?? 0) - (a.rep.ix?.impact ?? 0)
    || (b.rep.ix?.relevance ?? 0) - (a.rep.ix?.relevance ?? 0) || (b.rep.ix?.novelty ?? 0) - (a.rep.ix?.novelty ?? 0) || b.rep.date.localeCompare(a.rep.date));
  const count = new Map(), out = [], over = [];
  for (const { rep } of ranked) {
    const c = companyOf(rep), k = count.get(c) ?? 0;
    if (c && k >= maxPerCompany) { over.push(rep); continue; }
    count.set(c, k + 1); out.push(rep);
  }
  // Settimana povera: il limite per azienda cede prima di lasciare il resoconto sotto le 10 notizie.
  return (out.length < size ? [...out, ...over] : out).slice(0, size + spare);
}

/** Righe del sunto dalla risposta del modello; null se la risposta non è utilizzabile. */
export function parseBrief(raw, lines = 5) {
  try {
    let arr = JSON.parse(String(raw).trim().replace(/^```(?:json)?|```$/g, ''));
    if (!Array.isArray(arr)) arr = Object.values(arr).find(Array.isArray) ?? [];
    const out = arr.filter((x) => typeof x === 'string').map((x) => x.trim().replace(/\s*[\u2013\u2014]\s*/g, ', ')).filter((x) => x.length >= 20 && x.length <= 400).slice(0, lines);
    return out.length >= 3 ? out : null;
  } catch { return null; }
}
/** Il sunto precedente resta valido se parla ancora di quasi tutte le notizie mostrate. */
export const briefStillFits = (prev, ids) => Boolean(prev?.brief?.length && prev.briefIds?.length) && prev.briefIds.filter((id) => ids.includes(id)).length >= Math.ceil(ids.length * 0.8);
/** Riserva senza modello: i titoli delle prime notizie (i punti chiave da soli non dicono di chi si parla). */
export const plainBrief = (news, lines = 5) => news.slice(0, lines).map((n) => { const t = n.ai.titleIt.replace(/^\[AINews\]\s*/, ''); return t.length > 200 ? `${t.slice(0, 197).trimEnd()}…` : t; });
