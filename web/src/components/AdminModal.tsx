import { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { removeUser, saveUser, subscribeUsers, type AppUser } from '../users';

const ROLES = [{ v: 'reader', l: 'Lettore' }, { v: 'editor', l: 'Editor' }] as const;
const blank: AppUser = { name: '', email: '', role: 'reader' };

export function AdminModal({ onClose, notify }: { onClose: () => void; notify: (m: string) => void }) {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [form, setForm] = useState<AppUser>(blank);
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribeUsers(setUsers, (e) => notify(`Utenti non disponibili: ${e.message}`)), [notify]);

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  const add = async () => {
    setBusy(true);
    try { await saveUser(form); setForm(blank); notify('Utente autorizzato'); } catch { notify('Salvataggio non riuscito'); } finally { setBusy(false); }
  };
  const setRole = (u: AppUser, role: AppUser['role']) => saveUser({ ...u, role }).catch(() => notify('Modifica non riuscita'));
  const remove = async (u: AppUser) => {
    if (!confirm(`Togliere l'accesso a ${u.name} (${u.email})?`)) return;
    try { await removeUser(u.email); notify(u.role === 'editor' ? 'Accesso revocato. Per escluderlo anche dal connettore, usa "Rigenera link"' : 'Accesso revocato'); } catch { notify('Rimozione non riuscita'); }
  };

  return (
    <Modal title="Admin · Utenti autorizzati" onClose={onClose} wide>
      <p className="field-hint">Chi è in elenco accede con il proprio account Google. Lettore: consulta catalogo e notizie scelte. Editor: aggiunge e modifica i template, non elimina.</p>
      <div className="choose-table-wrap">
        <table className="choose-table">
          <thead><tr><th>Nome</th><th>Email</th><th>Permessi</th><th /></tr></thead>
          <tbody>
            {users.length === 0 && <tr><td colSpan={4}>Nessun utente autorizzato.</td></tr>}
            {users.map((u) => (
              <tr key={u.email}>
                <td><strong>{u.name}</strong></td>
                <td>{u.email}</td>
                <td>
                  <select value={u.role} onChange={(e) => setRole(u, e.target.value as AppUser['role'])} aria-label={`Permessi di ${u.name}`}>
                    {ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
                  </select>
                </td>
                <td className="row-actions"><button className="icon-btn" onClick={() => remove(u)} aria-label={`Rimuovi ${u.name}`}>🗑</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="user-form">
        <label className="field"><span className="field-label">Nome</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field"><span className="field-label">Email Google</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label className="field"><span className="field-label">Permessi</span>
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AppUser['role'] })}>
            {ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
          </select>
        </label>
        <button className="btn btn-primary" disabled={busy || !form.name.trim() || !validEmail} onClick={add}>Aggiungi</button>
      </div>
    </Modal>
  );
}
