// Dati lasciati sul dispositivo: ruolo ricordato per l'avvio senza rete e pulizia all'uscita.
import { clearIndexedDbPersistence } from 'firebase/firestore';
import { db } from './firebase';
import type { Role } from './users';

const CLEAR = 'ph-clear-cache';
const roleKey = (email: string) => `ph-role:${email.toLowerCase()}`;

export function rememberRole(email: string, role: Role | null): void {
  try { if (role) localStorage.setItem(roleKey(email), role); else localStorage.removeItem(roleKey(email)); } catch { /* senza localStorage l'avvio offline non è disponibile */ }
}
/** Ultimo ruolo verificato su questo dispositivo: decide solo cosa mostrare, i permessi li applicano le regole Firestore. */
export function rememberedRole(email: string): Role | null {
  try { const r = localStorage.getItem(roleKey(email)); return r === 'admin' || r === 'editor' || r === 'reader' ? r : null; } catch { return null; }
}

/** All'uscita toglie i dati dell'app dal browser e ricarica: la copia locale del catalogo si cancella prima del prossimo uso. */
export function forgetDevice(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('ph-')) localStorage.removeItem(k);
    localStorage.setItem(CLEAR, '1');
  } catch { /* niente da togliere */ }
  location.reload();
}

/** Da chiamare prima di usare Firestore. Se un'altra scheda tiene aperta la copia locale si riprova: si ricarica anche lei. */
export async function clearCacheIfAsked(tries = 6): Promise<void> {
  let asked = false;
  try { asked = localStorage.getItem(CLEAR) === '1'; } catch { return; }
  for (let i = 0; asked && i < tries; i++) {
    try { await clearIndexedDbPersistence(db); localStorage.removeItem(CLEAR); return; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
}
