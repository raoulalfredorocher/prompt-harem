import { describe, it, expect, vi, beforeEach } from 'vitest';
import seed from '../../seed/esempi.json';
import { normalizeTemplate } from '../../shared/core';

const items = (seed as Record<string, unknown>[]).map((r, i) => normalizeTemplate(`id${i}`, r));
const usage = vi.fn();
vi.mock('../src/firestore', () => ({
  listPrompts: async () => items,
  incrementUsage: async (_e: unknown, id: string) => usage(id)
}));

const { default: worker } = await import('../src/index');
const env = { FIREBASE_PROJECT_ID: 'demo', ALLOWED_ORIGINS: 'http://localhost:5173', API_KEY: 'secret-key', OWNER_EMAIL: 'x@y.z', GEMINI_API_KEY: '', GCP_SERVICE_ACCOUNT: '{}' };
const ctx = { waitUntil: (p: Promise<unknown>) => p, passThroughOnException() {} } as unknown as ExecutionContext;

async function rpc(method: string, params?: unknown, key = 'secret-key') {
  const res = await worker.fetch(
    new Request('https://w/mcp', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }),
    env as never, ctx
  );
  return { status: res.status, body: (await res.json()) as any };
}

describe('MCP', () => {
  beforeEach(() => usage.mockClear());
  it('rifiuta una chiave errata', async () => {
    expect((await rpc('ping', {}, 'wrong')).status).toBe(401);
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
  it('compila un prompt e conta l’utilizzo', async () => {
    const r = await rpc('prompts/get', { name: 'verbale-di-riunione-in-azioni', arguments: { trascrizione: 'ABC' } });
    const t = r.body.result.messages[0].content.text;
    expect(t).toContain('ABC');
    expect(t).toContain('italiano');
    expect(usage).toHaveBeenCalledWith('id0');
  });
  it('cerca con il tool (ripiego testuale senza Gemini)', async () => {
    const r = await rpc('tools/call', { name: 'search_prompts', arguments: { query: 'ticket json' } });
    expect(r.body.result.structuredContent.results[0].title).toContain('ticket');
  });
  it('non risponde alle notifiche', async () => {
    const res = await worker.fetch(new Request('https://w/mcp', { method: 'POST', headers: { Authorization: 'Bearer secret-key' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env as never, ctx);
    expect(res.status).toBe(202);
  });
  it('accetta la chiave nel percorso', async () => {
    const res = await worker.fetch(new Request('https://w/mcp/secret-key', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }) }), env as never, ctx);
    expect(res.status).toBe(200);
  });
});

describe('REST', () => {
  it('render via API', async () => {
    const res = await worker.fetch(new Request('https://w/api/prompts/post-linkedin-con-co-star/render', { method: 'POST', headers: { 'X-API-Key': 'secret-key' }, body: JSON.stringify({ variables: { tema: 'MCP' } }) }), env as never, ctx);
    const b = (await res.json()) as any;
    expect(b.prompt).toContain('post LinkedIn su MCP');
    expect(b.missingVariables).toEqual(['contesto']);
  });
  it('CORS solo per le origini ammesse', async () => {
    const res = await worker.fetch(new Request('https://w/api/catalog', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env as never, ctx);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
