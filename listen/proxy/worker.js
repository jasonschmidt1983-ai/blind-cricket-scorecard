/*
 * worker.js — PlayHQ read-only key proxy (Cloudflare Worker style).
 *
 * Deployed by hand (see README.md). The key is a Cloudflare secret named
 * PLAYHQ_API_KEY. listen/index.html holds the address in PLAYHQ_PROXY_URL.
 *
 *   GET /games              -> draw and results for the allowed grades
 *   GET /games/:id/summary  -> one game's score, allowed grades only
 *
 * The key never reaches the browser. Replies carry only what the listen
 * page shows or reads out. Names are sent only for players who have batted or
 * bowled, and never for players PlayHQ hides.
 */

const API = 'https://api.playhq.com';
// Pages allowed to read the scores. Override with ALLOW_ORIGIN (comma separated).
const SITES = 'https://blindcricket.com.au,https://www.blindcricket.com.au,https://jasonschmidt1983-ai.github.io';
// NCIC Summer 2026/27: Blind & Low Vision (Mixed), Blind and Low Vision (Women).
// New IDs each season. Override with GRADE_IDS (comma separated).
const GRADES = '88e25a20-db12-4b9c-940b-d21ee4e5641d,8f7e6e4d-c953-45b8-9dab-772d40b6e9bb';
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const TEAM_STATS = ['TOTAL_SCORE', 'TOTAL_OUTS', 'TOTAL_OVERS', 'OVER_LIMIT', 'TOTAL_EXTRAS',
  'EXTRA_WIDES', 'EXTRA_NO_BALLS', 'EXTRA_BYES', 'EXTRA_LEG_BYES', 'EXTRA_PENALTY_RUNS'];
// The first type in each list marks someone who has batted or bowled.
const BAT_STATS = ['BALLS_FACED', 'TOTAL_RUNS', 'FOURS', 'SIXES'];
const BOWL_STATS = ['OVERS', 'RUNS', 'WICKETS'];

export default {
  async fetch(request, env) {
    const sites = (env.ALLOW_ORIGIN || SITES).split(',').map((s) => s.trim());
    const from = request.headers.get('origin');
    const cors = { 'access-control-allow-origin': sites.includes(from) ? from : sites[0], vary: 'origin' };
    const reply = (obj, status = 200, seconds = 0) => new Response(JSON.stringify(obj), {
      status,
      headers: { ...cors, 'content-type': 'application/json', 'cache-control': seconds ? `public, max-age=${seconds}` : 'no-store' }
    });

    if (request.method !== 'GET') return reply({ error: 'method not allowed' }, 405);
    if (!env.PLAYHQ_API_KEY) return reply({ error: 'proxy not configured' }, 500);

    const grades = (env.GRADE_IDS || GRADES).split(',').map((s) => s.trim());
    const path = new URL(request.url).pathname;
    const game = path.match(new RegExp(`^/games/(${UUID})/summary$`));
    try {
      if (path === '/games') {
        const lists = await Promise.all(grades.map((id) => gradeGames(id, env)));
        return reply({ games: lists.flat() }, 200, 60);
      }
      if (game) {
        const { data } = await playhq(`/v2/games/${game[1]}/summary`, env);
        if (!grades.includes(data.gradeId)) return reply({ error: 'not found' }, 404);
        return reply({ game: trimSummary(data) }, 200, 30);
      }
    } catch (err) {
      return reply({ error: 'PlayHQ unavailable' }, 502);
    }
    return reply({ error: 'not found' }, 404);
  }
};

async function playhq(path, env) {
  const res = await fetch(API + path, {
    headers: { 'x-api-key': env.PLAYHQ_API_KEY, 'x-phq-tenant': 'ca', accept: 'application/json' },
    cf: { cacheTtl: 60, cacheEverything: true } // one PlayHQ call a minute per game, however many listen
  });
  if (!res.ok) throw new Error('PlayHQ ' + res.status);
  return res.json();
}

async function gradeGames(gradeId, env) {
  const games = [];
  let cursor = '';
  for (let page = 0; page < 5; page++) {
    const body = await playhq(`/v1/grades/${gradeId}/games${cursor}`, env);
    games.push(...body.data);
    const meta = body.metadata || {};
    if (!meta.hasMore) break;
    cursor = '?cursor=' + encodeURIComponent(meta.nextCursor);
  }
  return games.map((g) => ({
    id: g.id, status: g.status,
    round: g.round && g.round.name,
    schedule: g.schedule && { date: g.schedule.date, time: g.schedule.time },
    ground: g.venue && g.venue.name,
    teams: (g.competitors || []).map(({ name, isHomeTeam, outcome, scoreTotal }) => ({ name, isHomeTeam, outcome, scoreTotal }))
  }));
}

function trimSummary(d) {
  const played = new Set(); // batted or bowled
  const line = (stats, types) => (stats || []).filter((s) => types.includes(s.type)).map(({ type, value }) => ({ type, value }));
  const people = (team, types) => (team.appearances || [])
    .filter((a) => (a.statistics || []).some((s) => s.type === types[0] && s.value !== null))
    .map((a) => {
      played.add(a.id);
      return { id: a.id, order: a.displayOrder, status: a.status, statistics: line(a.statistics, types) };
    });
  const periods = (d.periods || []).map((p) => {
    const bowl = (p.teams || []).find((t) => t.discipline === 'BOWLING');
    return {
      sequenceNo: p.sequenceNo,
      teams: (p.teams || []).filter((t) => t.discipline === 'BATTING').map((t) => ({
        id: t.id,
        statistics: line(t.statistics, TEAM_STATS),
        batting: people(t, BAT_STATS),
        fallOfWickets: (t.fallOfWickets || []).map(({ sequenceNo, appearanceId, batterScore, runs }) => {
          played.add(appearanceId);
          return { sequenceNo, appearanceId, batterScore, runs };
        })
      })),
      bowling: bowl ? people(bowl, BOWL_STATS) : []
    };
  });
  return {
    id: d.id, status: d.status, periods,
    ground: d.playingSurfaces && d.playingSurfaces[0] && d.playingSurfaces[0].venue && d.playingSurfaces[0].venue.name,
    teams: (d.teams || []).map(({ id, name, isHomeTeam, outcome }) => ({ id, name, isHomeTeam, outcome })),
    players: (d.appearances || []).filter((a) => played.has(a.id) && a.visible === true)
      .map((a) => ({ id: a.id, name: [a.firstName, a.lastName].filter(Boolean).join(' ') }))
  };
}
