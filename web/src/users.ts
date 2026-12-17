import { collection, deleteDoc, doc, getDocFromServer, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';

export type Role = 'admin' | 'editor' | 'reader';
export interface AppUser { email: string; name: string; role: 'reader' | 'editor' }

const col = collection(db, 'users');
const isDenied = (e: unknown) => (e as { code?: string })?.code === 'permission-denied';

/** Ruolo dell'utente collegato: admin (proprietario), editor, reader oppure null (non autorizzato). */
export async function detectRole(email: string): Promise<Role | null> {
  try {
    await getDocFromServer(doc(db, 'config', 'mcp')); // leggibile solo dal proprietario
    return 'admin';
  } catch (e) {
    if (!isDenied(e)) throw e;
  }
  try {
    const s = await getDocFromServer(doc(col, email.toLowerCase()));
    const r = s.data()?.role;
    return r === 'editor' || r === 'reader' ? r : null;
  } catch (e) {
    if (isDenied(e)) return null;
    throw e;
  }
}

export function subscribeUsers(cb: (u: AppUser[]) => void, onErr: (e: Error) => void): Unsubscribe {
  return onSnapshot(col, (s) => cb(s.docs.map((d) => d.data() as AppUser).sort((a, b) => a.name.localeCompare(b.name))), onErr);
}

export function saveUser(u: AppUser) {
  const email = u.email.trim().toLowerCase();
  return setDoc(doc(col, email), { email, name: u.name.trim(), role: u.role });
}

export const removeUser = (email: string) => deleteDoc(doc(col, email));
