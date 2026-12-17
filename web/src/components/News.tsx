import { Fragment, useState } from 'react';
import { SOURCES, SOURCES_HEAD } from '../news-sources';

function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return <>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a> : <Fragment key={i}>{p}</Fragment>))}</>;
}

// Struttura del percorso "Raoul News AI 24": i contenuti verranno definiti in seguito.
const STEPS = ['Le fonti', 'Dashboard di notizie', 'Raoul News AI 24'];

export function News() {
  const [i, setI] = useState(0);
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
            <p className="lead">Tabella 2 — Intelligenza Artificiale: {SOURCES.length} fonti automatiche.</p>
            <div className="choose-table-wrap sources-table">
              <table className="choose-table">
                <thead><tr>{SOURCES_HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>{SOURCES.map((r) => <tr key={r[0]}>{r.map((c, j) => <td key={j}>{j === 4 ? <Linked text={c} /> : j === 2 ? <strong>{c}</strong> : c}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </> : <p className="lead">Sezione in preparazione.</p>}
        </section>
      </div>
      <div className="pager">
        {i > 0 ? <button className="btn btn-ghost" onClick={() => go(i - 1)}>← {STEPS[i - 1]}</button> : <span />}
        {i < STEPS.length - 1 && <button className="btn btn-primary" onClick={() => go(i + 1)}>Avanti: {STEPS[i + 1]} →</button>}
      </div>
    </div>
  );
}
