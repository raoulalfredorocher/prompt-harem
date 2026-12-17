import { collection, doc, getDocFromServer, onSnapshot, setDoc, deleteDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import { SOURCES } from './news-sources';

export interface SourceRow { id: string; order: number; cells: string[] }

const col = collection(db, 'newsSources');
const flag = doc(db, 'config', 'news');

/** Carica una sola volta le 137 fonti iniziali. */
export async function seedSourcesOnce(): Promise<void> {
  const f = await getDocFromServer(flag);
  if (f.exists() && f.data()?.seeded) return;
  const b = writeBatch(db);
  SOURCES.forEach((cells, i) => b.set(doc(col, `s${String(i + 1).padStart(4, '0')}`), { order: i + 1, cells }));
  b.set(flag, { seeded: true });
  await b.commit();
}

export function subscribeSources(cb: (rows: SourceRow[]) => void, onErr: (e: Error) => void): Unsubscribe {
  return onSnapshot(col, (s) => cb(s.docs.map((d) => ({ id: d.id, order: Number(d.data().order) || 0, cells: (d.data().cells as string[]) ?? [] })).sort((a, b) => a.order - b.order)), onErr);
}

export const saveSource = (r: SourceRow) => setDoc(doc(col, r.id || doc(col).id), { order: r.order, cells: r.cells });
export const deleteSource = (id: string) => deleteDoc(doc(col, id));
