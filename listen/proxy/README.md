# PlayHQ key proxy — scaffold

Purpose: hold the PlayHQ API key server-side so it never appears in the
public listen page, and forward read-only score requests to PlayHQ.

**Status: scaffold only. Nothing is deployed.** Deploy this only when a
key has actually been issued (tournament-wide key via Kurt / Cricket
Australia, or the Blind Cricket ACT club key via Sachin).

## What it does

- `GET /games/:id/summary` → `GET https://api.playhq.com/v2/games/:id/summary`
- Adds headers `x-api-key` (from the `PLAYHQ_API_KEY` secret) and
  `x-phq-tenant: ca` (override with `PLAYHQ_TENANT` if PlayHQ advises).
- GET only. Everything else returns 405. Unknown paths return 404.
- Sends CORS headers so the listen page can call it from any origin.
- Caches responses for 10 seconds, which keeps PlayHQ load low when a
  whole tent is listening.

## Deploy (Cloudflare Workers, free tier is fine)

1. Create a Worker and paste in `worker.js` (or use Wrangler:
   `npx wrangler deploy worker.js`).
2. Add the secret: Worker settings → Variables and Secrets →
   `PLAYHQ_API_KEY` = the issued key. Mark it as a secret/encrypted.
   Never commit the key to a repo or put it in page code.
3. Note the worker URL, e.g. `https://playhq-proxy.<account>.workers.dev`.
4. Test: `curl https://<worker>/games/<id>/summary` should return the
   PlayHQ summary JSON.
5. Point the listen page at it: in the real feed module set
   `PROXY_URL` to the worker URL (see the demo folder README).

Any equivalent serverless host works (Netlify/Vercel functions, Deno
Deploy): the handler is a standard `fetch(request, env)` function.

## First, settle the slug question

Before wiring fixtures, run:

```
PLAYHQ_API_KEY=xxxx node test-slug.js <game-centre-slug>
```

- `OK (200)` → slugs work as `:id`; the fixture list can use slugs
  copied from game-centre links.
- `NOT FOUND (404)` → numeric game IDs are needed; pull them from the
  game-centre page and list those instead.
- `AUTH REJECTED (401/403)` → the key does not cover that game. A club
  key failing on NCIC games means the Cricket Australia tournament key
  is required.

## Security notes

- The key is read-only: it cannot change scores. Even so, keep it in
  the proxy secret, not in the page.
- If the key ever leaks, ask PlayHQ to reissue and update the secret;
  the page needs no change.
- The proxy exposes score data that PlayHQ already publishes on its
  public game centre. It grants no access to anything else.
