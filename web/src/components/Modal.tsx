import { useEffect, useRef, useState, type ReactNode } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** dirty = ci sono modifiche non salvate: Esc, clic fuori e ✕ chiedono conferma prima di chiudere. */
export function Modal({ title, onClose, children, wide, dirty }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; dirty?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const close = () => { if (!dirty || confirm('Chiudere senza salvare le modifiche?')) onClose(); };
  const [before] = useState(() => document.activeElement as HTMLElement | null); // letto prima che un campo prenda il focus da solo
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      const el = box.current;
      if (!el || [...document.querySelectorAll('[role="dialog"]')].at(-1) !== el) return; // solo la finestra in primo piano
      if (e.key === 'Escape') { closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const list = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
      if (!list.length) { e.preventDefault(); return; }
      const at = list.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? at <= 0 : at === -1 || at === list.length - 1) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [before]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} tabIndex={-1} className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="Chiudi">✕</button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
