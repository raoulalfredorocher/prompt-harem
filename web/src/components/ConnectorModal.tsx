import { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { getWorkerUrl, rotateExport } from '../mcpExport';

export function ConnectorModal({ exportId, onClose, onRotated, notify }: {
  exportId: string; onClose: () => void; onRotated: (id: string) => void; notify: (m: string) => void;
}) {
  const [base, setBase] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => { getWorkerUrl().then(setBase); }, []);
  const url = base ? `${base}/mcp/${exportId}` : '';

  const rotate = async () => {
    if (!confirm('Il link attuale smetterà di funzionare e andrà aggiornato in Claude. Procedere?')) return;
    setBusy(true);
    try {
      onRotated(await rotateExport(exportId));
      notify('Nuovo link generato');
    } catch {
      notify('Rigenerazione non riuscita');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Connettore Claude" onClose={onClose}>
      {base === undefined && <p className="field-hint">Caricamento…</p>}
      {base === null && <p className="error">Il server MCP non è ancora pubblicato.</p>}
      {base && <>
        <p className="field-hint">Link del connettore. È la chiave d'accesso al catalogo: non condividerlo.</p>
        <input className="mono" readOnly value={url} onFocus={(e) => e.target.select()} style={{ width: '100%' }} />
        <ol className="field-hint">
          <li>claude.ai › Impostazioni › Connettori › Aggiungi connettore personalizzato.</li>
          <li>Nome: Prompt Harem. URL: incolla il link. Aggiungi.</li>
          <li>In chat: pulsante "+" › Prompt Harem, oppure chiedi "cerca in Prompt Harem…".</li>
        </ol>
      </>}
      <div className="modal-actions">
        <button className="btn btn-ghost" disabled={busy} onClick={rotate}>Rigenera link</button>
        <span className="spacer" />
        {base && <button className="btn btn-primary" onClick={() => navigator.clipboard.writeText(url).then(() => notify('Link copiato'), () => notify('Copia non riuscita: seleziona il link e copialo a mano'))}>Copia link</button>}
      </div>
    </Modal>
  );
}
