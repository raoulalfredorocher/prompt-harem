import { useEffect, useRef, useState } from 'react';
import type { PromptTemplate } from '../../../shared/core';
import { auth } from '../firebase';
import { CHANNELS, createPost, loadStyle, savePost, saveStyle, subscribeCabin, type Channel, type SocialItem, type SocialPost, type SocialStyle } from '../social';
import { CARD_SIZE, drawCard } from '../socialCard';
import { mdToHtml, sourceLabel } from '../socialText';
import { indexColor } from '../newsAi';
import { Modal } from './Modal';

const day = (t: string | number) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const LIMIT: Record<Channel, number> = { linkedin: 3000, instagram: 2200, medium: 0 };

/** Cabina social: le notizie commentate, con i contenuti creati a partire dal parere. */
export function SocialCabin({ catalog, notify, onGoNews }: { catalog: PromptTemplate[]; notify: (m: string) => void; onGoNews: () => void }) {
  const [items, setItems] = useState<SocialItem[] | null>(null);
  const [open, setOpen] = useState<{ id: string; ch?: Channel } | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  useEffect(() => subscribeCabin(setItems, (e) => { setItems([]); notify(`Cabina social non disponibile: ${e.message}`); }), [notify]);
  const cur = items?.find((x) => x.id === open?.id);

  const create = async (it: SocialItem, ch: Channel) => {
    const k = `${it.id}:${ch}`;
    if (busy.has(k)) return;
    setBusy((b) => new Set(b).add(k));
    try { await savePost(it.id, ch, await createPost(it, ch, catalog, items ?? [])); }
    catch (e) { notify(`Creazione non riuscita: ${e instanceof Error ? e.message : e}`); }
    setBusy((b) => { const n = new Set(b); n.delete(k); return n; });
  };
  /** Apre il contenuto se esiste, altrimenti lo crea. */
  const pick = (it: SocialItem, ch: Channel) => { setOpen({ id: it.id, ch }); if (!it.posts?.[ch]) create(it, ch); };
  const buttons = (it: SocialItem, active?: Channel) => CHANNELS.map((c) => {
    const done = !!it.posts?.[c.k], b = busy.has(`${it.id}:${c.k}`);
    return <button key={c.k} className={`btn ${active === c.k ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={active ? active === c.k : undefined} onClick={() => pick(it, c.k)}>{b ? 'Creo…' : done ? `${c.label} ✓` : c.create}</button>;
  });

  if (!items) return <p className="lead">Caricamento…</p>;
  return <>
    <div className="cabin-head"><span className="meta">{items.length === 1 ? '1 notizia' : `${items.length} notizie`}</span><span className="spacer" /><button className="btn btn-ghost" onClick={() => setStyleOpen(true)}>Il mio stile</button></div>
    {!items.length && <div className="empty"><h2>Nessuna notizia</h2><p>Scrivi il tuo parere su una notizia di Raoul News AI 24 e premi "Crea un contenuto".</p><button className="btn btn-primary" onClick={onGoNews}>Vai a Raoul News AI 24</button></div>}
    <div className="grid news-grid">{items.map((it) => <article key={it.id} className="card news-card">
      <div className="card-top"><span className="rindex" style={{ background: indexColor(it.index || 1) }}>{it.index}</span><span className="meta">{it.source}, {day(it.date)}</span></div>
      <h3 className="card-title"><button className="news-title-btn" onClick={() => setOpen({ id: it.id })}>{it.title}</button></h3>
      <p className="cabin-opinion">{it.opinion}</p>
      <footer className="card-foot">{buttons(it)}</footer>
    </article>)}</div>
    {cur && <Modal title="Notizia" onClose={() => setOpen(null)} wide>
      <section className="detail-area">
        <h2 className="detail-title">{cur.title}</h2>
        <p className="meta">{cur.source}, {day(cur.date)}</p>
        <p>{cur.summary}</p>
        {cur.tldr.length > 0 && <ul className="tldr">{cur.tldr.map((t) => <li key={t}>{t}</li>)}</ul>}
        <h3 className="detail-sub">Il tuo parere</h3>
        <p className="opinion-text">{cur.opinion}</p>
        <div className="detail-actions">{buttons(cur, open?.ch)}<a className="btn btn-ghost" href={cur.url} target="_blank" rel="noopener noreferrer">Leggi la fonte →</a></div>
      </section>
      {open?.ch && <PostView key={`${cur.id}:${open.ch}:${cur.posts?.[open.ch]?.at ?? 0}`} it={cur} ch={open.ch} post={cur.posts?.[open.ch]} busy={busy.has(`${cur.id}:${open.ch}`)} notify={notify} onCreate={() => create(cur, open.ch!)} />}
    </Modal>}
    {styleOpen && <StyleModal notify={notify} onClose={() => setStyleOpen(false)} />}
  </>;
}

function PostView({ it, ch, post, busy, notify, onCreate }: { it: SocialItem; ch: Channel; post?: SocialPost; busy: boolean; notify: (m: string) => void; onCreate: () => void }) {
  const [text, setText] = useState(post?.text ?? '');
  const [title, setTitle] = useState(post?.title ?? '');
  const [cardTitle, setCardTitle] = useState(post?.card.title ?? '');
  const canvas = useRef<HTMLCanvasElement>(null);
  const author = auth.currentUser?.displayName || 'Raoul Alfredo Rocher';
  useEffect(() => {
    if (post && canvas.current) drawCard(canvas.current, { ...post.card, title: cardTitle || post.card.title }, CARD_SIZE[ch], sourceLabel(it.source, it.url), author).catch(() => notify('Grafica non riuscita'));
  }, [post, cardTitle, ch, it.source, it.url, author, notify, busy]); // busy: la tela esiste solo a creazione finita
  if (busy) return <section className="detail-area" aria-live="polite"><p className="news-progress">Leggo l'articolo e scrivo a partire dal tuo parere. Può servire circa un minuto.</p></section>;
  if (!post) return <section className="detail-area"><p className="meta">Contenuto non ancora creato.</p><div><button className="btn btn-primary" onClick={onCreate}>Riprova</button></div></section>;
  const dirty = text !== post.text || title !== (post.title ?? '') || cardTitle !== post.card.title;
  const save = async () => {
    const edited = post.edited || text !== post.text;
    try { await savePost(it.id, ch, { ...post, text, ...(ch === 'medium' ? { title } : {}), card: { ...post.card, title: cardTitle.trim() || post.card.title }, edited }); notify('Modifiche salvate'); } catch { notify('Salvataggio non riuscito'); }
  };
  const copy = async () => {
    try {
      if (ch === 'medium') {
        const md = `# ${title}\n\n${post.subtitle ? `*${post.subtitle}*\n\n` : ''}${text}`;
        const html = mdToHtml(md).replace(/<h2>(.*?)<\/h2>/, '<h1>$1</h1>');
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([md], { type: 'text/plain' }) })]);
      } else await navigator.clipboard.writeText(text);
      notify('Testo copiato');
    } catch { notify('Copia non riuscita'); }
    if (dirty) save();
  };
  const downloadImg = () => canvas.current?.toBlob((b) => {
    if (!b) { notify('Immagine non riuscita'); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b);
    a.download = `${ch}-${it.title.normalize('NFD').replace(/[^\w\s-]/g, '').trim().toLowerCase().split(/\s+/).slice(0, 6).join('-')}.png`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/png');
  return <section className="detail-area cabin-post">
    <div className="cabin-cols">
      <div className="cabin-text">
        {ch === 'medium' && <label className="field"><span className="field-label">Titolo</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>}
        <label className="field"><span className="field-label">Testo</span><textarea rows={ch === 'medium' ? 22 : 16} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <span className={`meta ${LIMIT[ch] && text.length > LIMIT[ch] ? 'warn' : ''}`}>{LIMIT[ch] ? `${text.length} / ${LIMIT[ch]} caratteri` : `${text.split(/\s+/).filter(Boolean).length} parole`}{post.tags?.length ? ` · Tag: ${post.tags.join(', ')}` : ''}</span>
        {!!post.check?.length && <p className="meta warn">Numeri assenti dal riassunto, da controllare nella fonte: {post.check.join('; ')}</p>}
      </div>
      <div className="cabin-graphic">
        <canvas ref={canvas} role="img" aria-label={`Grafica: ${cardTitle}`} style={{ aspectRatio: CARD_SIZE[ch].join(' / ') }} />
        <label className="field"><span className="field-label">Titolo della grafica</span><textarea rows={2} value={cardTitle} onChange={(e) => setCardTitle(e.target.value)} /></label>
      </div>
    </div>
    <div className="modal-actions">
      <button className="btn btn-ghost" onClick={() => { if (!(post.edited || dirty) || confirm('Il testo che hai modificato verrà sostituito. Continuare?')) onCreate(); }}>Rigenera</button>
      <span className="spacer" />
      {dirty && <button className="btn btn-ghost" onClick={save}>Salva modifiche</button>}
      <button className="btn btn-ghost" onClick={downloadImg}>Scarica grafica</button>
      <button className="btn btn-primary" onClick={copy}>Copia testo</button>
    </div>
  </section>;
}

function StyleModal({ notify, onClose }: { notify: (m: string) => void; onClose: () => void }) {
  const [s, setS] = useState<SocialStyle | null>(null);
  useEffect(() => { loadStyle().then(setS).catch(() => { notify('Stile non disponibile'); onClose(); }); }, [notify, onClose]);
  const save = async () => { try { await saveStyle(s!); notify('Stile salvato'); onClose(); } catch { notify('Salvataggio non riuscito'); } };
  return <Modal title="Il mio stile" onClose={onClose} wide>
    {!s ? <p className="meta">Caricamento…</p> : <>
      <label className="field"><span className="field-label">Voce e regole</span><textarea id="style-guide" rows={12} value={s.guide} onChange={(e) => setS({ ...s, guide: e.target.value })} /></label>
      <label className="field"><span className="field-label">Post di esempio</span><textarea id="style-examples" rows={12} value={s.examples} onChange={(e) => setS({ ...s, examples: e.target.value })} /></label>
      <div className="modal-actions"><span className="meta">Visibile solo a te.</span><span className="spacer" /><button className="btn btn-ghost" onClick={onClose}>Annulla</button><button className="btn btn-primary" disabled={!s.guide.trim() || !s.examples.trim()} onClick={save}>Salva</button></div>
    </>}
  </Modal>;
}
