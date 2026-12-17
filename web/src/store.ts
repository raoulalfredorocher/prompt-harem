import {
  addDoc, getDocs, query, orderBy, collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, increment, writeBatch, type Unsubscribe
} from 'firebase/firestore';
import { db } from './firebase';
import { normalizeTemplate, type PromptTemplate } from '../../shared/core';

const col = collection(db, 'prompts');

export function subscribePrompts(
  onData: (items: PromptTemplate[]) => void,
  onError: (e: Error & { code?: string }) => void
): Unsubscribe {
  return onSnapshot(
    col,
    (snap) => onData(snap.docs.map((d) => normalizeTemplate(d.id, d.data()))),
    onError
  );
}

function clean(p: PromptTemplate): Omit<PromptTemplate, 'id'> {
  const { id: _id, ...rest } = p;
  const out = { ...rest } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as Omit<PromptTemplate, 'id'>;
}

export function newId(): string {
  return doc(col).id;
}

export async function savePrompt(p: PromptTemplate): Promise<void> {
  await setDoc(doc(col, p.id), clean(p));
}

export async function deletePrompt(id: string): Promise<void> {
  await deleteDoc(doc(col, id));
}

export async function toggleFavorite(p: PromptTemplate): Promise<void> {
  await updateDoc(doc(col, p.id), { favorite: !p.favorite });
}

export async function bumpUsage(id: string): Promise<void> {
  await updateDoc(doc(col, id), { usageCount: increment(1) });
}

export async function importPrompts(items: PromptTemplate[]): Promise<void> {
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);
    for (const p of items.slice(i, i + 400)) batch.set(doc(col, p.id || newId()), clean(p));
    await batch.commit();
  }
}

export interface VersionSnapshot extends PromptTemplate {
  versionId: string;
  savedAt: number;
  note: string;
}

/** Archivia la versione corrente nello storico e salva la nuova. */
export async function saveAsNewVersion(prev: PromptTemplate, next: PromptTemplate, note: string): Promise<void> {
  const { embedding: _e, embeddingModel: _m, ...snapshot } = clean(prev) as PromptTemplate;
  await addDoc(collection(db, 'prompts', prev.id, 'versions'), { ...snapshot, savedAt: Date.now(), note });
  await savePrompt(next);
}

export async function listVersions(id: string): Promise<VersionSnapshot[]> {
  const snap = await getDocs(query(collection(db, 'prompts', id, 'versions'), orderBy('savedAt', 'desc')));
  return snap.docs.map((d) => {
    const data = d.data();
    return { ...normalizeTemplate(id, data), versionId: d.id, savedAt: Number(data.savedAt), note: String(data.note ?? '') };
  });
}

export async function setType(id: string, type: PromptTemplate['type']): Promise<void> {
  await updateDoc(doc(col, id), { type });
}

export async function setTitle(id: string, title: string): Promise<void> {
  await updateDoc(doc(col, id), { title });
}
