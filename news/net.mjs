// Lettura sicura di pagine e feed esterni: solo indirizzi pubblici (anche dopo un reindirizzamento) e dimensione massima.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const MAX_BYTES = 8e6;

/** Vero per gli indirizzi IP di reti interne, locali o riservate. */
export function isPrivateIp(ip) {
  const v4 = ip.toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  return !/^[23]/.test(v4); // IPv6: pubblici solo gli indirizzi 2000::/3 (esclude anche ::1, fc00::/7, fe80::/10 e gli IPv4 mappati in esadecimale)
}

/** Rifiuta gli indirizzi che non sono siti pubblici. Un nome che il DNS non risolve passa: la richiesta fallirà da sola. */
export async function assertPublic(url) {
  const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('indirizzo non ammesso');
  if (isIP(host)) { if (isPrivateIp(host)) throw new Error('indirizzo non pubblico'); return; }
  if (!host.includes('.') || /\.(local|localhost|internal|lan|home|arpa)$/i.test(host)) throw new Error('indirizzo non pubblico');
  const ips = await lookup(host, { all: true }).catch(() => []);
  if (ips.some((x) => isPrivateIp(x.address))) throw new Error('indirizzo non pubblico');
}

/** fetch che controlla ogni passaggio dei reindirizzamenti. */
export async function fetchPublic(url, init = {}) {
  for (let hop = 0; hop < 6; hop++) {
    await assertPublic(url);
    const r = await fetch(url, { ...init, redirect: 'manual' });
    const to = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!to) return r;
    await r.body?.cancel().catch(() => undefined);
    url = new URL(to, url).href;
  }
  throw new Error('troppi reindirizzamenti');
}

/** Testo della risposta, con limite di dimensione. */
export async function readLimited(r, max = MAX_BYTES) {
  const chunks = []; let n = 0;
  for await (const c of r.body ?? []) { n += c.length; if (n > max) throw new Error('risposta troppo grande'); chunks.push(c); }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Entità numerica HTML/XML (#233, #xE9) in carattere; quelle non valide diventano uno spazio. */
export function numericEntity(e) {
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
}
