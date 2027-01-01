import { useEffect, useState } from 'react';
import type { PromptTemplate } from '../../../shared/core';
import { listVersions, type VersionSnapshot } from '../store';
import { Modal } from './Modal';

interface Props {
  p: PromptTemplate;
  onRestore?: (v: VersionSnapshot) => Promise<void>;
  onClose: () => void;
}

export function HistoryModal({ p, onRestore, onClose }: Props) {
  const [versions, setVersions] = useState<VersionSnapshot[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    listVersions(p.id).then(setVersions).catch((e) => { setVersions([]); setError(`Storico non leggibile: ${e instanceof Error ? e.message : e}`); });
  }, [p.id]);
  const fmt = (t: number) => new Date(t).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <Modal title={`Storico versioni: ${p.title}`} onClose={onClose} wide>
      <div className="history-current">
        <strong>Versione attuale v{p.version}</strong>
        <span className="meta">aggiornata il {fmt(p.updatedAt)}</span>
      </div>
      {versions === null ? (
        <p className="meta">Caricamento…</p>
      ) : versions.length === 0 && error ? null : versions.length === 0 ? (
        <p className="meta">Nessuna versione precedente. Ogni volta che salvi come nuova versione, quella attuale finisce qui.</p>
      ) : (
        <ol className="history">
          {versions.map((v) => (
            <li key={v.versionId}>
              <div className="history-row">
                <strong>v{v.version}</strong>
                <span className="meta">{fmt(v.savedAt)}</span>
                {v.note && <span className="history-note">{v.note}</span>}
                <span className="spacer" />
                <button className="btn btn-ghost" onClick={() => setOpen(open === v.versionId ? null : v.versionId)}>{open === v.versionId ? 'Nascondi' : 'Vedi'}</button>
                {onRestore && <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await onRestore(v); } catch (e) { setError(`Ripristino non riuscito: ${e instanceof Error ? e.message : e}`); } finally { setBusy(false); } }}>Ripristina</button>}
              </div>
              {open === v.versionId && <pre className="preview">{v.body}</pre>}
            </li>
          ))}
        </ol>
      )}
      {error && <p className="error">{error}</p>}
      <p className="field-hint">Ripristinare crea una nuova versione con il contenuto scelto: la versione attuale resta nello storico, quindi puoi sempre tornare avanti.</p>
    </Modal>
  );
}
