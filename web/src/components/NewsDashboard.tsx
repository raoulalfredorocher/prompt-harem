import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PromptTemplate } from '../../../shared/core';
import { cachedNews, loadNews, type NewsFile, type NewsItem } from '../newsStore';
import { AI_V, NEWS_CATEGORIES, OPINION_MIN, indexColor, exportFeedback, hideNews, loadFeedback, loadHidden, loadOpinion, raoulIndex, saveFeedback, type NewsFeedback, saveOpinion, writeMessage, type NewsAi } from '../newsAi';
import { Modal } from './Modal';

const RANGES = [{ k: '1', l: 'Ultime 24 ore', d: 1 }, { k: '3', l: 'Ultimi 3 giorni', d: 3 }, { k: '7', l: 'Ultimi 7 giorni', d: 7 }, { k: '30', l: 'Ultimi 30 giorni', d: 30 }];
const INDEX = [{ k: '0', l: 'Qualsiasi Raoul Index' }, { k: '40', l: 'Raoul Index ≥ 40' }, { k: '60', l: 'Raoul Index ≥ 60' }, { k: '75', l: 'Raoul Index ≥ 75' }];
const LANG: Record<string, string> = { it: 'Italiano', en: 'Inglese', zh: 'Cinese' };
const SENT_CLASS: Record<string, string> = { Fattuale: 'sent-fact', Hype: 'sent-hype', Critico: 'sent-crit', Allarmistico: 'sent-alarm' };
const fmt = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const PAGE = 24;
const normText = (t: string) => t.toLowerCase().replace(/[\u2010-\u2015]/g, '-');
const catsOf = (n: NewsItem) => (n.ai?.categories?.length ? n.ai.categories : n.kwCategories?.length ? n.kwCategories : ['Nuove capabilities']);
/** Prossimo giro del job (orari UTC di worker/wrangler.toml), in ora locale. */
function nextRun(): string {
  const runs = [[3, 20], [5, 20], [11, 30], [17, 30]];
  const d = new Date(); d.setUTCMinutes(0, 0, 0);
  for (let i = 0; i < 48 * 6; i++) { if (d.getTime() > Date.now() && runs.some(([h, m]) => d.getUTCHours() === h && d.getUTCMinutes() === m)) break; d.setTime(d.getTime() + 600e3); }
  return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

/** Una card per notizia: articoli sullo stesso evento (o con titolo quasi uguale) uniti, con la fonte migliore in evidenza. */
const PRIMARY = /Lab Primari|Istituti/i;
function groupSame(list: NewsItem[], idx: Map<string, number>): { rep: NewsItem; others: NewsItem[] }[] {
  const parent = new Map<string, string>();
  const find = (k: string): string => { const p = parent.get(k) ?? k; if (p === k) return k; const r = find(p); parent.set(k, r); return r; };
  const join = (a: string, b: string) => { const x = find(a), y = find(b); if (x !== y) parent.set(y, x); };
  const seen = new Map<string, string>();
  for (const n of list) for (const k of [n.event && `e:${n.event}`, n.cluster && `c:${n.cluster}`]) {
    if (!k) continue;
    const prev = seen.get(k); if (prev) join(prev, n.id); else seen.set(k, n.id);
  }
  const groups = new Map<string, NewsItem[]>();
  for (const n of list) { const r = find(n.id); groups.set(r, [...(groups.get(r) ?? []), n]); }
  const score = (n: NewsItem) => (idx.get(n.id) ?? 0) * 10 + (PRIMARY.test(n.category) ? 5 : 0);
  const order = new Map(list.map((n, i) => [n.id, i]));
  return [...groups.values()].map((g) => {
    const s = [...g].sort((a, b) => score(b) - score(a) || a.date.localeCompare(b.date));
    return { rep: s[0], others: s.slice(1), pos: Math.min(...g.map((n) => order.get(n.id) ?? 0)) };
  }).sort((a, b) => a.pos - b.pos).map(({ rep, others }) => ({ rep, others }));
}

function IndexBadge({ v, big, prov }: { v: number; big?: boolean; prov?: boolean }) {
  return <span className={`rindex ${big ? 'rindex-big' : ''}`} style={{ background: prov ? '#6f7380' : indexColor(v) }} title={prov ? 'Raoul Index provvisorio: l\'agente non l\'ha ancora calcolato' : 'Raoul Index'}>{prov ? `~${v}` : v}</span>;
}

interface Props { items: PromptTemplate[]; isAdmin: boolean; live: boolean; notify: (m: string) => void; onCreateContent: (n: NewsItem, ai: NewsAi | undefined, opinion: string) => void }
type DashProps = Omit<Props, 'onCreateContent'> & { openId?: string; onGoTop?: (id: string) => void };
type TopProps = Props & { openId?: string; onGoDash?: (id: string) => void };

export function NewsDashboard({ items: catalog, isAdmin, live, notify, openId, onGoTop }: DashProps) {
  const [data, setData] = useState<NewsFile | null | undefined>(() => cachedNews() ?? undefined);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [cats, setCats] = useState<string[]>([]);
  const [src, setSrc] = useState('');
  const [range, setRange] = useState('7');
  const [minIdx, setMinIdx] = useState('0');
  const [sort, setSort] = useState('new');
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<NewsItem | null>(null);

  useEffect(() => { loadNews().then((d) => setData(d)).catch((e) => { setErr(String(e?.message || e)); setData((x) => x ?? null); }); }, []);
  useEffect(() => setPage(1), [q, cats, src, range, minIdx, entity]);

  const [removed, setRemoved] = useState<Set<string>>(new Set());
  useEffect(() => { if (live) loadHidden().then(setRemoved).catch(() => undefined); }, [live]);
  const items = useMemo(() => (data?.items ?? []).filter((n) => !removed.has(n.id)), [data, removed]);
  useEffect(() => { if (openId) { const x = items.find((n) => n.id === openId); if (x) setOpen(x); } }, [openId, items]);
  const ai = useMemo(() => new Map(items.filter((n) => n.ai?.titleIt && (n.ai.v ?? 0) >= AI_V && n.inDash !== false).map((n) => [n.id, n.ai as NewsAi])), [items]);
  const idx = useMemo(() => new Map(items.map((n) => [n.id, raoulIndex(n, ai.get(n.id))])), [items, ai]);
  const enr = data?.enrichment;
  const hidden = items.filter((n) => n.inDash !== false && !ai.has(n.id)).length;
  const pendingNote = enr?.error ? `Non ancora tradotta: ${enr.error}.` : `Non ancora tradotta: arriva con il prossimo giro (${nextRun()}).`;

  const srcs = useMemo(() => [...new Set(items.map((x) => x.source))].sort(), [items]);
  // Testo di ricerca preparato una volta per notizia, non a ogni tasto e per ogni parola.
  const hay = useMemo(() => new Map(items.map((x) => { const a = ai.get(x.id); return [x.id, normText(`${a?.titleIt ?? ''} ${a?.summary ?? ''} ${x.title} ${x.excerpt} ${x.source}`)]; })), [items, ai]);
  const visible = useMemo(() => {
    const since = Date.now() - (RANGES.find((r) => r.k === range)?.d ?? 7) * 864e5;
    const words = normText(q).split(/\s+/).filter(Boolean);
    return items.filter((x) => {
      const a = ai.get(x.id);
      if (!a) return false; // solo notizie già tradotte e classificate
      return Date.parse(x.date) >= since && (!cats.length || catsOf(x).some((c) => cats.includes(c))) && (!src || x.source === src)
        && (idx.get(x.id) ?? 0) >= Number(minIdx) && (!entity || a?.entities.some((e) => e.name === entity))
        && words.every((w) => (hay.get(x.id) ?? '').includes(w));
    }).sort((a, b) => sort === 'old' ? a.date.localeCompare(b.date)
      : sort === 'az' ? (ai.get(a.id)?.titleIt ?? a.title).localeCompare(ai.get(b.id)?.titleIt ?? b.title, 'it')
      : sort === 'index' ? (idx.get(b.id) ?? 0) - (idx.get(a.id) ?? 0)
      : sort === 'indexAsc' ? (idx.get(a.id) ?? 0) - (idx.get(b.id) ?? 0)
      : b.date.localeCompare(a.date));
  }, [items, ai, hay, idx, q, cats, src, range, minIdx, entity, sort]);

  const cards = useMemo(() => groupSame(visible, idx), [visible, idx]);
  const failed = (data?.report ?? []).filter((r) => !r.ok);
  if (data === undefined) return <p className="lead">Caricamento delle notizie…</p>;
  if (!data) return <p className="lead">{err ? `Notizie non disponibili (${err}).` : 'La prima raccolta non è ancora avvenuta.'}</p>;
  return <>
    <div className="filters news-filters">
      <input className="news-search" type="search" placeholder="Cerca nelle notizie" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca nelle notizie" />
      <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Periodo">{RANGES.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
      <select value={minIdx} onChange={(e) => setMinIdx(e.target.value)} aria-label="Raoul Index">{INDEX.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
      <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordina"><option value="new">Più recenti</option><option value="old">Meno recenti</option><option value="az">Titolo A-Z</option><option value="index">Raoul Index decrescente</option><option value="indexAsc">Raoul Index crescente</option></select>
      {isAdmin && <span className="news-status" title={`Aggiornato ${fmt(data.updatedAt)} · ${data.sources} fonti attive · ${hidden} notizie in attesa di traduzione${enr?.error ? ` · ${enr.error}` : ''} · prossimo giro alle ${nextRun()}`} aria-label="Stato della raccolta">ⓘ</span>}
      <select value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Fonte"><option value="">Tutte le fonti</option>{srcs.map((c) => <option key={c}>{c}</option>)}</select>
      {entity && <button className="tag tag-on" onClick={() => setEntity('')}>{entity} ✕</button>}
    </div>
    <div className="tag-filter" role="group" aria-label="Categorie (selezione multipla)">
      {NEWS_CATEGORIES.map((c) => <button key={c} className={`tag ${cats.includes(c) ? 'tag-on' : ''}`} aria-pressed={cats.includes(c)} onClick={() => setCats(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])}>{c}</button>)}
      {cats.length > 0 && <button className="link-btn" onClick={() => setCats([])}>Tutte le categorie</button>}
    </div>
    <p className="result-count">{cards.length} notizie{cards.length < visible.length ? ` (${visible.length} articoli)` : ''}</p>
    {cards.length === 0 ? <p className="empty">Nessuna notizia per questi filtri.</p> : (
      <div className="grid news-grid">
        {cards.slice(0, page * PAGE).map(({ rep: x, others }) => {
          const a = ai.get(x.id);
          const v = idx.get(x.id) ?? 0;
          return (
            <article key={x.id} className="card news-card">
              <div className="card-top">
                {catsOf(x).map((c) => <span key={c} className="badge badge-type">{c}</span>)}
                <span className="spacer" />
                {others.length > 0 && <span className="meta">{others.length + 1} articoli</span>}
                <time className="meta" dateTime={x.date}>{fmtDay(x.date)}</time>
                <IndexBadge v={v} prov={typeof x.index !== 'number'} />
              </div>
              <h3 className="card-title"><button className="news-title-btn" onClick={() => setOpen(x)}>{a?.titleIt || x.title}</button></h3>
              <div className="news-body">
                {x.image && <img className="news-img" src={x.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                {(a?.summary || x.excerpt) && <p className="card-desc">{a?.summary || x.excerpt}</p>}
              </div>
              {others.length > 0 && <p className="news-also">Anche su: {others.map((o, i) => <span key={o.id}>{i > 0 && ', '}<a href={o.url} target="_blank" rel="noopener noreferrer" title={ai.get(o.id)?.titleIt || o.title}>{o.source}</a></span>)}</p>}
              <footer className="card-foot">
                <strong className="news-source">{x.source}</strong>
                <span className="spacer" />
                {isAdmin && <button className="btn btn-ghost" title="Elimina la notizia (i feedback restano)" onClick={async () => { if (!window.confirm('Eliminare questa notizia? I feedback già dati restano salvati.')) return; try { await hideNews(x.id); setRemoved(new Set([...removed, x.id])); notify('Notizia eliminata'); } catch { notify('Eliminazione non riuscita'); } }}>Elimina</button>}
                {isAdmin && <button className="btn btn-ghost" onClick={() => { setOpen(x); setTimeout(() => document.getElementById('news-feedback')?.scrollIntoView({ behavior: 'smooth' }), 50); }}>Feedback</button>}
                <button className="btn btn-ghost" onClick={() => setOpen(x)}>Dettaglio</button>
                <a className="btn btn-primary" href={x.url} target="_blank" rel="noopener noreferrer">Leggi →</a>
              </footer>
            </article>
          );
        })}
      </div>
    )}
    {cards.length > page * PAGE && <div className="more"><button className="btn btn-ghost" onClick={() => setPage(page + 1)}>Mostra altre {Math.min(PAGE, cards.length - page * PAGE)} notizie</button></div>}
    {failed.length > 0 && <details className="news-report"><summary>{failed.length} feed non raggiunti all'ultimo giro</summary>
      <ul>{failed.map((f) => <li key={f.feed}>{f.source}: {f.feed} ({f.error})</li>)}</ul></details>}
    {open && <Detail n={open} ai={ai.get(open.id)} all={items} aiMap={ai} index={idx.get(open.id) ?? 0} catalog={catalog} isAdmin={isAdmin} live={live} notify={notify} pendingNote={pendingNote}
      onClose={() => setOpen(null)} onOpen={setOpen} onEntity={(e) => { setEntity(e); setRange('30'); setOpen(null); }} onCreate={() => undefined}
      extra={onGoTop && Object.values(data.picks ?? {}).some((l) => l.includes(open.id)) ? <button className="btn btn-ghost" onClick={() => onGoTop(open.id)}>Vedi in Raoul News AI 24 →</button> : null} />}
  </>;
}

function Feedback({ n, ai, index, live, notify }: { n: NewsItem; ai?: NewsAi; index: number; live: boolean; notify: (m: string) => void }) {
  const [fb, setFb] = useState<NewsFeedback>({});
  // Finché il voto salvato non è stato letto i pulsanti restano fermi: un clic non può cancellare l'altro voto già dato.
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let stale = false;
    setFb({}); setState(live ? 'loading' : 'ready');
    if (live) loadFeedback(n.id).then((f) => { if (!stale) { setFb(f); setState('ready'); } }).catch(() => { if (!stale) setState('error'); });
    return () => { stale = true; };
  }, [n.id, live, tries]);
  const set = async (k: keyof NewsFeedback, v: string) => {
    const next = { ...fb, [k]: fb[k] === v ? undefined : v } as NewsFeedback;
    const clean = Object.fromEntries(Object.entries(next).filter(([, x]) => x)) as NewsFeedback;
    const prev = fb;
    setFb(clean); setState('loading');
    try { await saveFeedback(n, ai, index, clean); notify('Feedback salvato'); exportFeedback(n.id).catch(() => undefined); } catch { setFb(prev); notify('Feedback non salvato'); }
    setState('ready');
  };
  const B = (k: keyof NewsFeedback, v: string, l: string) => <button className={`tag ${fb[k] === v ? 'tag-on' : ''}`} aria-pressed={fb[k] === v} disabled={state !== 'ready'} onClick={() => set(k, v)}>{l}</button>;
  return <section className="detail-area feedback" id="news-feedback">
    <h3 className="detail-area-title">Feedback</h3>
    <div className="feedback-row"><span className="meta">La notizia</span>{B('news', 'ok', '👍 Va bene')}{B('news', 'ko', '👎 Non mi serve')}</div>
    <div className="feedback-row"><span className="meta">Raoul Index {index}</span>{B('index', 'alto', 'Troppo alto')}{B('index', 'giusto', 'Giusto')}{B('index', 'basso', 'Troppo basso')}</div>
    {state === 'error' && <p className="meta warn">Feedback già dati non leggibili. <button className="link-btn" onClick={() => setTries(tries + 1)}>Riprova</button></p>}
  </section>;
}

function related(n: NewsItem, all: NewsItem[], ai: Map<string, NewsAi>): NewsItem[] {
  const same = all.filter((x) => x.id !== n.id && ((n.event && x.event === n.event) || (n.cluster && x.cluster === n.cluster)));
  if (same.length >= 2) return same.slice(0, 6);
  const mine = new Set((ai.get(n.id)?.entities ?? []).map((e) => e.name.toLowerCase()));
  const t0 = Date.parse(n.date);
  const scored = all.filter((x) => x.id !== n.id && !same.includes(x) && Math.abs(Date.parse(x.date) - t0) < 4 * 864e5)
    .map((x) => ({ x, s: (ai.get(x.id)?.entities ?? []).filter((e) => mine.has(e.name.toLowerCase())).length }))
    .filter((o) => o.s >= 2).sort((a, b) => b.s - a.s).map((o) => o.x);
  return [...same, ...scored].slice(0, 3);
}

function Detail({ n, ai, all, aiMap, index, catalog, isAdmin, live, notify, pendingNote, onClose, onOpen, onEntity, onCreate, actions, extra }: {
  actions?: boolean; extra?: ReactNode; n: NewsItem; ai?: NewsAi; pendingNote: string; all: NewsItem[]; aiMap: Map<string, NewsAi>; index: number; catalog: PromptTemplate[]; isAdmin: boolean; live: boolean; notify: (m: string) => void;
  onClose: () => void; onOpen: (n: NewsItem) => void; onEntity: (e: string) => void; onCreate: (opinion: string) => void;
}) {
  const [op, setOp] = useState('');
  const [opSaved, setOpSaved] = useState<number | null>(null);
  const [opEdit, setOpEdit] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'whatsapp' | 'email'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [opState, setOpState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [opTries, setOpTries] = useState(0);
  const current = useRef(n.id);
  current.current = n.id;
  useEffect(() => {
    let stale = false; // risposta arrivata dopo il passaggio a un'altra notizia: si ignora
    setOp(''); setOpSaved(null); setOpEdit(false); setMsg(null); setOpState(live && isAdmin ? 'loading' : 'ready');
    if (live && isAdmin) loadOpinion(n.id).then((o) => { if (stale) return; if (o) { setOp(o.text); setOpSaved(o.updatedAt); } else setOpEdit(true); setOpState('ready'); }).catch(() => { if (!stale) setOpState('error'); });
    else setOpEdit(true);
    return () => { stale = true; };
  }, [n.id, live, isAdmin, opTries]);
  const rel = useMemo(() => related(n, all, aiMap), [n, all, aiMap]);
  const save = async () => {
    const id = n.id;
    try { await saveOpinion(id, op.trim()); if (current.current !== id) { notify('Opinione salvata'); return; } setOpSaved(Date.now()); setOpEdit(false); notify('Opinione salvata'); } catch { notify('Salvataggio non riuscito'); }
  };
  const create = async () => {
    setBusy('create');
    try { if (live && (opEdit || !opSaved)) await saveOpinion(n.id, op.trim()); onCreate(op.trim()); } catch { notify('Salvataggio non riuscito'); }
    setBusy('');
  };
  const gen = useCallback(async (kind: 'whatsapp' | 'email') => {
    setBusy(kind);
    try { const text = await writeMessage(kind, n, ai, catalog); if (current.current === n.id) setMsg({ kind, text }); } catch (e) { notify(`Generazione non riuscita: ${e instanceof Error ? e.message : e}`); }
    setBusy('');
  }, [n, ai, catalog, notify]);
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); notify('Copiato'); } catch { notify('Copia non riuscita'); } };
  const mail = (t: string) => {
    const m = t.match(/^Oggetto:\s*(.+)\n+([\s\S]*)$/);
    return `mailto:?subject=${encodeURIComponent(m?.[1] ?? (ai?.titleIt || n.title))}&body=${encodeURIComponent(m?.[2] ?? t)}`;
  };
  const len = op.trim().length;
  return (
    <Modal title="Dettaglio notizia" onClose={onClose} wide>
      <section className="detail-area">
        <h3 className="detail-area-title">1 · Contesto</h3>
        <div className="detail-head">
          <h2 className="detail-title">{ai?.titleIt || n.title}</h2>
          <IndexBadge v={index} big prov={typeof n.index !== 'number'} />
        </div>
        {ai?.titleIt && ai.titleIt !== n.title && <p className="meta">Titolo originale: {n.title}</p>}
        <p>{ai?.summary || n.excerpt || 'Riassunto non disponibile.'}</p>
        {ai?.noText && <p className="meta">Articolo non leggibile (paywall o blocco): riassunto basato su titolo ed estratto.</p>}
        <dl className="detail-meta">
          <div><dt>Categorie</dt><dd>{catsOf(n).map((c) => <span key={c} className="badge badge-type">{c}</span>)}{!ai && <span className="meta">(per parole chiave)</span>}</dd></div>
          <div><dt>Copertura</dt><dd>{(n.coverage ?? 1) > 1 ? `Ripresa da ${n.coverage} fonti nelle ultime 24 ore` : 'Solo questa fonte nelle ultime 24 ore'}</dd></div>
          <div><dt>Tono</dt><dd>{ai ? <span className={`sent ${SENT_CLASS[ai.sentiment] ?? ''}`}>{ai.sentiment}</span> : <span className="meta">{pendingNote}</span>}</dd></div>
          <div><dt>Pubblicata</dt><dd>{fmt(n.date)}</dd></div>
          <div><dt>Lettura</dt><dd>{n.readMin ? `${n.readMin} min` : 'n.d.'}</dd></div>
          <div><dt>Lingua originale</dt><dd>{LANG[n.lang ?? ''] ?? (n.lang || 'n.d.')}</dd></div>
          <div><dt>Fonte</dt><dd>{n.source} · {n.category}</dd></div>
          <div><dt>Raoul Index</dt><dd>{index} su 100{typeof n.index !== 'number' && <span className="meta"> (provvisorio, in attesa dell'agente Raoul Index)</span>}</dd></div>
        </dl>
        {(extra || !actions) && <div className="modal-actions"><span className="spacer" />{extra}{!actions && <a className="btn btn-primary" href={n.url} target="_blank" rel="noopener noreferrer">Leggi la fonte →</a>}</div>}
      </section>

      {!actions && isAdmin && <Feedback n={n} ai={ai} index={index} live={live} notify={notify} />}

      <section className="detail-area">
        <h3 className="detail-area-title">2 · Intelligenza</h3>
        {!ai && <p className="meta warn">{pendingNote}</p>}
        <h4 className="detail-sub">Punti chiave</h4>
        {ai?.tldr.length ? <ul className="tldr">{ai.tldr.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="meta">{pendingNote}</p>}
        <h4 className="detail-sub">Entità e tag</h4>
        {ai?.entities.length ? <div className="tags">{ai.entities.map((e) => <button key={e.name} className="tag" title={`${e.type}: filtra lo storico`} onClick={() => onEntity(e.name)}>{e.name} <span className="ent-type">{e.type}</span></button>)}</div> : <p className="meta">{pendingNote}</p>}
        <h4 className="detail-sub">Notizie correlate</h4>
        {rel.length ? <ul className="related">{rel.map((r) => <li key={r.id}><button className="link-btn" onClick={() => onOpen(r)}>{aiMap.get(r.id)?.titleIt || r.title}</button> <span className="meta">· {r.source}, {fmtDay(r.date)}</span></li>)}</ul>
          : <p className="meta">Nessun altro articolo sullo stesso evento.</p>}
      </section>

      {actions && <section className="detail-area">
        <h3 className="detail-area-title">3 · Azione</h3>
        <div className="detail-actions">
          {isAdmin && <button className="btn btn-ghost" disabled={!!busy || opState !== 'ready' || len < OPINION_MIN} title={len < OPINION_MIN ? 'Prima scrivi il tuo parere (minimo 150 caratteri)' : ''} onClick={create}>Crea un contenuto</button>}
          {isAdmin && <button className="btn btn-ghost" disabled={!!busy} onClick={() => gen('whatsapp')}>{busy === 'whatsapp' ? 'Scrivo…' : 'Scrivi un messaggio veloce'}</button>}
          {isAdmin && <button className="btn btn-ghost" disabled={!!busy} onClick={() => gen('email')}>{busy === 'email' ? 'Scrivo…' : 'Scrivi una mail professionale'}</button>}
          <a className="btn btn-primary" href={n.url} target="_blank" rel="noopener noreferrer">Leggi la fonte →</a>
        </div>
        {msg && <div className="gen-box">
          <textarea rows={msg.kind === 'email' ? 9 : 4} value={msg.text} onChange={(e) => setMsg({ ...msg, text: e.target.value })} aria-label="Testo generato" />
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => copy(msg.text)}>Copia</button>
            {msg.kind === 'whatsapp'
              ? <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(msg.text)}`} target="_blank" rel="noopener noreferrer">Apri in WhatsApp</a>
              : <a className="btn btn-primary" href={mail(msg.text)}>Apri nella posta</a>}
          </div>
        </div>}
        <h4 className="detail-sub">La tua opinione</h4>
        {opState === 'loading' ? <p className="meta">Caricamento…</p> : opState === 'error' ? <p className="meta warn">Opinione non leggibile: per non sovrascriverla il salvataggio è sospeso. <button className="link-btn" onClick={() => setOpTries(opTries + 1)}>Riprova</button></p> : opEdit && isAdmin ? <>
          <textarea className="opinion" rows={5} value={op} onChange={(e) => setOp(e.target.value)} placeholder="Il tuo punto di vista sulla notizia (minimo 150 caratteri)" />
          <div className="modal-actions">
            <span className={`meta ${len < OPINION_MIN ? 'warn' : ''}`}>{len} / {OPINION_MIN} caratteri minimi</span>
            <span className="spacer" />
            {opSaved && <button className="btn btn-ghost" onClick={() => setOpTries(opTries + 1)}>Annulla</button>}
            <button className="btn btn-primary" disabled={len < OPINION_MIN} onClick={save}>Salva</button>
          </div>
        </> : op ? <>
          <p className="opinion-text">{op}</p>
          <div className="modal-actions">
            {opSaved && <span className="meta">Salvata il {fmt(new Date(opSaved).toISOString())}</span>}
            <span className="spacer" />
            {isAdmin && <button className="btn btn-ghost" onClick={() => setOpEdit(true)}>Modifica</button>}
          </div>
        </> : <p className="meta">Nessuna opinione.</p>}
      </section>}
    </Modal>
  );
}

const COMPANIES: [string, RegExp][] = [['Google', /google|deepmind|gemini/i], ['OpenAI', /openai|chatgpt|\bgpt/i], ['Anthropic', /anthropic|claude/i], ['NVIDIA', /nvidia/i]];
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Calendario mensile: oggi cerchiato, i giorni con notizie segnati da un punto, clic per filtrare (di nuovo per togliere il filtro). */
function Calendar({ marked, value, onChange }: { marked: Set<string>; value: string; onChange: (d: string) => void }) {
  const today = isoDay(new Date());
  const [m, setM] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const first = (m.getDay() + 6) % 7; // lunedì = 0
  const n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => isoDay(new Date(m.getFullYear(), m.getMonth(), i + 1)))];
  return <div className="cal" aria-label="Filtra per giorno">
    <div className="cal-head">
      <button className="link-btn" aria-label="Mese precedente" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() - 1, 1))}>‹</button>
      <span>{m.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</span>
      <button className="link-btn" aria-label="Mese successivo" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() + 1, 1))}>›</button>
    </div>
    <div className="cal-grid">
      {['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((d, i) => <span key={i} className="cal-dow">{d}</span>)}
      {cells.map((d, i) => d
        ? <button key={d} className={`cal-day ${d === today ? 'cal-today' : ''} ${d === value ? 'cal-sel' : ''} ${marked.has(d) ? 'cal-has' : ''}`} aria-pressed={d === value} onClick={() => onChange(d === value ? '' : d)}>{Number(d.slice(8))}</button>
        : <span key={`e${i}`} />)}
    </div>
  </div>;
}

/** Sezione Raoul News AI 24: le notizie scelte dall'agente Selezione (al massimo 5 al giorno, Index almeno 80), con l'area Azione. */
export function TopNews({ items: catalog, isAdmin, live, notify, onCreateContent, openId, onGoDash }: TopProps) {
  const [data, setData] = useState<NewsFile | null | undefined>(() => cachedNews() ?? undefined);
  const [open, setOpen] = useState<NewsItem | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { loadNews().then(setData).catch(() => { setErr(true); setData((x) => x ?? null); }); }, []);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  useEffect(() => { if (live) loadHidden().then(setRemoved).catch(() => undefined); }, [live]);
  const items = useMemo(() => (data?.items ?? []).filter((n) => !removed.has(n.id)), [data, removed]);
  useEffect(() => { if (openId) { const x = items.find((n) => n.id === openId); if (x) setOpen(x); } }, [openId, items]);
  const ai = useMemo(() => new Map(items.filter((n) => n.ai?.titleIt && (n.ai.v ?? 0) >= AI_V && n.inDash !== false).map((n) => [n.id, n.ai as NewsAi])), [items]);
  const byId = useMemo(() => new Map(items.map((n) => [n.id, n])), [items]);
  const [day, setDay] = useState('');
  const [cos, setCos] = useState<string[]>([]);
  const ofCo = (x: NewsItem) => { const t = `${x.source} ${ai.get(x.id)?.titleIt ?? x.title} ${(ai.get(x.id)?.entities ?? []).map((e) => e.name).join(' ')}`; return COMPANIES.filter(([, re]) => re.test(t)).map(([c]) => c); };
  const allDays = Object.entries(data?.picks ?? {}).map(([d, ids]) => [d, ids.map((id) => byId.get(id)).filter(Boolean) as NewsItem[]] as const).filter(([, l]) => l.length);
  const days = allDays.filter(([d]) => !day || d === day).map(([d, l]) => [d, l.filter((x) => !cos.length || ofCo(x).some((c) => cos.includes(c)))] as const).filter(([, l]) => l.length);
  if (data === undefined) return <p className="lead">Caricamento delle notizie…</p>;
  if (!data && err) return <p className="lead">Notizie non raggiungibili in questo momento: controlla la rete e riapri la sezione.</p>;
  return <>
    <p className="lead">Al massimo 5 notizie al giorno con Raoul Index almeno 80. Nei giorni poveri restano le 3 migliori, da 50 in su.</p>
    <div className="top-filters">
      <Calendar marked={new Set(allDays.map(([d]) => d))} value={day} onChange={setDay} />
      <div className="tag-filter" role="group" aria-label="Compagnia (selezione multipla)">
        {COMPANIES.map(([c]) => <button key={c} className={`tag ${cos.includes(c) ? 'tag-on' : ''}`} aria-pressed={cos.includes(c)} onClick={() => setCos(cos.includes(c) ? cos.filter((x) => x !== c) : [...cos, c])}>{c}</button>)}
        {(cos.length > 0 || day) && <button className="link-btn" onClick={() => { setCos([]); setDay(''); }}>Tutti i giorni e le compagnie</button>}
      </div>
    </div>
    {!days.length && <p className="meta">{day || cos.length ? 'Nessuna notizia con questi filtri.' : 'Nessuna notizia selezionata: arrivano con il prossimo giro.'}</p>}
    {days.map(([d, list]) => <section key={d}>
      <h3 className="detail-sub">{new Date(`${d}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      <div className="news-grid">{list.map((x) => {
        const a = ai.get(x.id);
        return <article key={x.id} className="card news-card">
          <div className="card-top"><IndexBadge v={x.index ?? 0} /><span className="meta">{x.source}</span></div>
          <h3 className="card-title"><button className="link-btn" onClick={() => setOpen(x)}>{a?.titleIt || x.title}</button></h3>
          <p className="card-desc">{a?.summary || x.excerpt}</p>
          <footer className="card-foot"><span className="spacer" /><button className="btn btn-ghost" onClick={() => setOpen(x)}>Azione</button><a className="btn btn-primary" href={x.url} target="_blank" rel="noopener noreferrer">Leggi →</a></footer>
        </article>;
      })}</div>
    </section>)}
    {open && <Detail actions n={open} ai={ai.get(open.id)} all={items} aiMap={ai} index={open.index ?? 0} catalog={catalog} isAdmin={isAdmin} live={live} notify={notify} pendingNote=""
      onClose={() => setOpen(null)} onOpen={setOpen} onEntity={() => undefined} onCreate={(opinion) => { onCreateContent(open, ai.get(open.id), opinion); setOpen(null); }}
      extra={onGoDash ? <button className="btn btn-ghost" onClick={() => onGoDash(open.id)}>Apri nella Dashboard →</button> : null} />}
  </>;
}

/** Sezione Resoconto: sunto e 10 notizie principali degli ultimi 7 giorni, scelte dal job (news/digest.mjs). */
export function NewsDigestView({ items: catalog, isAdmin, live, notify, onGoTop }: Omit<DashProps, 'openId'>) {
  const [data, setData] = useState<NewsFile | null | undefined>(() => cachedNews() ?? undefined);
  const [open, setOpen] = useState<NewsItem | null>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [err, setErr] = useState(false);
  useEffect(() => { loadNews().then(setData).catch(() => { setErr(true); setData((x) => x ?? null); }); }, []);
  useEffect(() => { if (live) loadHidden().then(setRemoved).catch(() => undefined); }, [live]);
  const items = useMemo(() => (data?.items ?? []).filter((n) => !removed.has(n.id)), [data, removed]);
  const ai = useMemo(() => new Map(items.filter((n) => n.ai?.titleIt && (n.ai.v ?? 0) >= AI_V && n.inDash !== false).map((n) => [n.id, n.ai as NewsAi])), [items]);
  const dg = data?.digest;
  const list = useMemo(() => {
    const byId = new Map(items.map((n) => [n.id, n]));
    return (dg?.ids ?? []).map((id) => byId.get(id)).filter((n): n is NewsItem => !!n && ai.has(n.id)).slice(0, dg?.size ?? 10);
  }, [dg, items, ai]);
  if (data === undefined) return <p className="lead">Caricamento del resoconto…</p>;
  if (!data && err) return <p className="lead">Notizie non raggiungibili in questo momento: controlla la rete e riapri la sezione.</p>;
  if (!dg || !list.length) return <p className="lead">Il resoconto non è ancora disponibile: arriva con il prossimo giro ({nextRun()}).</p>;
  const from = new Date(Date.parse(dg.at) - dg.days * 864e5).toISOString();
  return <>
    <p className="lead">Le {list.length} notizie principali degli ultimi {dg.days} giorni, da {fmtDay(from)} a {fmtDay(dg.at)}.</p>
    {dg.brief.length > 0 && <section className="digest-brief" aria-label="Sunto della settimana">
      <h3 className="detail-area-title">In breve</h3>
      <ul className="tldr">{dg.brief.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="meta">Sunto aggiornato il {fmt(dg.briefAt)}</p>
    </section>}
    <div className="grid news-grid">{list.map((x, i) => {
      const a = ai.get(x.id);
      return <article key={x.id} className="card news-card">
        <div className="card-top">
          <strong className="digest-pos">{i + 1}</strong>
          {catsOf(x).map((c) => <span key={c} className="badge badge-type">{c}</span>)}
          <span className="spacer" />
          <time className="meta" dateTime={x.date}>{fmtDay(x.date)}</time>
          <IndexBadge v={x.index ?? 0} />
        </div>
        <h3 className="card-title"><button className="news-title-btn" onClick={() => setOpen(x)}>{a?.titleIt || x.title}</button></h3>
        <div className="news-body">
          {x.image && <img className="news-img" src={x.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
          <p className="card-desc">{a?.summary || x.excerpt}</p>
        </div>
        <footer className="card-foot">
          <strong className="news-source">{x.source}</strong>
          <span className="spacer" />
          <button className="btn btn-ghost" onClick={() => setOpen(x)}>Dettaglio</button>
          <a className="btn btn-primary" href={x.url} target="_blank" rel="noopener noreferrer">Leggi →</a>
        </footer>
      </article>;
    })}</div>
    {open && <Detail n={open} ai={ai.get(open.id)} all={items} aiMap={ai} index={raoulIndex(open, ai.get(open.id))} catalog={catalog} isAdmin={isAdmin} live={live} notify={notify} pendingNote=""
      onClose={() => setOpen(null)} onOpen={setOpen} onEntity={() => undefined} onCreate={() => undefined}
      extra={onGoTop && Object.values(data?.picks ?? {}).some((l) => l.includes(open.id)) ? <button className="btn btn-ghost" onClick={() => onGoTop(open.id)}>Vedi in Raoul News AI 24 →</button> : null} />}
  </>;
}
