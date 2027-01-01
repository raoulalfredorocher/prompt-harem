import type { PromptTemplate } from '../../../shared/core';

const TYPE_LABEL = { prompt: 'Prompt Template', system: 'Prompt di sistema', skill: 'Skill', capability: 'Tool', agent: 'Agent' } as const;

interface Props {
  p: PromptTemplate;
  onUse: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onFavorite: () => void;
  onTag: (t: string) => void;
  onHistory: () => void;
  readOnly?: boolean;
  /** Prompt usati dal job delle notizie: li modifica solo l'admin. */
  locked?: boolean;
}

export function PromptCard({ p, onUse, onEdit, onCopy, onFavorite, onTag, onHistory, readOnly, locked }: Props) {
  return (
    <article className={`card type-${p.type}`}>
      <div className="card-top">
        <span className="badge badge-type">{TYPE_LABEL[p.type]}</span>
        {p.framework && <span className="badge">{p.framework}</span>}
        {p.category && <span className="card-category">{p.category}</span>}
        <button
          className={`star ${p.favorite ? 'on' : ''}`}
          onClick={onFavorite}
          disabled={readOnly}
          aria-label={p.favorite ? 'Togli dai preferiti' : 'Aggiungi ai preferiti'}
          aria-pressed={p.favorite}
        >
          {p.favorite ? '★' : '☆'}
        </button>
      </div>
      <h3 className="card-title">{p.title}</h3>
      {p.description && <p className="card-desc">{p.description}</p>}
      <pre className="card-body">{p.body.slice(0, 1500)}</pre>
      {p.attachments.length > 0 && (
        <div className="attachments">
          {p.attachments.map((a) => (
            <a key={a.url} href={a.url} target="_blank" rel="noopener noreferrer" className="att-link">📎 {a.label}</a>
          ))}
        </div>
      )}
      {p.tags.length > 0 && (
        <div className="tags">
          {p.tags.map((t) => (
            <button key={t} className="tag" onClick={() => onTag(t)}>#{t}</button>
          ))}
        </div>
      )}
      <footer className="card-foot">
        <span className={`status status-${p.status}`}>{p.status === 'validato' ? 'Validato' : 'Bozza'}</span>
        <button className="link-btn meta-btn" onClick={onHistory} title="Storico versioni">v{p.version}</button>
        <span className="meta">{p.usageCount} {p.usageCount === 1 ? 'utilizzo' : 'utilizzi'}</span>
        {p.variables.length > 0 && <span className="meta">{p.variables.length} {p.variables.length === 1 ? 'variabile' : 'variabili'}</span>}
        <span className="spacer" />
        {!readOnly && !locked && <button className="btn btn-ghost" onClick={onEdit}>Modifica</button>}
        <button className="btn btn-ghost" onClick={onCopy}>Copia</button>
        <button className="btn btn-primary" onClick={onUse}>Usa</button>
      </footer>
    </article>
  );
}
