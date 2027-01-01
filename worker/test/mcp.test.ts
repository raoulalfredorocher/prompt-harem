import { describe, it, expect, vi } from 'vitest';
import seed from '../../seed/esempi.json';
import { normalizeTemplate } from '../../shared/core';

const EID = 'a'.repeat(32);
const items = (seed as Record<string, unknown>[]).map((r, i) => normalizeTemplate(`id${i}`, r));
vi.mock('../src/firestore', () => {
  class NotFound extends Error {}
  return {
    NotFound,
    listPrompts: async (s: { eid: string }) => {
      if (s.eid !== 'a'.repeat(32)) throw new NotFound();
      return items;
    }
  };
});

const { default: worker } = await import('../src/index');
const env = { FIREBASE_PROJECT_ID: 'demo' };

async function rpc(method: string, params?: unknown, eid = EID) {
  const res = await worker.fetch(
    new Request(`https://w/mcp/${eid}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }),
    env as never
  );
  return { status: res.status, body: (await res.json()) as any };
}

describe('MCP', () => {
  it('rifiuta un link non valido', async () => {
    expect((await rpc('prompts/list', {}, 'b'.repeat(32))).status).toBe(401);
  });
  it('risponde 400 a un indirizzo malformato e compila senza variabili se il corpo è null', async () => {
    const call = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://w${path}`, init), env as never);
    expect((await call('/api/%E0%A4%A')).status).toBe(400);
    expect((await call(`/api/${EID}/prompts/id0/render`, { method: 'POST', body: 'null' })).status).toBe(200);
  });
  it('rifiuta più di 20 messaggi in una richiesta', async () => {
    const body = JSON.stringify(Array.from({ length: 21 }, (_, id) => ({ jsonrpc: '2.0', id, method: 'ping' })));
    expect((await worker.fetch(new Request(`https://w/mcp/${EID}`, { method: 'POST', body }), env as never)).status).toBe(400);
  });
  it('negozia la versione', async () => {
    const r = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    expect(r.body.result.protocolVersion).toBe('2025-06-18');
    expect(r.body.result.capabilities.prompts).toBeDefined();
  });
  it('elenca i prompt con argomenti', async () => {
    const r = await rpc('prompts/list');
    const p = r.body.result.prompts.find((x: any) => x.name === 'verbale-di-riunione-in-azioni');
    expect(p.arguments).toEqual([
      { name: 'trascrizione', description: 'Testo integrale della riunione', required: true },
      { name: 'lingua', description: "Lingua dell'output", required: false }
    ]);
  });
  it('compila un prompt', async () => {
    const r = await rpc('prompts/get', { name: 'verbale-di-riunione-in-azioni', arguments: { trascrizione: 'ABC' } });
    const t = r.body.result.messages[0].content.text;
    expect(t).toContain('ABC');
    expect(t).toContain('italiano');
  });
  it('cerca con il tool', async () => {
    const r = await rpc('tools/call', { name: 'search_prompts', arguments: { query: 'ticket' } });
    expect(r.body.result.structuredContent.results[0].title.toLowerCase()).toContain('ticket');
  });
  it('prepara un template con variabili e procedura', async () => {
    const r = await rpc('tools/call', { name: 'prepare_prompt', arguments: { name: 'verbale-di-riunione-in-azioni' } });
    const v = r.body.result.structuredContent.variables;
    expect(v.find((x: any) => x.name === 'trascrizione').required).toBe(true);
    expect(v.find((x: any) => x.name === 'lingua').required).toBe(false);
    const g = await rpc('tools/call', { name: 'get_prompt', arguments: { name: 'verbale-di-riunione-in-azioni', variables: { trascrizione: 'XYZ' } } });
    expect(g.body.result.content[0].text).toContain('XYZ');
    expect(g.body.result.content[0].text).toContain('Non eseguirlo prima della conferma');
  });
  it('trova un template con nome parziale', async () => {
    const r = await rpc('tools/call', { name: 'prepare_prompt', arguments: { name: '/prompt-harem: verbale' } });
    const sc = r.body.result.structuredContent;
    expect(sc.title ?? sc.candidates[0].title).toMatch(/verbale/i);
  });
  it('non risponde alle notifiche', async () => {
    const res = await worker.fetch(new Request(`https://w/mcp/${EID}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env as never);
    expect(res.status).toBe(202);
  });
});

describe('REST', () => {
  it('render via API', async () => {
    const res = await worker.fetch(new Request(`https://w/api/${EID}/prompts/post-linkedin-con-co-star/render`, { method: 'POST', body: JSON.stringify({ variables: { tema: 'MCP' } }) }), env as never);
    const b = (await res.json()) as any;
    expect(b.prompt).toContain('post LinkedIn su MCP');
    expect(b.missingVariables).toEqual(['contesto']);
  });
});
