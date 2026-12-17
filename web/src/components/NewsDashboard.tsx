import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PromptTemplate } from '../../../shared/core';
import { loadNews, type NewsFile, type NewsItem } from '../newsStore';
import {
  NEWS_CATEGORIES, OPINION_MIN, RateLimited, enrichBatch, indexColor, loadOpinion, raoulIndex, saveOpinion, subscribeAi, writeMessage, type NewsAi
} from '../newsAi';
import { Modal } from './Modal';

const RANGES = [{ k: '1', l: 'Ultime 24 ore', d: 1 }, { k: '3', l: 'Ultimi 3 giorni', d: 3 }, { k: '7', l: 'Ultimi 7 giorni', d: 7 }, { k: '30', l: 'Ultimi 30 giorni', d: 30 }];
const INDEX = [{ k: '0', l: 'Qualsiasi Raoul Index' }, { k: '40', l: 'Raoul Index ≥ 40' }, { k: '60', l: 'Raoul Index ≥ 60' }, { k: '75', l: 'Raoul Index ≥ 75' }];
const LANG: Record<string, string> = { it: 'Italiano', en: 'Inglese', zh: 'Cinese' };
const SENT_CLASS: Record<string, string> = { Fattuale: 'sent-fact', Hype: 'sent-hype', Critico: 'sent-crit', Allarmistico: 'sent-alarm' };
const fmt = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const BATCH = 15;
const GAP_MS = 7000; // ~8 richieste al minuto: sotto i limiti del free tier di Gemini

function IndexBadge({ v, big }: { v: number; big?: boolean }) {
  return <span className={`rindex ${big ? 'rindex-big' : ''}`} style={{ background: indexColor(v) }} title="Raoul Index (formula provvisoria)">{v}</span>;
}

interface Props { items: PromptTemplate[]; isAdmin: boolean; live: boolean; notify: (m: string) => void; onCreateContent: (n: NewsItem, ai?: NewsAi) => void }

export function NewsDashboard({ items: catalog, isAdmin, live, notify, onCreateContent }: Props) {
  const [data, setData] = useState<NewsFile | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [ai, setAi] = useState<Map<string, NewsAi>>(new Map());
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [src, setSrc] = useState('');
  const [range, setRange] = useState('7');
  const [minIdx, setMinIdx] = useState('0');
  const [entity, setEntity] = useState('');
  const [open, setOpen] = useState<NewsItem | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; note?: string } | null>(null);
  const running = useRef(false);

  useEffect(() => { loadNews().then(setData).catch((e) => { setErr(String(e?.message || e)); setData(null); }); }, []);
  useEffect(() => (live ? subscribeAi(setAi, (e) => notify(`Arricchimento non disponibile: ${e.message}`)) : undefined), [live, notify]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const idx = useMemo(() => new Map(items.map((n) => [n.id, raoulIndex(n, ai.get(n.id))])), [items, ai]);

  // Arricchimento in italiano delle notizie nuove (solo admin: usa la sua chiave Gemini). Dalla più recente.
  const todo = useMemo(() => items.filter((n) => !ai.has(n.id)), [items, ai]);
  useEffect(() => {
    if (!live || !isAdmin || !todo.length || running.current) return;
    running.current = true;
    const queue = [...todo];
    const total = queue.length;
    let done = 0, fails = 0;
    (async () => {
      while (queue.length) {
        const batch = queue.splice(0, BATCH);
        setProgress({ done, total });
        try { done += await enrichBatch(batch, catalog); fails = 0; } catch (e) {
          fails++;
          if (e instanceof RateLimited) { setProgress({ done, total, note: 'limite di Gemini raggiunto, riprovo tra un minuto' }); queue.unshift(...batch); await new Promise((r) => setTimeout(r, 60000)); }
          if (fails >= 3) { setProgress({ done, total, note: `interrotto (${e instanceof Error ? e.message : e}), riprende alla prossima apertura` }); running.current = false; return; }
        }
        await new Promise((r) => setTimeout(r, GAP_MS));
      }
      setProgress(null);
      running.current = false;
    })();
  }, [live, isAdmin, todo, catalog]);

  const srcs = useMemo(() => [...new Set(items.map((x) => x.source))].sort(), [items]);
  const visible = useMemo(() => {
    const since = Date.now() - (RANGES.find((r) => r.k === range)?.d ?? 7) * 864e5;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((x) => {
      const a = ai.get(x.id);
      return Date.parse(x.date) >= since && (!cat || a?.categories.includes(cat)) && (!src || x.source === src)
        && (idx.get(x.id) ?? 0) >= Number(minIdx) && (!entity || a?.entities.some((e) => e.name === entity))
        && words.every((w) => `${a?.titleIt ?? ''} ${a?.summary ?? ''} ${x.title} ${x.excerpt} ${x.source}`.toLowerCase().includes(w));
    });
  }, [items, ai, idx, q, cat, src, range, minIdx, entity]);

  const failed = (data?.report ?? []).filter((r) => !r.ok);
  if (data === undefined) return <p className="lead">Caricamento delle notizie…</p>;
  if (!data) return <p className="lead">{err ? `Notizie non disponibili (${err}).` : 'La prima raccolta non è ancora avvenuta.'}</p>;
  return <>
    <p className="lead">Aggiornato {fmt(data.updatedAt)} · {data.sources} fonti attive · raccolta ogni giorno alle 23:30 di New York (05:30 in Italia). Storico: 30 giorni.</p>
    {progress && <p className="news-progress">Traduzione e classificazione in italiano: {progress.done} di {progress.total}{progress.note ? `, ${progress.note}` : '…'}</p>}
    <div className="filters news-filters">
      <input className="news-search" type="search" placeholder="Cerca nelle notizie" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca nelle notizie" />
      <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Periodo">{RANGES.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
      <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria"><option value="">Tutte le categorie</option>{NEWS_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
      <select value={minIdx} onChange={(e) => setMinIdx(e.target.value)} aria-label="Raoul Index">{INDEX.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
      <select value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Fonte"><option value="">Tutte le fonti</option>{srcs.map((c) => <option key={c}>{c}</option>)}</select>
      {entity && <button className="tag tag-on" onClick={() => setEntity('')}>{entity} ✕</button>}
    </div>
    <p className="result-count">{visible.length} notizie</p>
    {visible.length === 0 ? <p className="empty">Nessuna notizia per questi filtri.</p> : (
      <div className="grid news-grid">
        {visible.map((x) => {
          const a = ai.get(x.id);
          const v = idx.get(x.id) ?? 0;
          return (
            <article key={x.id} className="card news-card">
              <div className="card-top">
                {(a?.categories.length ? a.categories : [x.category]).map((c) => <span key={c} className="badge badge-type">{c}</span>)}
                <span className="spacer" />
                {(x.coverage ?? 1) > 1 && <span className="meta">{x.coverage} fonti</span>}
                <time className="meta" dateTime={x.date}>{fmtDay(x.date)}</time>
                <IndexBadge v={v} />
              </div>
              <h3 className="card-title"><button className="news-title-btn" onClick={() => setOpen(x)}>{a?.titleIt || x.title}</button></h3>
              <div className="news-body">
                {x.image && <img className="news-img" src={x.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                {(a?.summary || x.excerpt) && <p className="card-desc">{a?.summary || x.excerpt}</p>}
              </div>
              <footer className="card-foot">
                <strong className="news-source">{x.source}</strong>
                <span className="spacer" />
                <button className="btn btn-ghost" onClick={() => setOpen(x)}>Dettaglio</button>
                <a className="btn btn-primary" href={x.url} target="_blank" rel="noopener noreferrer">Leggi →</a>
              </footer>
            </article>
          );
        })}
      </div>
    )}
    {failed.length > 0 && <details className="news-report"><summary>{failed.length} feed non raggiunti all'ultimo giro</summary>
      <ul>{failed.map((f) => <li key={f.feed}>{f.source}: {f.feed} ({f.error})</li>)}</ul></details>}
    {open && <Detail n={open} ai={ai.get(open.id)} all={items} aiMap={ai} index={idx.get(open.id) ?? 0} catalog={catalog} isAdmin={isAdmin} live={live} notify={notify}
      onClose={() => setOpen(null)} onOpen={setOpen} onEntity={(e) => { setEntity(e); setRange('30'); setOpen(null); }} onCreate={() => { onCreateContent(open, ai.get(open.id)); setOpen(null); }} />}
  </>;
}

function related(n: NewsItem, all: NewsItem[], ai: Map<string, NewsAi>): NewsItem[] {
  const same = n.cluster ? all.filter((x) => x.cluster === n.cluster && x.id !== n.id) : [];
  if (same.length >= 2) return same.slice(0, 3);
  const mine = new Set((ai.get(n.id)?.entities ?? []).map((e) => e.name.toLowerCase()));
  const t0 = Date.parse(n.date);
  const scored = all.filter((x) => x.id !== n.id && !same.includes(x) && Math.abs(Date.parse(x.date) - t0) < 4 * 864e5)
    .map((x) => ({ x, s: (ai.get(x.id)?.entities ?? []).filter((e) => mine.has(e.name.toLowerCase())).length }))
    .filter((o) => o.s >= 2).sort((a, b) => b.s - a.s).map((o) => o.x);
  return [...same, ...scored].slice(0, 3);
}

function Detail({ n, ai, all, aiMap, index, catalog, isAdmin, live, notify, onClose, onOpen, onEntity, onCreate }: {
  n: NewsItem; ai?: NewsAi; all: NewsItem[]; aiMap: Map<string, NewsAi>; index: number; catalog: PromptTemplate[]; isAdmin: boolean; live: boolean; notify: (m: string) => void;
  onClose: () => void; onOpen: (n: NewsItem) => void; onEntity: (e: string) => void; onCreate: () => void;
}) {
  const [op, setOp] = useState('');
  const [opSaved, setOpSaved] = useState<number | null>(null);
  const [opEdit, setOpEdit] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'whatsapp' | 'email'; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    setOp(''); setOpSaved(null); setOpEdit(false); setMsg(null);
    if (live) loadOpinion(n.id).then((o) => { if (o) { setOp(o.text); setOpSaved(o.updatedAt); } else setOpEdit(true); }).catch(() => setOpEdit(true));
  }, [n.id, live]);
  const rel = useMemo(() => related(n, all, aiMap), [n, all, aiMap]);
  const save = async () => {
    try { await saveOpinion(n.id, op.trim()); setOpSaved(Date.now()); setOpEdit(false); notify('Opinione salvata'); } catch { notify('Salvataggio non riuscito'); }
  };
  const gen = useCallback(async (kind: 'whatsapp' | 'email') => {
    setBusy(kind);
    try { setMsg({ kind, text: await writeMessage(kind, n, ai, catalog) }); } catch (e) { notify(`Generazione non riuscita: ${e instanceof Error ? e.message : e}`); }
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
          <IndexBadge v={index} big />
        </div>
        {ai?.titleIt && ai.titleIt !== n.title && <p className="meta">Titolo originale: {n.title}</p>}
        <p>{ai?.summary || n.excerpt || 'Riassunto non disponibile.'}</p>
        <dl className="detail-meta">
          <div><dt>Categorie</dt><dd>{ai?.categories.length ? ai.categories.map((c) => <span key={c} className="badge badge-type">{c}</span>) : <span className="meta">in elaborazione</span>}</dd></div>
          <div><dt>Copertura</dt><dd>{(n.coverage ?? 1) > 1 ? `Ripresa da ${n.coverage} fonti nelle ultime 24 ore` : 'Solo questa fonte nelle ultime 24 ore'}</dd></div>
          <div><dt>Tono</dt><dd>{ai ? <span className={`sent ${SENT_CLASS[ai.sentiment] ?? ''}`}>{ai.sentiment}</span> : <span className="meta">in elaborazione</span>}</dd></div>
          <div><dt>Pubblicata</dt><dd>{fmt(n.date)}</dd></div>
          <div><dt>Lettura</dt><dd>{n.readMin ? `${n.readMin} min` : 'n.d.'}</dd></div>
          <div><dt>Lingua originale</dt><dd>{LANG[n.lang ?? ''] ?? (n.lang || 'n.d.')}</dd></div>
          <div><dt>Fonte</dt><dd>{n.source} · {n.category}</dd></div>
          <div><dt>Raoul Index</dt><dd>{index} su 100 <span className="meta">(formula provvisoria)</span></dd></div>
        </dl>
      </section>

      <section className="detail-area">
        <h3 className="detail-area-title">2 · Intelligenza</h3>
        <h4 className="detail-sub">Punti chiave</h4>
        {ai?.tldr.length ? <ul className="tldr">{ai.tldr.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="meta">In elaborazione.</p>}
        <h4 className="detail-sub">Entità e tag</h4>
        {ai?.entities.length ? <div className="tags">{ai.entities.map((e) => <button key={e.name} className="tag" title={`${e.type}: filtra lo storico`} onClick={() => onEntity(e.name)}>{e.name} <span className="ent-type">{e.type}</span></button>)}</div> : <p className="meta">In elaborazione.</p>}
        <h4 className="detail-sub">Notizie correlate</h4>
        {rel.length ? <ul className="related">{rel.map((r) => <li key={r.id}><button className="link-btn" onClick={() => onOpen(r)}>{aiMap.get(r.id)?.titleIt || r.title}</button> <span className="meta">· {r.source}, {fmtDay(r.date)}</span></li>)}</ul>
          : <p className="meta">Nessun altro articolo sullo stesso evento.</p>}
      </section>

      <section className="detail-area">
        <h3 className="detail-area-title">3 · Azione</h3>
        <div className="detail-actions">
          <button className="btn btn-ghost" onClick={onCreate}>Crea un contenuto</button>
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
        {opEdit && isAdmin ? <>
          <textarea className="opinion" rows={5} value={op} onChange={(e) => setOp(e.target.value)} placeholder="Il tuo punto di vista sulla notizia (minimo 150 caratteri)" />
          <div className="modal-actions">
            <span className={`meta ${len < OPINION_MIN ? 'warn' : ''}`}>{len} / {OPINION_MIN} caratteri minimi</span>
            <span className="spacer" />
            {opSaved && <button className="btn btn-ghost" onClick={() => { setOpEdit(false); loadOpinion(n.id).then((o) => o && setOp(o.text)); }}>Annulla</button>}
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
      </section>
    </Modal>
  );
}

export function SocialCabin({ n, ai, onBack }: { n: NewsItem | null; ai?: NewsAi; onBack: () => void }) {
  return <>
    <p className="lead">Cabina social: qui creerai i contenuti a partire dalle notizie. Sezione in preparazione.</p>
    {n && <article className="card news-card"><h3 className="card-title">{ai?.titleIt || n.title}</h3><p className="card-desc">{ai?.summary || n.excerpt}</p><footer className="card-foot"><strong className="news-source">{n.source}</strong><span className="spacer" /><a className="btn btn-primary" href={n.url} target="_blank" rel="noopener noreferrer">Leggi →</a></footer></article>}
    <div><button className="btn btn-ghost" onClick={onBack}>← Torna alla Dashboard</button></div>
  </>;
}
