import { useMemo, useState } from 'react';
import { renderPrompt, type PromptTemplate } from '../../../shared/core';
import { Modal } from './Modal';

export function UseModal({ p, onClose, onCopied }: { p: PromptTemplate; onClose: () => void; onCopied: (text: string) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const { text, missing } = useMemo(() => renderPrompt(p, values), [p, values]);

  return (
    <Modal title={p.title} onClose={onClose} wide>
      {p.description && <p className="lead">{p.description}</p>}
      {p.attachments.length > 0 && (
        <div className="attachments">
          {p.attachments.map((a) => (
            <a key={a.url} href={a.url} target="_blank" rel="noopener noreferrer" className="att-link">📎 {a.label}</a>
          ))}
        </div>
      )}
      {p.variables.length > 0 && (
        <div className="var-grid">
          {p.variables.map((v) => (
            <label key={v.name} className="field">
              <span className="field-label">{v.name}</span>
              {v.description && <span className="field-hint">{v.description}</span>}
              <textarea
                rows={2}
                placeholder={v.default || 'Valore'}
                value={values[v.name] ?? ''}
                onChange={(e) => setValues({ ...values, [v.name]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
      <div className="field">
        <span className="field-label">Anteprima</span>
        <pre className="preview">{text}</pre>
        {missing.length > 0 && <span className="field-hint warn">Variabili ancora vuote: {missing.join(', ')}</span>}
      </div>
      {(p.exampleInput || p.exampleOutput) && (
        <details className="example">
          <summary>Esempio di input e output</summary>
          {p.exampleInput && <pre className="preview">{p.exampleInput}</pre>}
          {p.exampleOutput && <pre className="preview">{p.exampleOutput}</pre>}
        </details>
      )}
      <div className="modal-actions">
        {p.targetModel && <span className="meta">Pensato per {p.targetModel}</span>}
        <span className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>Chiudi</button>
        <button className="btn btn-primary" onClick={() => onCopied(text)}>Copia prompt compilato</button>
      </div>
    </Modal>
  );
}
