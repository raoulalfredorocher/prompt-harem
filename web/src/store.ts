import {
  getDocs, query, orderBy, collection, doc, onSnapshot, updateDoc, increment, writeBatch, type Unsubscribe
} from 'firebase/firestore';
import { db } from './firebase';
import { commitWithExport, hasExportTarget } from './mcpExport';
import { normalizeTemplate, syncVariables, type PromptTemplate } from '../../shared/core';

const col = collection(db, 'prompts');

export function subscribePrompts(
  onData: (items: PromptTemplate[], fromServer: boolean) => void,
  onError: (e: Error & { code?: string }) => void
): Unsubscribe {
  return onSnapshot(
    col,
    { includeMetadataChanges: true }, // serve a sapere quando la cache è stata confermata dal server
    (snap) => onData(snap.docs.map((d) => normalizeTemplate(d.id, d.data())), !snap.metadata.fromCache),
    onError
  );
}

function clean(p: PromptTemplate): Omit<PromptTemplate, 'id'> {
  const { id: _id, ...rest } = { ...p, variables: syncVariables(p.body, p.variables) };
  const out = { ...rest } as Record<string, unknown>;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as Omit<PromptTemplate, 'id'>;
}

/** Il template come lo rileggerà l'app: è la forma copiata per il connettore. */
const saved = (p: PromptTemplate) => normalizeTemplate(p.id, clean(p) as unknown as Record<string, unknown>);

export function newId(): string {
  return doc(col).id;
}

export async function savePrompt(p: PromptTemplate): Promise<void> {
  await commitWithExport((b) => b.set(doc(col, p.id), clean(p)), [saved(p)]);
}

/** Scrive solo l'indice semantico: non tocca testo, preferito e contatore cambiati nel frattempo. */
export async function saveEmbedding(id: string, e: { embedding: string; embeddingModel: string; embeddingKey: string }): Promise<void> {
  await updateDoc(doc(col, id), e);
}

/** Elimina il template con il suo storico. */
export async function deletePrompt(id: string): Promise<void> {
  const versions = (await getDocs(collection(db, 'prompts', id, 'versions'))).docs;
  for (let i = 0; i < versions.length; i += 400) {
    const b = writeBatch(db);
    versions.slice(i, i + 400).forEach((d) => b.delete(d.ref));
    await b.commit();
  }
  await commitWithExport((b) => b.delete(doc(col, id)), [], [id]);
}

export async function toggleFavorite(p: PromptTemplate): Promise<void> {
  await updateDoc(doc(col, p.id), { favorite: !p.favorite });
}

export async function bumpUsage(id: string): Promise<void> {
  await updateDoc(doc(col, id), { usageCount: increment(1) });
}

/** Importa un elenco. Gli elementi già presenti passano prima dallo storico: l'importazione si può sempre annullare. */
export async function importPrompts(items: PromptTemplate[], existing: PromptTemplate[]): Promise<void> {
  const old = new Map(existing.map((p) => [p.id, p]));
  const step = hasExportTarget() ? 10 : 200; // con la copia per il connettore le regole Firestore verificano ogni elemento: lotti piccoli
  for (let i = 0; i < items.length; i += step) {
    const part = items.slice(i, i + step);
    await commitWithExport((b) => {
      for (const p of part) {
        const prev = old.get(p.id);
        if (prev) archive(b, prev, "Prima dell'importazione da JSON");
        b.set(doc(col, p.id), clean(p));
      }
    }, part.map(saved));
  }
}

export interface VersionSnapshot extends PromptTemplate {
  versionId: string;
  savedAt: number;
  note: string;
}

function archive(b: ReturnType<typeof writeBatch>, prev: PromptTemplate, note: string): void {
  const { embedding: _e, embeddingModel: _m, embeddingKey: _k, ...snapshot } = clean(prev) as PromptTemplate;
  b.set(doc(collection(db, 'prompts', prev.id, 'versions')), { ...snapshot, savedAt: Date.now(), note });
}

/** Archivia la versione corrente nello storico e salva la nuova, in un'unica scrittura: o entrambe o nessuna. */
export async function saveAsNewVersion(prev: PromptTemplate, next: PromptTemplate, note: string): Promise<void> {
  await commitWithExport((b) => { archive(b, prev, note); b.set(doc(col, next.id), clean(next)); }, [saved(next)]);
}

export async function listVersions(id: string): Promise<VersionSnapshot[]> {
  const snap = await getDocs(query(collection(db, 'prompts', id, 'versions'), orderBy('savedAt', 'desc')));
  return snap.docs.map((d) => {
    const data = d.data();
    return { ...normalizeTemplate(id, data), versionId: d.id, savedAt: Number(data.savedAt), note: String(data.note ?? '') };
  });
}
