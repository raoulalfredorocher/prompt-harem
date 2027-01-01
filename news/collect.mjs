// Raccolta giornaliera di Raoul News AI 24.
// Legge le fonti attive (Firestore, campo collect == true; in mancanza news/selection.json),
// scarica i feed RSS/Atom, filtra, deduplica e aggiorna news.json (ultimi 30 giorni).
// Nessuna dipendenza e nessun segreto: Node >= 20.
import { readFile, writeFile } from 'node:fs/promises';
import { fetchPublic, numericEntity, readLimited } from './net.mjs';

const OUT = process.argv[2] || 'news.json';
const PROJECT = 'prompt-harem';
const API_KEY = 'AIzaSyCM5AV8YP_No7799gFdV1uDxZZNtjbvVR0'; // chiave web pubblica (vedi web/.env.production)
const KEEP_DAYS = 30;
const MAX_ITEMS = 2000;
const PER_FEED = 25;
const UA = 'Mozilla/5.0 (compatible; PromptHaremNews/1.0; +https://prompt-harem.web.app)';
export const AI_RE = /(?<![\p{L}\p{N}])(ai|a\.i\.|ia|intelligenz[ae] artificial[ei]|artificial intelligence|llms?|gpts?|chatgpt|openai|anthropic|claude|gemini|deepmind|copilot|machine learning|deep learning|neural|genai|generative|generativ[aoie]|agents?|agent[ei]|agentic|transformers?|mistral|llama|nvidia|chatbots?|modell[oi] linguistic[oi]|language models?|diffusion|robots?|robotics?|robotica)(?![\p{L}\p{N}])/iu;

// Per i profili X personali (filterAI): anche i nomi di prodotti AI che AI_RE non coglie.
const X_AI_RE = /grok|\bxai\b|\bagi\b|superintelligen|\bgpus?\b|data ?cent|meta ai|llama|neuralink|optimus|prometheus|\bmodel/i;
const xHandle = (c) => (/^X \/ Twitter/.test(c[1] || '') && (c[4] || '').match(/x\.com\/([A-Za-z0-9_]+)/)?.[1]) || '';
const here = (p) => new URL(p, import.meta.url);

/* ---------- fonti ---------- */
async function sourcesFromFirestore() {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents:runQuery?key=${API_KEY}`;
  const body = { structuredQuery: { from: [{ collectionId: 'newsSources' }], where: { fieldFilter: { field: { fieldPath: 'collect' }, op: 'EQUAL', value: { booleanValue: true } } }, limit: 200 } };
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Firestore HTTP ${r.status}`);
  const rows = (await r.json()).filter((x) => x.document);
  const val = (v) => v?.stringValue ?? v?.booleanValue ?? (v?.arrayValue ? (v.arrayValue.values || []).map(val) : v?.integerValue ?? v?.doubleValue);
  return rows.map(({ document: d }) => {
    const f = d.fields || {};
    const cells = val(f.cells) || [];
    return { id: d.name.split('/').pop(), n: Number(cells[0]) || 0, category: cells[1] || '', name: cells[2] || '', market: cells[5] || '', feeds: val(f.feeds) || [], filterAI: Boolean(val(f.filterAI)), x: xHandle(cells) };
  }).filter((s) => s.feeds.length || s.x);
}

async function sourcesFromRepo() {
  const sel = JSON.parse(await readFile(here('./selection.json'), 'utf8'));
  const ts = await readFile(here('../web/src/news-sources.ts'), 'utf8');
  const rows = JSON.parse(ts.slice(ts.indexOf('= [', ts.indexOf('export const SOURCES:')) + 2).replace(/;\s*$/, ''));
  return sel.sources.map((s) => { const c = rows[s.n - 1] || []; return { id: `s${String(s.n).padStart(4, '0')}`, n: s.n, category: c[1] || '', name: c[2] || '', market: c[5] || '', feeds: s.feeds, filterAI: Boolean(s.filterAI), x: xHandle(c) }; });
}

/* ---------- parser RSS/Atom minimale ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', egrave: 'è', eacute: 'é', agrave: 'à', ograve: 'ò', ugrave: 'ù', igrave: 'ì' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? numericEntity(e) : (ENT[e.toLowerCase()] ?? m));
const unCdata = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const text = (s) => decode(unCdata(s || '').replace(/<!\[CDATA\[|\]\]>/g, '')).replace(/<[^>]+>/g, ' ').replace(/[\u2010\u2011\u2012]/g, '-').replace(/\s+/g, ' ').trim();
function tag(xml, names) {
  for (const n of names) {
    const m = xml.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i'));
    if (m) return m[1];
  }
  return '';
}
function attr(xml, el, a, filter) {
  const re = new RegExp(`<${el}\\b([^>]*)/?>`, 'gi');
  for (const m of xml.matchAll(re)) {
    if (filter && !filter(m[1])) continue;
    const v = m[1].match(new RegExp(`\\b${a}\\s*=\\s*["']([^"']+)["']`, 'i'));
    if (v) return decode(v[1]);
  }
  return '';
}
function image(x, html) {
  return attr(x, 'media:thumbnail', 'url') || attr(x, 'media:content', 'url', (a) => !/medium=["'](video|audio)/i.test(a))
    || attr(x, 'enclosure', 'url', (a) => /type=["']image/i.test(a)) || (decode(unCdata(html)).match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? '');
}
/** Blocchi <nome ...>...</nome> a costo lineare: la regex equivalente diventa quadratica se i tag non sono chiusi. */
export function blocksOf(xml, name) {
  const low = xml.toLowerCase(), open = `<${name}`, close = `</${name}>`, out = [];
  for (let i = low.indexOf(open); i !== -1; i = low.indexOf(open, i)) {
    if (!/[\s>]/.test(low[i + open.length] ?? '')) { i += open.length; continue; }
    const e = low.indexOf(close, i + open.length + 1);
    if (e === -1) break;
    out.push(xml.slice(i, e + close.length)); i = e + close.length;
  }
  return out;
}
/** base = indirizzo del feed: alcuni siti (Stanford AI Lab) usano link relativi. */
export function parseFeed(xml, base) {
  const atom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = blocksOf(xml, atom ? 'entry' : 'item');
  return blocks.map((x) => {
    const title = text(tag(x, ['title']));
    let link = atom ? (attr(x, 'link', 'href', (a) => !/rel=["'](?!alternate)/i.test(a)) || attr(x, 'link', 'href')) : text(tag(x, ['link'])) || attr(x, 'link', 'href');
    if (!link) { const g = text(tag(x, ['guid'])); if (/^https?:/.test(g)) link = g; }
    if (base && link && !/^https?:/i.test(link.trim())) try { link = new URL(link.trim(), base).href; } catch { /* link non valido: la voce si scarta */ }
    const raw = tag(x, ['description', 'summary', 'content:encoded', 'content']);
    const full = text(tag(x, ['content:encoded', 'content'])) || text(raw);
    const date = text(tag(x, ['pubDate', 'published', 'updated', 'dc:date']));
    return { title, link: link.trim(), excerpt: text(raw), image: image(x, raw), date, words: full.split(' ').length };
  }).filter((i) => i.title && /^https?:\/\//.test(i.link));
}

/* ---------- X via Apify (a pagamento: tetto mensile e per giro) ---------- */
async function collectApify(now, xs) {
  const token = process.env.APIFY_TOKEN;
  if (!token || process.env.APIFY !== 'on') { console.log('Apify: non attivo in questo giro.'); return null; }
  const sel = JSON.parse(await readFile(here('./selection.json'), 'utf8')).apify;
  const api = 'https://api.apify.com/v2';
  const spending = async () => (await fetch(`${api}/users/me/limits`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }).then((r) => r.json()))?.data?.current?.monthlyUsageUsd;
  const spent = await spending();
  const valid = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  // Spesa ignota: meglio un giro senza X che superare il tetto.
  if (!valid(spent)) throw new Error('spesa del mese non leggibile, giro saltato');
  if (spent >= sel.monthlyCapUsd) { console.log(`Apify: spesa del mese ${spent.toFixed(2)} $ ≥ tetto ${sel.monthlyCapUsd} $, giro saltato.`); return { spent, skipped: true, items: [] }; }
  const accounts = xs.map((s) => ({ h: s.x.toLowerCase(), id: s.id, name: s.name, category: s.category, market: s.market, filterAI: s.filterAI }));
  if (!accounts.length) { console.log('Apify: nessun account X con Raccolta attiva.'); return { spent, items: [] }; }
  const day = new Date(now - 2 * 864e5).toISOString().slice(0, 10);
  const input = { searchTerms: accounts.map((a) => `from:${a.h} since:${day} -filter:replies -filter:retweets`), queryType: 'Latest', maxItems: sel.maxItemsPerHandle };
  // Catena di attori: se uno fallisce o viene dismesso si passa al successivo (stesso tetto di spesa per giro).
  const actors = [sel.actor, ...(sel.fallbackActors ?? [])];
  const handles = accounts.map((a) => a.h);
  const generic = { ...input, twitterHandles: handles, handles, usernames: handles, startUrls: handles.map((h) => ({ url: `https://x.com/${h}` })), sort: 'Latest', maxTweetsPerUser: sel.maxItemsPerHandle, maxItems: sel.maxItemsPerHandle * handles.length };
  let data = null, used = '';
  const stop = Date.now() + 6 * 60e3; // tempo totale per la catena di attori: il resto del job serve ad arricchire e pubblicare
  for (const [k, actor] of actors.entries()) {
    // Il tetto per giro vale per tutta la catena: dopo un tentativo si rilegge la spesa e al successivo resta solo la differenza.
    let budget = sel.maxRunUsd;
    if (k) {
      const now = await spending().catch(() => undefined);
      if (!valid(now)) { console.log('Apify: spesa non leggibile tra un attore e l\'altro, mi fermo'); break; }
      budget = Math.min(sel.maxRunUsd - (now - spent), sel.monthlyCapUsd - now);
      if (budget < 0.01) { console.log('Apify: tetto di spesa del giro raggiunto'); break; }
    }
    if (stop - Date.now() < 30e3) { console.log('Apify: tempo massimo raggiunto'); break; }
    try {
      const r = await fetch(`${api}/acts/${actor}/run-sync-get-dataset-items?timeout=280&maxTotalChargeUsd=${budget.toFixed(3)}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(actor === sel.actor ? input : generic), signal: AbortSignal.timeout(Math.min(300000, stop - Date.now())) });
      const body = await r.text();
      if (!r.ok) { console.log(`Apify ${actor}: HTTP ${r.status} ${body.slice(0, 160).replace(/\s+/g, ' ')}`); continue; }
      const arr = JSON.parse(body);
      if (Array.isArray(arr) && arr.some((t) => (t.url || t.twitterUrl) && (t.text || t.full_text))) { data = arr; used = actor; break; }
      console.log(`Apify ${actor}: nessun tweet utilizzabile`);
    } catch (e) { console.log(`Apify ${actor}: ${e.message}`); }
  }
  if (!data) throw new Error(`nessun attore Apify ha risposto (${actors.join(', ')})`);
  console.log(`Apify: attore usato ${used}`);
  const by = new Map(accounts.map((a) => [a.h, a]));
  const items = data.map((t) => ({ ...t, url: t.url || t.twitterUrl, text: t.text || t.full_text, createdAt: t.createdAt || t.created_at, author: t.author || { userName: t.user?.screen_name || t.username || t.userName, name: t.user?.name } }))
    .filter((t) => /^https:\/\/(x|twitter)\.com\//.test(t.url ?? '') && t.text && !t.isRetweet && !t.isReply && !t.retweeted_status).map((t) => {
    const a = by.get(String(t.author?.userName || t.author?.username || t.author?.screen_name || '').toLowerCase());
    if (!a) return null; // autore fuori dalle fonti attive: uscirebbe comunque dall'archivio al giro dopo
    const text = t.text.replace(/https:\/\/t\.co\/\S+/g, '').replace(/\s+/g, ' ').trim();
    const media = (t.extendedEntities?.media || t.entities?.media || t.media || [])[0];
    if (a.filterAI && !AI_RE.test(text) && !X_AI_RE.test(text)) return null;
    return { s: { id: a.id, name: a.name, category: a.category, market: a.market }, it: { title: text, link: t.url, excerpt: '', image: media?.media_url_https || '', date: t.createdAt || '' } };
  }).filter(Boolean);
  console.log(`Apify: ${data.length ?? 0} tweet ricevuti, ${items.length} utili. Spesa del mese prima del giro: ${spent.toFixed(2)} $.`);
  return { spent, items };
}

/* ---------- canali Telegram pubblici (t.me/s/<canale>): HTML gratuito, senza login ---------- */
export function parseTelegram(html) {
  const out = [];
  for (const m of html.matchAll(/<div class="tgme_widget_message_wrap[\s\S]*?(?=<div class="tgme_widget_message_wrap|<\/section>|$)/g)) {
    const b = m[0];
    const post = b.match(/data-post="([^"]+)"/)?.[1];
    if (!post) continue;
    const raw = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    const lines = decode(raw.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    out.push({ title: lines[0], link: `https://t.me/${post}`, excerpt: lines.slice(1).join(' '), image: b.match(/background-image:url\('([^']+)'\)/)?.[1] ?? '', date: b.match(/<time[^>]*datetime="([^"]+)"/)?.[1] ?? '' });
  }
  return out;
}

/* ---------- lingua, tempo di lettura, copertura (deterministici, senza LLM) ---------- */
const STOP = new Set('the a an and or of to in on for with by from at as is are was were be been it its this that these those how why what who new into over after about your our you we they their his her not but can will just than more most il lo la i gli le un una uno di da del della dei degli delle al alla ai agli alle nel nella nei negli nelle con per tra fra su sul sulla che e ed o non come perché più anche sono è sta era ha hanno'.split(' '));
export function detectLang(t) {
  if (/[\u4e00-\u9fff]/.test(t)) return 'zh';
  const w = ` ${t.toLowerCase()} `;
  const it = (w.match(/ (il|della|delle|che|per|una|degli|sono|nella|anche|questo) /g) || []).length;
  const en = (w.match(/ (the|and|of|with|that|this|for|from|are|is) /g) || []).length;
  return it > en ? 'it' : 'en';
}
const tokens = (t) => new Set(normTitle(t).split(' ').filter((w) => w.length > 2 && !STOP.has(w)));
/** Raggruppa gli articoli sullo stesso evento (titoli simili entro 72 ore) e conta le fonti diverse entro 24 ore. */
export function cluster(items) {
  const tk = items.map((i) => tokens(i.title));
  const ts = items.map((i) => Date.parse(i.date));
  const parent = items.map((_, k) => k);
  const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
    if (Math.abs(ts[a] - ts[b]) > 72 * 3600e3 || items[a].source === items[b].source) continue;
    let inter = 0; for (const w of tk[a]) if (tk[b].has(w)) inter++;
    const jac = inter / (tk[a].size + tk[b].size - inter || 1);
    if (jac >= 0.5 || (inter >= 3 && jac >= 0.3)) parent[find(a)] = find(b);
  }
  const groups = new Map();
  items.forEach((_, k) => { const r = find(k); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(k); });
  for (const g of groups.values()) {
    const cid = g.length > 1 ? items[g[0]].id : '';
    for (const k of g) {
      items[k].cluster = cid;
      items[k].coverage = new Set(g.filter((j) => Math.abs(ts[j] - ts[k]) <= 24 * 3600e3).map((j) => items[j].source)).size;
    }
  }
  return items;
}

/* ---------- categorie per parole chiave: ogni notizia ne ha almeno una anche prima della classificazione AI ---------- */
const KW = [
  ['Claude', /\bclaude\b|anthropic/i],
  ['GPT', /\bgpt|chatgpt|openai|\bcodex\b|\bsora\b/i],
  ['Cina', /deepseek|qwen|alibaba|baidu|\bernie\b|moonshot|\bkimi\b|minimax|zhipu|\bglm\b|bytedance|tencent|hunyuan|huawei|\bchin(a|ese)\b|\bcin(a|ese)\b/i],
  // Modelli solo con un nome di modello esplicito e una versione (LLM, audio, immagini, video).
  ['Modelli', /\b(gpt-?\d|o\d(-mini)?\b|claude (opus|sonnet|haiku|fable) ?\d|gemini[- ]\d|gemma ?\d|llama[- ]?\d|mistral (large|medium|small) ?\d|mixtral|codestral|devstral|magistral|qwen ?\d|deepseek[- ](v|r)\d|kimi[- ]k\d|glm-?\d|minimax[- ]m\d|grok[- ]?\d|phi-?\d|nemotron|whisper|veo ?\d|imagen ?\d|sora ?\d|dall-e ?\d|midjourney v\d|flux[ .]\d|stable diffusion ?\d|seedance|kling ?\d|runway gen-?\d|eleven ?v\d)/i],
  ['Governo e Sicurezza', /secur|sicurezza|ai act|regulat|normativ|\blaw|lawsuit|\bftc\b|attack|attacc|jailbreak|prompt injection|safety|ethic|etica|policy|governance|privacy|vulnerab|cyber|monitor/i],
  ['Business', /funding|raises|\$\d|billion|miliard|acqui|revenue|ricavi|\bipo\b|valuation|partnership|accordo|investor|investiment|startup|earnings|pricing|prezz/i],
  ['Nuove capabilities', /\bagent|agenti|can now|now (lets|can)|feature|funzionalit|\btool|\bapi\b|capabilit|launch|lancia|rilascia/i]
];
export function keywordCategories(t) {
  const out = KW.filter(([, re]) => re.test(t)).map(([c]) => c).slice(0, 2);
  return out.length ? out : ['Nuove capabilities'];
}

/* ---------- utilità ---------- */
function normUrl(u) {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|source$|mc_)/i.test(k)) x.searchParams.delete(k);
    x.hash = '';
    return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + (x.search || '')).toLowerCase();
  } catch { return u; }
}
const normTitle = (t) => t.toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const TITLE_DUP_MS = 72 * 3600e3; // oltre le 72 ore lo stesso titolo è una rubrica ricorrente, non un duplicato
const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const cut = (s, n) => (s.length > n ? s.slice(0, s.lastIndexOf(' ', n) > n * 0.6 ? s.lastIndexOf(' ', n) : n) + '…' : s);

/** Un secondo tentativo per gli errori passeggeri (rete o server). */
async function get(url) {
  try { return await getOnce(url); } catch (e) {
    if (!/fetch failed|HTTP 5|timeout|aborted/i.test(e.message)) throw e;
    await new Promise((r) => setTimeout(r, 3000));
    return getOnce(url);
  }
}
async function getOnce(url) {
  const ctl = AbortSignal.timeout(20000);
  const r = await fetchPublic(url, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8' }, signal: ctl });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return readLimited(r);
}

/** Feed da una pagina HTML (blog, canale YouTube): segue il <link rel="alternate"> RSS/Atom dichiarato dalla pagina. */
async function getFeed(url) {
  const t = await get(url);
  if (/<(rss|feed|rdf:RDF)[\s>]/i.test(t.slice(0, 2000))) return t;
  const m = [...t.matchAll(/<link\b[^>]*>/gi)].map((x) => x[0]).find((l) => /rel=["']?alternate/i.test(l) && /application\/(rss|atom)\+xml/i.test(l));
  const href = m?.match(/href=["']([^"']+)/i)?.[1]?.replace(/&amp;/g, '&');
  if (!href) throw new Error('nessun feed RSS nella pagina');
  return get(new URL(href, url).href);
}

/* ---------- main ---------- */
async function main() {
  let sources, origin = 'firestore';
  try { sources = await sourcesFromFirestore(); } catch (e) { console.log(`Fonti da Firestore non leggibili (${e.message}).`); }
  if (!sources?.length) { sources = await sourcesFromRepo(); origin = 'selection.json'; }
  // Gli account X (a pagamento) solo dall'elenco di Firestore: quello di riserva non sa quali Raoul ha spento.
  const xs = origin === 'firestore' ? sources.filter((s) => s.x) : [];
  console.log(`Fonti attive: ${sources.length} (da ${origin}), di cui ${xs.length} account X`);

  let prev = { items: [] };
  try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* primo giro */ }
  // Le notizie delle fonti spente escono dall'archivio.
  const active = new Set([...sources, ...xs].map((s) => s.id));
  // Solo se l'elenco viene da Firestore: la riserva nel repo non conosce le fonti aggiunte da Raoul.
  if (origin === 'firestore') prev.items = prev.items.filter((i) => active.has(i.sourceId));
  const now = Date.now();
  const since = now - KEEP_DAYS * 864e5;
  const seen = new Map(prev.items.map((i) => [normUrl(i.url), i]));
  const titles = new Map(prev.items.map((i) => [normTitle(i.title), Date.parse(i.date)]));
  const undated = prev.undated ?? {}; // prima volta in cui si è vista una notizia senza data
  const report = [];
  let added = 0;

  const jobs = sources.flatMap((s) => s.feeds.map((f) => ({ s, f })));
  const results = await Promise.allSettled(jobs.map(async ({ s, f }) => ({ s, f, items: /^https:\/\/t\.me\/s\//.test(f) ? parseTelegram(await get(f)) : parseFeed(await getFeed(f), f) })));
  results.forEach((r, k) => {
    const { s, f } = jobs[k];
    if (r.status === 'rejected') { report.push({ source: s.name, feed: f, ok: false, error: String(r.reason?.message || r.reason) }); return; }
    let n = 0;
    const sorted = r.value.items.map((it) => ({ it, t: Date.parse(it.date) || 0 })).sort((a, b) => b.t - a.t).map((x) => x.it);
    for (const it of sorted.slice(0, PER_FEED)) {
      const t = Date.parse(it.date);
      const first = hash(normUrl(it.link));
      if (!Number.isFinite(t)) undated[first] ??= seen.has(normUrl(it.link)) ? Date.parse(seen.get(normUrl(it.link)).date) : now;
      const ts = Number.isFinite(t) ? Math.min(t, now) : undated[first];
      if (ts < since) continue;
      if (s.filterAI && !AI_RE.test(`${it.title} ${it.excerpt.slice(0, 400)}`)) continue;
      const key = normUrl(it.link);
      const nt = normTitle(it.title);
      if (seen.has(key) || (nt && titles.has(nt) && Math.abs(titles.get(nt) - ts) <= TITLE_DUP_MS)) continue;
      const item = { id: hash(key), title: cut(it.title, 220), url: it.link, source: s.name, sourceId: s.id, category: s.category, market: s.market, date: new Date(ts).toISOString(), excerpt: cut(it.excerpt, 320), image: /^https:\/\//.test(it.image) ? it.image : '', lang: detectLang(`${it.title} ${it.excerpt}`), readMin: it.words >= 150 ? Math.max(1, Math.round(it.words / 220)) : null, collectedAt: new Date(now).toISOString() };
      seen.set(key, item); titles.set(nt, ts); n++; added++;
    }
    report.push({ source: s.name, feed: f, ok: true, found: r.value.items.length, added: n });
  });

  let apify = null;
  try { apify = await collectApify(now, xs); } catch (e) { console.log(`Apify: errore (${e.message})`); report.push({ source: 'X via Apify', feed: 'apify', ok: false, error: e.message }); }
  if (apify?.items.length) {
    let n = 0;
    for (const { s, it } of apify.items) {
      const t = Date.parse(it.date); const ts = Number.isFinite(t) ? Math.min(t, now) : now;
      const key = normUrl(it.link);
      if (ts < since || seen.has(key)) continue;
      seen.set(key, { id: hash(key), title: cut(it.title, 220), url: it.link, source: s.name, sourceId: s.id, category: s.category, market: s.market, date: new Date(ts).toISOString(), excerpt: it.title.length > 220 ? cut(it.title, 320) : '', lang: detectLang(it.title), readMin: 1, image: /^https:\/\//.test(it.image) ? it.image : '', collectedAt: new Date(now).toISOString() });
      n++; added++;
    }
    report.push({ source: 'X via Apify', feed: 'apify', ok: true, found: apify.items.length, added: n });
  }

  const items = cluster([...seen.values()].map((i) => ({ ...i, title: i.title.replace(/[\u2010\u2011\u2012]/g, '-') })).filter((i) => Date.parse(i.date) >= since).sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_ITEMS))
    .map((i) => ({ ...i, lang: i.lang || detectLang(`${i.title} ${i.excerpt}`), kwCategories: keywordCategories(`${i.title} ${i.excerpt}`) }));
  const out = { updatedAt: new Date(now).toISOString(), origin, sources: sources.length, added, apifySpentUsd: apify?.spent ?? null, picks: prev.picks ?? {}, picksV: prev.picksV, digest: prev.digest, enrichment: prev.enrichment, undated, items, report };
  await writeFile(OUT, JSON.stringify(out, null, 1));
  for (const r of report) console.log(`${r.ok ? '✓' : '✗'} ${r.source} — ${r.feed} ${r.ok ? `(${r.found} letti, ${r.added} nuovi)` : r.error}`);
  console.log(`Nuove notizie: ${added}. Totale in archivio: ${items.length}.`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) main().catch((e) => { console.error(e); process.exit(1); });
