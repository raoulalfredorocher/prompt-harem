import { useState } from 'react';
import { FRAMEWORKS_GUIDE, RULES, type Framework } from '../guide-data';
import { RICH } from '../guide-examples';
import type { PromptTemplate } from '../../../shared/core';
import { TOPICS, type Topic } from '../topics';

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

function FrameworkPage({ items, onOpen }: { items: PromptTemplate[]; onOpen: (p: PromptTemplate) => void }) {
  const [active, setActive] = useState(FRAMEWORKS_GUIDE[0].id);
  const f = FRAMEWORKS_GUIDE.find((x) => x.id === active)!;
  const r = RICH[f.id];
  const related = items.filter((p) => p.framework === f.id);
  return (
    <div className="guide">
      <section className="guide-block">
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
          {r && <p>{r.how}</p>}
          <div className="fw-procon">
            <p><strong>Quando usarlo:</strong> {f.when}</p>
            {r && <p><strong>Punto di forza:</strong> {r.pro}</p>}
            {r && <p><strong>Limite:</strong> {r.con}</p>}
          </div>
          <div className="fw-example">
            <span className="field-label">Esempio reale</span>
            {r && <p className="field-hint">{r.scenario}</p>}
            <pre className="preview">{r ? r.example : f.example}</pre>
          </div>
          <div className="fw-related">
            <span className="field-label">I tuoi template {f.name}</span>
            {related.length ? (
              <div className="fw-related-list">
                {related.map((p) => (
                  <button key={p.id} className="fw-related-item" onClick={() => onOpen(p)}>
                    <strong>{p.title}</strong>
                    {p.description && <span>{p.description}</span>}
                  </button>
                ))}
              </div>
            ) : (
              <p className="field-hint">Nessun template del catalogo usa ancora {f.name}.</p>
            )}
          </div>
        </article>

      </section>

      <section className="guide-block">
        <h2 className="guide-sub">Quale framework scegliere</h2>
        <p className="lead">Nessun framework è migliore in assoluto: conta il tipo di compito. Con i modelli recenti chiarezza ed esempi pesano più dell'acronimo, quindi usa la tabella come punto di partenza.</p>
        <div className="choose-table-wrap">
          <table className="choose-table">
            <thead>
              <tr><th>Se devi…</th><th>Usa</th><th>Perché</th><th>Esempio tipico</th></tr>
            </thead>
            <tbody>
              {CHOICES.map((c) => (
                <tr key={c.need}>
                  <td>{c.need}</td>
                  <td><button className="tag tag-on" onClick={() => { setActive(c.fw); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{c.fw}</button></td>
                  <td>{c.why}</td>
                  <td className="muted">{c.ex}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="combo">
          <strong>Si possono combinare.</strong> Un prompt reale spesso unisce più tecniche: struttura RISEN, qualche esempio Few-shot e una richiesta di ragionamento CoT per i passaggi difficili.
        </div>
      </section>
    </div>
  );
}

const CHOICES = [
  { need: 'Fare una richiesta veloce e ripetitiva', fw: 'RTF', why: 'Tre elementi, si scrive in un minuto', ex: 'Riassumi questo report in 5 punti per il management' },
  { need: 'Eseguire una procedura con più fasi', fw: 'RISEN', why: 'Passi ordinati e vincoli espliciti rendono il risultato verificabile', ex: 'Valutare un\'offerta rispetto al capitolato' },
  { need: 'Scrivere per un pubblico preciso', fw: 'CO-STAR', why: 'Separa stile, tono e pubblico', ex: 'Email ai dipendenti, post LinkedIn, comunicato' },
  { need: 'Esplorare più idee e scegliere', fw: 'CRISPE', why: 'Chiede varianti diverse tra loro', ex: 'Titoli, slogan, nomi di progetto' },
  { need: 'Produrre un testo giudicato con un criterio', fw: 'RACE', why: "L'aspettativa dichiarata guida la qualità", ex: 'Stato di avanzamento per lo sponsor' },
  { need: 'Replicare un formato che hai già', fw: 'CARE', why: "L'esempio vale più della descrizione", ex: 'Schede impianto, descrizioni di prodotto' },
  { need: 'Dare un comando in un\'automazione', fw: 'TAG', why: 'Compatto e leggibile', ex: 'Correggi e accorcia una bozza di email' },
  { need: 'Fare un compito in cui conta il perché', fw: 'APE', why: 'Lo scopo risolve le ambiguità', ex: 'Analisi dei rischi per il comitato' },
  { need: 'Costruire un agente con strumenti', fw: 'ReAct', why: 'Alterna ragionamento e azioni su dati reali', ex: 'Assistente che cerca nei manuali e apre ticket' },
  { need: 'Risolvere calcoli o decisioni complesse', fw: 'CoT', why: 'I passaggi intermedi riducono gli errori', ex: 'Confronto tra offerte con scenari' },
  { need: 'Classificare o estrarre dati in formato rigido', fw: 'Few-shot', why: 'Gli esempi fissano lo schema meglio delle regole', ex: 'Categoria e priorità delle richieste in JSON' }
];

function Flow({ steps }: { steps: string[] }) {
  return <Diagram f={{ id: 'flow', name: '', full: '', summary: '', when: '', example: '', parts: steps.map((st, i) => ({ key: String(i + 1), label: st, hint: '' })) }} />;
}

function TopicPage({ t }: { t: Topic }) {
  return (
    <div className="guide">
      <p className="lead">{t.intro}</p>
      {t.cards.map((c) => (
        <article key={c.name} className="fw-card">
          <header><h3>{c.name}</h3></header>
          <p>{c.what}</p>
          {c.steps && <Flow steps={c.steps} />}
          {(c.when || c.pro || c.con) && (
            <div className="fw-procon">
              {c.when && <p><strong>Quando usarla:</strong> {c.when}</p>}
              {c.pro && <p><strong>Punto di forza:</strong> {c.pro}</p>}
              {c.con && <p><strong>Limite:</strong> {c.con}</p>}
            </div>
          )}
          {c.before && (
            <div className="before-after">
              <div><span className="ba-label ba-bad">Prima</span><pre className="preview">{c.before}</pre></div>
              <div><span className="ba-label ba-good">Dopo</span><pre className="preview">{c.after}</pre></div>
            </div>
          )}
          {c.why && <p><strong>Perché funziona:</strong> {c.why}</p>}
          {c.example && (
            <div className="fw-example">
              <span className="field-label">Esempio reale</span>
              {c.scenario && <p className="field-hint">{c.scenario}</p>}
              <pre className="preview">{c.example}</pre>
            </div>
          )}
        </article>
      ))}
      {t.note && <div className="combo"><strong>Da ricordare.</strong> {t.note}</div>}
    </div>
  );
}

export function Guide({ items, onOpen }: { items: PromptTemplate[]; onOpen: (p: PromptTemplate) => void }) {
  const [page, setPage] = useState('frameworks');
  const topic = TOPICS.find((t) => t.id === page);
  return (
    <div className="guide-wrap">
      <h1 className="guide-title">Prompt engineering</h1>
      <nav className="sub-nav" aria-label="Argomenti">
        {[{ id: 'frameworks', label: 'Framework e regole' }, ...TOPICS].map((t) => (
          <button key={t.id} aria-current={page === t.id ? 'page' : undefined} onClick={() => { setPage(t.id); window.scrollTo({ top: 0 }); }}>{t.label}</button>
        ))}
      </nav>
      {topic ? <TopicPage t={topic} /> : <FrameworkPage items={items} onOpen={onOpen} />}
    </div>
  );
}
