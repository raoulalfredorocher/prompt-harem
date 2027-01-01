// Regressioni della revisione del 2027-01-01. Si esegue con `npm test` in web/ (vitest run --root .. shared).
// Rete, orologio e Firestore sono finti: nessuna chiamata reale.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/* ---------- Firestore in memoria ---------- */
const fb = vi.hoisted(() => {
  const data = new Map<string, Record<string, unknown>>();
  const state = { gate: null as Promise<void> | null, failCommit: false, auto: 0 };
  const snap = (path: string) => ({ id: path.split('/').pop()!, ref: { path }, exists: () => data.has(path), data: () => data.get(path) });
  const col = (path: string) => [...data.keys()].filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'));
  const put = (path: string, v: Record<string, unknown>, o?: { merge?: boolean }) => { data.set(path, o?.merge ? { ...data.get(path), ...v } : v); };
  type Ref = { path: string };
  return {
    data, state,
    api: {
      collection: (b: Partial<Ref>, ...p: string[]) => ({ path: [b.path, ...p].filter(Boolean).join('/') }),
      doc: (b: Partial<Ref>, ...p: string[]) => ({ path: [b.path, ...(p.length ? p : [`auto${state.auto++}`])].filter(Boolean).join('/') }),
      query: (c: Ref) => c, orderBy: () => null, increment: (n: number) => n, onSnapshot: () => () => undefined,
      addDoc: async (c: Ref, v: Record<string, unknown>) => { put(`${c.path}/auto${state.auto++}`, v); },
      setDoc: async (r: Ref, v: Record<string, unknown>, o?: { merge?: boolean }) => { if (state.failCommit) throw new Error('permission-denied'); put(r.path, v, o); },
      updateDoc: async (r: Ref, v: Record<string, unknown>) => { if (!data.has(r.path)) throw new Error('not-found'); put(r.path, v, { merge: true }); },
      deleteDoc: async (r: Ref) => { data.delete(r.path); },
      runTransaction: async (_db: unknown, f: (tx: unknown) => unknown) => f({ get: async (r: Ref) => snap(r.path), set: (r: Ref, v: Record<string, unknown>) => put(r.path, v) }),
      getDoc: async (r: Ref) => snap(r.path), getDocFromServer: async (r: Ref) => snap(r.path),
      getDocs: async (c: Ref) => ({ docs: col(c.path).map(snap) }),
      getDocsFromServer: async (c: Ref) => { const docs = col(c.path).map((p) => ({ ...snap(p), data: ((v) => () => v)(data.get(p)) })); const g = state.gate; state.gate = null; if (g) await g; return { docs, forEach: (f: (d: unknown) => void) => docs.forEach(f) }; },
      writeBatch: () => { const ops: (() => void)[] = []; return { set: (r: Ref, v: Record<string, unknown>, o?: { merge?: boolean }) => ops.push(() => put(r.path, v, o)), delete: (r: Ref) => ops.push(() => data.delete(r.path)), commit: async () => { if (state.failCommit) throw new Error('permission-denied'); ops.forEach((f) => f()); } }; }
    }
  };
});
vi.mock('../web/node_modules/firebase/firestore/dist/index.mjs', () => fb.api);
vi.mock('../web/src/firebase', () => ({ db: {} }));

import { extractVariableNames, normalizeTemplate, renderPrompt } from './core';
import worker from '../worker/src/index';
import * as store from '../web/src/store';
import { getExportId, rotateExport, setExportTarget, syncExport } from '../web/src/mcpExport';
import { createBackup, parseBackup, restoreExtras } from '../web/src/backup';
import { indexColor, seedNewsCatalog } from '../web/src/newsAi';
import { AI_RE, parseFeed } from '../news/collect.mjs';
import { groupEvents } from '../news/enrich.mjs';
import { fetchPublic, isPrivateIp, numericEntity } from '../news/net.mjs';
import SEED from '../seed/news-catalog.json';

/* ---------- job delle notizie in un processo separato, con fetch, Date e setTimeout finti ---------- */
const script = (n: string) => fileURLToPath(new URL(`../news/${n}.mjs`, import.meta.url));
interface News { items: any[]; picks?: Record<string, string[]>; picksV?: number; digest?: any; [k: string]: unknown }
function run(name: 'collect' | 'enrich', news: News, handler: string, env: Record<string, string> = {}, now = '2027-01-01T11:30:00Z') {
  const dir = mkdtempSync(join(tmpdir(), 'ph-')), file = join(dir, 'news.json'), pre = join(dir, 'pre.mjs');
  writeFileSync(file, JSON.stringify(news));
  writeFileSync(pre, `const RD=Date;let T=${Date.parse(now)};const adv=(m)=>{T+=m};
globalThis.Date=class extends RD{constructor(...a){a.length?super(...a):super(T)}static now(){return T}};
const rst=globalThis.setTimeout;globalThis.setTimeout=(f,ms=0,...a)=>ms>=200000?rst(f,1e8):rst(()=>{adv(ms);f(...a)},0);
const calls=[];const H=${handler};
globalThis.fetch=async(u,i={})=>{u=String(u);calls.push(u);const r=await H(u,i,adv);if(r instanceof Error)throw r;return new Response(typeof r.body==='string'?r.body:JSON.stringify(r.body??{}),{status:r.status??200})};
process.on('exit',()=>console.log('@@'+JSON.stringify({calls,min:(T-${Date.parse(now)})/6e4})));`);
  const r = spawnSync(process.execPath, ['--import', pre, script(name), file], { encoding: 'utf8', env: { PATH: process.env.PATH!, ...env } });
  return { code: r.status, out: JSON.parse(readFileSync(file, 'utf8')) as News, ...(JSON.parse(r.stdout.split('@@')[1]) as { calls: string[]; min: number }) };
}
const row = (id: string, name: string, category = 'Testate USA', url = '', feeds = ['https://feed1.it']) => ({ document: { name: `x/${id}`, fields: {
  cells: { arrayValue: { values: ['1', category, name, '', url, '', '', ''].map((s) => ({ stringValue: s })) } }, feeds: { arrayValue: { values: feeds.map((s) => ({ stringValue: s })) } } } } });
const OPENAI = [row('s0001', 'OpenAI')];
const rss = (...l: [string, string, string?][]) => `<rss>${l.map(([t, u, d]) => `<item><title>${t}</title><link>${u}</link>${d ? `<pubDate>${d}</pubDate>` : ''}</item>`).join('')}</rss>`;
const net = (xml: string, rows: unknown[] = OPENAI, extra = '') => `(u,i,adv)=>{${extra}if(/runQuery/.test(u))return{body:${JSON.stringify(rows)}};if(/feed1/.test(u))return{body:${JSON.stringify(xml)}};return{status:500}}`;
const NEW_YEAR = 'Fri, 01 Jan 2027 08:00:00 GMT';
const KEY = { GEMINI_API_KEY: 'finta' };
/** Modello finto: un lancio se il titolo contiene LANCIO. */
const gemini = (extra = '') => `(u,i,adv)=>{${extra}
if(/models\\?/.test(u))return{body:{models:[{name:'models/gemini-3-flash-lite',supportedGenerationMethods:['generateContent']}]}};
if(!/generateContent/.test(u))return{status:404};
const t=JSON.parse(i.body).contents[0].parts[0].text,inp=JSON.parse(t.match(/<input>\\s*([\\s\\S]*?)\\s*<\\/input>/)[1]);
const a=/sunto della settimana/.test(t)?[1,2,3,4,5].map(k=>'Frase nuova numero '+k+' del modello.')
:/impact: quanto/.test(t)?inp.map(n=>({id:n.id,impact:5,novelty:5,relevance:5,hype:0,event:n.title,launch:/LANCIO/.test(n.title),niche:false}))
:inp.map(n=>({id:n.id,titleIt:'IT '+n.title,summary:'Riassunto.',categories:['Modelli'],sentiment:'Fattuale',tldr:[],entities:[]}));
return{body:{candidates:[{content:{parts:[{text:JSON.stringify(a)}]}}]}}}`;
const item = (id: string, o: Record<string, unknown> = {}) => ({ id, title: `T ${id}`, url: `https://e.it/${id}`, source: 'OpenAI', sourceId: 's0001', category: 'Lab Primari', date: '2027-01-01T05:00:00.000Z', excerpt: '', image: '', coverage: 1, ...o });
const DONE = { inDash: true, ai: { v: 3, titleIt: 'Titolo', summary: 's', tldr: [], entities: [], categories: ['Modelli'], full: true } };
const ix = (event: string, launch = false) => ({ v: 4, impact: 0, novelty: 0, relevance: 0, hype: 0, event, launch, niche: false });

describe('raccolta delle notizie', () => {
  it('conserva il resoconto del giro precedente', () => {
    const digest = { brief: ['Sunto'], briefBy: 'llm', briefIds: ['a'] };
    expect(run('collect', { items: [item('a')], digest }, net(rss())).out.digest).toEqual(digest);
  });
  it('tiene tutte le notizie con titolo in caratteri non latini', () => {
    const r = run('collect', { items: [] }, net(rss(['通义千问发布新模型', 'https://q/1', NEW_YEAR], ['深度求索开源推理模型', 'https://q/2', NEW_YEAR])));
    expect(r.out.items).toHaveLength(2);
  });
  it('non scarta una rubrica ricorrente con lo stesso titolo di dodici giorni prima', () => {
    const old = item('old', { title: 'not much happened today', date: '2026-12-20T08:00:00.000Z' });
    expect(run('collect', { items: [old] }, net(rss(['not much happened today', 'https://q/new', NEW_YEAR]))).out.items.map((i) => i.url)).toContain('https://q/new');
  });
  it('scarta lo stesso titolo ripubblicato entro 72 ore', () => {
    const old = item('old', { title: 'Stesso titolo', date: '2027-01-01T05:00:00.000Z' });
    expect(run('collect', { items: [old] }, net(rss(['Stesso titolo', 'https://altro/1', NEW_YEAR]))).out.items).toHaveLength(1);
  });
  it('non cancella le fonti aggiunte a mano quando Firestore non risponde', () => {
    expect(run('collect', { items: [item('mia', { sourceId: 'idFirestore' })] }, `()=>({status:503})`).out.items.map((i) => i.id)).toEqual(['mia']);
  });
  it('toglie le notizie di una fonte spenta quando Firestore risponde', () => {
    expect(run('collect', { items: [item('x', { sourceId: 's9999' })] }, net(rss())).out.items).toEqual([]);
  });
  it('non ripresenta come nuova una notizia senza data già uscita dallo storico', () => {
    let news: News = { items: [] };
    for (const now of ['2026-12-01T12:00:00Z', '2027-01-01T12:00:00Z', '2027-01-01T17:30:00Z']) news = run('collect', news, net(rss(['Senza data', 'https://q/nd'])), {}, now).out;
    expect(news.items).toEqual([]);
  });
  const X = { APIFY_TOKEN: 'finto', APIFY: 'on' };
  const limits = (v: number) => `if(/limits/.test(u))return{body:{data:{current:{monthlyUsageUsd:${v}}}}};`;
  it('non avvia Apify se tutti gli account X sono spenti', () => {
    expect(run('collect', { items: [] }, net(rss(), OPENAI, limits(0)), X).calls.filter((c) => /\/acts\//.test(c))).toEqual([]);
  });
  const withX = [...OPENAI, row('s0083', 'OpenAI X', 'X / Twitter', 'https://x.com/OpenAI', [])];
  it('non avvia Apify se la spesa del mese non è leggibile', () => {
    expect(run('collect', { items: [] }, net(rss(), withX, `if(/limits/.test(u))return{status:500};`), X).calls.filter((c) => /\/acts\//.test(c))).toEqual([]);
  });
  it('riconosce l\'autore anche nel formato degli attori di riserva', () => {
    const tw = [{ url: 'https://x.com/OpenAI/status/1', text: 'GPT', createdAt: '2027-01-01T05:00:00Z', author: { username: 'OpenAI' } }];
    const r = run('collect', { items: [] }, net(rss(), withX, `${limits(0)}if(/acts/.test(u))return{body:${JSON.stringify(tw)}};`), X);
    expect(r.out.items.map((i) => i.sourceId)).toEqual(['s0083']);
  });
  it('il tetto di spesa per giro vale per tutta la catena di attori', () => {
    const h = `if(/limits/.test(u)){globalThis.s=(globalThis.s??-0.1)+0.1;return{body:{data:{current:{monthlyUsageUsd:globalThis.s}}}}}if(/acts/.test(u))return{body:[]};`;
    const caps = run('collect', { items: [] }, net(rss(), withX, h), X).calls.filter((c) => /\/acts\//.test(c)).map((c) => Number(c.match(/maxTotalChargeUsd=([\d.]+)/)![1]));
    expect(caps).toEqual([0.15, 0.05]);
  });
  it('non riattiva gli account X se Firestore non risponde', () => {
    expect(run('collect', { items: [] }, `(u)=>{${limits(0)}return{status:403}}`, X).calls.filter((c) => /\/acts\//.test(c))).toEqual([]);
  });
  it('si ferma dopo il primo attore bloccato invece di aspettarli tutti', () => {
    const r = run('collect', { items: [] }, net(rss(), withX, `${limits(0)}if(/acts/.test(u)){adv(300000);return new Error('timeout')}`), X);
    expect(r.min).toBeLessThan(11); // il fetch finto ignora il limite del secondo tentativo (1 minuto)
  });
});

describe('lettura di feed e indirizzi', () => {
  it('un carattere non valido non fa perdere il feed e i link relativi diventano assoluti', () => {
    expect(parseFeed('<rss><item><title>A &#99999999; b &#xE8;</title><link>/blog/x/</link></item></rss>', 'https://e.it/blog/feed.xml')[0]).toMatchObject({ title: 'A b è', link: 'https://e.it/blog/x/' });
    expect(numericEntity('#xD800')).toBe(' ');
  });
  it('riconosce plurali e sigle puntate dell\'AI, non le parole che le contengono', () => {
    for (const t of ['New AI agents', 'The A.I. race', 'Best LLMs', 'Modelli linguistici', 'GPT-7']) expect(AI_RE.test(t)).toBe(true);
    for (const t of ['Le Mans', 'La città maia', 'reagente chimico']) expect(AI_RE.test(t)).toBe(false);
  });
  it('rifiuta gli indirizzi interni, anche dopo un reindirizzamento', async () => {
    expect(['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.20.0.1', '192.168.1.1', '::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:7f00:1'].every(isPrivateIp)).toBe(true);
    expect(['8.8.8.8', '172.32.0.1', '2606:4700::1111'].some(isPrivateIp)).toBe(false);
    const f = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } })); vi.stubGlobal('fetch', f);
    await expect(fetchPublic('https://8.8.8.8/feed')).rejects.toThrow('non pubblico');
    expect(f).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe('arricchimento e selezione', () => {
  it('pubblica comunque se i pesi del catalogo hanno JSON non valido', () => {
    const g = gemini(`if(/newsPrompts/.test(u))return{body:{fields:{index:{stringValue:'<taste>x</taste><weights>{"vendor":20,}</weights>'}}}};`);
    const r = run('enrich', { items: [item('a')] }, g, KEY);
    expect(r.code).toBe(0); expect(r.out.items[0].index).toBeTypeOf('number');
  });
  it('un lancio della sera entra anche se il giorno ha già 30 notizie elaborate', () => {
    const full = Array.from({ length: 30 }, (_, k) => item(`v${k}`, { ...DONE, source: 'Blog', category: 'Blog', ix: ix(`e${k}`), index: 10 }));
    const r = run('enrich', { items: [item('gpt7', { title: 'LANCIO GPT-7', coverage: 4, date: '2027-01-01T11:00:00.000Z' }), ...full] }, gemini(), KEY);
    expect(r.out.items.find((n) => n.id === 'gpt7')).toMatchObject({ inDash: true, index: 100 });
  });
  it('una notizia già pubblicata nella selezione resta in Dashboard', () => {
    const full = Array.from({ length: 30 }, (_, k) => item(`v${k}`, { ...DONE, source: 'Blog', category: 'Blog', ix: ix(`e${k}`), index: 10 }));
    const r = run('enrich', { picksV: 3, picks: { '2027-01-01': ['v29'] }, items: [item('gpt7', { title: 'LANCIO GPT-7', coverage: 4 }), ...full] }, gemini(), KEY);
    expect(r.out.items.find((n) => n.id === 'v29').inDash).toBe(true);
  });
  it('un nome di evento uguale non unisce aziende o settimane diverse', () => {
    const n = (id: string, source: string, date: string) => ({ id, source, title: '', date, ai: { titleIt: '', entities: [] } });
    const g = groupEvents([n('a', 'OpenAI', '2027-01-01T00:00:00Z'), n('b', 'Anthropic', '2027-01-01T01:00:00Z'), n('c', 'OpenAI', '2027-01-02T00:00:00Z'), n('d', 'OpenAI', '2027-01-09T00:00:00Z')], () => '5', 72 * 3600e3);
    expect(['a', 'b', 'c', 'd'].map((x) => g.get(x)[0].id)).toEqual(['a', 'b', 'a', 'd']);
  });
  it('due lanci senza nome di evento entrano entrambi nella selezione', () => {
    const l = [['a', 'OpenAI'], ['b', 'Anthropic']].map(([id, source]) => item(id, { ...DONE, source, ix: ix('N/A', true) }));
    expect(run('enrich', { items: l }, gemini(), KEY).out.picks?.['2027-01-01']?.sort()).toEqual(['a', 'b']);
  });
  it('le notizie di oggi dopo le 08:00 riempiono prima il giorno di oggi', () => {
    const l = ['a', 'b', 'c'].map((x) => item(x, { title: `LANCIO ${x}`, date: '2027-01-01T09:30:00.000Z' }));
    expect(run('enrich', { items: l }, gemini(), KEY).out.picks?.['2027-01-01']).toHaveLength(3);
  });
  it('non attribuisce a una notizia la traduzione di un\'altra se il modello sbaglia un id', () => {
    const bad = JSON.stringify([{ id: 'b', titleIt: 'Titolo di B' }, { id: 'refuso', titleIt: 'Titolo di A' }]);
    const g = gemini(`if(/generateContent/.test(u)&&!/impact: quanto|sunto della/.test(i.body))return{body:{candidates:[{content:{parts:[{text:${JSON.stringify(bad)}}]}}]}};`);
    const o = { source: 'Blog', category: 'Blog' };
    const r = run('enrich', { items: [item('a', o), item('b', o)] }, g, KEY);
    expect(r.out.items.map((n) => n.ai?.titleIt)).toEqual([undefined, 'Titolo di B']);
  });
  it('conserva il sunto del modello se al giro dopo il modello non risponde', () => {
    const items = [0, 1, 2].map((k) => item(`d${k}`, { ...DONE, ix: ix(`e${k}`, true), index: 100 }));
    const digest = { brief: ['Sunto buono.'], briefBy: 'llm', briefIds: ['d0', 'd1', 'd2'], briefAt: 'x' };
    const c = run('collect', { items, digest }, net(rss()));
    expect(run('enrich', c.out, gemini(`if(/generateContent/.test(u))return{status:400};`), KEY).out.digest.brief).toEqual(['Sunto buono.']);
  });
  it('lascia intatti i simboli $ dei titoli nel prompt', () => {
    expect(run('enrich', { items: [item('a', { title: 'Costo US$& e $$ pari' })] }, gemini(), KEY).out.items[0].ai.titleIt).toBe('IT Costo US$& e $$ pari');
  });
  it('chiude entro 25 minuti anche se il modello smette di rispondere a metà', () => {
    const items = Array.from({ length: 200 }, (_, k) => item(`n${k}`, { date: new Date(Date.parse('2027-01-01T05:00:00Z') - (k % 10) * 864e5).toISOString() }));
    const g = gemini(`if(/generateContent/.test(u)){globalThis.k=(globalThis.k||0)+1;if(globalThis.k<=11)adv(69000);else{adv(90000);return Object.assign(new Error('t'),{name:'TimeoutError'})}}
if(/models\\?/.test(u))return{body:{models:['3-flash-lite','3-flash','2.5-flash','2.5-flash-lite','2.0-flash-lite'].map(n=>({name:'models/gemini-'+n,supportedGenerationMethods:['generateContent']}))}};`);
    const r = run('enrich', { items }, g, KEY);
    expect(r.code).toBe(0); expect(r.min).toBeLessThan(25);
  });
});

describe('Worker con Firestore finto', () => {
  const EID = (k: string) => k.repeat(32);
  const env = { FIREBASE_PROJECT_ID: 'demo' };
  const s = (v: string) => ({ stringValue: v });
  const docs = [['idUno1', 'Verbale'], ['idDue2', 'Verbale'], ['idTre3', 'Traduttore']].map(([id, title]) => ({ name: `a/${id}`, fields: { title: s(title), description: s('Testo di prova'), body: s(`${id} {{x}}`), variables: { arrayValue: { values: [{ mapValue: { fields: { name: s('x'), default: s('D') } } }] } } } }));
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async (u: string | URL) => {
    const url = String(u);
    if (url.includes(EID('z'))) return new Response('{}', { status: 404 });
    if (!url.includes('/items')) return new Response('{}');
    const second = url.includes('pageToken=p2');
    return Response.json(second ? { documents: docs.slice(2) } : { documents: docs.slice(0, 2), nextPageToken: 'p2' });
  })));
  afterEach(() => vi.unstubAllGlobals());
  const rpc = async (eid: string, method: string, params: unknown) => {
    const r = await worker.fetch(new Request(`https://w/mcp/${eid}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), env);
    return { status: r.status, body: (await r.json()) as any };
  };
  const tool = (name: string, args: unknown, eid = EID('a')) => rpc(eid, 'tools/call', { name, arguments: args });
  it('espone tutti i template anche su più pagine, con nomi univoci utilizzabili', async () => {
    const list = (await tool('list_catalog', {})).body.result.structuredContent.templates as { name: string }[];
    expect(new Set(list.map((t) => t.name)).size).toBe(3);
    const ids = await Promise.all(list.map(async (t) => (await tool('get_prompt', { name: t.name })).body.result.structuredContent.id));
    expect(ids).toEqual(['idUno1', 'idDue2', 'idTre3']);
  });
  it('con un limite non numerico usa quello predefinito', async () => {
    const r = await worker.fetch(new Request(`https://w/api/${EID('a')}/prompts?limit=abc`), env);
    expect(((await r.json()) as any).results).toHaveLength(3);
  });
  it('una variabile null usa il valore predefinito', async () => {
    expect((await tool('get_prompt', { name: 'idUno1', variables: { x: null } })).body.result.structuredContent.prompt).toBe('idUno1 D');
  });
  it('un link revocato risponde 401 anche alle chiamate dei tool', async () => {
    expect((await tool('list_catalog', {}, EID('z'))).status).toBe(401);
  });
  it('un elemento null nel batch non produce un errore 500', async () => {
    const r = await worker.fetch(new Request(`https://w/mcp/${EID('a')}`, { method: 'POST', body: '[null]' }), env);
    expect(r.status).toBe(200);
  });
  it('segnala il giro delle notizie non avviato se GitHub rifiuta il token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })));
    await expect(worker.scheduled({ cron: '20 3 * * *' } as never, { ...env, GH_DISPATCH_TOKEN: 'scaduto' })).rejects.toThrow('401');
  });
  it('usa Apify solo nel giro del mattino', async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => new Response(null, { status: 204 })); vi.stubGlobal('fetch', f);
    for (const cron of ['20 3 * * *', '20 5 * * *']) await worker.scheduled({ cron } as never, { ...env, GH_DISPATCH_TOKEN: 't' });
    expect(f.mock.calls.map(([, i]) => JSON.parse(String(i.body)).inputs.apify)).toEqual(['on', 'off']);
  });
});

describe('variabili', () => {
  it('riconosce i nomi con lettere accentate', () => {
    expect(extractVariableNames('Vivo a {{città}}')).toEqual(['città']);
    expect(renderPrompt({ body: '{{città}}', variables: [] }, { città: 'Roma' }).text).toBe('Roma');
  });
});

describe('catalogo in Firestore', () => {
  const tpl = (id: string, o: Record<string, unknown> = {}) => normalizeTemplate(id, { title: id, body: 'v1', createdAt: 1, updatedAt: 1, ...o });
  beforeEach(() => { fb.data.clear(); fb.state.failCommit = false; fb.state.gate = null; setExportTarget(''); });
  it('una nuova versione rifiutata non lascia una copia nello storico', async () => {
    await store.savePrompt(tpl('p')); fb.state.failCommit = true;
    await expect(store.saveAsNewVersion(tpl('p'), tpl('p', { body: 'v2' }), '')).rejects.toThrow();
    expect([...fb.data.keys()]).toEqual(['prompts/p']);
  });
  it('una nuova versione riuscita archivia la precedente', async () => {
    await store.savePrompt(tpl('p')); await store.saveAsNewVersion(tpl('p'), tpl('p', { body: 'v2' }), 'nota');
    expect(fb.data.get('prompts/p')!.body).toBe('v2');
    expect([...fb.data.entries()].find(([k]) => k.includes('/versions/'))![1]).toMatchObject({ body: 'v1', note: 'nota' });
  });
  it('l\'indicizzazione non riporta indietro un testo modificato nel frattempo', async () => {
    await store.savePrompt(tpl('p', { body: 'v2 dell\'utente', usageCount: 5 }));
    const save = (store as unknown as { saveEmbedding?: (id: string, e: object) => Promise<void> }).saveEmbedding;
    expect(save).toBeTypeOf('function');
    await save!('p', { embedding: 'E', embeddingModel: 'm', embeddingKey: 'k' });
    expect(fb.data.get('prompts/p')).toMatchObject({ body: 'v2 dell\'utente', usageCount: 5, embedding: 'E' });
  });
  it('salva le variabili presenti nel testo anche se il JSON importato non le dichiara', async () => {
    await store.savePrompt(tpl('p', { body: 'Ciao {{nome}}' }));
    expect((fb.data.get('prompts/p')!.variables as { name: string }[]).map((v) => v.name)).toEqual(['nome']);
  });
  it('non sovrascrive un prompt delle notizie personalizzato se la cache locale non lo contiene', async () => {
    const id = SEED.items[2].id; fb.data.set(`prompts/${id}`, { body: 'PERSONALIZZATO' });
    await seedNewsCatalog([], async (p) => { fb.data.set(`prompts/${p.id}`, p as never); }, async () => undefined);
    expect(fb.data.get(`prompts/${id}`)!.body).toBe('PERSONALIZZATO');
    expect(fb.data.size).toBe(SEED.items.length + 1);
  });
  it('un nuovo template è nel connettore appena salvato, senza attendere la sincronizzazione', async () => {
    const eid = 'e'.repeat(32); setExportTarget(eid);
    await store.savePrompt(tpl('p', { embedding: 'QUJD' }));
    expect(fb.data.get(`exports/${eid}/items/p`)).toMatchObject({ body: 'v1' });
    expect(fb.data.get(`exports/${eid}/items/p`)).not.toHaveProperty('embedding');
    await store.deletePrompt('p');
    expect(fb.data.has(`exports/${eid}/items/p`)).toBe(false);
  });
  it('due aperture insieme ottengono lo stesso id del connettore, condiviso con gli editor', async () => {
    const [a, b] = await Promise.all([getExportId(), getExportId()]);
    expect(a).toBe(b); expect(a.length).toBeGreaterThanOrEqual(32);
    expect(fb.data.get('connector/current')).toEqual({ exportId: a });
  });
  it('importare un backup archivia la versione attuale', async () => {
    await store.savePrompt(tpl('p', { body: 'attuale' }));
    await store.importPrompts([tpl('p', { body: 'vecchio' })], [tpl('p', { body: 'attuale' })]);
    expect([...fb.data.entries()].find(([k]) => k.includes('/versions/'))![1]).toMatchObject({ body: 'attuale' });
  });
  it('eliminare un template elimina anche il suo storico', async () => {
    await store.savePrompt(tpl('p')); await store.saveAsNewVersion(tpl('p'), tpl('p', { body: 'v2' }), '');
    await store.deletePrompt('p');
    expect([...fb.data.keys()].filter((k) => k.startsWith('prompts/p'))).toEqual([]);
  });
  it('il backup contiene storico e dati dell\'admin e ripristina solo ciò che manca', async () => {
    fb.data.set('prompts/p/versions/v1', { title: 'p', body: 'v0' }); fb.data.set('newsOpinions/n1', { text: 'parere' });
    const b = await createBackup([tpl('p', { embedding: 'QUJD', embeddingKey: 'k' })], true);
    expect(b.templates[0]).not.toHaveProperty('embeddingKey');
    fb.data.clear(); fb.data.set('newsOpinions/n1', { text: 'più recente' });
    await restoreExtras(parseBackup(JSON.stringify(b)), true);
    expect(fb.data.get('prompts/p/versions/v1')).toMatchObject({ body: 'v0' });
    expect(fb.data.get('newsOpinions/n1')).toEqual({ text: 'più recente' });
    expect(parseBackup('[{"title":"a","body":"b"}]').templates).toHaveLength(1);
    expect(() => parseBackup('[{"title":"a"}]')).toThrow();
  });
  it('se due sincronizzazioni del connettore si accavallano vince il catalogo più recente', async () => {
    const eid = 'e'.repeat(32); fb.data.set('config/mcp', { exportId: eid });
    let release!: () => void; fb.state.gate = new Promise((r) => { release = r; });
    const a = syncExport(eid, [tpl('p')]); const b = syncExport(eid, [tpl('p', { body: 'v2' }), tpl('nuovo')]);
    await new Promise((r) => setTimeout(r, 20)); release(); await Promise.all([a, b]);
    expect(fb.data.get(`exports/${eid}/items/p`)!.body).toBe('v2');
    expect(fb.data.has(`exports/${eid}/items/nuovo`)).toBe(true);
  });
  it('un dispositivo rimasto al vecchio link non ricrea l\'export revocato', async () => {
    const old = 'o'.repeat(32); fb.data.set('config/mcp', { exportId: old });
    await syncExport(old, [tpl('p')]); await rotateExport(old);
    await syncExport(old, [tpl('p')]).catch(() => undefined);
    expect([...fb.data.keys()].filter((k) => k.startsWith(`exports/${old}`))).toEqual([]);
  });
});

describe('leggibilità', () => {
  it('il numero bianco del Raoul Index ha un contrasto di almeno 4,5 su ogni colore', () => {
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    for (let v = 1; v <= 100; v++) {
      const [h, s1, l] = indexColor(v).match(/\d+/g)!.map(Number); const a = (s1 / 100) * Math.min(l / 100, 1 - l / 100);
      const ch = (n: number) => { const k = (n + h / 30) % 12; return lin(l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
      expect(1.05 / (0.2126 * ch(0) + 0.7152 * ch(8) + 0.0722 * ch(4) + 0.05), `indice ${v}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
