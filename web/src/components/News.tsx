import { Fragment, useEffect, useState } from 'react';
import { SOURCES, SOURCES_HEAD } from '../news-sources';
import { Modal } from './Modal';
import { deleteSource, saveSource, seedSourcesOnce, subscribeSources, type NewsItem, type SourceRow } from '../newsStore';
import type { NewsAi } from '../newsAi';
import type { PromptTemplate } from '../../../shared/core';
import { NewsDashboard, NewsDigestView, TopNews } from './NewsDashboard';
import { SocialCabin } from './SocialCabin';
import { sendToCabin } from '../social';
import SELECTION from '../../../news/selection.json';

const PICK = new Map(SELECTION.sources.map((x) => [x.n, x]));
/** Gli account X si leggono con Apify: non hanno un feed. */
const isX = (cells: string[]) => /^X \/ Twitter/.test(cells[1] ?? '') && /x\.com\/[A-Za-z0-9_]+/.test(cells[4] ?? '');
const STATIC: SourceRow[] = SOURCES.map((cells, i) => ({ id: `static-${i}`, order: i + 1, cells, collect: PICK.has(i + 1), feeds: PICK.get(i + 1)?.feeds ?? [] }));

function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return <>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a> : <Fragment key={i}>{p}</Fragment>))}</>;
}

// Struttura del percorso "Raoul News AI 24": i contenuti verranno definiti in seguito.
const STEPS = ['Le fonti', 'Dashboard di notizie', 'Raoul News AI 24', 'Cabina social', 'Resoconto'];

export function News({ live, canEdit, canDelete, notify, items }: { live: boolean; canEdit: boolean; canDelete: boolean; notify: (m: string) => void; items: PromptTemplate[] }) {
  // Admin: tutti i passi. Lettori ed editor: solo il passo 3 "Raoul News AI 24".
  const visible = canDelete ? STEPS.map((_, j) => j) : [2];
  const [i, setI] = useState(visible[0]);
  const [focus, setFocus] = useState<{ step: number; id: string } | null>(null);
  const jump = (step: number, id: string) => { setFocus({ step, id }); go(step); };
  const toCabin = async (n: NewsItem, ai: NewsAi | undefined, opinion: string) => {
    try { await sendToCabin(n, ai, opinion); go(3); } catch { notify('Invio alla Cabina social non riuscito'); }
  };
  const [rows, setRows] = useState<SourceRow[]>(live ? [] : STATIC);
  const [editing, setEditing] = useState<SourceRow | null>(null);
  const [onlyActive, setOnlyActive] = useState(false);
  const active = rows.filter((r) => r.collect).length;
  const shown = onlyActive ? rows.filter((r) => r.collect) : rows;
  useEffect(() => {
    if (!live || !canDelete) return;
    seedSourcesOnce().catch((e) => notify(`Fonti non caricate: ${e instanceof Error ? e.message : e}`));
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
        {visible.length > 1 && visible.map((j) => (
          <button key={STEPS[j]} aria-current={i === j ? 'page' : undefined} onClick={() => go(j)}>{j + 1}. {STEPS[j]}</button>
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
                      <input type="checkbox" checked={!!r.collect} disabled={!live || !canEdit || (!r.collect && !r.feeds?.length && !isX(r.cells))} onChange={() => toggle(r)}
                        title={!r.collect && !r.feeds?.length && !isX(r.cells) ? 'Aggiungi prima un feed RSS/Atom (✎)' : r.collect ? 'Escludi dalla raccolta' : 'Attiva per la raccolta'} aria-label={`Raccolta: ${r.cells[2]}`} />
                    </td>
                    {r.cells.map((c, j) => <td key={j}>{j === 4 ? <Linked text={c} /> : j === 2 ? <strong>{c}</strong> : c}</td>)}
                    {live && canEdit && <td className="row-actions">
                      <button className="icon-btn" onClick={() => setEditing({ ...r, cells: [...r.cells] })} aria-label={`Modifica ${r.cells[2]}`}>✎</button>
                      {canDelete && <button className="icon-btn" onClick={() => remove(r)} aria-label={`Elimina ${r.cells[2]}`}>🗑</button>}
                    </td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </> : i === 1 ? <NewsDashboard items={items} isAdmin={canDelete} live={live} notify={notify} openId={focus?.step === 1 ? focus.id : undefined} onGoTop={(id) => jump(2, id)} />
            : i === 2 ? <TopNews items={items} isAdmin={canDelete} live={live} notify={notify} openId={focus?.step === 2 ? focus.id : undefined} onGoDash={visible.includes(1) ? (id) => jump(1, id) : undefined} onCreateContent={toCabin} />
            : i === 3 ? <SocialCabin catalog={items} notify={notify} onGoNews={() => go(2)} />
            : i === 4 ? <NewsDigestView items={items} isAdmin={canDelete} live={live} notify={notify} onGoTop={(id) => jump(2, id)} /> : <p className="lead">Sezione in preparazione.</p>}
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
            <button className="btn btn-primary" disabled={!editing.cells[2].trim() || (!!editing.collect && !isX(editing.cells) && !(editing.feeds ?? []).some((u) => /^https?:\/\//.test(u.trim())))} onClick={save}>Salva</button>
          </div>
        </Modal>
      )}
      <div className="pager">
        {visible.length > 1 && <>
          {i > 0 ? <button className="btn btn-ghost" onClick={() => go(i - 1)}>← {STEPS[i - 1]}</button> : <span />}
          {i < STEPS.length - 1 && <button className="btn btn-primary" onClick={() => go(i + 1)}>Avanti: {STEPS[i + 1]} →</button>}
        </>}
      </div>
    </div>
  );
}

