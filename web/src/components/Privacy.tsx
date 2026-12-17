import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  PII_TYPES, anonymize, capabilityInput, detectPii, pseudonymize, restore,
  type CustomTerm, type Detection, type PiiType
} from '../../../shared/pii';
import type { PromptTemplate } from '../../../shared/core';
import {
  RETENTION_DAYS, deleteAllSessions, deleteSession, loadIgnore, loadSessions, loadTerms, loadTypes,
  saveIgnore, saveSession, saveTerms, saveTypes, type PseudoSession
} from '../privacyStore';

type Mode = 'pseudo' | 'anon';

const TYPE_LABEL: Record<string, string> = Object.fromEntries(PII_TYPES.map((t) => [t.value, t.label]));
const MAX_URL = 7000;

function newSessionId() {
  return crypto.getRandomValues(new Uint32Array(2)).join('-');
}

function Highlighted({ text, detections, onToggle }: { text: string; detections: Detection[]; onToggle: (d: Detection) => void }) {
  const parts: ReactNode[] = [];
  let pos = 0;
  detections.forEach((d, i) => {
    if (d.start > pos) parts.push(text.slice(pos, d.start));
    parts.push(
      <mark key={i} role="button" tabIndex={0} className={`pii-mark pii-${d.type}`} title={`${TYPE_LABEL[d.type]}: clic per non mascherare`}
        onClick={() => onToggle(d)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onToggle(d))}>
        {text.slice(d.start, d.end)}
      </mark>
    );
    pos = d.end;
  });
  parts.push(text.slice(pos));
  return <div className="pii-highlight">{parts}</div>;
}

export function Privacy({ items, onOpenTemplate, notify }: {
  items: PromptTemplate[];
  onOpenTemplate: (p: PromptTemplate, values: Record<string, string>) => void;
  notify: (msg: string) => void;
}) {
  const [mode, setMode] = useState<Mode>('pseudo');
  const [text, setText] = useState('');
  const [types, setTypes] = useState<PiiType[]>(() => loadTypes() ?? PII_TYPES.map((t) => t.value));
  const [terms, setTerms] = useState<CustomTerm[]>(loadTerms);
  const [ignoreAlways, setIgnoreAlways] = useState<string[]>(loadIgnore);
  const [ignoreNow, setIgnoreNow] = useState<string[]>([]);
  const [manual, setManual] = useState<CustomTerm[]>([]);
  const [newTerm, setNewTerm] = useState('');
  const [newType, setNewType] = useState<PiiType>('PERSONA');
  const [remember, setRemember] = useState(false);

  const [sessions, setSessions] = useState<PseudoSession[]>(loadSessions);
  const [sessionId, setSessionId] = useState<string>(''); // '' = nuova sessione
  const [keepMap, setKeepMap] = useState(true);

  const [restoreId, setRestoreId] = useState('');
  const [reply, setReply] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => saveTypes(types), [types]);

  const continued = sessions.find((s) => s.id === sessionId);
  const detections = useMemo(
    () => (text.trim() ? detectPii(text, { types, custom: [...terms, ...manual], ignore: [...ignoreAlways, ...ignoreNow] }) : []),
    [text, types, terms, manual, ignoreAlways, ignoreNow]
  );
  const result = useMemo(
    () => (mode === 'pseudo' ? pseudonymize(text, detections, continued?.map ?? {}) : anonymize(text, detections)),
    [mode, text, detections, continued]
  );

  const pii = capabilityTemplate(items);
  const restoreSession = sessions.find((s) => s.id === (restoreId || sessions[0]?.id));
  const restored = useMemo(() => (restoreSession && reply.trim() ? restore(reply, restoreSession.map) : null), [restoreSession, reply]);

  const addManual = (term: string) => {
    const t = term.trim();
    if (t.length < 2) return;
    const entry = { term: t, type: newType };
    setIgnoreNow((x) => x.filter((v) => v.toLowerCase() !== t.toLowerCase()));
    if (remember) {
      const next = [...terms.filter((x) => x.term.toLowerCase() !== t.toLowerCase()), entry];
      setTerms(next);
      saveTerms(next);
    } else setManual((m) => [...m.filter((x) => x.term.toLowerCase() !== t.toLowerCase()), entry]);
    setNewTerm('');
  };

  const addSelection = () => {
    const el = inputRef.current;
    if (!el || el.selectionStart === el.selectionEnd) {
      notify('Seleziona prima un termine nel testo originale');
      return;
    }
    addManual(el.value.slice(el.selectionStart, el.selectionEnd));
  };

  const skip = (value: string, always: boolean) => {
    if (always) {
      const next = [...new Set([...ignoreAlways, value])];
      setIgnoreAlways(next);
      saveIgnore(next);
    } else setIgnoreNow((x) => [...new Set([...x, value])]);
    setManual((m) => m.filter((x) => x.term.toLowerCase() !== value.toLowerCase()));
  };

  // Salva (o aggiorna) la mappa locale quando il testo pseudonimizzato esce dall'app.
  const persist = () => {
    if (mode !== 'pseudo' || !keepMap || !Object.keys(result.map).length) return;
    const now = Date.now();
    const s: PseudoSession = continued
      ? { ...continued, map: result.map, updatedAt: now }
      : { id: newSessionId(), label: result.text.replace(/\s+/g, ' ').slice(0, 60), createdAt: now, updatedAt: now, map: result.map };
    saveSession(s);
    const list = loadSessions();
    setSessions(list);
    setSessionId(s.id);
    setRestoreId(s.id);
  };

  const copyOut = async () => {
    await navigator.clipboard.writeText(result.text);
    persist();
    notify(mode === 'pseudo' && keepMap ? 'Testo copiato, mappa salvata su questo dispositivo' : 'Testo copiato');
  };

  const openInClaude = () => {
    const url = `https://claude.ai/new?q=${encodeURIComponent(result.text)}`;
    navigator.clipboard.writeText(result.text).catch(() => undefined);
    persist();
    window.open(url.length <= MAX_URL ? url : 'https://claude.ai/new', '_blank', 'noopener');
    if (url.length > MAX_URL) notify('Testo lungo: incolla in Claude con Cmd+V');
  };

  const entities = result.entities;
  const sessionDate = (s: PseudoSession) => new Date(s.updatedAt).toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <main className="privacy">
      <section className="pv-intro">
        <h1>Anonimizza o pseudonimizza un testo</h1>
        <p className="lead">Incolla il testo, controlla i dati trovati e invia a Claude la versione mascherata. L'elaborazione avviene solo in questo browser: il testo e la mappa non passano da Firestore, da Gemini o dal connettore.</p>
        <div className="pv-modes" role="radiogroup" aria-label="Modalità">
          <button role="radio" aria-checked={mode === 'pseudo'} className="pv-mode" onClick={() => setMode('pseudo')}>
            <strong>Pseudonimizza</strong>
            <span>Reversibile. Sostituisce i dati con segnaposto coerenti ([PERSONA_1]) e conserva la mappa sul dispositivo: con Ripristina reinserisci i valori reali nella risposta di Claude. Per il GDPR restano dati personali.</span>
          </button>
          <button role="radio" aria-checked={mode === 'anon'} className="pv-mode" onClick={() => setMode('anon')}>
            <strong>Anonimizza</strong>
            <span>Irreversibile. Sostituisce i dati con etichette generiche ([PERSONA]) e non salva nulla. Adatto a esempi, casi di studio e materiale didattico.</span>
          </button>
        </div>
      </section>

      <div className="pv-grid">
        <section className="panel">
          <h2 className="panel-title"><span className="step">1</span> Testo originale</h2>
          <textarea ref={inputRef} className="pv-input" rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder="Incolla qui email, verbale, contratto o trascrizione" />
          <div className="pv-add">
            <input value={newTerm} onChange={(e) => setNewTerm(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addManual(newTerm)} placeholder="Termine da mascherare, es. nome di un cliente" aria-label="Termine da mascherare" />
            <select value={newType} onChange={(e) => setNewType(e.target.value as PiiType)} aria-label="Tipo del termine">
              {PII_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <button className="btn btn-ghost" onClick={() => (newTerm.trim() ? addManual(newTerm) : addSelection())}>{newTerm.trim() ? 'Aggiungi' : 'Aggiungi la selezione'}</button>
          </div>
          <label className="check field-hint"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Ricorda il termine su questo dispositivo (utile per i nomi dei clienti)</label>

          <details className="pv-types">
            <summary>Tipi di dato da cercare ({types.length} di {PII_TYPES.length})</summary>
            <div className="pv-chips">
              {PII_TYPES.filter((t) => t.value !== 'ALTRO').map((t) => (
                <label key={t.value} className={`check chip-check pii-chip pii-${t.value}`}>
                  <input type="checkbox" checked={types.includes(t.value)} onChange={(e) => setTypes(e.target.checked ? [...types, t.value] : types.filter((x) => x !== t.value))} />
                  {t.label}
                </label>
              ))}
            </div>
          </details>
          {(terms.length > 0 || ignoreAlways.length > 0) && (
            <details className="pv-types">
              <summary>Elenchi salvati su questo dispositivo</summary>
              {terms.length > 0 && <p className="field-hint">Sempre mascherati:</p>}
              <div className="pv-chips">
                {terms.map((t) => (
                  <span key={t.term} className={`tag tag-removable pii-chip pii-${t.type}`}>{t.term} <button className="link-btn" aria-label={`Rimuovi ${t.term}`} onClick={() => { const n = terms.filter((x) => x !== t); setTerms(n); saveTerms(n); }}>×</button></span>
                ))}
              </div>
              {ignoreAlways.length > 0 && <p className="field-hint">Mai mascherati:</p>}
              <div className="pv-chips">
                {ignoreAlways.map((t) => (
                  <span key={t} className="tag tag-removable">{t} <button className="link-btn" aria-label={`Rimuovi ${t}`} onClick={() => { const n = ignoreAlways.filter((x) => x !== t); setIgnoreAlways(n); saveIgnore(n); }}>×</button></span>
                ))}
              </div>
            </details>
          )}
        </section>

        <section className="panel">
          <h2 className="panel-title"><span className="step">2</span> Dati trovati {detections.length > 0 && <span className="count-pill">{entities.length}</span>}</h2>
          {!text.trim() ? (
            <p className="field-hint">I dati riconosciuti compaiono qui, evidenziati nel testo. Clic su un'evidenziazione per escluderla.</p>
          ) : (
            <>
              <Highlighted text={text} detections={detections} onToggle={(d) => skip(d.value, false)} />
              {entities.length === 0 ? <p className="field-hint">Nessun dato personale riconosciuto. Aggiungi a mano i termini da mascherare.</p> : (
                <ul className="pv-entities">
                  {entities.map((e) => (
                    <li key={e.token + e.original} className="pv-ent">
                      <span className={`pii-chip pii-${e.type} badge`}>{TYPE_LABEL[e.type]}</span>
                      <span className="pv-ent-text"><span className="pv-orig">{e.original}</span> <code className="pv-token">{e.token}{e.occurrences > 1 ? ` ×${e.occurrences}` : ''}</code></span>
                      <span className="pv-actions">
                        <button className="link-btn" onClick={() => skip(e.original, false)}>Non mascherare</button>
                        <button className="link-btn muted-link" title="Non mascherare mai su questo dispositivo" onClick={() => skip(e.original, true)}>Mai</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {ignoreNow.length > 0 && <button className="link-btn" onClick={() => setIgnoreNow([])}>Ripristina le {ignoreNow.length} esclusioni</button>}
              <p className="field-hint">Il riconoscimento usa formati certi (codice fiscale, IBAN, P.IVA con cifra di controllo) e regole per nomi e aziende: controlla sempre l'elenco prima dell'invio.</p>
            </>
          )}
        </section>
      </div>

      <section className="panel">
        <h2 className="panel-title"><span className="step">3</span> Testo da inviare a Claude</h2>
        {mode === 'pseudo' && (
          <div className="pv-session">
            <label className="sort">
              Segnaposto
              <select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
                <option value="">Nuova sessione</option>
                {sessions.map((s) => <option key={s.id} value={s.id}>Continua: {s.label.slice(0, 40)}… ({sessionDate(s)})</option>)}
              </select>
            </label>
            <label className="check"><input type="checkbox" checked={keepMap} onChange={(e) => setKeepMap(e.target.checked)} /> Salva la mappa su questo dispositivo per {RETENTION_DAYS} giorni</label>
          </div>
        )}
        <pre className="preview pv-output">{result.text || 'Il testo mascherato comparirà qui.'}</pre>
        <div className="modal-actions">
          {mode === 'pseudo' && !keepMap && <span className="field-hint warn">Senza mappa salvata non potrai ripristinare i valori.</span>}
          <span className="spacer" />
          <button className="btn btn-ghost" disabled={!text.trim()} onClick={copyOut}>Copia</button>
          <button className="btn btn-primary" disabled={!text.trim()} onClick={openInClaude}>Apri in Claude</button>
        </div>
      </section>

      {mode === 'pseudo' && (
        <section className="panel">
          <h2 className="panel-title"><span className="step">4</span> Ripristina i valori reali</h2>
          {sessions.length === 0 ? (
            <p className="field-hint">Nessuna mappa salvata. Copia o apri in Claude un testo pseudonimizzato: la mappa si salva qui e potrai incollare la risposta di Claude per reinserire nomi e dati.</p>
          ) : (
            <>
              <label className="sort">
                Mappa
                <select value={restoreSession?.id ?? ''} onChange={(e) => setRestoreId(e.target.value)}>
                  {sessions.map((s) => <option key={s.id} value={s.id}>{s.label.slice(0, 50)}… ({sessionDate(s)}, {Object.keys(s.map).length} segnaposto)</option>)}
                </select>
              </label>
              <textarea className="pv-input" rows={8} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Incolla qui la risposta di Claude che contiene i segnaposto" />
              {restored && (
                <>
                  <pre className="preview pv-output">{restored.text}</pre>
                  <p className="field-hint">
                    Sostituiti {restored.restored} segnaposto.
                    {restored.unknown.length > 0 && <span className="warn"> Non presenti nella mappa: {restored.unknown.join(', ')}.</span>}
                  </p>
                  <div className="modal-actions">
                    <span className="spacer" />
                    <button className="btn btn-primary" onClick={() => navigator.clipboard.writeText(restored.text).then(() => notify('Testo ripristinato copiato'))}>Copia il testo ripristinato</button>
                  </div>
                </>
              )}
              <details className="pv-types">
                <summary>Mappe salvate ({sessions.length})</summary>
                <ul className="pv-entities">
                  {sessions.map((s) => (
                    <li key={s.id}>
                      <span className="pv-orig">{s.label.slice(0, 70)}…</span>
                      <span className="meta">{sessionDate(s)}</span>
                      <span className="spacer" />
                      <button className="link-btn danger-link" onClick={() => { deleteSession(s.id); setSessions(loadSessions()); if (sessionId === s.id) setSessionId(''); }}>Elimina</button>
                    </li>
                  ))}
                </ul>
                <button className="btn btn-danger-ghost" onClick={() => { deleteAllSessions(); setSessions([]); setSessionId(''); }}>Elimina tutte le mappe</button>
                <p className="field-hint">Le mappe restano solo nel browser di questo dispositivo e si cancellano da sole dopo {RETENTION_DAYS} giorni senza uso.</p>
              </details>
            </>
          )}
        </section>
      )}

      {pii && (
        <section className="panel panel-soft">
          <h2 className="panel-title">Secondo livello: {pii.title}</h2>
          <p className="field-hint">La capability del catalogo usa la stessa tassonomia e gli stessi segnaposto. Questo pulsante prepara il suo input JSON con le entità già trovate qui (pre_detected) e i segnaposto della sessione (existing_tokens), così il modello cerca solo i casi di contesto, come i dati sanitari. Attenzione: il modello che la esegue riceve il testo in chiaro, quindi va usata solo con un modello in perimetro fidato, non con il testo destinato a Claude.ai.</p>
          <div className="modal-actions">
            <span className="spacer" />
            <button className="btn btn-ghost" disabled={!text.trim()} onClick={() => {
              const v = pii.variables[0]?.name ?? 'input_json';
              onOpenTemplate(pii, { [v]: JSON.stringify(capabilityInput(text, detections, continued?.map ?? {}), null, 2) });
            }}>Prepara l'input per la capability</button>
          </div>
        </section>
      )}
    </main>
  );
}

function capabilityTemplate(items: PromptTemplate[]) {
  return items.find((p) => /\bPII\b/.test(p.title) && /rilevator|mascherator/i.test(p.title))
    ?? items.find((p) => p.tags.some((t) => t.toLowerCase() === 'pii'));
}
