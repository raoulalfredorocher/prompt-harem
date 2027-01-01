import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider, isConfigured } from './firebase';
import { saveAsNewVersion, type VersionSnapshot } from './store';
import { saveEmbedding } from './store';
import { subscribePrompts, savePrompt, deletePrompt, toggleFavorite, bumpUsage, importPrompts, newId } from './store';
import { embedDocument, embedQuery, semanticEnabled } from './api';
import {
  FRAMEWORKS, TYPES, applyFilters, rankByQuery, sortItems, decodeEmbedding, embeddingText, normalizeTemplate,
  EMBEDDING_MODEL, embeddingKeyOf, needsEmbedding, bumpVersion, isJobPrompt, type Filters, type PromptTemplate, type SortKey
} from '../../shared/core';
import { Logo } from './components/Logo';
import { PromptCard } from './components/PromptCard';
import { UseModal } from './components/UseModal';
import { Modal } from './components/Modal';
import { getExportId, setExportTarget, syncExport, watchExportId } from './mcpExport';
import { createBackup, parseBackup, restoreExtras } from './backup';
import { clearCacheIfAsked, forgetDevice, rememberRole, rememberedRole } from './session';
import { detectRole, type Role } from './users';

// Parti non necessarie alla prima schermata: si scaricano quando servono (la PWA le mette comunque in cache).
const EditorModal = lazy(() => import('./components/EditorModal').then((m) => ({ default: m.EditorModal })));
const HistoryModal = lazy(() => import('./components/HistoryModal').then((m) => ({ default: m.HistoryModal })));
const Guide = lazy(() => import('./components/Guide').then((m) => ({ default: m.Guide })));
const News = lazy(() => import('./components/News').then((m) => ({ default: m.News })));
const ConnectorModal = lazy(() => import('./components/ConnectorModal').then((m) => ({ default: m.ConnectorModal })));
const AdminModal = lazy(() => import('./components/AdminModal').then((m) => ({ default: m.AdminModal })));
const newsAi = () => import('./newsAi');

function blankTemplate(): PromptTemplate {
  const now = Date.now();
  return {
    id: newId(), slug: '', title: '', description: '', body: '', type: 'prompt', framework: 'RTF', category: '',
    tags: [], variables: [], attachments: [], targetModel: '', language: 'it', exampleInput: '', exampleOutput: '', version: '1.0',
    status: 'bozza', favorite: false, usageCount: 0, createdAt: now, updatedAt: now
  };
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [items, setItems] = useState<PromptTemplate[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [synced, setSynced] = useState(false); // catalogo confermato dal server, non dalla cache locale
  const [denied, setDenied] = useState(false);
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  const [adminOpen, setAdminOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const [sort, setSort] = useState<SortKey>('recent');
  const [queryVec, setQueryVec] = useState<Float32Array | undefined>();
  const [searching, setSearching] = useState(false);

  const [editing, setEditing] = useState<{ p: PromptTemplate; isNew: boolean } | null>(null);
  const [using, setUsing] = useState<PromptTemplate | null>(null);
  const [history, setHistory] = useState<PromptTemplate | null>(null);
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<'catalog' | 'guide' | 'news'>('catalog');
  const [newMenu, setNewMenu] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  // I menu a tendina si chiudono cliccando fuori o con Esc.
  useEffect(() => {
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (!newMenuRef.current?.contains(t)) setNewMenu(false);
      if (!accountMenuRef.current?.contains(t)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setNewMenu(false); setMenuOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); document.removeEventListener('keydown', onKey); };
  }, []);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [connectorOpen, setConnectorOpen] = useState(false);
  const [exportId, setExportId] = useState<string | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [jsonBusy, setJsonBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2600);
  }, []);

  const demo = import.meta.env.DEV && location.search.includes('demo');

  useEffect(() => {
    if (demo) {
      // Solo in sviluppo: dati di esempio senza Firebase, per lavorare sulla grafica.
      setUser({ email: 'demo@example.com', displayName: 'Demo', photoURL: null } as User);
      import('../../seed/esempi.json').then((m) => {
        setItems((m.default as Record<string, unknown>[]).map((r, i) => normalizeTemplate(`demo-${i}`, { ...r, updatedAt: Date.now() - i * 86400000 })));
        setLoaded(true);
      });
      return;
    }
    let had = false;
    return onAuthStateChanged(auth, async (u) => {
      // Uscita (anche da un'altra scheda): su questo dispositivo non resta nulla del catalogo.
      if (!u && had) return forgetDevice();
      had = Boolean(u);
      await clearCacheIfAsked();
      setUser(u);
    });
  }, [demo]);

  // Ruolo dell'utente collegato (admin = proprietario; editor e lettori dal pannello Admin).
  useEffect(() => {
    if (demo) { setRole('admin'); return; }
    if (!user?.email) { setRole(undefined); return; }
    let stop = false;
    (async () => {
      for (let attempt = 0; !stop; attempt++) {
        try {
          const r = await detectRole(user.email!);
          rememberRole(user.email!, r);
          if (!stop) setRole(r);
          return;
        } catch {
          // Senza rete si apre la copia locale con l'ultimo ruolo verificato; la verifica continua in background.
          const known = rememberedRole(user.email!);
          if (!stop && known) setRole(known);
          await new Promise((res) => setTimeout(res, Math.min(15000, 1500 * (attempt + 1))));
        }
      }
    })();
    return () => { stop = true; };
  }, [user, demo]);
  const isAdmin = role === 'admin';
  const canEdit = role === 'admin' || role === 'editor';

  // Raoul News AI 24: agente, capability e template nel catalogo, creati in automatico (solo admin, una volta per versione).
  const newsSeeded = useRef(false);
  useEffect(() => {
    if (!synced || demo || !isAdmin || newsSeeded.current) return;
    newsSeeded.current = true;
    newsAi().then((m) => m.seedNewsCatalog(items, savePrompt, saveAsNewVersion))
      .then((n) => n && notify(`Catalogo: ${n} elementi di Raoul News AI 24 aggiunti`))
      .catch((e) => { newsSeeded.current = false; notify(`Catalogo notizie non aggiornato: ${e instanceof Error ? e.message : e}`); });
  }, [synced, demo, isAdmin, items, notify]);
  // Il job notturno legge da qui la capability di arricchimento e le regole del Traduttore Linguistico.
  useEffect(() => {
    if (!synced || demo || !isAdmin) return;
    const t = setTimeout(() => newsAi().then((m) => m.publishNewsPrompts(items)).catch((e) => notify(`Prompt delle notizie non pubblicati per il job: ${e instanceof Error ? e.message : e}`)), 2000);
    return () => clearTimeout(t);
  }, [synced, demo, isAdmin, items, notify]);

  // Connettore Claude: mantiene allineata la copia del catalogo letta dal server MCP (solo admin).
  useEffect(() => {
    if (!user || demo || !isAdmin) return;
    let stop = false;
    (async () => {
      for (let attempt = 0; !stop; attempt++) {
        try {
          setExportId(await getExportId());
          return;
        } catch (e) {
          if (attempt === 4) notify(`Connettore Claude: impossibile leggere la configurazione (${e instanceof Error ? e.message : e}). Riprovo.`);
          await new Promise((r) => setTimeout(r, Math.min(30000, 2000 * (attempt + 1))));
        }
      }
    })();
    return () => { stop = true; };
  }, [user, demo, notify, isAdmin]);

  // Id dell'export sempre aggiornato: le modifiche ai template raggiungono il connettore nella stessa scrittura, anche per gli editor.
  useEffect(() => {
    if (!user || demo || !canEdit) return;
    const stop = watchExportId(isAdmin, (id) => { setExportTarget(id); if (isAdmin) setExportId(id); });
    return () => { stop(); setExportTarget(''); };
  }, [user, demo, canEdit, isAdmin]);

  useEffect(() => {
    if (!exportId || !synced || !isAdmin) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        try {
          await syncExport(exportId, items);
          return;
        } catch (e) {
          if (attempt === 2) notify(`Connettore Claude non aggiornato: ${e instanceof Error ? e.message : e}`);
          else await new Promise((r) => setTimeout(r, 3000));
        }
      }
    }, 1500);
    return () => { cancelled = true; clearTimeout(t); };
  }, [exportId, items, synced, isAdmin, syncTick, notify]);

  // Riallinea anche quando l'app torna in primo piano (es. dopo un import da un altro dispositivo).
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && setSyncTick((n) => n + 1);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!user || demo || !role) return;
    setDenied(false); setSynced(false);
    return subscribePrompts(
      (data, fromServer) => {
        setItems(data);
        setLoaded(true);
        if (fromServer) setSynced(true);
      },
      (e) => {
        if (e.code === 'permission-denied') setDenied(true);
        else notify(`Errore di caricamento: ${e.message}`);
        setLoaded(true);
      }
    );
  }, [user, notify, demo, role]);

  // Embedding decodificati una volta sola per documento.
  const decoded = useMemo(() => {
    const m = new Map<string, Float32Array>();
    for (const p of items) if (p.embedding) try { m.set(p.id, decodeEmbedding(p.embedding)); } catch { /* indice corrotto: si ignora */ }
    return m;
  }, [items]);

  const debouncedQuery = useDebounced(query, 450);
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q || !semanticEnabled || q.length < 3) {
      setQueryVec(undefined);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    embedQuery(q)
      .then((v) => !cancelled && setQueryVec(v))
      .catch(() => !cancelled && setQueryVec(undefined))
      .finally(() => !cancelled && setSearching(false));
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  useEffect(() => {
    if (query.trim() && sort === 'recent') setSort('relevance');
    if (!query.trim() && sort === 'relevance') setSort('recent');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const categories = useMemo(() => [...new Set(items.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it')), [items]);
  const allTags = useMemo(() => {
    const count = new Map<string, number>();
    for (const p of items) for (const t of p.tags) count.set(t, (count.get(t) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [items]);

  const shownQuery = useDeferredValue(query); // la casella risponde subito, l'elenco segue appena il browser è libero
  const visible = useMemo(() => {
    const filtered = applyFilters(items, filters);
    if (shownQuery.trim()) {
      const ranked = rankByQuery(filtered, shownQuery, queryVec, decoded).map((r) => r.item);
      return sort === 'relevance' ? ranked : sortItems(ranked, sort);
    }
    return sortItems(filtered, sort === 'relevance' ? 'recent' : sort);
  }, [items, filters, shownQuery, queryVec, decoded, sort]);

  // Indicizzazione automatica (solo admin, che possiede la chiave Gemini): ogni elemento nuovo,
  // importato, creato dalla sezione notizie o modificato viene indicizzato da solo, senza pulsanti.
  const indexing = useRef(false);
  const failedAt = useRef(0);
  useEffect(() => {
    if (!isAdmin || demo || !loaded || indexing.current) return;
    if (Date.now() - failedAt.current < 5 * 60_000) return;
    const todo = items.filter(needsEmbedding);
    if (!todo.length) return;
    indexing.current = true;
    let started = false;
    const t = setTimeout(async () => {
      started = true;
      for (const p of todo) {
        try {
          const embedding = await embedDocument(embeddingText(p));
          await saveEmbedding(p.id, { embedding, embeddingModel: EMBEDDING_MODEL, embeddingKey: embeddingKeyOf(p) });
        } catch {
          failedAt.current = Date.now(); // limite Gemini o rete: si riprova tra 5 minuti
          break;
        }
        await new Promise((r) => setTimeout(r, 700)); // limiti al minuto del piano gratuito Gemini
      }
      indexing.current = false;
    }, 2000);
    return () => { if (!started) { clearTimeout(t); indexing.current = false; } };
  }, [items, isAdmin, demo, loaded]);
  const activeFilterCount = [filters.category, filters.framework, filters.status, filters.favoritesOnly].filter(Boolean).length + (filters.tags?.length ?? 0);

  const copy = async (text: string, p?: PromptTemplate) => {
    try { await navigator.clipboard.writeText(text); } catch { notify('Copia non riuscita: il browser non ha dato accesso agli appunti'); return; }
    if (p) bumpUsage(p.id).catch(() => undefined);
    notify('Prompt copiato negli appunti');
  };

  const withEmbedding = async (next: PromptTemplate) => {
    if (!semanticEnabled) return next;
    try {
      return { ...next, embedding: await embedDocument(embeddingText(next)), embeddingModel: EMBEDDING_MODEL, embeddingKey: embeddingKeyOf(next) };
    } catch {
      return next;
    }
  };

  const restoreVersion = async (v: VersionSnapshot) => {
    const current = items.find((x) => x.id === v.id);
    if (!current) return;
    const { versionId: _v, savedAt: _s, note: _n, ...content } = v;
    const next = await withEmbedding({ ...content, id: current.id, favorite: current.favorite, usageCount: current.usageCount, createdAt: current.createdAt, version: bumpVersion(current.version), updatedAt: Date.now() });
    await saveAsNewVersion(current, next, `Ripristino della v${v.version}`);
    setHistory(null);
    notify(`Ripristinata la v${v.version} come v${next.version}`);
  };

  const handleSave = async (p: PromptTemplate, opts: { newVersion: boolean; note: string } = { newVersion: false, note: '' }) => {
    if (opts.newVersion) {
      const prev = items.find((x) => x.id === p.id);
      const next = await withEmbedding({ ...p, updatedAt: Date.now() });
      if (prev) await saveAsNewVersion(prev, next, opts.note);
      else await savePrompt(next);
      setEditing(null);
      notify(`Salvata la v${next.version}`);
      return;
    }
    const next = await withEmbedding({ ...p, updatedAt: Date.now() }); // se l'indice non riesce, lo riprova da sola l'indicizzazione automatica
    await savePrompt(next);
    setEditing(null);
    notify(editing?.isNew ? 'Template creato' : 'Template aggiornato');
  };

  const exportJson = async () => {
    setMenuOpen(false);
    try {
      const data = await createBackup(items, isAdmin);
      const a = document.createElement('a');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.href = url;
      a.download = `prompt-harem-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      notify(`Backup non riuscito: ${e instanceof Error ? e.message : e}`);
    }
  };

  const importJson = async (file: File) => {
    try {
      const b = parseBackup(await file.text());
      const list = b.templates.map((r) => normalizeTemplate(typeof r.id === 'string' && r.id ? r.id : newId(), { ...r, embedding: undefined }));
      const known = new Set(items.map((p) => p.id));
      const over = list.filter((p) => known.has(p.id)).length;
      if (!confirm(`Importare ${list.length} template?${over ? ` ${over} ${over === 1 ? 'esiste già e verrà sostituito' : 'esistono già e verranno sostituiti'}: la versione attuale resta nello storico.` : ''}`)) return;
      await importPrompts(list, items);
      await restoreExtras(b, isAdmin);
      notify(`Importati ${list.length} template`);
    } catch (e) {
      notify(`Importazione non riuscita: ${e instanceof Error ? e.message : e}`);
    }
  };

  const submitJson = async () => {
    setJsonError('');
    let raw: unknown;
    try {
      raw = JSON.parse(jsonText);
    } catch (e) {
      setJsonError(`JSON non valido: ${e instanceof Error ? e.message : e}`);
      return;
    }
    const list = (Array.isArray(raw) ? raw : [raw]) as Record<string, unknown>[];
    if (!list.length || list.some((r) => !r || typeof r !== 'object' || !r.title || !r.body)) {
      setJsonError('Ogni template deve avere almeno "title" e "body".');
      return;
    }
    setJsonBusy(true);
    try {
      const known = [...items]; // aggiornato a ogni salvataggio: due elementi con lo stesso titolo nello stesso JSON non creano doppioni
      const remember = (p: PromptTemplate) => { const i = known.findIndex((x) => x.id === p.id); if (i < 0) known.push(p); else known[i] = p; };
      for (const r of list) {
        const now = Date.now();
        const existing = known.find((x) => x.id === r.id || x.title.trim().toLowerCase() === String(r.title).trim().toLowerCase());
        if (existing) {
          const merged = normalizeTemplate(existing.id, { ...existing, ...r, embedding: undefined });
          const next = await withEmbedding({ ...merged, id: existing.id, createdAt: existing.createdAt, usageCount: existing.usageCount, version: typeof r.version === 'string' && r.version !== existing.version ? r.version : bumpVersion(existing.version), updatedAt: now });
          await saveAsNewVersion(existing, next, String(r.versionNote ?? 'Aggiornato da JSON'));
          remember(next);
          continue;
        }
        const p = await withEmbedding(normalizeTemplate(newId(), { ...r, embedding: undefined, usageCount: 0, createdAt: now, updatedAt: now }));
        await savePrompt(p);
        remember(p);
      }
      setJsonOpen(false);
      setJsonText('');
      notify(list.length === 1 ? 'Template salvato' : `Salvati ${list.length} template`);
    } catch (e) {
      setJsonError(`Salvataggio non riuscito: ${e instanceof Error ? e.message : e}`);
    } finally {
      setJsonBusy(false);
    }
  };

  const toggleTag = (t: string) => {
    const tags = filters.tags ?? [];
    setFilters({ ...filters, tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] });
  };

  // L'elenco si ricostruisce solo se cambiano le card, non a ogni tasto, messaggio o menu aperto.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cards = useMemo(() => visible.map((p) => (
                <PromptCard
                  key={p.id}
                  p={p}
                  onUse={() => setUsing(p)}
                  onEdit={() => setEditing({ p, isNew: false })}
                  onCopy={() => copy(p.body, p)}
                  onFavorite={() => toggleFavorite(p)}
                  onTag={toggleTag}
                  onHistory={() => setHistory(p)}
                  readOnly={!canEdit}
                  locked={!isAdmin && isJobPrompt(p.id)}
                />
              )), [visible, canEdit, isAdmin, filters]);

  if (!isConfigured && !demo) {
    return (
      <div className="center-screen">
        <Logo size={56} />
        <p className="lead">Configura le variabili VITE_FIREBASE_* nel file .env per avviare l'app.</p>
      </div>
    );
  }

  if (user === undefined) return <div className="center-screen"><Logo size={56} /></div>;

  if (!user) {
    return (
      <div className="center-screen login">
        <Logo size={64} />
        <p className="lead">Il tuo catalogo di prompt, skill e tool, pronti da riusare.</p>
        <button className="btn btn-primary btn-lg" onClick={() => signInWithPopup(auth, googleProvider).catch((e) => notify(e.message))}>
          Accedi con Google
        </button>
        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  if (role === undefined && user && !demo) {
    return <div className="center-screen"><Logo size={56} /><p className="lead">Verifica dell'accesso…</p></div>;
  }

  if (denied || role === null) {
    return (
      <div className="center-screen">
        <Logo size={56} />
        <p className="lead">L'account {user.email} non ha accesso a questo catalogo.</p>
        <button className="btn btn-ghost" onClick={() => signOut(auth)}>Esci e cambia account</button>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="logo-btn" onClick={() => { setView('catalog'); setNewMenu(false); setMenuOpen(false); window.scrollTo({ top: 0 }); }} aria-label="Torna alla home"><Logo /></button>
        <nav className="nav-tabs" aria-label="Sezioni">
          <button aria-current={view === 'catalog' ? 'page' : undefined} onClick={() => setView('catalog')}>Catalogo</button>
          <button aria-current={view === 'guide' ? 'page' : undefined} onClick={() => setView('guide')}>Prompt engineering</button>
          <button aria-current={view === 'news' ? 'page' : undefined} onClick={() => setView('news')}>Raoul News AI 24</button>
        </nav>
        <div className="topbar-actions">
          {canEdit && <div className="menu-wrap" ref={newMenuRef}>
            <button className="btn btn-primary" onClick={() => setNewMenu(!newMenu)} aria-expanded={newMenu} aria-haspopup="menu">
              <span aria-hidden>＋</span> Nuovo template <span aria-hidden>▾</span>
            </button>
            {newMenu && (
              <div className="menu menu-primary" role="menu">
                <button role="menuitem" onClick={() => { setNewMenu(false); setEditing({ p: blankTemplate(), isNew: true }); }}>Manuale</button>
                <button role="menuitem" onClick={() => { setNewMenu(false); setJsonError(''); setJsonOpen(true); }}>JSON</button>
              </div>
            )}
          </div>}
          <div className="menu-wrap" ref={accountMenuRef}>
            <button className="avatar" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu account" aria-expanded={menuOpen}>
              {user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : (user.displayName ?? '?')[0]}
            </button>
            {menuOpen && (
              <div className="menu" role="menu">
                <span className="menu-user">{user.email}</span>
                {isAdmin && <button role="menuitem" onClick={() => { setMenuOpen(false); setAdminOpen(true); }}>Admin</button>}
                {isAdmin && <button role="menuitem" onClick={() => { setMenuOpen(false); setConnectorOpen(true); }}>Connettore Claude</button>}
                {isAdmin && !demo && <button role="menuitem" onClick={async () => { setMenuOpen(false); try { notify(`Scaricati ${await (await newsAi()).downloadFeedbackXlsx()} feedback in Excel`); } catch { notify('Esportazione dei feedback non riuscita'); } }}>Esporta feedback (Excel)</button>}
                <button role="menuitem" onClick={exportJson}>Esporta backup JSON</button>
                {canEdit && <button role="menuitem" onClick={() => { setMenuOpen(false); fileRef.current?.click(); }}>Importa da JSON</button>}
                <button role="menuitem" onClick={() => { if (navigator.onLine || confirm('Sei senza rete: le modifiche non ancora inviate andranno perse. Uscire?')) signOut(auth); }}>Esci</button>
              </div>
            )}
            <input ref={fileRef} type="file" accept="application/json" hidden aria-label="File JSON da importare" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importJson(f); }} />
          </div>
        </div>
      </header>

      <Suspense fallback={<p className="empty">Caricamento…</p>}>
      {view === 'news' ? <News live={!demo} canEdit={canEdit} canDelete={isAdmin} notify={notify} items={items} /> : view === 'guide' ? <Guide items={items} onOpen={setUsing} /> : <>
      <h1 className="guide-title catalog-title">Catalogo</h1>
      <section className="search-hero">
        <div className="search-box">
          <svg className="search-icon" viewBox="0 0 24 24" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Descrivi il compito, es. trasformare un verbale in una lista di azioni"
            aria-label="Cerca per compito"
          />
          {searching && <span className="search-state">Cerco…</span>}
        </div>
        <div className="filters">
          <select value={filters.type ?? ''} onChange={(e) => setFilters({ ...filters, type: e.target.value || undefined })} aria-label="Tipologia">
            <option value="">Tutte le tipologie ({items.length})</option>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label} ({items.filter((p) => p.type === t.value).length})</option>)}
          </select>
          <select value={filters.category ?? ''} onChange={(e) => setFilters({ ...filters, category: e.target.value || undefined })} aria-label="Categoria">
            <option value="">Tutte le categorie</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select value={filters.framework ?? ''} onChange={(e) => setFilters({ ...filters, framework: e.target.value || undefined })} aria-label="Framework">
            <option value="">Tutti i framework</option>
            {FRAMEWORKS.map((f) => <option key={f}>{f}</option>)}
          </select>
          <select value={filters.status ?? ''} onChange={(e) => setFilters({ ...filters, status: e.target.value || undefined })} aria-label="Stato">
            <option value="">Qualsiasi stato</option>
            <option value="validato">Validati</option>
            <option value="bozza">Bozze</option>
          </select>
          <label className="check chip-check">
            <input type="checkbox" checked={!!filters.favoritesOnly} onChange={(e) => setFilters({ ...filters, favoritesOnly: e.target.checked || undefined })} />
            Solo preferiti
          </label>
          {(activeFilterCount > 0 || filters.type) && (
            <button className="link-btn" onClick={() => setFilters({})}>Azzera filtri</button>
          )}
          <span className="spacer" />
          <label className="sort">
            Ordina per
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              {query.trim() && <option value="relevance">Pertinenza</option>}
              <option value="recent">Più recenti</option>
              <option value="usage">Più usati</option>
              <option value="title">Titolo (A-Z)</option>
              <option value="favorites">Preferiti in cima</option>
            </select>
          </label>
        </div>
      </section>

      <main className="grid-wrap">
        {!loaded ? (
          <p className="empty">Caricamento del catalogo…</p>
        ) : items.length === 0 ? (
          <div className="empty">
            <h2>Il catalogo è vuoto</h2>
            {canEdit && <p>Salva il primo prompt che usi spesso: da qui in poi lo ritrovi descrivendo il compito.</p>}
            {canEdit && <button className="btn btn-primary" onClick={() => setEditing({ p: blankTemplate(), isNew: true })}>Crea il primo template</button>}
          </div>
        ) : visible.length === 0 ? (
          <div className="empty">
            <h2>Nessun template corrisponde</h2>
            <p>Prova a descrivere il compito con altre parole o azzera i filtri.</p>
          </div>
        ) : (
          <>
            <p className="result-count">{visible.length} template{query.trim() && queryVec ? ', ordinati per significato' : ''}</p>
            <div className="grid">
              {cards}
            </div>
          </>
        )}
      </main>
      </>}
      </Suspense>

      <Suspense fallback={null}>
      {editing && (
        <EditorModal
          initial={editing.p}
          isNew={editing.isNew}
          categories={categories}
          allTags={allTags}
          onSave={handleSave}
          onHistory={editing.isNew ? undefined : () => { setHistory(editing.p); setEditing(null); }}
          onDelete={editing.isNew || !isAdmin ? undefined : async () => { await deletePrompt(editing.p.id); setEditing(null); notify('Template eliminato'); }}
          onClose={() => setEditing(null)}
        />
      )}
      {adminOpen && isAdmin && <AdminModal onClose={() => setAdminOpen(false)} notify={notify} />}
      {connectorOpen && exportId && (
        <ConnectorModal
          exportId={exportId}
          onClose={() => setConnectorOpen(false)}
          onRotated={(id) => setExportId(id)}
          notify={notify}
        />
      )}
      {jsonOpen && (
        <Modal title="Nuovo template da JSON" onClose={() => setJsonOpen(false)} dirty={jsonText.trim() !== ''} wide>
          <p className="field-hint">Incolla un template (oggetto) o più template (elenco). Servono almeno "title" e "body". Se esiste già un template con lo stesso titolo, diventa la sua nuova versione e quella attuale va nello storico.</p>
          <textarea className="mono json-input" rows={16} value={jsonText} onChange={(e) => setJsonText(e.target.value)} placeholder='{ "title": "…", "body": "…" }' autoFocus />
          {jsonError && <p className="error">{jsonError}</p>}
          <div className="modal-actions">
            <span className="spacer" />
            <button className="btn btn-ghost" onClick={() => setJsonOpen(false)}>Annulla</button>
            <button className="btn btn-primary" disabled={jsonBusy || !jsonText.trim()} onClick={submitJson}>{jsonBusy ? 'Invio…' : 'Invia'}</button>
          </div>
        </Modal>
      )}
      {history && <HistoryModal p={items.find((x) => x.id === history.id) ?? history} onRestore={canEdit && (isAdmin || !isJobPrompt(history.id)) ? restoreVersion : undefined} onClose={() => setHistory(null)} />}
      {using && <UseModal p={using} onClose={() => setUsing(null)} onCopied={(text) => { copy(text, using); setUsing(null); }} onOpened={(_text, prefilled) => {
        bumpUsage(using.id).catch(() => undefined);
        notify(prefilled ? 'Prompt aperto in Claude (copiato anche negli appunti)' : `Prompt lungo: incolla in Claude con ${/Mac|iPhone|iPad/.test(navigator.userAgent) ? 'Cmd+V' : 'Ctrl+V'}`);
        setUsing(null);
      }} />}
      </Suspense>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
