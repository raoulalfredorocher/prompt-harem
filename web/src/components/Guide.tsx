import { useState } from 'react';
import { FRAMEWORKS_GUIDE, RULES, type Framework } from '../guide-data';

const TINTS = ['#ece9f8', '#dff0e7', '#fce8da', '#e3eefa', '#f6e3ec', '#f2f0d9'];
const INKS = ['#5a4fa0', '#2e6a52', '#985230', '#3a5f8a', '#8a3d62', '#6b6330'];

function Diagram({ f }: { f: Framework }) {
  const n = f.parts.length;
  const w = 112;
  const gap = 14;
  const width = n * w + (n - 1) * gap;
  const loop = f.id === 'ReAct';
  return (
    <svg className="fw-diagram" viewBox={`0 0 ${width} ${loop ? 118 : 92}`} role="img" aria-label={`Struttura di ${f.name}: ${f.parts.map((p) => p.label).join(', ')}`}>
      {f.parts.map((p, i) => {
        const x = i * (w + gap);
        return (
          <g key={p.label}>
            <rect x={x} y={4} width={w} height={84} rx={16} fill={TINTS[i % TINTS.length]} />
            <text x={x + w / 2} y={44} textAnchor="middle" fontSize={26} fontWeight={700} fill={INKS[i % INKS.length]} fontFamily="Bricolage Grotesque, sans-serif">{p.key}</text>
            <text x={x + w / 2} y={70} textAnchor="middle" fontSize={12.5} fill="#2d3142" fontFamily="Figtree, sans-serif">{p.label}</text>
            {i < n - 1 && <path d={`M${x + w + 3} 46 l8 0`} stroke="#b9bcc7" strokeWidth={2} strokeLinecap="round" />}
          </g>
        );
      })}
      {loop && <path d={`M${width - 56} 92 C ${width - 56} 114, 56 114, 56 92`} fill="none" stroke="#b9bcc7" strokeWidth={2} strokeDasharray="4 4" markerEnd="url(#arr)" />}
      <defs><marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10z" fill="#b9bcc7" /></marker></defs>
    </svg>
  );
}

export function Guide() {
  const [active, setActive] = useState(FRAMEWORKS_GUIDE[0].id);
  const f = FRAMEWORKS_GUIDE.find((x) => x.id === active)!;
  return (
    <div className="guide">
      <section className="guide-block">
        <h1 className="guide-title">Prompt engineering</h1>
        <p className="lead">Le regole che valgono sempre, poi i framework per dare forma ai prompt. Un framework è un promemoria: scegli quello che copre ciò che serve al compito.</p>
        <div className="rules">
          {RULES.map((r, i) => (
            <div key={r.title} className="rule">
              <span className="rule-dot" style={{ background: TINTS[i % TINTS.length], color: INKS[i % INKS.length] }}>{i + 1}</span>
              <div><strong>{r.title}.</strong> {r.text}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="guide-block">
        <h2 className="guide-sub">Framework</h2>
        <div className="fw-tabs" role="tablist">
          {FRAMEWORKS_GUIDE.map((x) => (
            <button key={x.id} role="tab" aria-selected={x.id === active} className="type-tab" onClick={() => setActive(x.id)}>{x.name}</button>
          ))}
        </div>
        <article className="fw-card">
          <header>
            <h3>{f.name}</h3>
            <span className="fw-full">{f.full}</span>
          </header>
          <p>{f.summary}</p>
          <Diagram f={f} />
          <dl className="fw-parts">
            {f.parts.map((p) => (
              <div key={p.label}><dt>{p.label}</dt><dd>{p.hint}</dd></div>
            ))}
          </dl>
          <p className="fw-when"><strong>Quando usarlo:</strong> {f.when}</p>
          <div className="fw-example">
            <span className="field-label">Esempio</span>
            <pre className="preview">{f.example}</pre>
          </div>
        </article>
        <p className="field-hint">Qual è il migliore? Nessuno in assoluto. Per testi a un pubblico usa CO-STAR, per procedure RISEN, per richieste rapide RTF o TAG, per agenti ReAct. Con i modelli recenti contano più chiarezza ed esempi che l'acronimo scelto.</p>
      </section>
    </div>
  );
}
