import { useMemo, useState } from 'react';
import { renderPrompt, type PromptTemplate } from '../../../shared/core';
import { Modal } from './Modal';

// Oltre questa lunghezza (URL codificato) il prefill via ?q= non è affidabile: si ripiega sugli appunti.
const MAX_URL = 7000;

export function UseModal({ p, initialValues, onClose, onCopied, onOpened }: {
  p: PromptTemplate; initialValues?: Record<string, string>; onClose: () => void; onCopied: (text: string) => void; onOpened: (text: string, prefilled: boolean) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(initialValues ?? {});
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
        <button className="btn btn-ghost" onClick={() => onCopied(text)}>Copia</button>
        <button className="btn btn-primary" onClick={() => {
          const url = `https://claude.ai/new?q=${encodeURIComponent(text)}`;
          const prefilled = url.length <= MAX_URL;
          navigator.clipboard.writeText(text).catch(() => undefined);
          window.open(prefilled ? url : 'https://claude.ai/new', '_blank', 'noopener');
          onOpened(text, prefilled);
        }}>Apri in Claude</button>
      </div>
    </Modal>
  );
}
