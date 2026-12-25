/*
 * mock-feed.js — simulated PlayHQ feed for the NCIC listen mode demo.
 *
 * This module stands in for the real PlayHQ API. It exposes the same
 * interface the listen page will use in production:
 *
 *   Feed.getGames()          -> list of games with current score lines
 *   Feed.getSummary(gameId)  -> normalised summary for one game
 *   Feed.tick()              -> advance simulated time by one poll
 *
 * GOING LIVE: replace this file with a real feed module exposing the same
 * three functions, where getSummary() fetches
 *   GET {PROXY_URL}/games/:id/summary
 * and normalises the PlayHQ response into the shape below. In index.html
 * that swap is one line:  const Feed = window.MockFeed;  ->  window.RealFeed;
 *
 * Normalised summary shape (what the listen engine consumes):
 * {
 *   gameId, homeTeam, awayTeam, ground, oversPerInnings,
 *   status: 'not_started' | 'in_progress' | 'innings_break' | 'completed',
 *   inningsNumber: 1 | 2,
 *   battingTeam, bowlingTeam,
 *   runs, wickets, balls,            // legal balls bowled this innings
 *   striker: { name, runs }, nonStriker: { name, runs },
 *   lastOut: { name, runs } | null,  // set on the poll where a wicket fell
 *   target: number | null,           // second innings only
 *   inningsSummary: string | null,   // set at innings break
 *   resultText: string | null,       // set when completed
 *   innings: optional, the full card for scorecard.js: [{ team, bowlingTeam,
 *     runs, wickets, balls, fow: [{ runs }], extras: { total, wides, ... },
 *     batting: [{ name, status, runs, balls, fours, sixes }],
 *     bowling: [{ name, overs, runs, wickets }] }]
 * }
 *
 * Blind cricket note: PlayHQ records B1 batters' doubled runs in the team
 * total. The feed reports totals exactly as recorded; nothing downstream
 * recalculates them.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.MockFeed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Event fields: r = runs added since last poll, b = legal balls added,
  // w = { out, score } wicket fell, s = striker after the update {name,runs},
  // ns = non-striker after the update, gap = no score change this poll,
  // drop = feed unavailable this poll, breakInnings / startChase / result.
  var GAMES = [
    {
      id: 'act-nsw', homeTeam: 'ACT', awayTeam: 'NSW', ground: 'Ground 1',
      oversPerInnings: 20,
      // Full card: batter scores are worked out from r and b, so it always adds up.
      openers: ['Roles', 'Kent'], bowlers: { NSW: ['Avery', 'Blake', 'Casey', 'Drew', 'Ellis'], ACT: ['Finley', 'Gray', 'Harper', 'Indy', 'Jules'] },
      script: [
        { r: 2, b: 1, s: { name: 'Roles', runs: 2 } },
        { r: 4, b: 1, s: { name: 'Roles', runs: 6 } },
        { r: 1, b: 2, s: { name: 'Kent', runs: 1 }, ns: { name: 'Roles', runs: 6 } },
        { r: 0, b: 1, w: { out: 'Kent', score: 1 }, s: { name: 'Hartshorn', runs: 0 } },
        { r: 3, b: 1, s: { name: 'Hartshorn', runs: 3 } },            // end of over 1: 10/1
        { r: 6, b: 1, s: { name: 'Roles', runs: 12 } },
        { r: 5, b: 3, s: { name: 'Roles', runs: 16 } },
        { r: 0, b: 1, w: { out: 'Hartshorn', score: 9 }, s: { name: 'Plummer', runs: 0 } },
        { r: 2, b: 1, s: { name: 'Plummer', runs: 2 } },              // end of over 2: 23/2
        { r: 9, b: 6, s: { name: 'Roles', runs: 22 } },               // over 3: 32/2
        { r: 12, b: 6, s: { name: 'Roles', runs: 31 } },              // over 4: 44/2
        { r: 4, b: 1, s: { name: 'Roles', runs: 35 } },
        { r: 7, b: 5, s: { name: 'Roles', runs: 41 } },               // over 5: 55/2
        { r: 8, b: 6, s: { name: 'Roles', runs: 47 } },               // over 6: 63/2
        { r: 4, b: 2, s: { name: 'Roles', runs: 51 } },               // fifty for Roles
        { r: 3, b: 4, s: { name: 'Roles', runs: 53 } },               // over 7: 70/2
        { r: 0, b: 1, w: { out: 'Plummer', score: 21 }, s: { name: 'Hamilton', runs: 0 } },
        { r: 6, b: 5, s: { name: 'Hamilton', runs: 6 } },             // over 8: 76/3
        { r: 10, b: 6, s: { name: 'Roles', runs: 61 } },              // over 9: 86/3
        { r: 7, b: 6, s: { name: 'Roles', runs: 66 } },               // over 10: 93/3
        { r: 0, b: 1, w: { out: 'Roles', score: 66 }, s: { name: 'Webeck', runs: 0 } },
        { r: 5, b: 5, s: { name: 'Webeck', runs: 5 } },               // over 11: 98/4
        { r: 9, b: 6, s: { name: 'Hamilton', runs: 19 } },            // over 12: 107/4
        { r: 6, b: 6, s: { name: 'Webeck', runs: 11 } },              // over 13: 113/4
        { r: 0, b: 1, w: { out: 'Hamilton', score: 24 }, s: { name: 'Harris', runs: 0 } },
        { r: 8, b: 5, s: { name: 'Harris', runs: 8 } },               // over 14: 121/5
        { r: 11, b: 6, s: { name: 'Webeck', runs: 22 } },             // over 15: 132/5
        { r: 0, b: 1, w: { out: 'Webeck', score: 22 }, s: { name: 'Dopson', runs: 0 } },
        { r: 4, b: 5, s: { name: 'Dopson', runs: 4 } },               // over 16: 136/6
        { r: 5, b: 6, s: { name: 'Harris', runs: 15 } },              // over 17: 141/6
        { r: 0, b: 1, w: { out: 'Dopson', score: 8 }, s: { name: 'Baig', runs: 0 } },
        { r: 3, b: 5, s: { name: 'Baig', runs: 3 } },                 // over 18: 144/7
        { r: 2, b: 6, s: { name: 'Harris', runs: 17 } },              // over 19: 146/7
        { r: 0, b: 1, w: { out: 'Baig', score: 4 }, s: { name: 'Fuller', runs: 0 } },
        { r: 2, b: 5, s: { name: 'Fuller', runs: 2 } },               // over 20: 148/8
        { breakInnings: true },
        // Long enough to hear the extras.
        { gap: true }, { gap: true }, { gap: true }, { gap: true }, { gap: true },
        { gap: true }, { gap: true }, { gap: true }, { gap: true }, { gap: true },
        { gap: true }, { gap: true }, { gap: true }, { gap: true }, { gap: true },
        { startChase: true, s: { name: 'Smith', runs: 0 }, ns: { name: 'Lane', runs: 0 } },
        { r: 5, b: 6, s: { name: 'Smith', runs: 5 } },                // NSW over 1: 5/0
        { r: 8, b: 6, s: { name: 'Smith', runs: 11 } },               // 13/0
        { r: 0, b: 1, w: { out: 'Smith', score: 11 }, s: { name: 'Jones', runs: 0 } },
        { r: 4, b: 5, s: { name: 'Jones', runs: 4 } },                // 17/1
        { r: 12, b: 6, s: { name: 'Jones', runs: 15 } },              // 29/1
        { r: 6, b: 6, s: { name: 'Jones', runs: 19 } },               // 35/1
        { r: 0, b: 1, w: { out: 'Jones', score: 19 }, s: { name: 'Brown', runs: 0 } },
        { r: 7, b: 5, s: { name: 'Brown', runs: 7 } },                // 42/2
        { r: 9, b: 6, s: { name: 'Brown', runs: 14 } },              // 51/2
        { r: 5, b: 6, s: { name: 'Brown', runs: 18 } },              // 56/2
        { r: 0, b: 1, w: { out: 'Brown', score: 18 }, s: { name: 'Taylor', runs: 0 } },
        { r: 6, b: 5, s: { name: 'Taylor', runs: 6 } },              // 62/3
        { r: 11, b: 6, s: { name: 'Taylor', runs: 16 } },            // 73/3
        { r: 0, b: 1, w: { out: 'Taylor', score: 16 }, s: { name: 'Wilson', runs: 0 } },
        { r: 4, b: 5, s: { name: 'Wilson', runs: 4 } },              // 77/4
        { r: 8, b: 6, s: { name: 'Wilson', runs: 11 } },             // 85/4
        { r: 0, b: 1, w: { out: 'Wilson', score: 11 }, s: { name: 'Davies', runs: 0 } },
        { r: 5, b: 5, s: { name: 'Davies', runs: 5 } },              // 90/5
        { r: 10, b: 6, s: { name: 'Davies', runs: 14 } },            // 100/5
        { r: 0, b: 1, w: { out: 'Davies', score: 14 }, s: { name: 'Evans', runs: 0 } },
        { r: 6, b: 5, s: { name: 'Evans', runs: 6 } },               // 106/6
        { r: 9, b: 6, s: { name: 'Evans', runs: 14 } },              // 115/6
        { r: 0, b: 1, w: { out: 'Evans', score: 14 }, s: { name: 'Thomas', runs: 0 } },
        { r: 5, b: 5, s: { name: 'Thomas', runs: 5 } },              // 120/7
        { r: 7, b: 6, s: { name: 'Thomas', runs: 11 } },             // 127/7
        { r: 0, b: 1, w: { out: 'Thomas', score: 11 }, s: { name: 'Roberts', runs: 0 } },
        { r: 4, b: 5, s: { name: 'Roberts', runs: 4 } },             // 131/8
        { r: 0, b: 1, w: { out: 'Roberts', score: 4 }, s: { name: 'Walker', runs: 0 } },
        { r: 5, b: 5, s: { name: 'Walker', runs: 5 } },              // 136/9, 20 overs
        { result: 'ACT won. ACT 148 for 8, NSW 136 for 9', hasScores: true } // worded like PlayHQ results
      ]
    },
    {
      id: 'vic-qld', homeTeam: 'VIC', awayTeam: 'QLD', ground: 'Ground 2',
      oversPerInnings: 20,
      start: { runs: 96, wickets: 4, balls: 72, striker: { name: 'Nguyen', runs: 38 }, nonStriker: { name: 'Patel', runs: 12 } },
      script: [
        { r: 7, b: 6, s: { name: 'Nguyen', runs: 44 } },              // 103/4
        { r: 4, b: 1, s: { name: 'Nguyen', runs: 48 } },
        { r: 3, b: 5, s: { name: 'Nguyen', runs: 51 } },              // fifty; 110/4
        { r: 0, b: 1, w: { out: 'Patel', score: 17 }, s: { name: 'Osei', runs: 0 } },
        { r: 6, b: 5, s: { name: 'Osei', runs: 6 } },                // 116/5
        { r: 13, b: 6, s: { name: 'Nguyen', runs: 63 } },             // 129/5
        { r: 0, b: 1, w: { out: 'Nguyen', score: 63 }, s: { name: 'Murphy', runs: 0 } },
        { r: 5, b: 5, s: { name: 'Murphy', runs: 5 } },              // 134/6
        { r: 11, b: 6, s: { name: 'Osei', runs: 21 } },              // 145/6
        { r: 0, b: 1, w: { out: 'Osei', score: 21 }, s: { name: 'Kim', runs: 0 } },
        { r: 8, b: 5, s: { name: 'Kim', runs: 8 } },                 // 153/7
        { r: 5, b: 6, s: { name: 'Murphy', runs: 13 } },             // 158/7, 20 overs
        { breakInnings: true },
        { gap: true },
        { startChase: true, s: { name: 'Brown', runs: 0 } },
        { r: 9, b: 6, s: { name: 'Brown', runs: 9 } },               // QLD 9/0
        { r: 6, b: 6, s: { name: 'Brown', runs: 13 } },              // 15/0
        { r: 0, b: 1, w: { out: 'Brown', score: 13 }, s: { name: 'Singh', runs: 0 } },
        { r: 7, b: 5, s: { name: 'Singh', runs: 7 } },               // 22/1
        { r: 14, b: 6, s: { name: 'Singh', runs: 20 } },             // 36/1
        { r: 5, b: 6, s: { name: 'Singh', runs: 24 } }               // 41/1, chase live
      ]
    },
    {
      id: 'sa-wa', homeTeam: 'SA', awayTeam: 'WA', ground: 'Ground 3',
      oversPerInnings: 20,
      start: { runs: 23, wickets: 1, balls: 24, striker: { name: 'Cooper', runs: 14 }, nonStriker: { name: 'Reid', runs: 6 }, battingFirst: 'WA' },
      script: [
        { r: 3, b: 6, s: { name: 'Cooper', runs: 16 } },              // WA 26/1
        { gap: true },                                                // drinks / delay
        { gap: true },
        { gap: true },
        { gap: true },
        { drop: true },                                               // feed drops out
        { drop: true },
        { r: 4, b: 1, s: { name: 'Cooper', runs: 20 } },              // feed back: 30/1
        { r: 2, b: 5, s: { name: 'Cooper', runs: 21 } },              // 32/1
        { r: 0, b: 1, w: { out: 'Reid', score: 9 }, s: { name: 'Ford', runs: 0 } },
        { r: 6, b: 5, s: { name: 'Ford', runs: 6 } },                // 38/2
        { r: 10, b: 6, s: { name: 'Cooper', runs: 30 } }             // 48/2
      ]
    },
    {
      id: 'tas-nt', homeTeam: 'TAS', awayTeam: 'NT', ground: 'Ground 2',
      oversPerInnings: 20,
      start: { completed: true, resultText: 'TAS won by 5 wickets', runs: 121, wickets: 5, balls: 104, striker: { name: 'Bell', runs: 44 }, battingFirst: 'NT' },
      script: []
    }
  ];

  // A still example with a full scorecard. Players are made up.
  function bat(name, status, runs, balls, fours, sixes) {
    return { name: name, status: status, runs: runs, balls: balls, fours: fours, sixes: sixes };
  }
  function bowl(name, overs, runs, wickets) { return { name: name, overs: overs, runs: runs, wickets: wickets }; }
  var EXAMPLE = [
    {
      team: 'ACT', bowlingTeam: 'QLD', runs: 150, wickets: 4, balls: 120,
      fow: [{ runs: 38 }, { runs: 71 }, { runs: 96 }, { runs: 133 }],
      extras: { total: 14, wides: 9, noBalls: 1, byes: 4, legByes: 0, penalty: 0 },
      batting: [bat('Robin Vale', 'OUT', 22, 20, 2, 0), bat('Jesse Ford', 'OUT', 41, 36, 4, 1), bat('Kim Archer', 'OUT', 12, 14, 1, 0),
        bat('Lee Barton', 'NOT_OUT', 38, 31, 3, 1), bat('Ash Collins', 'OUT', 16, 13, 1, 0), bat('Pat Novak', 'NOT_OUT', 7, 6, 0, 0)],
      bowling: [bowl('Jordan Pike', 4, 24, 1), bowl('Alex Dunn', 4, 31, 0), bowl('Riley Shaw', 4, 27, 2), bowl('Sam Okafor', 4, 33, 1), bowl('Terry Lim', 4, 31, 0)]
    },
    {
      team: 'QLD', bowlingTeam: 'ACT', runs: 87, wickets: 3, balls: 68,
      fow: [{ runs: 31 }, { runs: 58 }, { runs: 79 }],
      extras: { total: 9, wides: 3, noBalls: 0, byes: 6, legByes: 0, penalty: 0 },
      batting: [bat('Casey Bell', 'OUT', 34, 28, 3, 0), bat('Morgan Lee', 'OUT', 21, 19, 2, 0), bat('Riley Shaw', 'OUT', 8, 9, 0, 0),
        bat('Jordan Pike', 'NOT_OUT', 12, 8, 1, 0), bat('Alex Dunn', 'NOT_OUT', 3, 4, 0, 0)],
      bowling: [bowl('Sam Hart', 3, 21, 1), bowl('Taylor Quinn', 3, 19, 1), bowl('Jamie Cole', 3, 26, 1), bowl('Drew Walsh', 2.2, 15, 0)]
    }
  ];
  GAMES.push({
    id: 'act-qld', homeTeam: 'ACT', awayTeam: 'QLD', ground: 'Full scorecard example', oversPerInnings: 20, script: [],
    start: { runs: 87, wickets: 3, balls: 68, battingFirst: 'QLD', inningsNumber: 2, target: 151, innings: EXAMPLE }
  });

  function newInnings(g, team, other, names) {
    return {
      team: team, bowlingTeam: other, runs: 0, wickets: 0, balls: 0, fow: [], extras: { total: 0 },
      batting: names.map(function (n) { return bat(n, 'NOT_OUT', 0, 0, 0, 0); }),
      bowling: [], _bowlers: g.bowlers[other]
    };
  }

  // One scripted update on the card. Returns the event with scores that match it.
  function score(c, ev) {
    var inNow = function () { return c.batting.filter(function (b) { return b.status === 'NOT_OUT'; }); };
    var name = c._bowlers[Math.floor(c.balls / 6) % c._bowlers.length], r = ev.r || 0, b = ev.b || 0, out = null;
    var bowler = c.bowling.filter(function (x) { return x.name === name; })[0];
    if (!bowler) c.bowling.push(bowler = { name: name, balls: 0, runs: 0, wickets: 0 });
    c.runs += r; c.balls += b;
    bowler.runs += r; bowler.balls += b;
    bowler.overs = Math.floor(bowler.balls / 6) + (bowler.balls % 6 ? '.' + bowler.balls % 6 : '');
    if (ev.w) {
      out = inNow().filter(function (x) { return x.name === ev.w.out; })[0];
      out.status = 'OUT'; out.balls += b;
      c.wickets++; bowler.wickets++; c.fow.push({ runs: c.runs });
      c.batting.push(bat(ev.s.name, 'NOT_OUT', 0, 0, 0, 0));
    }
    var on = inNow().filter(function (x) { return x.name === ev.s.name; })[0];
    var off = inNow().filter(function (x) { return x !== on; })[0];
    if (!ev.w) {
      var share = b > 2 ? Math.floor(r * 0.3) : 0, faced = b > 2 ? Math.floor(b / 2) : 0;
      on.runs += r - share; on.balls += b - faced;
      off.runs += share; off.balls += faced;
      if (r - share >= 6 && b < 3) on.sixes++;
      else if (r - share >= 4) on.fours++;
    }
    return {
      w: out && { out: out.name, score: out.runs },
      s: { name: on.name, runs: on.runs }, ns: { name: off.name, runs: off.runs }
    };
  }

  function freshState(g) {
    var st = g.start || {};
    var battingFirst = st.battingFirst || g.homeTeam;
    return {
      gameId: g.id, homeTeam: g.homeTeam, awayTeam: g.awayTeam, ground: g.ground,
      oversPerInnings: g.oversPerInnings,
      status: st.completed ? 'completed' : 'in_progress',
      inningsNumber: st.completed ? 2 : st.inningsNumber || 1,
      battingTeam: battingFirst,
      bowlingTeam: battingFirst === g.homeTeam ? g.awayTeam : g.homeTeam,
      firstInningsTeam: battingFirst,
      runs: st.runs || 0, wickets: st.wickets || 0, balls: st.balls || 0,
      striker: st.striker || { name: '', runs: 0 },
      nonStriker: st.nonStriker || { name: '', runs: 0 },
      lastOut: null, target: st.target || null, inningsSummary: null, innings: st.innings || (g.bowlers ? [newInnings(g, battingFirst, g.awayTeam, g.openers)] : null),
      resultText: st.resultText || null, resultHasScores: false,
      firstInningsRuns: null,
      _idx: 0, _available: true
    };
  }

  var states = {};
  GAMES.forEach(function (g) { states[g.id] = freshState(g); });

  function applyEvent(g, st, ev) {
    st.lastOut = null;
    if (!ev) return;
    if (ev.drop) { st._available = false; return; }
    st._available = true;
    if (ev.gap) return;
    if (ev.breakInnings) {
      st.status = 'innings_break';
      st.firstInningsRuns = st.runs;
      st.target = st.runs + 1;
      st.inningsSummary = st.battingTeam + ' finished on ' + st.runs + ' for ' + st.wickets +
        ' from ' + g.oversPerInnings + ' overs. ' + st.bowlingTeam + ' need ' + st.target + ' to win.';
      return;
    }
    if (ev.startChase) {
      var t = st.battingTeam; st.battingTeam = st.bowlingTeam; st.bowlingTeam = t;
      st.inningsNumber = 2; st.status = 'in_progress';
      st.runs = 0; st.wickets = 0; st.balls = 0;
      st.striker = ev.s || { name: '', runs: 0 };
      st.nonStriker = ev.ns || { name: '', runs: 0 };
      if (g.bowlers) st.innings.push(newInnings(g, st.battingTeam, st.bowlingTeam, [ev.s.name, ev.ns.name]));
      return;
    }
    if (ev.result) {
      st.status = 'completed';
      st.resultText = ev.result;
      st.resultHasScores = !!ev.hasScores;
      return;
    }
    if (g.bowlers) { var on = score(st.innings[st.inningsNumber - 1], ev); ev = { r: ev.r, b: ev.b, w: on.w, s: on.s, ns: on.ns }; }
    st.runs += ev.r || 0;
    st.balls += ev.b || 0;
    if (ev.w) { st.wickets += 1; st.lastOut = ev.w; }
    if (ev.s) st.striker = ev.s;
    if (ev.ns) st.nonStriker = ev.ns;
  }

  function snapshot(st) {
    var copy = {};
    Object.keys(st).forEach(function (k) { if (k[0] !== '_') copy[k] = st[k]; });
    copy.striker = { name: st.striker.name, runs: st.striker.runs };
    copy.nonStriker = { name: st.nonStriker.name, runs: st.nonStriker.runs };
    if (st.innings) copy.innings = JSON.parse(JSON.stringify(st.innings));
    copy.lastOut = st.lastOut ? { name: st.lastOut.out, runs: st.lastOut.score } : null;
    return copy;
  }

  function oversText(balls) {
    var o = Math.floor(balls / 6), b = balls % 6;
    return b === 0 ? String(o) : o + '.' + b;
  }

  return {
    // Advance every game by one scripted update. In production this is a
    // no-op: real state changes arrive from PlayHQ between polls.
    tick: function () {
      GAMES.forEach(function (g) {
        var st = states[g.id];
        if (st._idx < g.script.length) applyEvent(g, st, g.script[st._idx++]);
      });
    },
    getGames: function () {
      return GAMES.map(function (g) {
        var st = states[g.id];
        var line;
        if (st.status === 'completed') line = st.resultText;
        else if (st.status === 'innings_break') line = st.inningsSummary;
        else line = st.battingTeam + ' ' + st.runs + '/' + st.wickets + ' (' + oversText(st.balls) + ' ov)';
        return {
          gameId: g.id, homeTeam: g.homeTeam, awayTeam: g.awayTeam, ground: g.ground,
          status: st.status, scoreLine: line, available: st._available
        };
      });
    },
    // Returns { ok:true, summary } or { ok:false } when the feed is down,
    // mirroring a failed fetch in production.
    getSummary: function (gameId) {
      var st = states[gameId];
      if (!st) return { ok: false, error: 'unknown game' };
      if (!st._available) return { ok: false, error: 'feed unavailable' };
      return { ok: true, summary: snapshot(st) };
    },
    _reset: function () { GAMES.forEach(function (g) { states[g.id] = freshState(g); }); }
  };
});
