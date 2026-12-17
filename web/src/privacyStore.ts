// Archivio locale (solo questo browser) per la funzione Privacy.
// Niente Firestore e niente rete: la mappa segnaposto → valori reali non lascia il dispositivo.
import type { CustomTerm, PiiType, TokenMap } from '../../shared/pii';

export interface PseudoSession {
  id: string;
  label: string;
  createdAt: number;
  updatedAt: number;
  map: TokenMap;
}

const K_SESSIONS = 'ph-pii-sessions';
const K_TERMS = 'ph-pii-terms';
const K_IGNORE = 'ph-pii-ignore';
const K_TYPES = 'ph-pii-types';
export const RETENTION_DAYS = 30;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
const write = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));

/** Sessioni salvate, eliminando quelle non usate da più di RETENTION_DAYS giorni. */
export function loadSessions(): PseudoSession[] {
  const limit = Date.now() - RETENTION_DAYS * 86400000;
  const all = read<PseudoSession[]>(K_SESSIONS, []);
  const kept = all.filter((s) => s.updatedAt >= limit);
  if (kept.length !== all.length) write(K_SESSIONS, kept);
  return kept.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveSession(s: PseudoSession) {
  const all = read<PseudoSession[]>(K_SESSIONS, []).filter((x) => x.id !== s.id);
  write(K_SESSIONS, [s, ...all]);
}

export function deleteSession(id: string) {
  write(K_SESSIONS, read<PseudoSession[]>(K_SESSIONS, []).filter((x) => x.id !== id));
}

export function deleteAllSessions() {
  localStorage.removeItem(K_SESSIONS);
}

export const loadTerms = () => read<CustomTerm[]>(K_TERMS, []);
export const saveTerms = (t: CustomTerm[]) => write(K_TERMS, t);
export const loadIgnore = () => read<string[]>(K_IGNORE, []);
export const saveIgnore = (t: string[]) => write(K_IGNORE, t);
export const loadTypes = () => read<PiiType[] | null>(K_TYPES, null);
export const saveTypes = (t: PiiType[]) => write(K_TYPES, t);
