// Arricchimento in italiano delle notizie (traduzione, riassunto, categorie, tono, punti chiave, entità) nel job di GitHub Actions.
// Usa la capability "Arricchimento notizia AI" (seed/news-catalog.json) con Gemini Flash-Lite, piano gratuito.
// Lotti da 20, backoff sui 429, stop pulito a quota esaurita: le notizie rimaste si riprendono al giro successivo.
import { readFile, writeFile } from 'node:fs/promises';

const FILE = process.argv[2] || 'news.json';
const KEY = process.env.GEMINI_API_KEY;
const PROJECT = 'prompt-harem';
const WEB_KEY = 'AIzaSyCM5AV8YP_No7799gFdV1uDxZZNtjbvVR0'; // chiave web pubblica, solo per leggere newsAi già elaborate
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const BATCH = 10;
const GAP_MS = 6500;
const BUDGET_MS = 25 * 60e3;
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
  return best(/^gemini-[\d.]+-flash-lite/) || best(/^gemini-[\d.]+-flash/) || 'gemini-flash-lite-latest';
}

class Quota extends Error {}
async function generate(model, prompt) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${BASE}/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json', maxOutputTokens: 16384 } }),
      signal: AbortSignal.timeout(120000)
    });
    if (r.ok) { const d = await r.json(); return (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(''); }
    const body = await r.text();
    if (r.status === 429) {
      if (/per ?day|PerDay|daily/i.test(body) || attempt >= 4) throw new Quota(`quota Gemini esaurita (${body.match(/"message":\s*"([^"]{0,160})/)?.[1] ?? '429'})`);
      const wait = Number(body.match(/"retryDelay":\s*"(\d+)s"/)?.[1] ?? 30) * 1000 + 1000;
      console.log(`429, attendo ${Math.round(wait / 1000)} s`);
      await sleep(wait); continue;
    }
    if (r.status >= 500 && attempt < 5) { await sleep(15000 * (attempt + 1)); continue; }
    throw new Error(`Gemini HTTP ${r.status}: ${body.match(/"message":\s*"([^"]{0,120})/)?.[1] ?? 'errore'}`);
  }
}

function clean(x, model) {
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  return {
    titleIt: str(x.titleIt).slice(0, 300), summary: str(x.summary).slice(0, 1200),
    categories: (Array.isArray(x.categories) ? x.categories : []).map(str).filter((c) => CATEGORIES.includes(c)).slice(0, 3),
    sentiment: SENTIMENTS.includes(str(x.sentiment)) ? str(x.sentiment) : 'Fattuale',
    tldr: (Array.isArray(x.tldr) ? x.tldr : []).map(str).filter(Boolean).slice(0, 3),
    entities: (Array.isArray(x.entities) ? x.entities : []).map((e) => ({ name: str(e?.name).slice(0, 60), type: str(e?.type) || 'Topic' })).filter((e) => e.name).slice(0, 6),
    model
  };
}

/** Recupera le notizie già elaborate dall'app (Firestore newsAi, lettura pubblica) per non spendere quota due volte. */
async function fromFirestore() {
  const out = new Map();
  let token = '';
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/newsAi?pageSize=300&key=${WEB_KEY}${token ? `&pageToken=${token}` : ''}`);
    if (!r.ok) break;
    const d = await r.json();
    for (const doc of d.documents ?? []) {
      const v = (f) => f?.stringValue ?? (f?.arrayValue ? (f.arrayValue.values ?? []).map(v) : f?.mapValue ? Object.fromEntries(Object.entries(f.mapValue.fields ?? {}).map(([k, x]) => [k, v(x)])) : undefined);
      const f = Object.fromEntries(Object.entries(doc.fields ?? {}).map(([k, x]) => [k, v(x)]));
      out.set(doc.name.split('/').pop(), clean(f, f.model || 'app'));
    }
    if (!d.nextPageToken) break;
    token = d.nextPageToken;
  }
  return out;
}

async function main() {
  const t0 = Date.now();
  const data = JSON.parse(await readFile(FILE, 'utf8'));
  const status = { at: new Date().toISOString(), done: 0, pending: 0, error: '' };
  try {
    const prev = await fromFirestore();
    let imported = 0;
    for (const it of data.items) if (!it.ai && prev.has(it.id) && prev.get(it.id).titleIt) { it.ai = prev.get(it.id); imported++; }
    if (imported) console.log(`Recuperate da Firestore: ${imported}`);
  } catch (e) { console.log(`Firestore newsAi non leggibile: ${e.message}`); }

  const todo = data.items.filter((i) => !i.ai);
  if (!KEY) {
    status.error = 'Chiave Gemini assente: aggiungi il secret GEMINI_API_KEY';
  } else if (todo.length) {
    // Testo della capability e regole del Traduttore Linguistico dal catalogo (copia pubblica scritta dall'app); in mancanza, la copia nel repo.
    const cat = JSON.parse(await readFile(here('../seed/news-catalog.json'), 'utf8'));
    let tpl = cat.items.find((t) => t.id === 'news-capability-arricchimento').body;
    let rules = TRANSLATION_RULES;
    try {
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/public/newsPrompts?key=${WEB_KEY}`);
      const f = r.ok ? (await r.json()).fields ?? {} : {};
      if (f.capability?.stringValue) { tpl = f.capability.stringValue; status.prompt = 'catalogo'; } else status.prompt = 'copia nel repo';
      if (f.translationRules?.stringValue) rules = f.translationRules.stringValue;
    } catch { status.prompt = 'copia nel repo'; }
    console.log(`Prompt di arricchimento: ${status.prompt}`);
    try {
      const model = await pickModel();
      console.log(`Modello: ${model}. Da elaborare: ${todo.length}`);
      for (let k = 0; k < todo.length; k += BATCH) {
        if (Date.now() - t0 > BUDGET_MS) { status.error = 'tempo massimo del giro raggiunto, riprende al prossimo'; break; }
        const batch = todo.slice(k, k + BATCH);
        const input = batch.map((n) => ({ id: n.id, title: n.title, excerpt: n.excerpt.slice(0, 600), source: n.source, lang: n.lang ?? '' }));
        const prompt = tpl.replace('{{regole_traduzione}}', rules).replace('{{notizie}}', JSON.stringify(input, null, 1));
        try {
          const raw = await generate(model, prompt);
          let arr = JSON.parse(raw.replace(/^```(?:json)?|```$/g, ''));
          if (!Array.isArray(arr)) arr = Object.values(arr).find(Array.isArray) ?? [];
          arr.forEach((x, j) => {
            const it = batch.find((b) => b.id === x?.id) ?? batch[j];
            const v = it && clean(x ?? {}, model);
            if (v?.titleIt) { it.ai = v; status.done++; }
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
  status.pending = data.items.filter((i) => !i.ai).length;
  if (!status.pending) status.error = '';
  data.enrichment = status;
  await writeFile(FILE, JSON.stringify(data));
  console.log(`Elaborate in questo giro: ${status.done}. In attesa: ${status.pending}. ${status.error}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
