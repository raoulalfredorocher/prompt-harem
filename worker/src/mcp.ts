// Server MCP remoto (trasporto Streamable HTTP, risposte JSON, senza sessione).
import { listPrompts } from './firestore';
import { facets, findPrompt, mcpNames, render, search, summary } from './catalog';
import type { Source } from './env';

const SUPPORTED = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

interface RpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'search_prompts',
    title: 'Cerca nel catalogo',
    description:
      'Cerca prompt, skill e capability nel catalogo Prompt Harem descrivendo il compito da svolgere. Restituisce i template più pertinenti con id, nome, variabili e allegati. Se non trovi nulla, usa list_catalog o prompts/list e scegli tu.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Il compito da svolgere, in linguaggio naturale' },
        type: { type: 'string', enum: ['prompt', 'system', 'skill', 'capability', 'agent'] },
        category: { type: 'string' },
        framework: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        status: { type: 'string', enum: ['bozza', 'validato'] },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 }
      },
      required: ['query']
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'get_prompt',
    title: 'Ottieni un template compilato',
    description:
      'Restituisce il testo di un template del catalogo (per id o nome) con le variabili {{nome}} sostituite dai valori forniti o dai default.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Id o nome del template (da search_prompts)' },
        variables: { type: 'object', additionalProperties: { type: 'string' } }
      },
      required: ['name']
    }
  },
  {
    name: 'list_catalog',
    title: 'Panoramica del catalogo',
    description: 'Elenca tutti i template del catalogo (nome, titolo, descrizione, tipo) più categorie e framework. Utile per scegliere quando la ricerca non trova nulla.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true }
  }
];

function ok(id: RpcRequest['id'], result: unknown) {
  return { jsonrpc: '2.0', id, result };
}
function fail(id: RpcRequest['id'], code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}
const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], isError });

async function handle(env: Source, req: RpcRequest): Promise<unknown> {
  const p = req.params ?? {};
  switch (req.method) {
    case 'initialize': {
      const asked = String(p.protocolVersion ?? '');
      return ok(req.id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { prompts: { listChanged: false }, tools: { listChanged: false } },
        serverInfo: { name: 'prompt-harem', title: 'Prompt Harem', version: '1.0.0' },
        instructions:
          'Catalogo personale di prompt riutilizzabili. Usa search_prompts descrivendo il compito, poi get_prompt per ottenere il testo compilato.'
      });
    }
    case 'ping':
      return ok(req.id, {});
    case 'prompts/list': {
      const all = await listPrompts(env);
      const names = mcpNames(all);
      return ok(req.id, {
        prompts: all.map((x) => ({
          name: names.get(x.id),
          title: x.title,
          description: [x.description, `[${x.type} · ${x.framework}${x.category ? ` · ${x.category}` : ''}]`].filter(Boolean).join(' '),
          arguments: x.variables.map((v) => ({ name: v.name, description: v.description || undefined, required: !v.default }))
        }))
      });
    }
    case 'prompts/get': {
      const tpl = await findPrompt(env, String(p.name ?? ''));
      if (!tpl) return fail(req.id, -32602, `Prompt non trovato: ${p.name}`);
      const { text: body } = render(tpl, (p.arguments as Record<string, string>) ?? {});
      const links = tpl.attachments.length ? `\n\nAllegati di riferimento:\n${tpl.attachments.map((a) => `- ${a.label}: ${a.url}`).join('\n')}` : '';
      return ok(req.id, { description: tpl.description, messages: [{ role: 'user', content: { type: 'text', text: body + links } }] });
    }
    case 'tools/list':
      return ok(req.id, { tools: TOOLS });
    case 'tools/call': {
      const args = (p.arguments as Record<string, unknown>) ?? {};
      try {
        if (p.name === 'search_prompts') {
          const r = await search(env, {
            query: String(args.query ?? ''),
            type: args.type as string | undefined,
            category: args.category as string | undefined,
            framework: args.framework as string | undefined,
            status: args.status as string | undefined,
            tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
            limit: Number(args.limit ?? 10)
          });
          return ok(req.id, { ...text(JSON.stringify(r, null, 2)), structuredContent: r });
        }
        if (p.name === 'get_prompt') {
          const tpl = await findPrompt(env, String(args.name ?? ''));
          if (!tpl) return ok(req.id, text(`Template non trovato: ${args.name}`, true));
          const r = render(tpl, (args.variables as Record<string, string>) ?? {});
              const out = { ...summary(tpl), prompt: r.text, missingVariables: r.missing };
          return ok(req.id, { ...text(r.text), structuredContent: out });
        }
        if (p.name === 'list_catalog') {
          const r = await facets(env);
          return ok(req.id, { ...text(JSON.stringify(r, null, 2)), structuredContent: r });
        }
        return fail(req.id, -32602, `Tool sconosciuto: ${p.name}`);
      } catch (e) {
        return ok(req.id, text(`Errore: ${e instanceof Error ? e.message : e}`, true));
      }
    }
    default:
      return fail(req.id, -32601, `Metodo non supportato: ${req.method}`);
  }
}

export async function handleMcp(request: Request, env: Source): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  let body: RpcRequest | RpcRequest[];
  try {
    body = await request.json();
  } catch {
    return Response.json(fail(null, -32700, 'JSON non valido'), { status: 400 });
  }
  const batch = Array.isArray(body) ? body : [body];
  const responses: unknown[] = [];
  for (const msg of batch) {
    if (msg.id === undefined || msg.id === null) continue; // notifiche (es. notifications/initialized): nessuna risposta
    responses.push(await handle(env, msg));
  }
  if (!responses.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? responses : responses[0]);
}
