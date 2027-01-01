// Arricchimento in italiano delle notizie (traduzione, riassunto, categorie, tono, punti chiave, entità) nel job di GitHub Actions.
// Usa la capability "Arricchimento notizia AI" (seed/news-catalog.json) con Gemini Flash-Lite, piano gratuito.
// Lotti da 20, backoff sui 429, stop pulito a quota esaurita: le notizie rimaste si riprendono al giro successivo.
import { readFile, writeFile } from 'node:fs/promises';
import { briefStillFits, parseBrief, pickDigest, plainBrief } from './digest.mjs';

const FILE = process.argv[2] || 'news.json';
const KEY = process.env.GEMINI_API_KEY;
const PROJECT = 'prompt-harem';
const WEB_KEY = 'AIzaSyCM5AV8YP_No7799gFdV1uDxZZNtjbvVR0'; // chiave web pubblica, solo per leggere public/newsPrompts
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const BATCH = 10;
const GAP_MS = 6500;
const BUDGET_MS = 25 * 60e3;
const CLASS_MS = 14 * 60e3; // la classificazione si ferma qui: il resto del tempo va al Raoul Index
// Versione della classificazione: le notizie elaborate con una versione precedente vengono rielaborate.
const AI_V = 3; // 3: riassunto dal testo completo dell'articolo
const RECENT_DAYS = 0; // nessuna rielaborazione delle notizie passate (costo in token)
const FULL_TEXT = false; // in classificazione si usa solo l'estratto del feed
const FULL_MIN_INDEX = 60; // scelta di Raoul: articolo letto per intero solo con Raoul Index >= 60
export const CATEGORIES = ['Modelli', 'Governo e Sicurezza', 'Business', 'Nuove capabilities', 'Claude', 'GPT', 'Cina'];
const SENTIMENTS = ['Fattuale', 'Hype', 'Critico', 'Allarmistico'];
const here = (p) => new URL(p, import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Regole di traduzione del template "Traduttore Linguistico" (copiate dal catalogo di Raoul). */
const TRANSLATION_RULES = `<rules>
- Traduci il significato e l'intento, non le singole parole: il risultato deve sembrare scritto in origine da un madrelingua.
- Mantieni intatti markdown, HTML, segnaposto ({x}, %s), URL, codice, numeri e nomi propri.
- Adatta modi di dire, unità di misura, date e valute alle convenzioni della lingua di destinazione, senza alterarne i valori.
- Lascia invariati i termini tecnici che nel settore non si traducono.
- Non aggiungere, omettere o spiegare contenuti.
</rules>

<style_constraints>
Il testo deve sembrare scritto da una persona, non da un'AI:
- Non usare trattini lunghi né medi. Al loro posto usa virgole, punti, due punti o parentesi.
- Evita le formule tipiche dei testi generati: "non solo… ma anche", le triadi di aggettivi, le domande retoriche aggiunte, i connettivi enfatici ("inoltre", "in definitiva", "è importante notare che").
- Usa virgolette e punteggiatura secondo le convenzioni tipografiche italiane.
- Varia la lunghezza delle frasi in modo naturale e preferisci parole semplici a sinonimi ricercati.
</style_constraints>`;

async function pickModel() {
  const r = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': KEY } });
  if (!r.ok) throw new Error(`elenco modelli HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const all = (await r.json()).models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && !/preview|exp|tts|image|audio|live|thinking|robotics|computer|native/i.test(m.name))
    .map((m) => m.name.replace(/^models\//, ''));
  const ver = (n) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const best = (re) => all.filter((n) => re.test(n) && !/latest/.test(n)).sort((a, b) => ver(b) - ver(a) || a.length - b.length)[0];
  // Modello principale + riserve gratuite (versioni diverse = code e quote diverse), usate a turno sui 503 e a quota giornaliera esaurita.
  const vers = (re) => all.filter((n) => re.test(n) && !/latest/.test(n)).sort((a, b) => ver(b) - ver(a) || a.length - b.length);
  const uniq = (l) => [...new Set(l.filter(Boolean))];
  const lite = vers(/^gemini-[\d.]+-flash-lite$/), flash = vers(/^gemini-[\d.]+-flash$/);
  MODELS = uniq([best(/^gemini-[\d.]+-flash-lite/), ...flash.slice(0, 2), ...lite.slice(1, 3)]);
  if (!MODELS.length) MODELS = ['gemini-flash-lite-latest'];
  console.log(`Modelli: ${MODELS.join(', ')}`);
  return MODELS[0];
}
let MODELS = [];
let mi = 0;

class Quota extends Error {}
/** Testo dell'articolo (paragrafi della pagina, max 4.000 caratteri); stringa vuota se non accessibile (paywall, blocchi, timeout). */
async function articleText(url) {
  try {
    if (/news\.ycombinator\.com|x\.com\/|twitter\.com|t\.me\//.test(url)) return '';
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PromptHaremNews/1.0)', Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (!r.ok || !/html/i.test(r.headers.get('content-type') ?? '')) return '';
    let h = (await r.text()).replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');
    const art = h.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? h.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? h;
    const ent = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', mdash: '-', ndash: '-', hellip: '...' };
    const ps = [...art.matchAll(/<(p|li|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2].replace(/<[^>]+>/g, ' ').replace(/&(#?\w+);/g, (x, e) => ent[e] ?? (e.startsWith('#') ? String.fromCharCode(Number(e.slice(1)) || 32) : x)).replace(/\s+/g, ' ').trim()).filter((t) => t.length > 40);
    const text = ps.join('\n').slice(0, 4000);
    return text.length >= 300 ? text : '';
  } catch { return ''; }
}
/* Riserva finale: Workers AI di Cloudflare (piano gratuito, 10.000 neuroni al giorno), solo se tutti i modelli Gemini falliscono. */
const CF = process.env.CLOUDFLARE_API_TOKEN;
const CF_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
let cfAccount, cfOff = false;
async function cfGenerate(prompt) {
  const h = { Authorization: `Bearer ${CF}`, 'Content-Type': 'application/json' };
  cfAccount ??= (await (await fetch('https://api.cloudflare.com/client/v4/accounts', { headers: h })).json()).result?.[0]?.id;
  if (!cfAccount) throw new Error('Workers AI: account Cloudflare non leggibile');
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/${CF_MODEL}`, { method: 'POST', headers: h, body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], max_tokens: 8000, temperature: 0.2 }), signal: AbortSignal.timeout(120000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.success) throw new Error(`Workers AI HTTP ${r.status}: ${d.errors?.[0]?.message ?? ''}`.slice(0, 160));
  const out = d.result?.response;
  return typeof out === 'string' ? out.replace(/^[\s\S]*?(\[[\s\S]*\])[\s\S]*$/, '$1') : JSON.stringify(out);
}
async function generate(model, prompt) {
  try { return await geminiGenerate(model, prompt); } catch (e) {
    if (!CF || cfOff) throw e;
    console.log(`Gemini non disponibile (${e.message.slice(0, 80)}): uso Workers AI`);
    try { return await cfGenerate(prompt); } catch (e2) { if (/neuron|quota|limit|429|401|403|auth/i.test(e2.message)) cfOff = true; throw e2; }
  }
}
async function geminiGenerate(_model, prompt) {
  const dead = new Set();
  for (let attempt = 0; ; attempt++) {
    const model = MODELS[mi % MODELS.length] ?? _model;
    let r;
    try {
      r = await fetch(`${BASE}/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json', maxOutputTokens: 16384 } }),
        signal: AbortSignal.timeout(90000)
      });
    } catch (e) {
      // Timeout o rete: come un 503, si passa al modello successivo.
      if (attempt < MODELS.length * 2) { mi++; console.log(`${model}: ${e.name === 'TimeoutError' ? 'timeout' : e.message}, passo a ${MODELS[mi % MODELS.length]}`); continue; }
      throw e;
    }
    if (r.ok) { const d = await r.json(); return (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(''); }
    const body = await r.text();
    if (r.status === 429) {
      if (/per ?day|PerDay|daily/i.test(body)) { dead.add(model); mi++; if (dead.size < MODELS.length) { console.log(`${model}: quota giornaliera esaurita, passo a ${MODELS[mi % MODELS.length]}`); continue; } }
      if (/per ?day|PerDay|daily/i.test(body) || attempt >= 6) throw new Quota(`quota Gemini esaurita (${body.match(/"message":\s*"([^"]{0,160})/)?.[1] ?? '429'})`);
      const wait = Number(body.match(/"retryDelay":\s*"(\d+)s"/)?.[1] ?? 30) * 1000 + 1000;
      console.log(`429, attendo ${Math.round(wait / 1000)} s`);
      await sleep(wait); continue;
    }
    if (r.status >= 500 && attempt < MODELS.length * 2) { mi++; console.log(`${model}: ${r.status}, passo a ${MODELS[mi % MODELS.length]}`); await sleep(2000); continue; }
    throw new Error(`Gemini HTTP ${r.status}: ${body.match(/"message":\s*"([^"]{0,120})/)?.[1] ?? 'errore'}`);
  }
}

function clean(x, model) {
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  return {
    titleIt: str(x.titleIt).slice(0, 300), summary: str(x.summary).slice(0, 1800),
    categories: (Array.isArray(x.categories) ? x.categories : []).map(str).filter((c) => CATEGORIES.includes(c)).slice(0, 2),
    sentiment: SENTIMENTS.includes(str(x.sentiment)) ? str(x.sentiment) : 'Fattuale',
    tldr: (Array.isArray(x.tldr) ? x.tldr : []).map(str).filter(Boolean).slice(0, 3),
    entities: (Array.isArray(x.entities) ? x.entities : []).map((e) => ({ name: str(e?.name).slice(0, 60), type: str(e?.type) || 'Topic' })).filter((e) => e.name).slice(0, 6),
    model, v: AI_V
  };
}

let pubCache;
/** Copia pubblica dei prompt del catalogo (public/newsPrompts), scritta dall'app all'apertura. */
async function pub() {
  if (pubCache) return pubCache;
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/public/newsPrompts?key=${WEB_KEY}`);
    pubCache = r.ok ? (await r.json()).fields ?? {} : {};
  } catch { pubCache = {}; }
  return pubCache;
}
/** Testo di un elemento del catalogo: copia pubblica se presente, altrimenti la copia nel repo. */
async function catalogBody(field, id) {
  const f = await pub();
  // Copie del catalogo superate da una versione approvata più recente nel repo: vale il repo finché l'app non ripubblica.
  const stale = field === 'index' && !/<taste>/.test(f[field]?.stringValue ?? '');
  if (f[field]?.stringValue && !stale) return { body: f[field].stringValue, from: 'catalogo' };
  const cat = JSON.parse(await readFile(here('../seed/news-catalog.json'), 'utf8'));
  return { body: cat.items.find((t) => t.id === id).body, from: 'copia nel repo' };
}
const block = (body, tag) => JSON.parse(body.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))[1]);

/* ---------- agente Raoul Index ---------- */
const AUTH = (cat) => (/Lab Primari|Istituti/i.test(cat) ? 1 : /Blog|Paper/i.test(cat) ? 0.7 : /Testate/i.test(cat) ? 0.6 : 0.5);
/* Peso della fonte imparato dai feedback di Raoul (public/newsFeedback): quota di "ok" con media prudente. */
let SRC = new Map();
async function loadSourcePrior(k = 3) {
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/public/newsFeedback?key=${WEB_KEY}`);
    if (!r.ok) return;
    const list = JSON.parse((await r.json()).fields?.json?.stringValue ?? '[]');
    const agg = new Map();
    for (const f of list) if (f.source && (f.news === 'ok' || f.news === 'ko')) { const a = agg.get(f.source) ?? [0, 0]; a[f.news === 'ok' ? 0 : 1]++; agg.set(f.source, a); }
    SRC = new Map([...agg].map(([s, [ok, ko]]) => [s, (ok + k / 2) / (ok + ko + k)]));
    console.log(`Peso delle fonti dai feedback: ${list.length} voti, ${SRC.size} fonti`);
  } catch (e) { console.log(`Feedback non leggibili: ${e.message}`); }
}
const srcScore = (n) => SRC.get(n.source) ?? 0.5;
function computeIndex(n, w, pre = false) {
  const hay = [n.source, n.title, n.ai?.titleIt, ...(n.ai?.entities ?? []).map((e) => e.name)].join(' ').toLowerCase();
  const vendor = (w.vendors ?? []).some((v) => hay.includes(String(v).toLowerCase())) ? 1 : 0;
  const cov = Math.min(1, Math.max(0, ((n.coverage ?? 1) - 1) / Math.max(1, (w.coverageFull ?? 4) - 1)));
  // pre: stima senza LLM (giudizi medi), per scegliere le notizie da elaborare.
  const s = pre ? { impact: 5, novelty: 5, relevance: 5, hype: 0 } : n.ix ?? { impact: 0, novelty: 0, relevance: 0, hype: 0 };
  const v = vendor * w.vendor + cov * w.coverage + (s.impact / 10) * w.impact + (s.novelty / 10) * w.novelty + (s.relevance / 10) * w.relevance + (w.source ? srcScore(n) * w.source : AUTH(n.category) * (w.authority ?? 0)) - (s.hype / 10) * w.hype;
  return Math.max(1, Math.min(100, Math.round(v)));
}
const IX_V = 4;
const IX_REDO_DAYS = 7; // nuova versione del prompt: si rivalutano solo le notizie degli ultimi 7 giorni (token)
const romeDay = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
// Edizione del mattino: il giorno D raccoglie anche le notizie del giorno prima dalle 08:00 (16 ore dopo cadono in D).
const editions = (d) => [...new Set([romeDay(Date.parse(d) + 16 * 3600e3), romeDay(d)])];
async function scoreIndex(data, model, status, t0) {
  const { body, from } = await catalogBody('index', 'news-agente-raoul-index');
  const w = block(body, 'weights');
  status.indexPrompt = from;
  const redo = Date.now() - IX_REDO_DAYS * 864e5;
  const todo = data.items.filter((i) => i.inDash && (i.ai?.v ?? 0) >= 2 && (!i.ix || (i.ix.v !== IX_V && Date.parse(i.date) >= redo)));
  console.log(`Raoul Index: ${todo.length} da valutare (prompt: ${from})`);
  const tpl = body.replace(/<weights>[\s\S]*?<\/weights>/, '').replace(/<scoring>[\s\S]*?<\/scoring>/, '').replace(/<schedule>[\s\S]*?<\/schedule>/, '');
  for (let k = 0; k < todo.length && model; k += 20) {
    if (Date.now() - t0 > BUDGET_MS) break;
    const batch = todo.slice(k, k + 20);
    const input = batch.map((n) => ({ id: n.id, title: n.ai.titleIt, summary: n.ai.summary, source: n.source }));
    try {
      let arr = JSON.parse((await generate(model, tpl.replace('{{notizie}}', JSON.stringify(input, null, 1)))).replace(/^```(?:json)?|```$/g, ''));
      if (!Array.isArray(arr)) arr = Object.values(arr).find(Array.isArray) ?? [];
      const num = (x) => Math.max(0, Math.min(10, Math.round(Number(x) || 0)));
      arr.forEach((x, j) => { const it = batch.find((b) => b.id === x?.id) ?? batch[j]; if (it) it.ix = { v: IX_V, impact: num(x.impact), novelty: num(x.novelty), relevance: num(x.relevance), hype: num(x.hype), event: typeof x.event === 'string' ? x.event.slice(0, 60) : '', launch: x.launch === true, niche: x.niche === true }; });
    } catch (e) { if (e instanceof Quota) { status.error = e.message; break; } console.log(`Index, lotto non valutato: ${e.message}`); }
    await sleep(GAP_MS);
  }
  // Il calcolo è deterministico: si rifà a ogni giro, così copertura e pesi aggiornati valgono subito.
  // Eventi: stesso nome di evento (normalizzato, senza nomi dei vendor) entro eventHours ore.
  const ev = (n) => { let k = (n.ix?.event || '').toLowerCase(); for (const v of w.vendors ?? []) k = k.replaceAll(String(v).toLowerCase(), ''); return k.replace(/[^a-z0-9.]+/g, ' ').trim(); };
  const H = (w.eventHours ?? 72) * 3600e3;
  const scored = data.items.filter((n) => n.inDash && (n.ai?.v ?? 0) >= 2 && n.ix);
  // Lancio = giudizio dell'LLM e laboratorio primario presente nella fonte o tra le aziende della notizia.
  const labs = (w.primaryLabs ?? []).map((l) => String(l).toLowerCase());
  const isLaunch = (x) => x.ix.launch && (x.ai?.categories ?? []).some((c) => c === 'Modelli' || c === 'Nuove capabilities') && labs.some((l) => [x.source, ...(x.ai?.entities ?? []).filter((e) => /azienda/i.test(e.type)).map((e) => e.name)].join(' ').toLowerCase().includes(l));
  const groups = new Map();
  for (const n of scored) { const k = ev(n); if (k) (groups.get(k) ?? groups.set(k, []).get(k)).push(n); }
  for (const n of data.items) { delete n.index; delete n.event; delete n.evCoverage; }
  for (const n of scored) {
    const g = (groups.get(ev(n)) ?? [n]).filter((x) => Math.abs(Date.parse(x.date) - Date.parse(n.date)) <= H);
    n.event = ev(n) || n.id;
    n.evCoverage = Math.max(n.coverage ?? 1, new Set(g.map((x) => x.source)).size);
    // 100 solo alla fonte primaria (il laboratorio stesso) di un lancio non di nicchia; terzi e nicchia launchOther (90).
    const own = [...labs, ...(w.vendors ?? []).map((v) => String(v).toLowerCase())].some((l) => n.source.toLowerCase().includes(l));
    const niche = g.some((x) => isLaunch(x) && x.ix.niche);
    n.index = !g.some(isLaunch) ? computeIndex({ ...n, coverage: n.evCoverage }, w)
      : own && !niche && !/^\[AINews\]/.test(n.title) ? (w.launchIndex ?? 100) : (w.launchOther ?? w.launchIndex ?? 100);
  }
}

/* ---------- riassunto completo dall'articolo (capability di arricchimento con il campo text) ---------- */
async function fullPass(data, model, status, t0) {
  const todo = data.items.filter((n) => n.inDash && typeof n.index === 'number' && n.index >= FULL_MIN_INDEX && n.ai && !n.ai.full);
  if (!todo.length) return;
  const f = await pub();
  const cap = f.capability?.stringValue?.includes('campo text') ? f.capability.stringValue : JSON.parse(await readFile(here('../seed/news-catalog.json'), 'utf8')).items.find((t) => t.id === 'news-capability-arricchimento').body;
  const rules = f.translationRules?.stringValue || TRANSLATION_RULES;
  console.log(`Riassunti completi da fare: ${todo.length}`);
  let done = 0;
  for (let k = 0; k < todo.length; k += 5) {
    if (Date.now() - t0 > BUDGET_MS) break;
    const batch = todo.slice(k, k + 5);
    const texts = await Promise.all(batch.map((n) => articleText(n.url)));
    const input = batch.map((n, j) => ({ id: n.id, title: n.title, excerpt: n.excerpt.slice(0, 600), text: texts[j], source: n.source, lang: n.lang ?? '' }));
    try {
      let arr = JSON.parse((await generate(model, cap.replace('{{regole_traduzione}}', rules).replace('{{notizie}}', JSON.stringify(input, null, 1)))).replace(/^```(?:json)?|```$/g, ''));
      if (!Array.isArray(arr)) arr = Object.values(arr).find(Array.isArray) ?? [];
      arr.forEach((x, j) => {
        const it = batch.find((b) => b.id === x?.id) ?? batch[j];
        const v = it && clean(x ?? {}, model);
        if (v?.titleIt) { const t = texts[batch.indexOf(it)]; it.ai = { ...v, full: true, ...(t ? {} : { noText: true }) }; done++; }
      });
    } catch (e) { if (e instanceof Quota) break; console.log(`Riassunti completi, lotto non riuscito: ${e.message}`); }
    await sleep(GAP_MS);
  }
  status.full = done;
  console.log(`Riassunti completi: ${done}`);
}

/* ---------- agente Selezione: al massimo maxPerDay notizie al giorno con Index >= minIndex ---------- */
async function select(data, status) {
  const { body, from } = await catalogBody('selection', 'news-agente-selezione');
  const r = block(body, 'rules');
  // Le scelte già pubblicate restano; i giri successivi aggiungono solo fino a maxPerDay.
  const ids = new Set(data.items.map((n) => n.id));
  if (data.picksV !== 3) { data.picks = {}; data.picksV = 3; } // nuova regola per evento: si riparte da zero una volta
  const picks = Object.fromEntries(Object.entries(data.picks ?? {}).map(([d, l]) => [d, l.filter((id) => ids.has(id))]));
  // Un solo articolo per evento: la fonte primaria (laboratorio), poi l'Index più alto, poi il più vecchio.
  const prim = (n) => (/Lab Primari/i.test(n.category) ? 1 : 0);
  const rep = new Map();
  for (const n of data.items.filter((x) => x.inDash && typeof x.index === 'number' && x.index >= r.minIndex).sort((a, b) => prim(b) - prim(a) || b.index - a.index || a.date.localeCompare(b.date))) if (!rep.has(n.event)) rep.set(n.event, n.id);
  const byDay = {};
  for (const n of data.items) if (n.inDash && typeof n.index === 'number' && n.index >= r.minIndex && rep.get(n.event) === n.id) for (const d of editions(n.date)) (byDay[d] ??= []).push(n);
  for (const [d, l] of Object.entries(byDay).sort(([a], [b]) => b.localeCompare(a))) {
    const cur = picks[d] ?? [];
    const taken = new Set(Object.values(picks).flat().map((id) => data.items.find((x) => x.id === id)?.event).filter(Boolean));
    for (const n of l.sort((a, b) => b.index - a.index || prim(b) - prim(a) || a.date.localeCompare(b.date))) {
      if (cur.length >= r.maxPerDay || cur.includes(n.id) || taken.has(n.event)) continue;
      cur.push(n.id); taken.add(n.event);
    }
    picks[d] = cur;
  }
  // Minimo garantito: se un giorno ha meno di minPerDay notizie da >= minIndex, si completa con le migliori del giorno
  // (Index >= fallbackMinIndex, una per evento, fonte primaria preferita), così la sezione non resta mai vuota.
  const minPer = r.minPerDay ?? 3, floor = r.fallbackMinIndex ?? 50;
  const rep2 = new Map();
  for (const n of data.items.filter((x) => x.inDash && typeof x.index === 'number' && x.index >= floor).sort((a, b) => prim(b) - prim(a) || b.index - a.index || a.date.localeCompare(b.date))) if (!rep2.has(n.event)) rep2.set(n.event, n.id);
  const days = [...new Set(data.items.filter((n) => n.inDash).flatMap((n) => editions(n.date)))].sort().reverse();
  for (const d of days) {
    const cur = picks[d] ?? [];
    if (cur.length >= minPer) continue;
    const taken = new Set(Object.values(picks).flat().map((id) => data.items.find((x) => x.id === id)?.event).filter(Boolean));
    const cand = data.items.filter((n) => n.inDash && editions(n.date).includes(d) && typeof n.index === 'number' && n.index >= floor && rep2.get(n.event) === n.id)
      .sort((a, b) => b.index - a.index || prim(b) - prim(a) || a.date.localeCompare(b.date));
    for (const n of cand) { if (cur.length >= minPer) break; if (cur.includes(n.id) || taken.has(n.event)) continue; cur.push(n.id); taken.add(n.event); }
    picks[d] = cur;
  }
  data.picks = Object.fromEntries(Object.entries(picks).filter(([, l]) => l.length).sort(([a], [b]) => b.localeCompare(a)));
  status.picks = Object.values(data.picks).reduce((a, l) => a + l.length, 0);
  console.log(`Selezione (${from}): ${status.picks} notizie in ${Object.keys(data.picks).length} giorni`);
}

/* ---------- agente Resoconto: le 10 notizie principali degli ultimi 7 giorni e il sunto ---------- */
const DIGEST_LLM_MS = 4 * 60e3; // tempo massimo per il sunto: il job deve sempre arrivare a pubblicare le notizie
async function digest(data, model, status) {
  const { body, from } = await catalogBody('digest', 'news-agente-resoconto');
  const r = block(body, 'rules');
  const news = pickDigest(data.items, r);
  const top = news.slice(0, r.size ?? 10), ids = top.map((n) => n.id);
  const prev = data.digest;
  const d = { at: new Date().toISOString(), days: r.days ?? 7, size: r.size ?? 10, ids: news.map((n) => n.id) };
  const same = prev?.briefBy === 'llm' && prev.briefIds?.join() === ids.join();
  let brief = null;
  if (!same && model && top.length) {
    const input = top.map((n) => ({ title: n.ai.titleIt, summary: n.ai.summary, source: n.source, date: n.date.slice(0, 10) }));
    const tpl = body.replace(/<schedule>[\s\S]*?<\/schedule>/, '').replace(/<rules>[\s\S]*?<\/rules>/, '').replace(/<selection>[\s\S]*?<\/selection>/, '');
    try {
      const late = new Promise((_, no) => setTimeout(() => no(new Error('tempo massimo superato')), DIGEST_LLM_MS));
      brief = parseBrief(await Promise.race([generate(model, tpl.replace('{{notizie}}', () => JSON.stringify(input, null, 1))), late]), r.briefLines ?? 5);
      if (!brief) console.log('Sunto: risposta del modello non utilizzabile');
    } catch (e) { console.log(`Sunto non generato: ${e.message}`); }
  }
  if (brief) Object.assign(d, { brief, briefIds: ids, briefBy: 'llm', briefAt: d.at });
  else if (same || (prev?.briefBy === 'llm' && briefStillFits(prev, ids))) Object.assign(d, { brief: prev.brief, briefIds: prev.briefIds, briefBy: 'llm', briefAt: prev.briefAt });
  else Object.assign(d, { brief: plainBrief(top, r.briefLines ?? 5), briefIds: ids, briefBy: 'auto', briefAt: d.at });
  data.digest = d;
  status.digest = top.length;
  console.log(`Resoconto (${from}): ${top.length} notizie, sunto ${brief ? 'nuovo' : d.briefBy === 'llm' ? 'invariato' : 'dai titoli'}`);
}

async function main() {
  const t0 = Date.now();
  const data = JSON.parse(await readFile(FILE, 'utf8'));
  // Notizie eliminate da Raoul (Firestore newsHidden, lettura pubblica): escono dall'archivio e dalla selezione.
  try {
    const hidden = new Set();
    let tok = '';
    for (let i = 0; i < 10; i++) {
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/newsHidden?pageSize=300&mask.fieldPaths=at&key=${WEB_KEY}${tok ? `&pageToken=${tok}` : ''}`);
      if (!r.ok) break;
      const d = await r.json();
      for (const doc of d.documents ?? []) hidden.add(doc.name.split('/').pop());
      if (!d.nextPageToken) break;
      tok = d.nextPageToken;
    }
    if (hidden.size) {
      data.items = data.items.filter((n) => !hidden.has(n.id));
      data.picks = Object.fromEntries(Object.entries(data.picks ?? {}).map(([k, l]) => [k, l.filter((id) => !hidden.has(id))]));
      console.log(`Notizie eliminate da Raoul: ${hidden.size}`);
    }
  } catch (e) { console.log(`newsHidden non leggibile: ${e.message}`); }
  const status = { at: new Date().toISOString(), done: 0, pending: 0, error: '' };
  await loadSourcePrior();
  // Massimo 50 notizie al giorno in Dashboard: l'LLM elabora solo le 50 candidate migliori di ogni giorno (pre-punteggio senza LLM).
  const { body: ixBody } = await catalogBody('index', 'news-agente-raoul-index');
  const W = block(ixBody, 'weights');
  const PER_DAY = W.maxPerDay ?? 50;
  const byDay = {};
  for (const n of data.items) (byDay[romeDay(n.date)] ??= []).push(n);
  const slot = new Set();
  for (const list of Object.values(byDay)) {
    const pre = (n) => ((n.ai?.v ?? 0) >= 2 && typeof n.index === 'number' ? 1000 + n.index : computeIndex(n, W, true));
    list.sort((a, b) => pre(b) - pre(a)).slice(0, PER_DAY).forEach((n) => slot.add(n.id));
  }
  for (const n of data.items) n.inDash = slot.has(n.id);
  const recent = Date.now() - RECENT_DAYS * 864e5;
  const todo = data.items.filter((i) => i.inDash && (!i.ai || (i.ai.v ?? 0) < 2 || ((i.ai.v ?? 0) < AI_V && Date.parse(i.date) >= recent)));
  let model = '';
  if (!KEY) {
    status.error = 'Chiave Gemini assente: aggiungi il secret GEMINI_API_KEY';
  } else if (todo.length) {
    // Testo della capability e regole del Traduttore Linguistico dal catalogo (copia pubblica scritta dall'app); in mancanza, la copia nel repo.
    const cat = JSON.parse(await readFile(here('../seed/news-catalog.json'), 'utf8'));
    let tpl = cat.items.find((t) => t.id === 'news-capability-arricchimento').body;
    let rules = TRANSLATION_RULES;
    try {
      const f = await pub();
      // La copia del catalogo vale solo se aggiornata alla classificazione v2 (l'app la ripubblica all'apertura).
      if (f.capability?.stringValue && f.capability.stringValue.includes('campo text')) { tpl = f.capability.stringValue; status.prompt = 'catalogo'; } else status.prompt = 'copia nel repo';
      if (f.translationRules?.stringValue) rules = f.translationRules.stringValue;
    } catch { status.prompt = 'copia nel repo'; }
    console.log(`Prompt di arricchimento: ${status.prompt}`);
    try {
      model = await pickModel();
      console.log(`Modello: ${model}. Da elaborare: ${todo.length}`);
      for (let k = 0; k < todo.length; k += BATCH) {
        if (Date.now() - t0 > CLASS_MS) { status.error = 'tempo massimo del giro raggiunto, riprende al prossimo'; break; }
        const batch = todo.slice(k, k + BATCH);
        const texts = FULL_TEXT ? await Promise.all(batch.map((n) => articleText(n.url))) : batch.map(() => '');
        const input = batch.map((n, j) => ({ id: n.id, title: n.title, excerpt: n.excerpt.slice(0, 600), text: texts[j], source: n.source, lang: n.lang ?? '' }));
        const prompt = tpl.replace('{{regole_traduzione}}', rules).replace('{{notizie}}', JSON.stringify(input, null, 1));
        try {
          const raw = await generate(model, prompt);
          let arr = JSON.parse(raw.replace(/^```(?:json)?|```$/g, ''));
          if (!Array.isArray(arr)) arr = Object.values(arr).find(Array.isArray) ?? [];
          arr.forEach((x, j) => {
            const it = batch.find((b) => b.id === x?.id) ?? batch[j];
            const v = it && clean(x ?? {}, model);
            if (v?.titleIt) { const j2 = batch.indexOf(it); if (FULL_TEXT && !texts[j2]) v.noText = true; it.ai = v; status.done++; }
          });
          console.log(`Lotto ${k / BATCH + 1}: ${status.done} elaborate`);
        } catch (e) {
          if (e instanceof Quota) { status.error = e.message; break; }
          console.log(`Lotto ${k / BATCH + 1} non elaborato: ${e.message}`);
          status.error = e.message;
        }
        await sleep(GAP_MS);
      }
    } catch (e) { status.error = e.message; }
  }
  try { if (KEY && !model) model = await pickModel(); } catch { /* senza modello si ricalcola solo la parte deterministica */ }
  try { await scoreIndex(data, model, status, t0); } catch (e) { console.log(`Raoul Index non calcolato: ${e.message}`); }
  // Riassunto completo (articolo letto per intero) solo per le notizie con Index >= FULL_MIN_INDEX, poi Index ricalcolato.
  if (model) {
    try { await fullPass(data, model, status, t0); await scoreIndex(data, model, status, t0); } catch (e) { console.log(`Riassunti completi non riusciti: ${e.message}`); }
  }
  try { await select(data, status); } catch (e) { console.log(`Selezione non riuscita: ${e.message}`); }
  try { await digest(data, model, status); } catch (e) { console.log(`Resoconto non riuscito: ${e.message}`); }
  status.pending = data.items.filter((i) => i.inDash && (i.ai?.v ?? 0) < 2).length;
  if (!status.pending) status.error = '';
  data.enrichment = status;
  await writeFile(FILE, JSON.stringify(data));
  console.log(`Elaborate in questo giro: ${status.done}. In attesa: ${status.pending}. ${status.error}`);
}

// Uscita esplicita: una chiamata ancora in corso oltre il tempo massimo del sunto non deve tenere aperto il job.
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
