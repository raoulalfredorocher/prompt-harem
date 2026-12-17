import { describe, it, expect } from 'vitest';
import { detectPii, pseudonymize, anonymize, restore, validIban, validCodiceFiscale, validPartitaIva, luhn, capabilityInput } from './pii';

const SAMPLE = `Gentile Dott.ssa Laura Bianchi,
le scrivo per conto di Acme Consulting S.r.l. (P.IVA 12345678903) riguardo al contratto di Mario Rossi,
nato a Cremona il 12/03/1985, codice fiscale RSSMRA85C12D150Y, residente in Via Giuseppe Verdi 15, 26025 Pandino (CR).
Può contattarlo al +39 347 123 4567 o a mario.rossi@example.com. IBAN: IT60 X054 2811 1010 0000 0123 456.
La targa dell'auto aziendale è AB123CD. Rossi ha chiesto di rispondere entro venerdì.
Server: 192.168.1.20

Cordiali saluti
Paolo Verdi`;

const values = (text: string) => detectPii(text).map((d) => `${d.type}:${d.value}`);

describe('validatori', () => {
  it('IBAN', () => {
    expect(validIban('IT60 X054 2811 1010 0000 0123 456')).toBe(true);
    expect(validIban('IT60X0542811101000000123457')).toBe(false);
  });
  it('codice fiscale con carattere di controllo', () => {
    expect(validCodiceFiscale('RSSMRA85C12D150Y')).toBe(true);
    expect(validCodiceFiscale('RSSMRA85C12D150A')).toBe(false);
  });
  it('partita IVA', () => {
    expect(validPartitaIva('12345678903')).toBe(true);
    expect(validPartitaIva('12345678901')).toBe(false);
  });
  it('carta (Luhn)', () => {
    expect(luhn('4111 1111 1111 1111')).toBe(true);
    expect(luhn('4111 1111 1111 1112')).toBe(false);
  });
});

describe('rilevamento', () => {
  const v = values(SAMPLE);
  it.each([
    'PERSONA:Laura Bianchi', 'AZIENDA:Acme Consulting S.r.l.', 'PARTITA_IVA:12345678903', 'PERSONA:Mario Rossi',
    'DATA_NASCITA:12/03/1985', 'CODICE_FISCALE:RSSMRA85C12D150Y', 'INDIRIZZO:Via Giuseppe Verdi 15, 26025 Pandino (CR)',
    'TELEFONO:+39 347 123 4567', 'EMAIL:mario.rossi@example.com', 'IBAN:IT60 X054 2811 1010 0000 0123 456',
    'TARGA:AB123CD', 'PERSONA:Rossi', 'IDENTIFICATIVO_ONLINE:192.168.1.20', 'PERSONA:Paolo Verdi'
  ])('trova %s', (x) => expect(v).toContain(x));

  it('non segnala parole comuni', () => {
    expect(values('Il report di marzo è pronto. Ciao a tutti, ci vediamo via email 3 volte a settimana.')).toEqual([]);
    expect(values('La riunione è il 12/03/2025 alle 15.')).toEqual([]);
  });

  it('termini manuali e da ignorare', () => {
    const d = detectPii('Progetto Fenice per Mario Rossi', { custom: [{ term: 'Progetto Fenice', type: 'ALTRO' }], ignore: ['Mario Rossi'] });
    expect(d.map((x) => `${x.type}:${x.value}`)).toEqual(['ALTRO:Progetto Fenice']);
  });

  it('tipi disattivati', () => {
    expect(detectPii('Scrivi a a@b.it, Mario Rossi', { types: ['EMAIL'] }).map((d) => d.type)).toEqual(['EMAIL']);
  });

  it('nome preceduto da una parola maiuscola e cognome isolato', () => {
    const t = 'Partecipano Luca Bianchi e Francesca De Luca. Bianchi porta il portatile.';
    const r = pseudonymize(t, detectPii(t));
    expect(r.text).toBe('Partecipano [PERSONA_1] e [PERSONA_2]. [PERSONA_1] porta il portatile.');
  });

  it('ragione sociale senza forma giuridica', () => {
    const t = 'Contratto con Acme Consulting S.r.l. firmato: Acme Consulting paga a 60 giorni.';
    expect(pseudonymize(t, detectPii(t)).text).toBe('Contratto con [AZIENDA_1] firmato: [AZIENDA_1] paga a 60 giorni.');
  });

  it('telefono fisso e cellulare senza prefisso', () => {
    expect(values('Tel. 0373 123456, cell 333-1234567')).toEqual(['TELEFONO:0373 123456', 'TELEFONO:333-1234567']);
  });
});

describe('pseudonimizzazione', () => {
  it('segnaposto coerenti, cognome isolato = stessa persona', () => {
    const d = detectPii(SAMPLE);
    const r = pseudonymize(SAMPLE, d);
    expect(r.text).toContain('[PERSONA_2]');
    expect(r.text).not.toContain('Rossi');
    expect(r.text).not.toContain('mario.rossi@example.com');
    const mario = Object.entries(r.map).find(([, v]) => v === 'Mario Rossi')![0];
    expect(r.text.split(mario).length - 1).toBe(2); // "Mario Rossi" e poi "Rossi"
    expect(restore(r.text, r.map).text).toBe(SAMPLE.replace(/\bRossi ha/, 'Mario Rossi ha'));
  });

  it('prosegue la numerazione di una sessione precedente', () => {
    const t = 'Scrivi a Mario Rossi e a Giulia Neri';
    const r = pseudonymize(t, detectPii(t), { '[PERSONA_1]': 'Giulia Neri' });
    expect(r.text).toBe('Scrivi a [PERSONA_2] e a [PERSONA_1]');
  });

  it('ripristino tollerante alle varianti del modello', () => {
    const map = { '[PERSONA_1]': 'Mario Rossi', '[EMAIL_1]': 'm@x.it' };
    const r = restore('Caro **[PERSONA_1]**, scrivo a [email_1] e a PERSONA_1. Poi [PERSONA_9].', map);
    expect(r.text).toBe('Caro **Mario Rossi**, scrivo a m@x.it e a Mario Rossi. Poi [PERSONA_9].');
    expect(r.unknown).toEqual(['[PERSONA_9]']);
  });

  it('anonimizzazione senza mappa', () => {
    const t = 'Mario Rossi, mario@x.it';
    const r = anonymize(t, detectPii(t));
    expect(r.text).toBe('[PERSONA], [EMAIL]');
    expect(r.map).toEqual({});
  });

  it('input per la capability del catalogo', () => {
    const t = 'Mario Rossi, mario@x.it';
    const j = capabilityInput(t, detectPii(t));
    expect(j.pre_detected).toEqual([{ type: 'PERSONA', original: 'Mario Rossi' }, { type: 'EMAIL', original: 'mario@x.it' }]);
  });
});
