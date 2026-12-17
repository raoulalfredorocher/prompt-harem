import { Fragment, useEffect, useMemo, useState } from 'react';
import { SOURCES, SOURCES_HEAD } from '../news-sources';
import { Modal } from './Modal';
import { deleteSource, loadNews, saveSource, seedSourcesOnce, subscribeSources, type NewsFile, type SourceRow } from '../newsStore';
import SELECTION from '../../../news/selection.json';

const PICK = new Map(SELECTION.sources.map((x) => [x.n, x]));
const STATIC: SourceRow[] = SOURCES.map((cells, i) => ({ id: `static-${i}`, order: i + 1, cells, collect: PICK.has(i + 1), feeds: PICK.get(i + 1)?.feeds ?? [] }));

function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return <>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a> : <Fragment key={i}>{p}</Fragment>))}</>;
}

// Struttura del percorso "Raoul News AI 24": i contenuti verranno definiti in seguito.
const STEPS = ['Le fonti', 'Dashboard di notizie', 'Raoul News AI 24'];

export function News({ live, canEdit, canDelete, notify }: { live: boolean; canEdit: boolean; canDelete: boolean; notify: (m: string) => void }) {
  const [i, setI] = useState(0);
  const [rows, setRows] = useState<SourceRow[]>(live ? [] : STATIC);
  const [editing, setEditing] = useState<SourceRow | null>(null);
  const [onlyActive, setOnlyActive] = useState(false);
  const active = rows.filter((r) => r.collect).length;
  const shown = onlyActive ? rows.filter((r) => r.collect) : rows;
  useEffect(() => {
    if (!live) return;
    if (canDelete) seedSourcesOnce().catch((e) => notify(`Fonti non caricate: ${e instanceof Error ? e.message : e}`));
    return subscribeSources(setRows, (e) => notify(`Fonti non disponibili: ${e.message}`));
  }, [live, canDelete, notify]);
  const addRow = () => {
    const order = rows.reduce((m, r) => Math.max(m, r.order), 0) + 1;
    setEditing({ id: '', order, cells: [String(order), '', '', '', '', '', '', ''], collect: false, feeds: [], filterAI: false });
  };
  const remove = async (r: SourceRow) => {
    if (!confirm(`Eliminare la fonte "${r.cells[2]}"?`)) return;
    try { await deleteSource(r.id); notify('Fonte eliminata'); } catch { notify('Eliminazione non riuscita'); }
  };
  const save = async () => {
    if (!editing) return;
    try { await saveSource(editing); notify('Fonte salvata'); setEditing(null); } catch { notify('Salvataggio non riuscito'); }
  };
  const toggle = async (r: SourceRow) => {
    try { await saveSource({ ...r, collect: !r.collect }); notify(r.collect ? 'Fonte esclusa dalla raccolta' : 'Fonte attiva per la raccolta'); } catch { notify('Salvataggio non riuscito'); }
  };
  const go = (n: number) => { setI(n); window.scrollTo({ top: 0 }); };
  return (
    <div className="guide-wrap">
      <h1 className="guide-title">Raoul News AI 24</h1>
      <nav className="sub-nav" aria-label="Passi">
        {STEPS.map((s, j) => (
          <button key={s} aria-current={i === j ? 'page' : undefined} onClick={() => go(j)}>{j + 1}. {s}</button>
        ))}
      </nav>
      <div className="guide">
        <section className="guide-block">
          <h2 className="guide-sub">{STEPS[i]}</h2>
          {i === 0 ? <>
            <div className="sources-head">
              <p className="lead">Tabella 2 — Intelligenza Artificiale: {rows.length} fonti, <strong>{active} attive per la raccolta</strong> giornaliera.</p>
              <span className="spacer" />
              <label className="check chip-check"><input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} /> Solo attive</label>
              {live && canEdit && <button className="btn btn-primary" onClick={addRow}>+ Aggiungi fonte</button>}
            </div>
            <div className="choose-table-wrap sources-table">
              <table className="choose-table">
                <thead><tr><th title="Attiva per la raccolta giornaliera">Raccolta</th>{SOURCES_HEAD.map((h) => <th key={h}>{h}</th>)}{live && canEdit && <th />}</tr></thead>
                <tbody>{shown.map((r) => (
                  <tr key={r.id} className={r.collect ? 'row-active' : undefined}>
                    <td className="collect-cell">
                      <input type="checkbox" checked={!!r.collect} disabled={!live || !canEdit || (!r.collect && !r.feeds?.length)} onChange={() => toggle(r)}
                        title={!r.collect && !r.feeds?.length ? 'Aggiungi prima un feed RSS/Atom (✎)' : r.collect ? 'Escludi dalla raccolta' : 'Attiva per la raccolta'} aria-label={`Raccolta: ${r.cells[2]}`} />
                    </td>
                    {r.cells.map((c, j) => <td key={j}>{j === 4 ? <Linked text={c} /> : j === 2 ? <strong>{c}</strong> : c}</td>)}
                    {live && canEdit && <td className="row-actions">
                      <button className="icon-btn" onClick={() => setEditing({ ...r, cells: [...r.cells] })} aria-label="Modifica">✎</button>
                      {canDelete && <button className="icon-btn" onClick={() => remove(r)} aria-label="Elimina">🗑</button>}
                    </td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </> : i === 1 ? <Dashboard /> : <p className="lead">Sezione in preparazione.</p>}
        </section>
      </div>
      {editing && (
        <Modal title={editing.id ? 'Modifica fonte' : 'Nuova fonte'} onClose={() => setEditing(null)} wide>
          <div className="source-form">
            {SOURCES_HEAD.map((h, j) => (
              <label key={h} className="field">
                <span className="field-label">{h}</span>
                {j === 4 || j === 7
                  ? <textarea rows={2} value={editing.cells[j]} onChange={(e) => { const c = [...editing.cells]; c[j] = e.target.value; setEditing({ ...editing, cells: c }); }} />
                  : <input value={editing.cells[j]} onChange={(e) => { const c = [...editing.cells]; c[j] = e.target.value; setEditing({ ...editing, cells: c }); }} />}
              </label>
            ))}
          </div>
          <div className="source-collect">
            <label className="check"><input type="checkbox" checked={!!editing.collect} onChange={(e) => setEditing({ ...editing, collect: e.target.checked })} /> Attiva per la raccolta giornaliera</label>
            <label className="check"><input type="checkbox" checked={!!editing.filterAI} onChange={(e) => setEditing({ ...editing, filterAI: e.target.checked })} /> Tieni solo le notizie sull'AI (per testate generaliste)</label>
            <label className="field">
              <span className="field-label">Feed RSS/Atom letti dalla raccolta (uno per riga)</span>
              <textarea rows={3} value={(editing.feeds ?? []).join('\n')} onChange={(e) => setEditing({ ...editing, feeds: e.target.value.split('\n') })} placeholder="https://esempio.com/feed/" />
            </label>
          </div>
          <div className="modal-actions">
            <span className="spacer" />
            <button className="btn btn-ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="btn btn-primary" disabled={!editing.cells[2].trim() || (!!editing.collect && !(editing.feeds ?? []).some((u) => /^https?:\/\//.test(u.trim())))} onClick={save}>Salva</button>
          </div>
        </Modal>
      )}
      <div className="pager">
        {i > 0 ? <button className="btn btn-ghost" onClick={() => go(i - 1)}>← {STEPS[i - 1]}</button> : <span />}
        {i < STEPS.length - 1 && <button className="btn btn-primary" onClick={() => go(i + 1)}>Avanti: {STEPS[i + 1]} →</button>}
      </div>
    </div>
  );
}

const RANGES = [{ k: '1', l: 'Ultime 24 ore', d: 1 }, { k: '3', l: 'Ultimi 3 giorni', d: 3 }, { k: '7', l: 'Ultimi 7 giorni', d: 7 }, { k: '30', l: 'Ultimi 30 giorni', d: 30 }];
const fmt = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const tint = (c: string) => /lab/i.test(c) ? 'type-prompt' : /istitut|paper/i.test(c) ? 'type-skill' : /testate/i.test(c) ? 'type-capability' : /blog|newsletter|substack/i.test(c) ? 'type-system' : 'type-agent';

function Dashboard() {
  const [data, setData] = useState<NewsFile | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [src, setSrc] = useState('');
  const [range, setRange] = useState('7');
  useEffect(() => { loadNews().then(setData).catch((e) => { setErr(String(e?.message || e)); setData(null); }); }, []);
  const items = data?.items ?? [];
  const cats = useMemo(() => [...new Set(items.map((x) => x.category))].sort(), [items]);
  const srcs = useMemo(() => [...new Set(items.map((x) => x.source))].sort(), [items]);
  const visible = useMemo(() => {
    const since = Date.now() - (RANGES.find((r) => r.k === range)?.d ?? 7) * 864e5;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((x) => Date.parse(x.date) >= since && (!cat || x.category === cat) && (!src || x.source === src)
      && words.every((w) => `${x.title} ${x.excerpt} ${x.source}`.toLowerCase().includes(w)));
  }, [items, q, cat, src, range]);
  const failed = (data?.report ?? []).filter((r) => !r.ok);
  if (data === undefined) return <p className="lead">Caricamento delle notizie…</p>;
  if (!data) return <p className="lead">{err ? `Notizie non disponibili (${err}).` : 'La prima raccolta non è ancora avvenuta: le notizie compaiono qui dopo il primo giro del job giornaliero.'}</p>;
  return <>
    <p className="lead">Aggiornato {fmt(data.updatedAt)} · {data.sources} fonti attive · {data.added} nuove all'ultimo giro · raccolta ogni giorno alle 23:30 di New York (05:30 in Italia).</p>
    <div className="filters news-filters">
      <input className="news-search" type="search" placeholder="Cerca nelle notizie" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca nelle notizie" />
      <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Periodo">{RANGES.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
      <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria"><option value="">Tutte le categorie</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
      <select value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Fonte"><option value="">Tutte le fonti</option>{srcs.map((c) => <option key={c}>{c}</option>)}</select>
    </div>
    <p className="result-count">{visible.length} notizie</p>
    {visible.length === 0 ? <p className="empty">Nessuna notizia per questi filtri.</p> : (
      <div className="grid news-grid">
        {visible.map((x) => (
          <article key={x.id} className={`card news-card ${tint(x.category)}`}>
            <div className="card-top">
              <span className="badge badge-type">{x.category}</span>
              <span className="card-category">{x.market}</span>
              <span className="spacer" />
              <time className="meta" dateTime={x.date}>{fmtDay(x.date)}</time>
            </div>
            <h3 className="card-title"><a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a></h3>
            <div className="news-body">
              {x.image && <img className="news-img" src={x.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              {x.excerpt && <p className="card-desc">{x.excerpt}</p>}
            </div>
            <footer className="card-foot">
              <strong className="news-source">{x.source}</strong>
              <span className="spacer" />
              <a className="btn btn-primary" href={x.url} target="_blank" rel="noopener noreferrer">Leggi →</a>
            </footer>
          </article>
        ))}
      </div>
    )}
    {failed.length > 0 && <details className="news-report"><summary>{failed.length} feed non raggiunti all'ultimo giro</summary>
      <ul>{failed.map((f) => <li key={f.feed}>{f.source}: {f.feed} ({f.error})</li>)}</ul></details>}
  </>;
}
