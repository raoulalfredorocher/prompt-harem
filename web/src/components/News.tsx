import { Fragment, useEffect, useState } from 'react';
import { SOURCES, SOURCES_HEAD } from '../news-sources';
import { Modal } from './Modal';
import { deleteSource, saveSource, seedSourcesOnce, subscribeSources, type SourceRow } from '../newsStore';

const STATIC: SourceRow[] = SOURCES.map((cells, i) => ({ id: `static-${i}`, order: i + 1, cells }));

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
  useEffect(() => {
    if (!live) return;
    if (canDelete) seedSourcesOnce().catch((e) => notify(`Fonti non caricate: ${e instanceof Error ? e.message : e}`));
    return subscribeSources(setRows, (e) => notify(`Fonti non disponibili: ${e.message}`));
  }, [live, canDelete, notify]);
  const addRow = () => {
    const order = rows.reduce((m, r) => Math.max(m, r.order), 0) + 1;
    setEditing({ id: '', order, cells: [String(order), '', '', '', '', '', '', ''] });
  };
  const remove = async (r: SourceRow) => {
    if (!confirm(`Eliminare la fonte "${r.cells[2]}"?`)) return;
    try { await deleteSource(r.id); notify('Fonte eliminata'); } catch { notify('Eliminazione non riuscita'); }
  };
  const save = async () => {
    if (!editing) return;
    try { await saveSource(editing); notify('Fonte salvata'); setEditing(null); } catch { notify('Salvataggio non riuscito'); }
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
              <p className="lead">Tabella 2 — Intelligenza Artificiale: {rows.length} fonti automatiche.</p>
              {live && canEdit && <button className="btn btn-primary" onClick={addRow}>+ Aggiungi fonte</button>}
            </div>
            <div className="choose-table-wrap sources-table">
              <table className="choose-table">
                <thead><tr>{SOURCES_HEAD.map((h) => <th key={h}>{h}</th>)}{live && canEdit && <th />}</tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id}>
                    {r.cells.map((c, j) => <td key={j}>{j === 4 ? <Linked text={c} /> : j === 2 ? <strong>{c}</strong> : c}</td>)}
                    {live && canEdit && <td className="row-actions">
                      <button className="icon-btn" onClick={() => setEditing({ ...r, cells: [...r.cells] })} aria-label="Modifica">✎</button>
                      {canDelete && <button className="icon-btn" onClick={() => remove(r)} aria-label="Elimina">🗑</button>}
                    </td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </> : <p className="lead">Sezione in preparazione.</p>}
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
          <div className="modal-actions">
            <span className="spacer" />
            <button className="btn btn-ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="btn btn-primary" disabled={!editing.cells[2].trim()} onClick={save}>Salva</button>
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
