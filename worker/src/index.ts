import { handleMcp } from './mcp';
import { search, findPrompt, publicView, render, facets } from './catalog';
import { NotFound } from './firestore';
import type { Env, Source } from './env';

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version'
};

// Percorsi: /mcp/<id-export>  e  /api/<id-export>/prompts[...]
async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  let parts: string[];
  try { parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { throw new HttpError(400, 'Indirizzo non valido'); }
  if (parts.length === 0) return Response.json({ name: 'Prompt Harem MCP', ok: true });

  if (parts[0] === 'mcp' && parts[1]) return handleMcp(request, { env, eid: parts[1] });

  if (parts[0] === 'api' && parts[1]) {
    const src: Source = { env, eid: parts[1] };
    const rest = parts.slice(2);
    if (rest[0] === 'prompts' && rest.length === 1 && request.method === 'GET') {
      const s = url.searchParams;
      return Response.json(await search(src, {
        query: s.get('q') ?? undefined, type: s.get('type') ?? undefined, category: s.get('category') ?? undefined,
        framework: s.get('framework') ?? undefined, status: s.get('status') ?? undefined, tags: s.getAll('tag'), limit: s.has('limit') ? Number(s.get('limit')) : 50
      }));
    }
    if (rest[0] === 'catalog') return Response.json(await facets(src));
    if (rest[0] === 'prompts' && rest[1]) {
      const tpl = await findPrompt(src, rest[1]);
      if (!tpl) throw new HttpError(404, 'Template non trovato');
      if (rest[2] === 'render' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as { variables?: Record<string, string> } | null;
        const r = render(tpl, body?.variables ?? {});
        return Response.json({ id: tpl.id, name: tpl.slug, prompt: r.text, missingVariables: r.missing });
      }
      return Response.json(publicView(tpl));
    }
  }
  throw new HttpError(404, 'Percorso non trovato');
}

/** Avvio dei giri di Raoul News AI 24 (cron del Worker, più puntuale del cron di GitHub). Apify solo nel giro del mattino. */
async function dispatchNews(cron: string, env: Env): Promise<void> {
  if (!env.GH_DISPATCH_TOKEN) throw new Error('GH_DISPATCH_TOKEN assente: giro non avviato');
  const r = await fetch('https://api.github.com/repos/raoulalfredorocher/prompt-harem/actions/workflows/news.yml/dispatches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'prompt-harem-worker', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main', inputs: { apify: cron.startsWith('20 3') ? 'on' : 'off' } })
  });
  console.log(`Giro notizie (${cron}): GitHub HTTP ${r.status}`);
  // L'errore resta visibile nei cron del Worker; il giro lo recupera il cron di GitHub (news.yml).
  if (!r.ok) throw new Error(`Giro notizie non avviato: GitHub HTTP ${r.status}`);
}

export default {
  async scheduled(event: ScheduledController, env: Env): Promise<void> {
    await dispatchNews(event.cron, env);
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    let res: Response;
    try {
      res = await route(request, env);
    } catch (e) {
      const status = e instanceof NotFound ? 401 : e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      res = Response.json({ error: status === 401 ? 'Link non valido' : e instanceof Error && status !== 500 ? e.message : 'Errore interno' }, { status });
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    return out;
  }
} satisfies ExportedHandler<Env>;
