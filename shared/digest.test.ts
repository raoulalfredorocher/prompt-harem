import { describe, it, expect } from 'vitest';
// @ts-expect-error modulo JavaScript del job, senza tipi
import { briefStillFits, companyOf, parseBrief, pickDigest, plainBrief } from '../news/digest.mjs';

const NOW = Date.parse('2027-01-01T12:00:00Z');
let k = 0;
const n = (o: Record<string, unknown> = {}) => {
  const id = `n${k++}`;
  return { id, title: `Titolo ${id}`, source: `Fonte ${id}`, category: 'Testate', date: '2026-12-30T10:00:00.000Z', inDash: true, index: 50, event: `evento ${id}`, ix: {}, ...o, ai: { v: 3, titleIt: `Titolo ${id}`, summary: '', tldr: [], entities: [], ...(o.ai as object) } };
};
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe('resoconto', () => {
  it('considera solo gli ultimi 7 giorni, notizie classificate e in Dashboard', () => {
    const ok = n();
    expect(ids(pickDigest([ok, n({ date: '2026-12-25T11:00:00.000Z' }), n({ inDash: false }), n({ index: undefined }), n({ ai: { v: 1 } })], {}, NOW))).toEqual([ok.id]);
  });
  it('tiene una sola notizia per evento, anche con nomi simili della stessa azienda', () => {
    const live = n({ source: 'Qwen', event: 'audio 4 live', index: 100 });
    const l = [live, n({ source: 'Qwen', event: 'audio 4', index: 90 }), n({ source: 'Qwen', event: 'image 3.5 audio 4', index: 90 })];
    expect(ids(pickDigest(l, {}, NOW))).toEqual([live.id]);
  });
  it('non unisce aziende diverse con lo stesso numero di versione', () => {
    expect(pickDigest([n({ source: 'xAI', event: '5' }), n({ source: 'OpenAI', event: '5' })], {}, NOW)).toHaveLength(2);
  });
  it('a parità di Index decidono fonti, impatto, rilevanza e novità', () => {
    const nov = n({ index: 100, ix: { novelty: 9 } }), rel = n({ index: 100, ix: { relevance: 5 } }), imp = n({ index: 100, ix: { impact: 5 } }), cov = n({ index: 100, evCoverage: 3 });
    expect(ids(pickDigest([nov, rel, imp, cov], {}, NOW))).toEqual(ids([cov, imp, rel, nov]));
  });
  it('limita le notizie per azienda, ma arriva comunque a 10', () => {
    const goog = Array.from({ length: 6 }, () => n({ source: 'Google', index: 90 }));
    const altre = Array.from({ length: 12 }, () => n());
    expect(pickDigest([...goog, ...altre], {}, NOW).slice(0, 10).filter((x: { source: string }) => x.source === 'Google')).toHaveLength(3);
    expect(pickDigest([...goog, ...altre.slice(0, 5)], {}, NOW).slice(0, 10)).toHaveLength(10);
  });
  it("riconosce l'azienda protagonista dal titolo", () => {
    expect(companyOf(n({ ai: { titleIt: 'SpaceX ha usato Claude per addestrare Grok' } }))).toBe('xAI');
  });
  it('legge il sunto e scarta le risposte inutilizzabili', () => {
    const r = Array.from({ length: 6 }, (_, i) => `Frase numero ${i} abbastanza lunga.`);
    expect(parseBrief('```json\n' + JSON.stringify(r) + '\n```')).toHaveLength(5);
    expect(parseBrief(JSON.stringify({ sunto: r }))).toHaveLength(5);
    expect(parseBrief('niente')).toBeNull();
    expect(parseBrief('["corta"]')).toBeNull();
  });
  it('conserva il sunto precedente solo se parla ancora delle stesse notizie', () => {
    const p = { brief: ['x'], briefIds: ['a', 'b', 'c', 'd', 'e'] };
    expect(briefStillFits(p, ['a', 'b', 'c', 'd', 'z'])).toBe(true);
    expect(briefStillFits(p, ['a', 'b', 'c', 'y', 'z'])).toBe(false);
    expect(plainBrief([n({ ai: { titleIt: '[AINews] Titolo' } })])).toEqual(['Titolo']);
  });
});

describe('agente Resoconto nel catalogo', () => {
  it('ha regole leggibili dal job e un solo segnaposto per le notizie', async () => {
    const body = (await import('../seed/news-catalog.json')).default.items.find((t) => t.id === 'news-agente-resoconto')!.body;
    expect(JSON.parse(body.match(/<rules>([\s\S]*?)<\/rules>/)![1])).toMatchObject({ days: 7, size: 10, briefLines: 5 });
    expect(body.split('{{notizie}}')).toHaveLength(2);
  });
});
