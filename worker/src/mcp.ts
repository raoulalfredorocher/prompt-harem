// Server MCP remoto (trasporto Streamable HTTP, risposte JSON, senza sessione).
import { listPrompts, NotFound } from './firestore';
import { facets, findPrompt, fuzzyFind, mcpNames, render, search, summary } from './catalog';
import type { Source } from './env';

const SUPPORTED = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

interface RpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const PROCEDURE = `Catalogo personale di prompt (Prompt Harem). Quando l'utente chiede di usare un elemento del catalogo (prompt template, prompt di sistema, skill, tool o agente), segui SEMPRE questa procedura, senza saltare passi. Riconosci come richiesta di template anche queste forme, con o senza maiuscole e spazi: "/prompt-harem: <nome>", "/prompt-harem <nome>", "/ph <nome>", "@prompt-harem <nome>", "Prompt Harem: <nome>", "usa il template <nome>". Il <nome> può essere parziale o un sinonimo (es. "pii", "powerpoint", "verbale"): passalo così com'è a prepare_prompt.
1. Chiama prepare_prompt con quanto indicato dall'utente. Se ci sono più candidati, elencali e fai scegliere.
2. Mostra le variabili in un elenco (nome, a cosa serve, valore di default). Chiedi in un unico messaggio SOLO i valori obbligatori mancanti; per le altre indica che verrà usato il default salvo diversa indicazione. Usa i valori già presenti nel messaggio dell'utente o nei file allegati.
3. Chiama get_prompt con i valori raccolti e mostra il prompt compilato PER INTERO in un unico blocco di codice. Chiedi: "Vuoi modificarlo o lo eseguo?".
4. NON eseguire il prompt finché l'utente non conferma. Se l'utente incolla una versione modificata o chiede modifiche, usa quella come prompt definitivo.
5. Dopo la conferma, esegui il prompt definitivo come se fosse il messaggio dell'utente e rispondi solo con il risultato.`;

const TOOLS = [
  {
    name: 'search_prompts',
    title: 'Cerca nel catalogo',
    description:
      'Cerca prompt, skill e tool nel catalogo Prompt Harem descrivendo il compito da svolgere. Restituisce i template più pertinenti con id, nome, variabili e allegati. Se non trovi nulla, usa list_catalog o prompts/list e scegli tu.',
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
    name: 'prepare_prompt',
    title: 'Prepara un template da compilare',
    description:
      "PRIMO passo quando l'utente vuole usare un elemento del catalogo (es. '/prompt-harem: pii', 'Prompt Harem: verbale riunione'). Accetta nome parziale o sinonimo; se ci sono più corrispondenze restituisce i candidati da far scegliere. Trova il template per id, nome o descrizione e restituisce le variabili (descrizione, default, obbligatorietà) e la procedura da seguire. Non esegue nulla.",
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: "Id, nome o descrizione del template richiesto dall'utente" } },
      required: ['name']
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'get_prompt',
    title: 'Compila il template',
    description:
      "SECONDO passo, dopo prepare_prompt e dopo aver raccolto i valori dall'utente. Restituisce il prompt compilato con i valori forniti (o i default). Il risultato va MOSTRATO all'utente per intero in un blocco di codice e NON eseguito finché l'utente non conferma.",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Id o nome del template (da prepare_prompt)' },
        variables: { type: 'object', additionalProperties: { type: 'string' } }
      },
      required: ['name']
    },
    annotations: { readOnlyHint: true }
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
        serverInfo: { name: 'prompt-harem', title: 'Prompt Harem', version: '1.1.0' },
        instructions: PROCEDURE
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
        if (p.name === 'prepare_prompt') {
          const ref = String(args.name ?? '');
          let tpl = await findPrompt(env, ref);
          if (!tpl) {
            const found = await fuzzyFind(env, ref);
            if (found.length === 1) tpl = found[0];
            else if (found.length > 1) {
              const out = { candidates: found.map((x) => ({ id: x.id, title: x.title, type: x.type, description: x.description })), next: "Elenca i candidati numerati e fai scegliere all'utente, poi richiama prepare_prompt con l'id scelto." };
              return ok(req.id, { ...text(JSON.stringify(out, null, 2)), structuredContent: out });
            }
          }
          if (!tpl) return ok(req.id, text(`Nessun template trovato per: ${ref}. Usa list_catalog per mostrare all'utente cosa c'è.`, true));
          const out = {
            id: tpl.id,
            title: tpl.title,
            description: tpl.description,
            type: tpl.type,
            framework: tpl.framework,
            targetModel: tpl.targetModel,
            variables: tpl.variables.map((v) => ({ name: v.name, description: v.description ?? '', default: v.default ?? null, required: !v.default })),
            attachments: tpl.attachments,
            next: "Passo 2: mostra queste variabili all'utente e chiedi solo i valori obbligatori mancanti. Poi chiama get_prompt."
          };
          return ok(req.id, { ...text(JSON.stringify(out, null, 2)), structuredContent: out });
        }
        if (p.name === 'get_prompt') {
          const tpl = await findPrompt(env, String(args.name ?? ''));
          if (!tpl) return ok(req.id, text(`Template non trovato: ${args.name}`, true));
          const r = render(tpl, (args.variables as Record<string, string>) ?? {});
          const out = { ...summary(tpl), prompt: r.text, missingVariables: r.missing };
          const note = r.missing.length ? `\n\n[Variabili ancora senza valore: ${r.missing.join(', ')}. Chiedile all'utente prima di proseguire.]` : '';
          const guide = "\n\n[Passo 3: mostra all'utente il prompt qui sopra PER INTERO in un blocco di codice e chiedi se vuole modificarlo o eseguirlo. Non eseguirlo prima della conferma.]";
          return ok(req.id, { ...text(r.text + note + guide), structuredContent: { ...out, next: guide.trim() } });
        }
        if (p.name === 'list_catalog') {
          const r = await facets(env);
          return ok(req.id, { ...text(JSON.stringify(r, null, 2)), structuredContent: r });
        }
        return fail(req.id, -32602, `Tool sconosciuto: ${p.name}`);
      } catch (e) {
        if (e instanceof NotFound) throw e; // link revocato: 401 come prompts/list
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
  if (!batch.length || batch.length > 20) return Response.json(fail(null, -32600, 'Richiesta non valida'), { status: 400 });
  const responses: unknown[] = [];
  for (const msg of batch) {
    if (!msg || typeof msg !== 'object') { responses.push(fail(null, -32600, 'Richiesta non valida')); continue; }
    if (msg.id === undefined || msg.id === null) continue; // notifiche (es. notifications/initialized): nessuna risposta
    responses.push(await handle(env, msg));
  }
  if (!responses.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? responses : responses[0]);
}
