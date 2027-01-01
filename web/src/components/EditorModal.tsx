import { useState } from 'react';
import {
  FRAMEWORKS, TYPES, syncVariables, slugify, bumpVersion, normalizeTemplate,
  type PromptTemplate, type PromptVariable
} from '../../../shared/core';
import { Modal } from './Modal';

interface Props {
  initial: PromptTemplate;
  isNew: boolean;
  categories: string[];
  allTags: string[];
  onSave: (p: PromptTemplate, opts: { newVersion: boolean; note: string }) => Promise<void>;
  onHistory?: () => void;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

export function EditorModal({ initial, isNew, categories, allTags, onSave, onDelete, onHistory, onClose }: Props) {
  const [p, setP] = useState<PromptTemplate>(initial);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newVersion, setNewVersion] = useState(!isNew);
  const [note, setNote] = useState('');
  const [jsonOpen, setJsonOpen] = useState(false);
  const [json, setJson] = useState('');

  const applyJson = () => {
    try {
      const raw = JSON.parse(json) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('serve un oggetto { … }');
      const merged = normalizeTemplate(p.id, { ...p, ...raw });
      merged.variables = syncVariables(merged.body, merged.variables);
      setP({ ...merged, id: p.id, createdAt: p.createdAt, usageCount: p.usageCount, embedding: p.embedding, embeddingModel: p.embeddingModel, embeddingKey: p.embeddingKey });
      setJsonOpen(false);
      setJson('');
      setError('');
    } catch (e) {
      setError(`JSON non valido: ${e instanceof Error ? e.message : e}`);
    }
  };

  const set = <K extends keyof PromptTemplate>(k: K, v: PromptTemplate[K]) => setP((cur) => ({ ...cur, [k]: v }));

  const setBody = (body: string) => setP((cur) => ({ ...cur, body, variables: syncVariables(body, cur.variables) }));

  const setVar = (i: number, patch: Partial<PromptVariable>) =>
    setP((cur) => ({ ...cur, variables: cur.variables.map((v, j) => (j === i ? { ...v, ...patch } : v)) }));

  const addTag = (raw: string) => {
    const t = raw.trim().replace(/^#/, '').toLowerCase();
    if (t && !p.tags.includes(t)) set('tags', [...p.tags, t]);
    setTagInput('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!p.title.trim() || !p.body.trim()) {
      setError('Titolo e testo del prompt sono obbligatori.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({ ...p, version: newVersion && !isNew && p.version === initial.version ? bumpVersion(initial.version) : p.version, variables: syncVariables(p.body, p.variables), attachments: p.attachments.filter((a) => /^https?:\/\//.test(a.url.trim())).map((a) => ({ label: a.label.trim() || a.url.trim(), url: a.url.trim() })), title: p.title.trim(), slug: slugify(p.title), category: p.category.trim() }, { newVersion: newVersion && !isNew, note: note.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <Modal title={isNew ? 'Nuovo template' : 'Modifica template'} onClose={onClose} dirty={!saving && (p !== initial || json.trim() !== '' || tagInput.trim() !== '' || note.trim() !== '')} wide>
      <form className="editor" onSubmit={submit}>
        {!isNew && (
          <div className="editor-tools">
            <button type="button" className="btn btn-ghost" onClick={() => setJsonOpen(!jsonOpen)}>Aggiorna da JSON</button>
            {onHistory && <button type="button" className="btn btn-ghost" onClick={onHistory}>Storico versioni</button>}
          </div>
        )}
        {jsonOpen && (
          <div className="form-section">
            <span className="field-hint">Incolla il JSON con i campi da aggiornare: sostituiscono quelli attuali nel modulo. Controlla e poi salva.</span>
            <textarea className="mono json-input" rows={8} value={json} onChange={(e) => setJson(e.target.value)} placeholder='{ "body": "…", "version": "2.0" }' />
            <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={applyJson} disabled={!json.trim()}>Applica al modulo</button>
          </div>
        )}
        <section className="form-section">
          <label className="field">
            <span className="field-label">Titolo</span>
            <input value={p.title} onChange={(e) => set('title', e.target.value)} placeholder="Es. Verbale di riunione in azioni" autoFocus />
          </label>
          <label className="field">
            <span className="field-label">Descrizione</span>
            <span className="field-hint">A cosa serve e quando usarlo: è il testo su cui lavora di più la ricerca.</span>
            <textarea rows={2} value={p.description} onChange={(e) => set('description', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Testo del prompt</span>
            <span className="field-hint">Scrivi le parti variabili come {'{{nome_variabile}}'}: vengono rilevate in automatico.</span>
            <textarea className="mono" rows={10} value={p.body} onChange={(e) => setBody(e.target.value)} />
          </label>
        </section>

        {p.variables.length > 0 && (
          <section className="form-section">
            <h3 className="form-title">Variabili</h3>
            {p.variables.map((v, i) => (
              <div key={v.name} className="var-row">
                <code className="var-name">{`{{${v.name}}}`}</code>
                <input placeholder="Descrizione" value={v.description ?? ''} onChange={(e) => setVar(i, { description: e.target.value })} />
                <input placeholder="Valore predefinito" value={v.default ?? ''} onChange={(e) => setVar(i, { default: e.target.value })} />
              </div>
            ))}
          </section>
        )}

        <section className="form-section grid-3">
          <label className="field">
            <span className="field-label">Tipo</span>
            <select value={p.type} onChange={(e) => set('type', e.target.value as PromptTemplate['type'])}>
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Framework</span>
            <select value={p.framework} onChange={(e) => set('framework', e.target.value)}>
              {FRAMEWORKS.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Categoria</span>
            <input list="categories" value={p.category} onChange={(e) => set('category', e.target.value)} placeholder="Es. Scrittura" />
            <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label className="field">
            <span className="field-label">Modello target</span>
            <input value={p.targetModel} onChange={(e) => set('targetModel', e.target.value)} placeholder="Es. Claude, Gemini, qualsiasi" />
          </label>
          <label className="field">
            <span className="field-label">Lingua</span>
            <select value={p.language} onChange={(e) => set('language', e.target.value)}>
              <option value="it">Italiano</option>
              <option value="en">Inglese</option>
              <option value="ja">Giapponese</option>
              <option value="multi">Più lingue</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Versione</span>
            <input value={p.version} onChange={(e) => set('version', e.target.value)} />
          </label>
        </section>

        <section className="form-section">
          <div className="field">
            <span className="field-label">Tag</span>
            <div className="tag-editor">
              {p.tags.map((t) => (
                <button type="button" key={t} className="tag tag-removable" onClick={() => set('tags', p.tags.filter((x) => x !== t))} aria-label={`Rimuovi tag ${t}`}>
                  #{t} ✕
                </button>
              ))}
              <input
                list="all-tags"
                value={tagInput}
                placeholder="Aggiungi un tag e premi Invio"
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addTag(tagInput);
                  }
                }}
                onBlur={() => tagInput && addTag(tagInput)}
              />
              <datalist id="all-tags">{allTags.map((t) => <option key={t} value={t} />)}</datalist>
            </div>
          </div>
          <div className="grid-2">
            <label className="field">
              <span className="field-label">Esempio di input</span>
              <textarea rows={3} value={p.exampleInput} onChange={(e) => set('exampleInput', e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Esempio di output</span>
              <textarea rows={3} value={p.exampleOutput} onChange={(e) => set('exampleOutput', e.target.value)} />
            </label>
          </div>
          <div className="field">
            <span className="field-label">Allegati</span>
            <span className="field-hint">Link a file esterni, per esempio la cartella o il documento su Google Drive.</span>
            {p.attachments.map((a, i) => (
              <div key={i} className="att-row">
                <input placeholder="Etichetta" value={a.label} onChange={(e) => set('attachments', p.attachments.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input type="url" placeholder="https://drive.google.com/…" value={a.url} onChange={(e) => set('attachments', p.attachments.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <button type="button" className="icon-btn" aria-label="Rimuovi link" onClick={() => set('attachments', p.attachments.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            <button type="button" className="link-btn att-add" onClick={() => set('attachments', [...p.attachments, { label: '', url: '' }])}>＋ Aggiungi link</button>
          </div>
          <div className="toggles">
            <label className="check">
              <input type="checkbox" checked={p.status === 'validato'} onChange={(e) => set('status', e.target.checked ? 'validato' : 'bozza')} />
              Validato (testato e pronto all'uso)
            </label>
            <label className="check">
              <input type="checkbox" checked={p.favorite} onChange={(e) => set('favorite', e.target.checked)} />
              Preferito
            </label>
          </div>
        </section>

        {!isNew && (
          <section className="form-section version-box">
            <label className="check">
              <input type="checkbox" checked={newVersion} onChange={(e) => setNewVersion(e.target.checked)} />
              Salva come nuova versione (v{p.version === initial.version ? bumpVersion(initial.version) : p.version}): la v{initial.version} resta nello storico
            </label>
            {newVersion && <input className="note-input" placeholder="Nota di modifica, es. aggiunti vincoli di stile" value={note} onChange={(e) => setNote(e.target.value)} />}
          </section>
        )}

        {error && <p className="error">{error}</p>}

        <div className="modal-actions">
          {onDelete && !confirmDelete && (
            <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>Elimina</button>
          )}
          {onDelete && confirmDelete && (
            <button type="button" className="btn btn-danger" disabled={saving} onClick={async () => { setSaving(true); setError(''); try { await onDelete(); } catch (e) { setError(`Eliminazione non riuscita: ${e instanceof Error ? e.message : e}`); setSaving(false); } }}>Conferma eliminazione</button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annulla</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Salvataggio…' : 'Salva template'}</button>
        </div>
      </form>
    </Modal>
  );
}
