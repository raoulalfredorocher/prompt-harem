import { describe, it, expect } from 'vitest';
import { cleanText, mdToHtml, parsePost, sourceLabel, unverifiedNumbers, weakness } from '../web/src/socialText';
import { renderPrompt } from './core';
import CATALOG from '../seed/news-catalog.json';

const T = 'Testo abbastanza lungo da superare il controllo minimo di ottanta caratteri previsto dal parser.';
describe('cabina social', () => {
  it('legge il JSON anche dentro un blocco di codice', () => {
    const p = parsePost('Ecco:\n```json\n' + JSON.stringify({ testo: T, grafica: { layout: 'dato', numero: '53%', titolo: 'Costa meno' } }) + '\n```', 'linkedin');
    expect(p.card.layout).toBe('dato'); expect(p.text).toBe(T); expect(p.title).toBeUndefined();
  });
  it('ripiega sulla tesi se il layout non ha i suoi contenuti', () => {
    for (const layout of ['dato', 'punti', 'confronto', 'boh']) expect(parsePost(JSON.stringify({ testo: T, grafica: { layout, titolo: 'X' } }), 'linkedin').card.layout).toBe('tesi');
  });
  it('rifiuta risposte vuote o senza grafica', () => {
    expect(() => parsePost('niente', 'linkedin')).toThrow();
    expect(() => parsePost(JSON.stringify({ testo: 'corto', grafica: { titolo: 'X' } }), 'linkedin')).toThrow();
    expect(() => parsePost(JSON.stringify({ testo: T }), 'linkedin')).toThrow();
  });
  it('toglie i trattini lunghi e conserva i paragrafi', () => {
    expect(cleanText('Costa meno — davvero.\n\nAnni 2024–2026')).toBe('Costa meno, davvero.\n\nAnni 2024-2026');
  });
  it('segnala solo i numeri assenti dalle fonti', () => {
    expect(unverifiedNumbers('Sono 1.500 aziende, il 37% e 3 regole nel 2026', 'nel 2026 ben 1500 aziende')).toEqual(['37']);
  });
  it('riconosce i testi che ricopiano il parere o sono troppo corti', () => {
    const op = "Secondo me la notizia non è che un agente devia, ma che qualcuno se n'è accorto e lo ha fermato. In azienda molti agenti vanno in produzione senza monitoraggio e senza un modo per bloccarli.";
    expect(weakness(`${op}\n\nSe ti interessa scrivimi pure.\n\nhttps://a.it/x\n\n#AI`, op, 'linkedin')).toMatch(/ricopia/);
    expect(weakness('Poche parole nuove.', op, 'linkedin')).toMatch(/corto/);
    expect(weakness(Array.from({ length: 90 }, (_, i) => `parola${i}`).join(' '), op, 'linkedin')).toBe('');
  });
  it('mostra il sito quando la fonte è un aggregatore', () => {
    expect(sourceLabel('Hacker News (AI >=100 pt)', 'https://www.reuters.com/x')).toBe('reuters.com');
    expect(sourceLabel('Datapizza', 'https://t.me/x')).toBe('Datapizza');
  });
  it('converte il Markdown e neutralizza l\'HTML', () => {
    expect(mdToHtml('## Titolo\nTesto **forte** <b>\n- uno\n- [due](https://a.it/x)')).toBe('<h2>Titolo</h2>\n<p>Testo <strong>forte</strong> &lt;b&gt;</p>\n<ul><li>uno</li><li><a href="https://a.it/x">due</a></li></ul>');
  });
  it('i tre prompt hanno tutte le variabili dichiarate e nessuna in più', () => {
    for (const ch of ['linkedin', 'instagram', 'medium']) {
      const t = CATALOG.items.find((i) => i.id === `news-template-${ch}`)!;
      const vals = Object.fromEntries(t.variables.map((v) => [v.name, 'x']));
      const r = renderPrompt(t as never, vals);
      expect(r.missing).toEqual([]); expect(r.text).not.toMatch(/\{\{/);
      for (const v of t.variables) expect(t.body).toContain(`{{${v.name}}}`);
    }
  });
});
