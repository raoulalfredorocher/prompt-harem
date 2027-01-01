import type { CardSpec } from './socialCard';

/** Niente trattini lunghi o medi nei testi (restano negli intervalli numerici, come semplice trattino). */
export const cleanText = (s: string) => s.replace(/(\d)\s?[–—]\s?(?=\d)/g, '$1-').replace(/\s+[–—]\s+/g, ', ').replace(/[–—]/g, '-').trim();

const str = (v: unknown, max: number) => (typeof v === 'string' ? cleanText(v).slice(0, max) : '');

export interface ParsedPost { text: string; title?: string; subtitle?: string; tags?: string[]; card: CardSpec }

/** Legge il JSON del modello, anche se avvolto in testo o in un blocco di codice, e scarta ciò che non serve. */
export function parsePost(raw: string, ch: string): ParsedPost {
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('risposta del modello non leggibile');
  const d = JSON.parse(raw.slice(a, b + 1)) as Record<string, unknown>;
  const text = str(d.testo, 20000);
  if (text.length < 80) throw new Error('risposta del modello incompleta');
  const g = (d.grafica ?? {}) as Record<string, unknown>;
  const points = (Array.isArray(g.punti) ? g.punti : []).map((x) => str(x, 110)).filter(Boolean).slice(0, 3);
  const versus = (Array.isArray(g.confronto) ? g.confronto : []).map((x) => ({ name: str(x?.nome, 30), text: str(x?.testo, 130) })).filter((x) => x.name && x.text).slice(0, 2);
  const number = str(g.numero, 12);
  let layout = String(g.layout ?? '').trim() as CardSpec['layout'];
  // Un layout senza i suoi contenuti diventa una tesi.
  if (!(layout === 'dato' && number) && !(layout === 'punti' && points.length > 1) && !(layout === 'confronto' && versus.length === 2)) layout = 'tesi';
  const title = str(d.titolo, 160);
  const cardTitle = str(g.titolo, 130) || title;
  if (!cardTitle) throw new Error('risposta del modello senza grafica');
  return {
    text, ...(ch === 'medium' ? { title, subtitle: str(d.sottotitolo, 240), tags: (Array.isArray(d.tag) ? d.tag : []).map((x) => str(x, 40)).filter(Boolean).slice(0, 5) } : {}),
    card: { layout, label: str(g.etichetta, 32), title: cardTitle, number, text: str(g.testo, 170), points, versus }
  };
}

/** Nome della fonte per la grafica: per gli aggregatori conta il sito dell'articolo. */
export function sourceLabel(source: string, url: string): string {
  if (/^hacker news/i.test(source)) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { /* resta il nome della fonte */ } }
  return source.replace(/\s*\([^)]*\)\s*$/, '');
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
/** Difetti che rendono il testo inutile: troppo corto o copiato dal parere. Vuoto se va bene. */
export function weakness(text: string, opinion: string, ch: string): string {
  const body = words(text.replace(/https?:\/\/\S+|#\S+/g, ' ')), op = words(opinion), n = 6;
  const seen = new Set(op.slice(0, Math.max(0, op.length - n + 1)).map((_, i) => op.slice(i, i + n).join(' ')));
  const copied = new Set<number>();
  body.forEach((_, i) => { if (seen.has(body.slice(i, i + n).join(' '))) for (let j = i; j < i + n; j++) copied.add(j); });
  if (body.length && copied.size / body.length > 0.4) return 'ricopia il parere quasi parola per parola, senza aggiungere fatti della notizia né conseguenze pratiche';
  const min = { linkedin: 70, instagram: 45, medium: 200 }[ch] ?? 0;
  return body.length < min ? `è troppo corto (${body.length} parole)` : '';
}

const norm = (n: string) => n.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.').replace(/[.,]$/, '');
/** Numeri del contenuto assenti da notizia e parere: possono venire dall'articolo completo, ma vanno controllati prima di pubblicare. */
export function unverifiedNumbers(out: string, known: string): string[] {
  const nums = (s: string) => s.replace(/https?:\/\/\S+/g, ' ').match(/\d+(?:[.,]\d+)*/g) ?? [];
  const ok = new Set(nums(known).map(norm));
  return [...new Set(nums(out))].filter((n) => !ok.has(norm(n)) && !(Number(norm(n)) <= 10 && Number.isInteger(Number(norm(n))))).slice(0, 8);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const inline = (s: string) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|\W)\*([^*\n]+)\*/g, '$1<em>$2</em>');
/** Markdown essenziale in HTML: Medium conserva titoli, elenchi e link solo se incollati come testo formattato. */
export function mdToHtml(md: string): string {
  return md.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).flatMap((block) => {
    const out: string[] = []; let li: string[] = [], tag = 'ul', p: string[] = [];
    const flush = () => { if (p.length) out.push(`<p>${p.map(inline).join('<br>')}</p>`); if (li.length) out.push(`<${tag}>${li.map((x) => `<li>${inline(x)}</li>`).join('')}</${tag}>`); p = []; li = []; };
    for (const l of block.split('\n')) {
      const h = l.match(/^#{1,4}\s+(.*)/), u = l.match(/^\s*[-*]\s+(.*)/), o = l.match(/^\s*\d+[.)]\s+(.*)/);
      if (h) { flush(); out.push(`<h2>${inline(h[1])}</h2>`); }
      else if (u || o) { const t = u ? 'ul' : 'ol'; if (p.length || (li.length && t !== tag)) flush(); tag = t; li.push((u ?? o)![1]); }
      else { if (li.length) flush(); p.push(l); }
    }
    flush();
    return out;
  }).join('\n');
}
