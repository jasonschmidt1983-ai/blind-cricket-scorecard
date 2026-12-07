/*
 * worker.js — PlayHQ read-only key proxy (Cloudflare Worker style).
 *
 * SCAFFOLD ONLY. Nothing here is deployed. When a PlayHQ API key arrives,
 * deploy this (or the same handler on any serverless platform) with the
 * key stored as a secret named PLAYHQ_API_KEY, then point the listen
 * page's real feed module at the worker URL.
 *
 * Route:  GET /games/:id/summary
 * Forwards to: GET https://api.playhq.com/v2/games/:id/summary
 * with headers x-api-key (from env) and x-phq-tenant: ca.
 *
 * The key never reaches the browser. Only GET summary requests are
 * proxied; everything else is refused.
 */

const UPSTREAM = 'https://api.playhq.com/v2';
const CACHE_SECONDS = 10;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders() });
    }
    if (request.method !== 'GET') {
      return json({ error: 'method not allowed' }, 405);
    }

    const match = url.pathname.match(/^\/games\/([^/]+)\/summary$/);
    if (!match) {
      return json({ error: 'not found', hint: 'GET /games/:id/summary' }, 404);
    }
    if (!env.PLAYHQ_API_KEY) {
      return json({ error: 'proxy not configured: PLAYHQ_API_KEY secret missing' }, 500);
    }

    const gameId = decodeURIComponent(match[1]);
    const upstreamUrl = `${UPSTREAM}/games/${encodeURIComponent(gameId)}/summary`;

    let upstream;
    try {
      upstream = await fetch(upstreamUrl, {
        headers: {
          'x-api-key': env.PLAYHQ_API_KEY,
          'x-phq-tenant': env.PLAYHQ_TENANT || 'ca',
          'accept': 'application/json'
        }
      });
    } catch (err) {
      return json({ error: 'upstream fetch failed' }, 502);
    }

    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        ...corsHeaders(),
        'content-type': upstream.headers.get('content-type') || 'application/json',
        'cache-control': `public, max-age=${CACHE_SECONDS}`
      }
    });
  }
};

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'content-type'
  };
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders(), 'content-type': 'application/json' }
  });
}
