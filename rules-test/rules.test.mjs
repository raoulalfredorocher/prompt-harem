// Permessi di firestore.rules sull'emulatore, con utenti e dati finti. Si esegue con `npm test`.
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

const OWNER = 'owner@example.test';
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').replaceAll('__OWNER_EMAIL__', OWNER);
const PROJECT = 'demo-prompt-harem';
const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules, host: '127.0.0.1', port: 8099 } });
const as = (uid, email, email_verified = true) => env.authenticatedContext(uid, { email, email_verified }).firestore();
const owner = as('o', OWNER), ed = as('e', 'ed@example.test'), rd = as('r', 'rd@example.test'), str = as('s', 'x@example.test'), unv = as('u', OWNER, false);
const anon = env.unauthenticatedContext().firestore();
const P = { title: 't', body: 'b', type: 'prompt', status: 'bozza', tags: [], usageCount: 0 };
const EID = 'f'.repeat(64), OLD = 'a'.repeat(64), X = Array(8).fill('x');
const TRANSLATOR = 'wqRZSlk8ccocPCIrgUAW';

await env.clearFirestore();
await env.withSecurityRulesDisabled(async (a) => {
  const d = a.firestore(), put = (p, v) => setDoc(doc(d, p), v);
  await put('users/ed@example.test', { role: 'editor', name: 'E', email: 'ed@example.test' });
  await put('users/rd@example.test', { role: 'reader', name: 'R', email: 'rd@example.test' });
  for (const id of ['p1', 'news-agente-selezione', TRANSLATOR]) await put(`prompts/${id}`, P);
  await put('prompts/p1/versions/v1', P);
  for (const e of [EID, OLD]) { await put(`exports/${e}`, { updatedAt: 1, count: 1 }); await put(`exports/${e}/items/p1`, P); }
  await put('config/gemini', { apiKey: 'x' }); await put('config/mcp', { exportId: EID }); await put('connector/current', { exportId: EID });
  await put('newsSources/a', { collect: true, cells: X, order: 1 }); await put('newsSources/b', { collect: false, cells: X, order: 2 });
  for (const k of ['newsAi', 'newsHidden', 'public', 'newsFeedback', 'newsOpinions', 'socialItems', 'socialStyle']) await put(`${k}/x`, { a: 1 });
});

let n = 0, bad = 0;
const t = async (name, expected, op) => {
  let ok = true;
  try { await (expected === 'sì' ? assertSucceeds(op()) : assertFails(op())); } catch (e) { ok = false; bad++; console.error(e.message); }
  console.log(`${ok ? '✓' : '✗'} ${String(++n).padStart(2)} ${expected.padEnd(2)} ${name}`);
};
const no = (name, op) => t(name, 'no', op), yes = (name, op) => t(name, 'sì', op);
/** Salva un template e la copia per il connettore nello stesso lotto, come fa l'app. */
const withExport = (db, id, data, copy = data, eid = EID) => () => { const b = writeBatch(db); b.set(doc(db, `prompts/${id}`), data); b.set(doc(db, `exports/${eid}/items/${id}`), copy); b.set(doc(db, `exports/${eid}`), { updatedAt: Date.now() }, { merge: true }); return b.commit(); };

await no('anonimo legge i template', () => getDocs(collection(anon, 'prompts')));
await no('estraneo con login legge i template', () => getDocs(collection(str, 'prompts')));
await no('proprietario con email non verificata legge config', () => getDoc(doc(unv, 'config/mcp')));
await no('estraneo si assegna un ruolo', () => setDoc(doc(str, 'users/x@example.test'), { role: 'editor', name: 'x', email: 'x@example.test' }));
await no('lettore si promuove editor', () => setDoc(doc(rd, 'users/rd@example.test'), { role: 'editor', name: 'x', email: 'rd@example.test' }));
await no('editor elenca gli utenti', () => getDocs(collection(ed, 'users')));
await no('proprietario crea un utente admin', () => setDoc(doc(owner, 'users/z@z.it'), { role: 'admin', name: 'z', email: 'z@z.it' }));
for (const k of ['gemini', 'mcp']) await no(`editor legge config/${k}`, () => getDoc(doc(ed, `config/${k}`)));
await yes('proprietario legge config/mcp', () => getDoc(doc(owner, 'config/mcp')));

await yes('lettore legge i template', () => getDocs(collection(rd, 'prompts')));
await no('lettore scrive un template', () => setDoc(doc(rd, 'prompts/p1'), P));
await yes('editor modifica un template', () => setDoc(doc(ed, 'prompts/p1'), P));
await no('editor elimina un template', () => deleteDoc(doc(ed, 'prompts/p1')));
await no('editor modifica una versione dello storico', () => setDoc(doc(ed, 'prompts/p1/versions/v1'), P));
await no('editor crea una versione senza i campi del template', () => setDoc(doc(ed, 'prompts/p1/versions/x'), { savedAt: 1 }));
await yes('editor archivia una versione', () => setDoc(doc(ed, 'prompts/p1/versions/v2'), { ...P, savedAt: 1 }));
await no('editor salva un indice non valido', () => setDoc(doc(ed, 'prompts/p3'), { ...P, embedding: '!!!' }));
await no('editor crea un template con un id riservato al job', () => setDoc(doc(ed, 'prompts/news-nuovo'), P));
for (const id of ['news-agente-selezione', TRANSLATOR]) {
  await no(`editor riscrive un prompt del job (${id})`, () => setDoc(doc(ed, `prompts/${id}`), { ...P, body: 'altro' }));
  await yes(`editor conta un utilizzo (${id})`, () => updateDoc(doc(ed, `prompts/${id}`), { usageCount: 1 }));
}
await yes('proprietario riscrive un prompt del job', () => setDoc(doc(owner, 'prompts/news-agente-selezione'), { ...P, body: 'altro' }));

await no('anonimo elenca gli export', () => getDocs(collection(anon, 'exports')));
await no('anonimo legge tutti gli elementi esportati', () => getDocs(collectionGroup(anon, 'items')));
await yes('chi ha il link in uso legge gli elementi', () => getDocs(collection(anon, `exports/${EID}/items`)));
await no('chi ha un link revocato legge la testata', () => getDoc(doc(anon, `exports/${OLD}`)));
await no('chi ha un link revocato legge gli elementi', () => getDocs(collection(anon, `exports/${OLD}/items`)));
await yes('editor legge l\'id dell\'export', () => getDoc(doc(ed, 'connector/current')));
await no('lettore legge l\'id dell\'export', () => getDoc(doc(rd, 'connector/current')));
await no('editor cambia l\'id dell\'export', () => setDoc(doc(ed, 'connector/current'), { exportId: OLD }));
await yes('editor salva un template con la copia per il connettore', withExport(ed, 'nuovo', P));
await yes('la copia può non avere l\'indice semantico', withExport(ed, 'nuovo2', { ...P, embedding: 'QUJD', embeddingModel: 'm', embeddingKey: 'k' }, P));
await no('editor esporta un testo diverso dal template', withExport(ed, 'nuovo', P, { ...P, body: 'altro' }));
await no('editor esporta nel link revocato', withExport(ed, 'nuovo', P, P, OLD));
await no('editor esporta un elemento senza template', () => setDoc(doc(ed, `exports/${EID}/items/fantasma`), P));
await no('editor svuota l\'export', () => deleteDoc(doc(ed, `exports/${EID}/items/p1`)));
await no('lettore scrive nell\'export', withExport(rd, 'nuovo', P));
await yes('dieci template con la copia in un solo lotto', () => { const b = writeBatch(ed); for (let i = 0; i < 10; i++) { b.set(doc(ed, `prompts/l${i}`), P); b.set(doc(ed, `exports/${EID}/items/l${i}`), P); } b.set(doc(ed, `exports/${EID}`), { updatedAt: 9 }, { merge: true }); return b.commit(); });
await yes('proprietario allinea l\'export', () => setDoc(doc(owner, `exports/${EID}/items/p9`), P));

await no('anonimo elenca tutte le fonti', () => getDocs(query(collection(anon, 'newsSources'), limit(200))));
const active = (...q) => () => getDocs(query(collection(anon, 'newsSources'), where('collect', '==', true), ...q));
await yes('il job elenca le fonti attive, a pagine', active(limit(200)));
await no('anonimo elenca le fonti attive senza limite', active());
await yes('il job elenca le notizie eliminate, a pagine', () => getDocs(query(collection(anon, 'newsHidden'), limit(300))));
await no('anonimo elenca le notizie eliminate senza limite', () => getDocs(collection(anon, 'newsHidden')));
await yes('lettore elenca le notizie eliminate', () => getDocs(collection(rd, 'newsHidden')));
await yes('il job legge i prompt pubblicati', () => getDoc(doc(anon, 'public/newsPrompts')));
await no('anonimo elenca public', () => getDocs(collection(anon, 'public')));
await no('editor pubblica i prompt del job', () => setDoc(doc(ed, 'public/newsPrompts'), { a: 1 }));
for (const k of ['newsAi', 'newsFeedback', 'newsOpinions', 'socialItems', 'socialStyle']) await no(`editor legge ${k}`, () => getDocs(collection(ed, k)));

// Le stesse letture del job, con l'API REST che usa davvero.
const rest = `http://127.0.0.1:8099/v1/projects/${PROJECT}/databases/(default)/documents`;
const code = async (name, expected, p) => { const r = await p; const ok = r.status === expected; if (!ok) { bad++; console.error(await r.text()); } console.log(`${ok ? '✓' : '✗'} ${String(++n).padStart(2)} REST ${name}: ${r.status}`); };
await code('notizie eliminate a pagine', 200, fetch(`${rest}/newsHidden?pageSize=300&mask.fieldPaths=at`));
await code('fonti attive', 200, fetch(`${rest}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'newsSources' }], where: { fieldFilter: { field: { fieldPath: 'collect' }, op: 'EQUAL', value: { booleanValue: true } } }, limit: 200 } }) }));
await code('elementi del connettore', 200, fetch(`${rest}/exports/${EID}/items?pageSize=300`));
await code('link revocato', 403, fetch(`${rest}/exports/${OLD}`));

await env.cleanup();
console.log(bad ? `${bad} controlli su ${n} non riusciti` : `${n} controlli riusciti`);
process.exit(bad ? 1 : 0);
