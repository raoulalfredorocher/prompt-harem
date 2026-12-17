// Anonimizzazione e pseudonimizzazione lato client.
// Tutto avviene in memoria nel browser: nessuna chiamata di rete.
// Tassonomia e formato dei segnaposto ([TIPO_n]) allineati alla capability
// "Rilevatore e mascheratore di PII" del catalogo, così i due strumenti si combinano.

export type PiiType =
  | 'PERSONA' | 'AZIENDA' | 'EMAIL' | 'TELEFONO' | 'CODICE_FISCALE' | 'PARTITA_IVA' | 'IBAN'
  | 'CARTA_PAGAMENTO' | 'INDIRIZZO' | 'TARGA' | 'DATA_NASCITA' | 'IDENTIFICATIVO_ONLINE' | 'ALTRO';

export const PII_TYPES: { value: PiiType; label: string }[] = [
  { value: 'PERSONA', label: 'Persone' },
  { value: 'AZIENDA', label: 'Aziende' },
  { value: 'EMAIL', label: 'Email' },
  { value: 'TELEFONO', label: 'Telefoni' },
  { value: 'CODICE_FISCALE', label: 'Codici fiscali' },
  { value: 'PARTITA_IVA', label: 'Partite IVA' },
  { value: 'IBAN', label: 'IBAN' },
  { value: 'CARTA_PAGAMENTO', label: 'Carte di pagamento' },
  { value: 'INDIRIZZO', label: 'Indirizzi' },
  { value: 'TARGA', label: 'Targhe' },
  { value: 'DATA_NASCITA', label: 'Date di nascita' },
  { value: 'IDENTIFICATIVO_ONLINE', label: 'Indirizzi IP' },
  { value: 'ALTRO', label: 'Altro (termini manuali)' }
];

export type Source = 'formato' | 'contesto' | 'dizionario' | 'manuale';

export interface Detection {
  type: PiiType;
  start: number;
  end: number;
  value: string;
  source: Source;
  canonical?: string;   // valore completo a cui ricondurre il segnaposto (es. "Mario Rossi" per "Rossi")
}

export interface CustomTerm { term: string; type: PiiType }

export interface DetectOptions {
  types?: PiiType[];            // tipi attivi; se assente, tutti
  custom?: CustomTerm[];        // termini da mascherare sempre (manuali o ricordati)
  ignore?: string[];            // valori da non mascherare (case insensitive)
}

// Ordine = priorità in caso di sovrapposizione.
const PRIORITY: PiiType[] = [
  'ALTRO', 'EMAIL', 'IBAN', 'CODICE_FISCALE', 'CARTA_PAGAMENTO', 'PARTITA_IVA', 'IDENTIFICATIVO_ONLINE',
  'DATA_NASCITA', 'TELEFONO', 'INDIRIZZO', 'TARGA', 'AZIENDA', 'PERSONA'
];

// ───────────────────────── validatori ─────────────────────────

export function validIban(raw: string): boolean {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith('IT') && s.length !== 27) return false;
  const r = s.slice(4) + s.slice(0, 4);
  let mod = 0;
  for (const ch of r) {
    const v = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) mod = (mod * 10 + Number(d)) % 97;
  }
  return mod === 1;
}

const CF_ODD: Record<string, number> = {};
'0:1,1:0,2:5,3:7,4:9,5:13,6:15,7:17,8:19,9:21,A:1,B:0,C:5,D:7,E:9,F:13,G:15,H:17,I:19,J:21,K:2,L:4,M:18,N:20,O:11,P:3,Q:6,R:8,S:12,T:14,U:16,V:10,W:22,X:25,Y:24,Z:23'
  .split(',').forEach((kv) => { const [k, v] = kv.split(':'); CF_ODD[k] = Number(v); });

export function validCodiceFiscale(raw: string): boolean {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    const c = s[i];
    sum += i % 2 === 0 ? CF_ODD[c] : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
  }
  return String.fromCharCode(65 + (sum % 26)) === s[15];
}

export function validPartitaIva(raw: string): boolean {
  const s = raw.replace(/^IT/i, '').replace(/\s+/g, '');
  if (!/^\d{11}$/.test(s) || /^0+$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    let d = Number(s[i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return (10 - (sum % 10)) % 10 === Number(s[10]);
}

export function luhn(raw: string): boolean {
  const s = raw.replace(/\D/g, '');
  if (s.length < 13 || s.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    let d = Number(s[s.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

// ───────────────────────── dizionari ─────────────────────────

// Nomi propri italiani e stranieri frequenti. Riconosciuti da soli o seguiti da un cognome.
const FIRST_NAMES = `
Alessandro Alessandra Alberto Alberta Aldo Alessio Alice Alfredo Alma Amedeo Andrea Angelo Angela Anna Annalisa Antonella Antonio Antonietta Arianna Armando Arturo Asia Aurora Barbara Beatrice Benedetta Bruno Bruna Camilla Carla Carlo Carmela Carmen Carolina Caterina Cecilia Cesare Chiara Claudia Claudio Corrado Cristian Cristina Cristiano Daniela Daniele Dario Davide Debora Denis Diana Diego Dino Domenico Donatella Edoardo Elena Eleonora Elia Elisa Elisabetta Emanuela Emanuele Emilia Emilio Emma Enrico Enrica Enzo Erica Ermanno Ernesto Ettore Eugenio Fabio Fabrizio Fabrizia Federico Federica Filippo Fiorella Flavio Flavia Francesca Francesco Franca Gabriele Gabriella Gaetano Giacomo Gianluca Gianni Giancarlo Gianfranco Giada Gino Giorgia Giorgio Giovanna Giovanni Giulia Giuliana Giuliano Giulio Giuseppe Giuseppina Graziella Greta Guido Ilaria Irene Isabella Ivan Ivana Jacopo Laura Lara Leonardo Letizia Lidia Lorenzo Lorena Loredana Luca Lucia Luciano Luciana Ludovica Luigi Luisa Manuela Manuel Marco Marcello Margherita Maria Mariangela Marianna Mario Marta Martina Matilde Matteo Mattia Maurizio Mauro Michela Michele Mirko Monica Nadia Natalia Nicola Nicoletta Nicolò Niccolò Noemi Ornella Orlando Paola Paolo Patrizia Patrizio Piero Pietro Pierluigi Raffaele Raffaella Raoul Renato Renata Riccardo Rita Roberto Roberta Rocco Romano Rosanna Rosaria Rossella Ruggero Sabrina Salvatore Samuele Sandro Sandra Sara Sergio Silvia Silvio Simona Simone Sofia Stefano Stefania Teresa Tiziana Tiziano Tommaso Ugo Umberto Valentina Valentino Valeria Valerio Vanessa Veronica Vincenzo Virginia Vito Walter Wendy
Adam Alex Amanda Anne Ben Brian Charles Chris Daniel David Elizabeth Emily Eric George Helen Jack James Jane Jennifer Jessica John Jonathan Joseph Julia Kate Kevin Linda Lisa Mark Mary Matthew Michael Nancy Patrick Paul Peter Rachel Richard Robert Ryan Sarah Steven Susan Thomas William
`.trim().split(/\s+/);

// Nomi che sono anche parole comuni: valgono solo se seguiti da un cognome.
const AMBIGUOUS_FIRST = `Rosa Viola Bianca Serena Franco Stella Marina Gemma Primo Fortunato Benedetto Gioia Celeste Speranza Vittoria Fedele Santo Felice Amato Italia Regina Grazia Pace Fiore Libero Valente Costante Massimo Giusto Leone Gloria Aurelio Silvano Romeo Dante Mercedes Angelica Concetta Assunta Immacolata Mark`
  .split(/\s+/);

const FIRST_SET = new Set(FIRST_NAMES);
const ALL_FIRST = new Set([...FIRST_NAMES, ...AMBIGUOUS_FIRST]);

// Parole con maiuscola che non sono mai cognomi (inizio frase, giorni, mesi, ecc.).
const NOT_SURNAME = new Set(`Il Lo La I Gli Le Un Una Uno Di Da In Con Su Per Tra Fra E Ed O Ma Se Che Non Del Della Dei Delle Al Alla Nel Nella Sul Sulla Come Quando Dove Perché Grazie Ciao Buongiorno Buonasera Gentile Cordiali Saluti Lunedì Martedì Mercoledì Giovedì Venerdì Sabato Domenica Gennaio Febbraio Marzo Aprile Maggio Giugno Luglio Agosto Settembre Ottobre Novembre Dicembre Via Viale Piazza Corso Spa Srl Ho Ha Hanno Sono Siamo È Era Sarà Oggi Domani Ieri Ok Re Cc Ccn Oggetto Allegato The And Of To From Dear Hi Hello Regards Best Thanks`.split(/\s+/));

const LOWER_PARTICLES = new Set(['de', 'di', 'da', 'del', 'della', 'dei', 'degli', 'dal', 'van', 'von', 'der', 'la', 'lo', 'le', "d'"]);

const CAP = "[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’]+";                    // Parola con iniziale maiuscola
const CAP_SURNAME = `(?:(?:[Dd][ei]|[Dd]al|[Dd]ella|[Dd]e|[Dd]'|[Ll][ao]|[Vv]an|[Vv]on)\\s?)?${CAP}(?:-${CAP})?`;

const TITLES = String.raw`(?:[Ss]ig\.(?:ra|na)?|[Ss]ignor(?:a|ina)?|[Dd]ott\.(?:ssa)?|[Dd]ottor(?:essa)?|[Dd]r\.|[Ii]ng\.|[Ii]ngegner[e]?|[Aa]vv\.|[Aa]vvocat[oa]|[Pp]rof\.(?:ssa)?|[Pp]rofessor(?:e|essa)?|[Aa]rch\.|[Gg]eom\.|[Rr]ag\.|[Mm]r\.?|[Mm]rs\.?|[Mm]s\.?|[Mm]ister)`;
const GREETINGS = String.raw`(?:[Gg]entil(?:e|issim[oa]|i)|[Ee]gregi[oa]|[Cc]ar[oaie]|[Cc]arissim[oa]|[Cc]iao|[Ss]alve|[Bb]uongiorno|[Bb]uonasera|[Dd]ear|[Hh]i|[Hh]ello|[Mm]i chiamo|[Ss]ono|[Dd]a parte di|[Ii]l collega|[Ll]a collega|[Cc]on|[Pp]er conto di|[Rr]eferente:?|[Cc]ontatto:?|[Nn]ome:?|[Cc]ognome:?)`;

const COMPANY_SUFFIX = String.raw`(?:S\.?\s?p\.?\s?A\.?|S\.?\s?r\.?\s?l\.?(?:\s?s\.?)?|S\.?\s?a\.?\s?s\.?|S\.?\s?n\.?\s?c\.?|S\.?\s?c\.?\s?a\.?\s?r\.?\s?l\.?|S\.?\s?c\.?\s?r\.?\s?l\.?|Soc\.\s?[Cc]oop\.?|Inc\.?|Ltd\.?|LLC|GmbH|AG|S\.A\.|SA|B\.?V\.?|PLC|plc|Corp\.?|Group|Holding|Onlus|ETS)`;

const MONTHS = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre';
const DATE = String.raw`(?:\d{1,2}[\/.\-]\d{1,2}[\/.\-](?:19|20)?\d{2}|\d{1,2}°?\s+(?:${MONTHS})\s+(?:19|20)\d{2})`;

const STREET = String.raw`(?:[Vv]ia|[Vv]iale|[Vv]\.le|[Pp]iazza|[Pp]\.zza|[Pp]iazzale|[Pp]iazzetta|[Cc]orso|[Cc]\.so|[Ll]argo|[Vv]icolo|[Vv]ico|[Ss]trada|[Ss]\.da|[Ll]ocalità|[Ll]oc\.|[Cc]ontrada|[Bb]orgo|[Ll]ungomare|[Ll]ungotevere|[Ll]ungarno|[Cc]irconvallazione|[Ss]alita|[Ss]traße|[Ss]treet|[Aa]venue)`;

// ───────────────────────── rilevamento ─────────────────────────

function* matches(re: RegExp, text: string) {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    yield m;
    if (m[0].length === 0) re.lastIndex++;
  }
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Rimuove la punteggiatura finale che le regex possono catturare. */
function trimSpan(text: string, start: number, end: number): [number, number] {
  while (end > start && (/[\s,;:.]/.test(text[end - 1]) || (text[end - 1] === ')' && !text.slice(start, end).includes('('))) && !/[A-Z]\.$/.test(text.slice(start, end))) end--;
  while (start < end && /\s/.test(text[start])) start++;
  return [start, end];
}

function rawDetect(text: string, custom: CustomTerm[]): Detection[] {
  const out: Detection[] = [];
  const add = (type: PiiType, start: number, end: number, source: Source) => {
    if (end <= start) return;
    out.push({ type, start, end, value: text.slice(start, end), source });
  };
  const group = (m: RegExpExecArray, g: number): [number, number] => {
    const s = m.index + m[0].indexOf(m[g]);
    return [s, s + m[g].length];
  };

  // Termini manuali o ricordati: hanno la precedenza su tutto.
  for (const c of custom) {
    const t = c.term.trim();
    if (t.length < 2) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(t).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu');
    for (const m of matches(re, text)) add(c.type, m.index, m.index + m[0].length, 'manuale');
  }

  for (const m of matches(/[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}.\-]+\.\p{L}{2,}/gu, text)) add('EMAIL', m.index, m.index + m[0].length, 'formato');

  for (const m of matches(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b/gi, text)) {
    // Taglia gli spazi finali e prova le lunghezze plausibili (l'IBAN può essere seguito da altre parole).
    const compact = m[0].replace(/\s+/g, '');
    for (let len = Math.min(compact.length, 34); len >= 15; len--) {
      if (validIban(compact.slice(0, len))) {
        let n = 0, end = m.index;
        while (n < len) { if (!/\s/.test(text[end])) n++; end++; }
        add('IBAN', m.index, end, 'formato');
        break;
      }
    }
  }

  for (const m of matches(/\b[A-Z]{6}\s?[0-9LMNPQRSTUV]{2}\s?[A-EHLMPRST][0-9LMNPQRSTUV]{2}\s?[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b/gi, text)) {
    if (validCodiceFiscale(m[0])) add('CODICE_FISCALE', m.index, m.index + m[0].length, 'formato');
  }

  for (const m of matches(/\b(?:\d[ \-]?){12,18}\d\b/g, text)) {
    if (luhn(m[0]) && /^\d{4}([ \-]?)\d{4}\1\d{4}/.test(m[0]) || (luhn(m[0]) && !/[ \-]/.test(m[0]) && m[0].length >= 15)) {
      add('CARTA_PAGAMENTO', m.index, m.index + m[0].length, 'formato');
    }
  }

  for (const m of matches(/\b(?:IT\s?)?\d{11}\b/gi, text)) {
    if (validPartitaIva(m[0])) add('PARTITA_IVA', m.index, m.index + m[0].length, 'formato');
  }
  // P.IVA con checksum errato ma dichiarata come tale dal contesto.
  for (const m of matches(/(?:P\.?\s?IVA|[Pp]artita\s+IVA|VAT)\s*(?:n\.?|nr\.?|:)?\s*((?:IT\s?)?\d{11})\b/g, text)) {
    const [s, e] = group(m, 1);
    add('PARTITA_IVA', s, e, 'contesto');
  }

  for (const m of matches(/\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g, text)) add('IDENTIFICATIVO_ONLINE', m.index, m.index + m[0].length, 'formato');

  const birth = new RegExp(String.raw`(?:\b[Nn]at[oaie]\b(?:\s+(?:a|ad|in)\s+${CAP}(?:\s+${CAP})?(?:\s*\([A-Z]{2}\))?)?\s*,?\s*(?:il\s+|in\s+data\s+)?|\b[Dd]ata\s+di\s+nascita\s*:?\s*|\b[Dd]\.\s?[Nn]\.\s*:?\s*|\b[Bb]orn\s+(?:on\s+)?|\b[Dd]ate\s+of\s+birth\s*:?\s*)(${DATE})`, 'gi');
  for (const m of matches(birth, text)) {
    const [s, e] = group(m, 1);
    add('DATA_NASCITA', s, e, 'contesto');
  }

  // Telefoni: cellulari (3xx) e fissi (0x), con prefisso internazionale facoltativo.
  for (const m of matches(/(?<![\w+])(?:(?:\+|00)\s?\d{2}[\s.\-]?)?(?:\(?0\d{1,3}\)?|3\d{2})[\s.\-\/]?\d{2,4}(?:[\s.\-]?\d{2,4}){1,2}(?![\w])/g, text)) {
    const digits = m[0].replace(/\D/g, '');
    const local = digits.replace(/^(?:00)?39(?=[03])/, '');
    if (local.length >= 8 && local.length <= 11) add('TELEFONO', m.index, m.index + m[0].length, 'formato');
  }
  for (const m of matches(/(?:\b[Tt]el(?:efono)?\.?|\b[Cc]ell(?:ulare)?\.?|\b[Mm]obile|\b[Ff]ax|\b[Pp]hone)\s*:?\s*((?:\+|00)?[\d][\d\s.\-\/]{5,16}\d)/g, text)) {
    const [s, e] = group(m, 1);
    add('TELEFONO', s, e, 'contesto');
  }

  const addr = new RegExp(String.raw`\b${STREET}\s+(?:(?:[A-ZÀ-Þ][\wÀ-ÿ'’.]*|\d{1,2}(?=\s+[A-ZÀ-Þ])|d[ei]|del(?:la|le|lo|l')?|degli|dei|della|di|da|al|alla|dell'|XX|IV|XXV)\s*){1,6},?\s*(?:n\.?\s*|nr\.?\s*)?\d{1,4}(?!\d)(?:\s?\/\s?[A-Za-z0-9]{1,2}|[A-Za-z](?![\wÀ-ÿ]))?(?:\s*[,\-–]?\s*\d{5})?(?:[ \t]*[,\-–]?[ \t]*${CAP}(?:[ \t]+${CAP}){0,2})?(?:[ \t]*\(\s?[A-Z]{2}\s?\))?`, 'g');
  for (const m of matches(addr, text)) {
    let [s, e] = trimSpan(text, m.index, m.index + m[0].length);
    // Non inglobare una parola maiuscola che inizia una nuova frase dopo il civico senza CAP.
    const span = text.slice(s, e);
    const civic = /\d{1,4}(?!\d)(?!\s+[A-ZÀ-Þ][a-zà-ÿ])(?:\s?\/\s?[A-Za-z0-9]{1,2}|[A-Za-z](?![\wÀ-ÿ]))?/.exec(span);
    if (civic) {
      const civicEnd = civic.index + civic[0].length;
      const after = span.slice(civicEnd);
      if (after && !/^\s*[,\-–]|^\s*\d{5}|^\s*\(/.test(after)) e = s + civicEnd;
    }
    add('INDIRIZZO', s, e, 'contesto');
  }

  // Targhe italiane attuali (AA 123 AA). Le lettere I, O, Q, U non sono usate.
  for (const m of matches(/\b[A-HJ-NPR-TV-Z]{2}\s?\d{3}\s?[A-HJ-NPR-TV-Z]{2}\b/g, text)) add('TARGA', m.index, m.index + m[0].length, 'formato');

  // Aziende: nomi seguiti da forma giuridica.
  const comp = new RegExp(String.raw`(?:[A-ZÀ-Þ0-9][\wÀ-ÿ&'’.\-]*\s+){0,3}[A-ZÀ-Þ0-9][\wÀ-ÿ&'’.\-]*\s*,?\s*${COMPANY_SUFFIX}(?![\wÀ-ÿ])`, 'g');
  for (const m of matches(comp, text)) {
    let s = m.index;
    let v = m[0];
    // Toglie parole di frase iniziali (es. "Con Acme Srl").
    const words = v.split(/\s+/);
    while (words.length > 2 && NOT_SURNAME.has(words[0])) { s += v.indexOf(words[1], words[0].length); words.shift(); v = text.slice(s, m.index + m[0].length); }
    add('AZIENDA', s, m.index + m[0].length, 'contesto');
  }

  // Persone: titoli e formule di cortesia seguiti da nome e cognome.
  const titled = new RegExp(String.raw`(?:\b${TITLES}\s+|\b${GREETINGS}\s+)(${CAP}(?:[ \t]+${CAP_SURNAME}){0,2})`, 'g');
  for (const m of matches(titled, text)) {
    const words = m[1].split(/\s+/);
    while (words.length && NOT_SURNAME.has(words[words.length - 1])) words.pop();
    if (!words.length || NOT_SURNAME.has(words[0])) continue;
    const isTitle = new RegExp(`^${TITLES}\\s`).test(m[0]);
    // Dopo un saluto serve un nome noto o un nome e cognome: "Ciao Marketing" non è una persona.
    if (!isTitle && !ALL_FIRST.has(words[0]) && words.length < 2) continue;
    if (!isTitle && words.length >= 2 && !ALL_FIRST.has(words[0]) && /^(?:[Cc]on|[Ss]ono)$/.test(m[0].split(/\s+/)[0])) continue;
    const [s] = group(m, 1);
    const last = words[words.length - 1];
    let off = 0;
    words.forEach((w, i) => { off = m[1].indexOf(w, off) + (i === words.length - 1 ? 0 : w.length); });
    add('PERSONA', s, s + off + last.length, 'contesto');
  }

  // Persone: nome proprio del dizionario, con eventuale cognome (anche con particella).
  const named = new RegExp(String.raw`(?<![\p{L}])(${CAP})((?:[ \t]+${CAP_SURNAME}){0,2})`, 'gu');
  for (const m of matches(named, text)) {
    const first = m[1];
    if (!ALL_FIRST.has(first)) { named.lastIndex = m.index + first.length; continue; }
    const rest = m[2].trim().split(/\s+/).filter(Boolean);
    while (rest.length && (NOT_SURNAME.has(rest[rest.length - 1]) || LOWER_PARTICLES.has(rest[rest.length - 1].toLowerCase()))) rest.pop();
    if (rest.length && NOT_SURNAME.has(rest[0])) rest.length = 0;
    if (!rest.length && !FIRST_SET.has(first)) continue;
    let end = m.index + first.length;
    if (rest.length) {
      const last = rest[rest.length - 1];
      end = m.index + m[0].indexOf(last, first.length) + last.length;
    }
    add('PERSONA', m.index, end, 'dizionario');
  }

  // Firma: riga di 2-3 parole maiuscole dopo un congedo.
  for (const m of matches(/(?:[Cc]ordiali saluti|[Dd]istinti saluti|[Ss]aluti|[Uu]n saluto|[Gg]razie(?: mille)?|[Bb]uon lavoro|[Rr]egards|[Bb]est|[Tt]hanks|A presto)[,.!]?\s*\n\s*([A-ZÀ-Þ][\p{L}'’]+(?:[ \t]+[A-ZÀ-Þ][\p{L}'’]+){1,2})[ \t]*$/gmu, text)) {
    const [s, e] = group(m, 1);
    add('PERSONA', s, e, 'contesto');
  }

  return out;
}

const normKey = (type: PiiType, v: string) => {
  const compact = ['IBAN', 'CODICE_FISCALE', 'CARTA_PAGAMENTO', 'TELEFONO', 'PARTITA_IVA', 'TARGA'].includes(type);
  const s = v.toLowerCase().replace(/[’]/g, "'");
  return compact ? s.replace(/[\s.\-\/()]/g, '').replace(/^(?:\+|00)39(?=\d{6,})/, '').replace(/^it(?=\d{11}$)/, '') : s.replace(/\s+/g, ' ').trim();
};

/**
 * Restituisce le entità senza sovrapposizioni, in ordine di posizione.
 * Le parti di un nome completo (es. "Rossi" dopo "Mario Rossi") ricevono lo stesso tipo,
 * così in pseudonimizzazione condividono il segnaposto.
 */
export function detectPii(text: string, opts: DetectOptions = {}): Detection[] {
  const active = new Set(opts.types ?? PII_TYPES.map((t) => t.value));
  active.add('ALTRO');
  const ignore = new Set((opts.ignore ?? []).map((s) => normKey('ALTRO', s)));
  const custom = opts.custom ?? [];
  let found = rawDetect(text, custom).filter((d) => d.source === 'manuale' || active.has(d.type));
  found = found.filter((d) => !ignore.has(normKey('ALTRO', d.value)));

  const rank = (d: Detection) => (d.source === 'manuale' ? -1 : PRIORITY.indexOf(d.type));
  found.sort((a, b) => rank(a) - rank(b) || (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const taken: Detection[] = [];
  for (const d of found) {
    if (taken.some((t) => d.start < t.end && t.start < d.end)) continue;
    taken.push(d);
  }

  // Propagazione: parti di un nome completo ("Rossi" dopo "Mario Rossi") e ragioni sociali senza forma
  // giuridica ("Acme" dopo "Acme S.r.l.") citate da sole altrove: stesso segnaposto del valore completo.
  const overlaps = (d: Detection) => taken.some((t) => d.start < t.end && t.start < d.end);
  const propagate = (type: PiiType, aliases: Map<string, Set<string>>) => {
    for (const [w, set] of aliases) {
      if (set.size !== 1 || ignore.has(w.toLowerCase())) continue;
      const canonical = [...set][0];
      for (const t of taken) if (t.type === type && t.value === w) t.canonical = canonical;
      for (const m of matches(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w)}(?![\\p{L}\\p{N}])`, 'gu'), text)) {
        const d: Detection = { type, start: m.index, end: m.index + w.length, value: w, source: 'contesto', canonical };
        if (!overlaps(d)) taken.push(d);
      }
    }
  };
  if (active.has('PERSONA')) {
    const owners = new Map<string, Set<string>>();
    for (const d of taken) {
      if (d.type !== 'PERSONA') continue;
      const parts = d.value.split(/\s+/).filter((w) => w.length >= 3 && /^[A-ZÀ-Þ]/.test(w) && !NOT_SURNAME.has(w));
      if (d.value.split(/\s+/).length < 2) continue;
      for (const w of parts) {
        if (!owners.has(w)) owners.set(w, new Set());
        owners.get(w)!.add(d.value);
      }
    }
    propagate('PERSONA', owners);
  }
  if (active.has('AZIENDA')) {
    const cores = new Map<string, Set<string>>();
    for (const d of taken) {
      if (d.type !== 'AZIENDA' || d.source === 'manuale') continue;
      const core = d.value.replace(new RegExp(`\\s*,?\\s*${COMPANY_SUFFIX}$`), '').trim();
      if (core.length < 3 || core === d.value) continue;
      if (!cores.has(core)) cores.set(core, new Set());
      cores.get(core)!.add(d.value);
    }
    propagate('AZIENDA', cores);
  }

  return taken.sort((a, b) => a.start - b.start);
}

// ───────────────────────── sostituzione ─────────────────────────

export type TokenMap = Record<string, string>; // "[PERSONA_1]" → "Mario Rossi"

export interface MaskedEntity {
  token: string;
  type: PiiType;
  original: string;
  occurrences: number;
}

export interface MaskResult {
  text: string;
  entities: MaskedEntity[];
  map: TokenMap;            // vuota in anonimizzazione
}

const TOKEN_RE = /\[([A-Z_]+)_(\d+)\]/g;

/**
 * Pseudonimizza: segnaposto numerati coerenti ([PERSONA_1]) e mappa per il ripristino.
 * existing: mappa di una sessione precedente, i cui segnaposto vengono riusati e la cui numerazione prosegue.
 */
export function pseudonymize(text: string, detections: Detection[], existing: TokenMap = {}): MaskResult {
  const map: TokenMap = { ...existing };
  const byKey = new Map<string, string>();
  const counters = new Map<string, number>();
  for (const [tok, val] of Object.entries(existing)) {
    const m = /^\[([A-Z_]+)_(\d+)\]$/.exec(tok);
    if (!m) continue;
    counters.set(m[1], Math.max(counters.get(m[1]) ?? 0, Number(m[2])));
    byKey.set(`${m[1]}|${normKey(m[1] as PiiType, val)}`, tok);
  }
  const tokens = new Map<Detection, string>();
  for (const d of [...detections].sort((x, y) => x.start - y.start)) {
    const value = d.canonical ?? d.value;
    const key = `${d.type}|${normKey(d.type, value)}`;
    let tok = byKey.get(key);
    if (!tok) {
      const n = (counters.get(d.type) ?? 0) + 1;
      counters.set(d.type, n);
      tok = `[${d.type}_${n}]`;
      map[tok] = value;
      byKey.set(key, tok);
    }
    tokens.set(d, tok);
  }
  return build(text, detections, (d) => tokens.get(d)!, map);
}

/** Anonimizza: etichette generiche senza numero ([PERSONA]) e nessuna mappa. Irreversibile. */
export function anonymize(text: string, detections: Detection[]): MaskResult {
  const r = build(text, detections, (d) => `[${d.type}]`, {});
  return { ...r, map: {} };
}

function build(text: string, detections: Detection[], tok: (d: Detection) => string, map: TokenMap): MaskResult {
  const sorted = [...detections].sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  const ents = new Map<string, MaskedEntity>();
  for (const d of sorted) {
    if (d.start < pos) continue;
    const t = tok(d);
    out += text.slice(pos, d.start) + t;
    pos = d.end;
    const e = ents.get(t + '|' + d.value);
    if (e) e.occurrences++;
    else ents.set(t + '|' + d.value, { token: t, type: d.type, original: d.value, occurrences: 1 });
  }
  out += text.slice(pos);
  return { text: out, entities: [...ents.values()], map };
}

export interface RestoreResult {
  text: string;
  restored: number;
  unknown: string[];   // segnaposto nel testo senza corrispondenza nella mappa
  unused: string[];    // segnaposto della mappa che non compaiono nel testo
}

/**
 * Reinserisce i valori reali. Tollera le varianti che un modello può introdurre:
 * minuscole, spazi interni, parentesi mancanti o doppie, markdown (**[PERSONA_1]**).
 */
export function restore(text: string, map: TokenMap): RestoreResult {
  const lookup = new Map(Object.entries(map).map(([k, v]) => [k.replace(/[[\]]/g, '').toUpperCase(), v]));
  const types = [...new Set([...lookup.keys()].map((k) => k.replace(/_\d+$/, '')))];
  const known = PII_TYPES.map((t) => t.value) as string[];
  const allTypes = [...new Set([...types, ...known])].map(escapeRe).join('|');
  const re = new RegExp(`\\[{1,2}\\s*(${allTypes})[ _](\\d+)\\s*\\]{1,2}|(?<![\\p{L}\\p{N}_])(${types.length ? types.map(escapeRe).join('|') : 'ZZZ_NONE'})_(\\d+)(?![\\p{L}\\p{N}_])`, 'giu');
  let restored = 0;
  const seen = new Set<string>();
  const unknown = new Set<string>();
  const out = text.replace(re, (all, t1, n1, t2, n2) => {
    const key = `${String(t1 ?? t2).toUpperCase()}_${n1 ?? n2}`;
    const v = lookup.get(key);
    if (v === undefined) { unknown.add(`[${key}]`); return all; }
    restored++;
    seen.add(key);
    return v;
  });
  const unused = [...lookup.keys()].filter((k) => !seen.has(k)).map((k) => `[${k}]`);
  return { text: out, restored, unknown: [...unknown], unused };
}

/** Segnaposto presenti in un testo, utile per controllare un testo restituito. */
export function tokensIn(text: string): string[] {
  return [...new Set([...text.matchAll(TOKEN_RE)].map((m) => m[0]))];
}

/** Input per la capability "Rilevatore e mascheratore di PII" del catalogo. */
export function capabilityInput(text: string, detections: Detection[], existing: TokenMap = {}) {
  const seen = new Set<string>();
  const pre = detections
    .filter((d) => d.type !== 'ALTRO' && d.type !== 'AZIENDA')
    .filter((d) => { const k = d.type + '|' + d.value; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((d) => ({ type: d.type, original: d.value }));
  return {
    request_id: `ph-${Date.now().toString(36)}`,
    text,
    existing_tokens: existing,
    pre_detected: pre
  };
}
