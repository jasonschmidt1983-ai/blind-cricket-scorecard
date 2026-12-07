#!/usr/bin/env node
/*
 * test-slug.js — settle the slug question the day a PlayHQ key arrives.
 *
 * Question: does GET /v2/games/:id/summary accept the public game-centre
 * slug as :id, or does it need the numeric game ID?
 *
 * Usage:
 *   PLAYHQ_API_KEY=xxxx node test-slug.js <slug-or-id> [another-id ...]
 *
 * For each value it calls the summary endpoint directly (no proxy) and
 * reports the HTTP status and whether score data came back. Run it with
 * a game-centre slug first. If the slug fails, find the numeric ID in
 * the PlayHQ game-centre page source / network tab and run it again.
 *
 * The key is read from the environment only. It is never printed.
 */
'use strict';

const API = 'https://api.playhq.com/v2';
const TENANT = process.env.PLAYHQ_TENANT || 'ca';
const KEY = process.env.PLAYHQ_API_KEY;

async function testId(id) {
  const url = `${API}/games/${encodeURIComponent(id)}/summary`;
  let res;
  try {
    res = await fetch(url, {
      headers: { 'x-api-key': KEY, 'x-phq-tenant': TENANT, accept: 'application/json' }
    });
  } catch (err) {
    console.log(`${id}: NETWORK ERROR (${err.message})`);
    return;
  }
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { /* not JSON */ }

  if (res.status === 200 && parsed) {
    const data = parsed.data || parsed;
    const keys = Object.keys(data).slice(0, 8).join(', ');
    console.log(`${id}: OK (200). Summary data returned. Top-level fields: ${keys}`);
    console.log('  -> This value works as :id. Use it in the listen page fixture list.');
  } else if (res.status === 401 || res.status === 403) {
    console.log(`${id}: AUTH REJECTED (${res.status}). The key may not cover this game/tenant.`);
    console.log('  -> If this was a club key on an NCIC game, the tournament key via Cricket Australia is required.');
  } else if (res.status === 404) {
    console.log(`${id}: NOT FOUND (404). This value is not a valid game :id.`);
    console.log('  -> If this was a game-centre slug, the numeric game ID is needed instead.');
  } else {
    console.log(`${id}: HTTP ${res.status}. Body starts: ${text.slice(0, 200)}`);
  }
}

async function main() {
  const ids = process.argv.slice(2);
  if (!KEY) {
    console.error('PLAYHQ_API_KEY is not set. Run: PLAYHQ_API_KEY=xxxx node test-slug.js <slug-or-id>');
    process.exit(2);
  }
  if (ids.length === 0) {
    console.error('Give at least one game slug or ID. Run: PLAYHQ_API_KEY=xxxx node test-slug.js <slug-or-id>');
    process.exit(2);
  }
  for (const id of ids) await testId(id);
}

main();
