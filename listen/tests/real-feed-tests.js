#!/usr/bin/env node
/* Tests for real-feed.js and proxy/worker.js. Run: node listen/tests/real-feed-tests.js
 * Replies copy PlayHQ's shape. All players are made up. No network, no key. */
'use strict';
const assert = require('assert');
const Real = require('../real-feed.js');
const Engine = require('../listen-engine.js');
const Scotty = require('../scotty-voice.js');

const GRADE = '88e25a20-db12-4b9c-940b-d21ee4e5641d', GAME = '11111111-2222-3333-4444-555555555555';
const inns = (n, id, runs, outs, overs, limit = 20, fow = []) => ({
  sequenceNo: n, name: 'FIRST_INNINGS',
  teams: [
    { id, discipline: 'BATTING', fallOfWickets: fow, statistics: Object.entries({ TOTAL_SCORE: runs, TOTAL_OUTS: outs, TOTAL_OVERS: overs, OVER_LIMIT: limit, EXTRA_WIDES: 3 }).map(([type, value]) => ({ type, value })) },
    { id: id === 'a' ? 'v' : 'a', discipline: 'BOWLING', statistics: [], fallOfWickets: null }
  ]
});
const raw = (status, periods, oa = null, ov = null) => ({
  id: GAME, gradeId: GRADE, status, periods,
  teams: [{ id: 'v', name: 'Victoria BLV Mixed', isHomeTeam: false, outcome: ov }, { id: 'a', name: 'Australian Capital Territory BLV', isHomeTeam: true, outcome: oa }],
  playingSurfaces: [{ venue: { name: 'Test Reserve' } }],
  appearances: [
    { id: 'p1', firstName: 'Casey', lastName: 'Example', visible: true },
    { id: 'p2', firstName: 'Secret', lastName: 'Person', visible: false },
    { id: 'p3', firstName: 'Notout', lastName: 'Player', visible: true }]
});

(async () => {
  const worker = (await import('../proxy/worker.js')).default;
  let upstream = {}, calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url, opts });
    const path = url.replace('https://api.playhq.com', '');
    return path in upstream ? Response.json(upstream[path]) : new Response('no', { status: 500 });
  };
  const env = { PLAYHQ_API_KEY: 'not-a-real-key' };
  const hit = (path, e = env, method = 'GET') => worker.fetch(new Request('https://proxy.test' + path, { method }), e);
  const sumPath = `/v2/games/${GAME}/summary`;
  const through = async (game) => { upstream[sumPath] = { data: game }; return Real.normalise((await (await hit(`/games/${GAME}/summary`)).json()).game); };

  const tests = {
    async 'worker sends the key to PlayHQ only, never back'() {
      upstream[sumPath] = { data: raw('UPCOMING', []) };
      const res = await hit(`/games/${GAME}/summary`), body = await res.text();
      assert.equal(calls.at(-1).opts.headers['x-api-key'], 'not-a-real-key');
      assert.ok(!(body + JSON.stringify([...res.headers])).includes('not-a-real-key'));
    },
    async 'worker refuses other grades, bad ids, other paths, writes and a missing key'() {
      upstream[sumPath] = { data: { ...raw('FINAL', []), gradeId: 'someone-else' } };
      assert.equal((await hit(`/games/${GAME}/summary`)).status, 404);
      const n = calls.length;
      for (const p of ['/games/..%2f..%2fx/summary', '/games/abc/summary', '/v1/organisations', '/']) assert.equal((await hit(p)).status, 404, p);
      assert.equal((await hit('/games', env, 'POST')).status, 405);
      assert.equal((await hit('/games', {})).status, 500);
      assert.equal(calls.length, n, 'refused requests never reach PlayHQ');
    },
    async 'worker hides PlayHQ errors behind 502, not cached'() {
      upstream = {};
      const r = await hit('/games');
      assert.equal(r.status, 502); assert.equal(r.headers.get('cache-control'), 'no-store');
    },
    async 'only batters who are out are named, hidden players never'() {
      upstream[sumPath] = { data: raw('IN_PROGRESS', [inns(1, 'a', 40, 2, 6, 20, [{ sequenceNo: 1, appearanceId: 'p1', batterScore: 9 }, { sequenceNo: 2, appearanceId: 'p2', batterScore: 4 }])]) };
      const text = await (await hit(`/games/${GAME}/summary`)).text();
      assert.ok(text.includes('Casey Example')); assert.ok(!/Secret|Person|Notout/.test(text));
      assert.deepEqual(Real.normalise(JSON.parse(text).game).lastOut, { name: 'Batter', runs: 4 });
    },
    async 'not started, first innings, break, chase, result'() {
      const empty = [inns(1, 'a', null, null, null), inns(2, 'v', null, null, null)];
      const s0 = await through(raw('UPCOMING', empty));
      assert.equal(s0.status, 'not_started'); assert.equal(s0.homeTeam, 'ACT'); assert.equal(s0.ground, 'Test Reserve');
      const s1 = await through(raw('IN_PROGRESS', [inns(1, 'a', 52, 1, 7.3), empty[1]]));
      assert.deepEqual([s1.status, s1.runs, s1.wickets, s1.balls, s1.target], ['in_progress', 52, 1, 45, null]);
      const s2 = await through(raw('IN_PROGRESS', [inns(1, 'a', 150, 9, 20), empty[1]]));
      assert.equal(s2.status, 'innings_break'); assert.equal(s2.inningsSummary, 'ACT finished on 150 for 9. Victoria need 151 to win.');
      const s3 = await through(raw('IN_PROGRESS', [inns(1, 'a', 150, 9, 20), inns(2, 'v', 30, 0, 3)]));
      assert.deepEqual([s3.status, s3.inningsNumber, s3.battingTeam, s3.bowlingTeam, s3.target], ['in_progress', 2, 'Victoria', 'ACT', 151]);
      const s4 = await through(raw('FINAL', [inns(1, 'a', 150, 9, 20), inns(2, 'v', 152, 0, 13.5)], 'LOST', 'WON'));
      assert.equal(s4.resultText, 'Victoria won. ACT 150 for 9, Victoria 152 for 0');
      const say = [null, s0, s1, s2, s3, s4].map((x, i, all) => i && Engine.diffAnnouncement(all[i - 1], x)).slice(1);
      assert.deepEqual(say, [
        'ACT versus Victoria. No score yet.',
        'Now listening to ACT versus Victoria. ACT 52 for 1, 7.3 overs.',
        'End of innings. ACT finished on 150 for 9. Victoria need 151 to win.',
        'Second innings under way. Victoria need 151 to win. Victoria 30 for 0, 3 overs.',
        'Result: Victoria won. ACT 150 for 9, Victoria 152 for 0.']);
      assert.equal(Engine.diffAnnouncement(s4, s4), null);
    },
    async 'rain-reduced chase never announces a target'() {
      const b = await through(raw('IN_PROGRESS', [inns(1, 'a', 182, 6, 20), inns(2, 'v', null, null, null, 9.2)]));
      const c = await through(raw('IN_PROGRESS', [inns(1, 'a', 182, 6, 20), inns(2, 'v', 20, 0, 2, 9.2)]));
      assert.equal(b.target, null); assert.equal(c.target, null);
      const evs = [Engine.diffEvent(null, b), Engine.diffEvent(b, c)];
      assert.ok(!/null|need/.test(JSON.stringify(evs.map((e) => [e.text, Scotty.segmentsForEvent(e)]))));
      assert.match((await through(raw('FINAL', [], 'WON_BY_DLS_TARGET', 'LOST_BY_DLS_TARGET'))).resultText, /^ACT won on the rain-adjusted target/);
    },
    async 'several wickets between updates'() {
      const a = await through(raw('IN_PROGRESS', [inns(1, 'a', 40, 2, 6.1)])), b = await through(raw('IN_PROGRESS', [inns(1, 'a', 55, 5, 9.2)]));
      const ev = Engine.diffEvent(a, b);
      assert.equal(ev.text, 'Wicket. 3 wickets since the last update. ACT 55 for 5, 9.2 overs.');
      assert.equal(Scotty.segmentsForEvent(ev)[1].tts, '3 wickets since the last update.');
    },
    async 'abandoned, tied and undecided games'() {
      assert.equal((await through(raw('ABANDONED', [], 'ABANDONED', 'ABANDONED'))).resultText, 'Match abandoned');
      assert.match((await through(raw('FINAL', [], 'TIED', 'TIED'))).resultText, /^Match tied/);
      assert.equal(Real.normaliseList([{ id: 'x', status: 'UPCOMING', teams: [], round: 'Semi Finals', schedule: null }], '2027-01-10')[0].ready, false);
    },
    'team names and overs'() {
      const n = { 'WA Blind Team (Mixed)': 'Western Australia', 'NSW Blind and Low Vision - Womens': 'New South Wales women', 'South Australia BLV': 'South Australia', 'Victoria BLV Women': 'Victoria women', 'Tasmanian Tigers': 'Tasmania' };
      for (const k in n) assert.equal(Real.shortTeam(k), n[k]);
      assert.deepEqual([13.5, 20, 0.1, 9.2, 16.4, null].map(Real.oversToBalls), [83, 120, 1, 56, 100, 0]);
    },
    'list: today and later first, then newest results'() {
      const g = (id, date, time, status) => ({ id, status, schedule: { date, time }, teams: [{ name: 'Queensland BLV', isHomeTeam: true, outcome: 'WON', scoreTotal: 90 }, { name: 'ACT', outcome: 'LOST', scoreTotal: 80 }] });
      const l = Real.normaliseList([g('c', '2027-01-12', '15:00:00', 'UPCOMING'), g('a', '2027-01-10', '09:30:00', 'FINAL'), g('b', '2027-01-11', '09:30:00', 'FINAL'), g('d', '2027-01-12', '09:30:00', 'UPCOMING')], '2027-01-12');
      assert.deepEqual(l.map((x) => x.gameId), ['d', 'c', 'b', 'a']);
      assert.equal(l[0].scoreLine, 'Starts 9:30 am'); assert.equal(l[1].scoreLine, 'Starts 3:00 pm'); assert.equal(l[0].group, 'Tuesday 12 January');
      assert.equal(l[2].scoreLine, 'Queensland won. Queensland 90, ACT 80');
    },
    async 'feed keeps going through failures'() {
      let ok = false;
      const feed = Real.create('https://proxy.test/', { fetch: async (u) => { if (!ok) throw new Error('offline'); return u.endsWith('/games') ? Response.json({ games: [] }) : Response.json({ game: raw('UPCOMING', []) }); } });
      assert.equal(feed.getSummary(GAME).loading, true);
      await feed.tick(GAME); assert.equal(feed.listState(), false); assert.equal(feed.getSummary(GAME).ok, false);
      ok = true; await feed.tick(GAME); assert.equal(feed.listState(), true); assert.equal(feed.getSummary(GAME).ok, true);
    }
  };
  let bad = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try { await fn(); console.log('  PASS  ' + name); } catch (e) { bad++; console.log('  FAIL  ' + name + '\n' + e.message); }
  }
  console.log(`\n${Object.keys(tests).length - bad} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
