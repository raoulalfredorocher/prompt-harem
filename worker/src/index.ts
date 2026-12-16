import { createRemoteJWKSet, jwtVerify } from 'jose';
import { handleMcp } from './mcp';
import { search, findPrompt, publicView, render, facets } from './catalog';
import { incrementUsage, listPrompts } from './firestore';
import { embed, HttpError, type TaskType } from './gemini';
import type { Env } from './env';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  return allowed.includes(origin)
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-API-Key, Mcp-Session-Id, Mcp-Protocol-Version',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin'
      }
    : { Vary: 'Origin' };
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length || !a) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

function apiKeyFrom(request: Request): string {
  const h = request.headers.get('Authorization') ?? '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return request.headers.get('X-API-Key') ?? '';
}

/** Verifica il token Firebase dell'utente proprietario (usato dalla web app per gli embedding). */
async function verifyOwner(request: Request, env: Env): Promise<boolean> {
  const token = apiKeyFrom(request);
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
      audience: env.FIREBASE_PROJECT_ID
    });
    return payload.email === env.OWNER_EMAIL && payload.email_verified === true;
  } catch {
    return false;
  }
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (path === '/' || path === '/health') return Response.json({ name: 'Prompt Harem API', ok: true });

  // Embedding per la web app: autenticato con il login Google del proprietario.
  if (path === '/api/embed' && request.method === 'POST') {
    if (!(await verifyOwner(request, env))) throw new HttpError(401, 'Accesso non autorizzato');
    const { text, taskType } = (await request.json()) as { text?: string; taskType?: TaskType };
    if (!text) throw new HttpError(400, 'Campo "text" mancante');
    const values = await embed(env, text, taskType === 'RETRIEVAL_DOCUMENT' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY');
    return Response.json({ values });
  }

  // MCP: chiave nell'header Authorization, oppure nel percorso /mcp/<chiave> per i client che non permettono header.
  if (path === '/mcp' || path.startsWith('/mcp/')) {
    const key = path.startsWith('/mcp/') ? decodeURIComponent(path.slice(5)) : apiKeyFrom(request);
    if (!timingSafeEqual(key, env.API_KEY)) throw new HttpError(401, 'API key non valida');
    return handleMcp(request, env, ctx);
  }

  if (!path.startsWith('/api/')) throw new HttpError(404, 'Percorso non trovato');
  if (!timingSafeEqual(apiKeyFrom(request), env.API_KEY)) throw new HttpError(401, 'API key non valida');

  // GET /api/prompts?q=&type=&category=&framework=&tag=&status=&limit=
  if (path === '/api/prompts' && request.method === 'GET') {
    const s = url.searchParams;
    return Response.json(
      await search(env, {
        query: s.get('q') ?? undefined,
        type: s.get('type') ?? undefined,
        category: s.get('category') ?? undefined,
        framework: s.get('framework') ?? undefined,
        status: s.get('status') ?? undefined,
        tags: s.getAll('tag'),
        favoritesOnly: s.get('favorites') === 'true' || undefined,
        limit: s.has('limit') ? Number(s.get('limit')) : 50
      })
    );
  }

  if (path === '/api/search' && request.method === 'POST') {
    const body = (await request.json()) as Parameters<typeof search>[1];
    return Response.json(await search(env, body));
  }

  if (path === '/api/catalog' && request.method === 'GET') return Response.json(await facets(env));

  if (path === '/api/export' && request.method === 'GET') {
    return Response.json((await listPrompts(env, true)).map(publicView));
  }

  const m = path.match(/^\/api\/prompts\/([^/]+)(\/render)?$/);
  if (m) {
    const tpl = await findPrompt(env, decodeURIComponent(m[1]));
    if (!tpl) throw new HttpError(404, 'Template non trovato');
    if (!m[2] && request.method === 'GET') return Response.json(publicView(tpl));
    if (m[2] && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { variables?: Record<string, string> };
      const r = render(tpl, body.variables ?? {});
      ctx.waitUntil(incrementUsage(env, tpl.id).catch(() => undefined));
      return Response.json({ id: tpl.id, name: tpl.slug, prompt: r.text, missingVariables: r.missing });
    }
  }
  throw new HttpError(404, 'Percorso non trovato');
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const headers = cors(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    let res: Response;
    try {
      res = await route(request, env, ctx);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const message = e instanceof HttpError ? e.message : 'Errore interno';
      if (status === 500) console.error(e);
      res = Response.json({ error: message }, { status });
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    return out;
  }
} satisfies ExportedHandler<Env>;
