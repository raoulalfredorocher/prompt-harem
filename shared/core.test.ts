import { describe, it, expect } from 'vitest';
import { encodeEmbedding, decodeEmbedding, cosine, syncVariables, renderPrompt, slugify, rankByQuery, normalizeTemplate } from './core';

describe('core', () => {
  it('quantizzazione int8 conserva la similarità', () => {
    const a = Array.from({ length: 768 }, (_, i) => Math.sin(i));
    const b = a.map((x, i) => x + Math.cos(i * 3) * 0.3);
    const exact = (() => { let s = 0, na = 0, nb = 0; for (let i = 0; i < 768; i++) { s += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2; } return s / Math.sqrt(na * nb); })();
    const q = cosine(decodeEmbedding(encodeEmbedding(a)), decodeEmbedding(encodeEmbedding(b)));
    expect(Math.abs(q - exact)).toBeLessThan(0.01);
    expect(encodeEmbedding(a).length).toBe(1024);
  });
  it('variabili e render', () => {
    const vars = syncVariables('Ciao {{ nome }} e {{x}} {{nome}}', [{ name: 'x', default: 'D' }]);
    expect(vars.map((v) => v.name)).toEqual(['nome', 'x']);
    expect(renderPrompt({ body: '{{nome}}-{{x}}', variables: vars }, {}).text).toBe('{{nome}}-D');
  });
  it('slug', () => expect(slugify('Verbale: riunione è più!')).toBe('verbale-riunione-e-piu'));
  it('una parola non restituisce tutto il catalogo', () => {
    const mk = (id: string, title: string, v: number[]) => ({ ...normalizeTemplate(id, { title, body: 'testo' }), embedding: encodeEmbedding(v) });
    const base = Array.from({ length: 8 }, (_, i) => Math.cos(i));
    const items = [mk('m', 'Prompt template manager', base.map((x, i) => x + (i === 0 ? 0.3 : 0))), mk('a', 'Traduttore', base.map((x, i) => x + (i === 1 ? 0.6 : 0))), mk('b', 'Verbale', base.map((x, i) => x + (i === 2 ? 0.6 : 0)))];
    const qv = decodeEmbedding(encodeEmbedding(base.map((x, i) => x + (i === 0 ? 0.3 : 0))));
    expect(rankByQuery(items, 'manager', qv).map((r) => r.item.id)).toEqual(['m']);
  });
  it('ricerca testuale', () => {
    const a = normalizeTemplate('a', { title: 'Verbale riunione', body: 'x' });
    const b = normalizeTemplate('b', { title: 'Post', body: 'y' });
    expect(rankByQuery([a, b], 'riunione').map((r) => r.item.id)).toEqual(['a']);
  });
});
