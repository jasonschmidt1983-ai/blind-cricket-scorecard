/*
 * real-feed.js — PlayHQ scores for listen mode, through proxy/worker.js.
 *
 * Same interface as mock-feed.js: getGames(), getSummary(id), tick(id).
 * tick() fetches and returns a promise; the other two read what it stored.
 * Totals are announced exactly as PlayHQ records them.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.RealFeed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIST_MS = 300000;
  var STATES = [
    [/\bACT\b|Australian Capital Territory/i, 'ACT'],
    [/\bNSW\b|New South Wales/i, 'New South Wales'],
    [/\bVIC\b|Victoria/i, 'Victoria'],
    [/\bQLD\b|Queensland/i, 'Queensland'],
    [/\bSA\b|South Australia/i, 'South Australia'],
    [/\bWA\b|Western Australia/i, 'Western Australia'],
    [/\bTAS\b|Tasmania/i, 'Tasmania'],
    [/\bNT\b|Northern Territory/i, 'Northern Territory']
  ];

  // "Victoria BLV Mixed" -> "Victoria", "Victoria BLV Women" -> "Victoria women".
  function shortTeam(name) {
    if (!name) return 'Team to be decided';
    var hit = STATES.filter(function (s) { return s[0].test(name); })[0];
    return hit ? hit[1] + (/wom[ea]n/i.test(name) ? ' women' : '') : name;
  }

  // PlayHQ writes 13 overs and 5 balls as 13.5.
  function oversToBalls(overs) {
    var o = Number(overs) || 0;
    return Math.floor(o) * 6 + Math.round((o % 1) * 10);
  }

  function resultFrom(teams) {
    var won = teams.filter(function (t) { return /^WON/.test(t.outcome || ''); })[0];
    if (!won) return teams.some(function (t) { return /^(TIED|DRAW)/.test(t.outcome || ''); }) ? 'Match tied' : 'Match finished';
    return shortTeam(won.name) + ' won' +
      (/DLS/.test(won.outcome) ? ' on the rain-adjusted target' : /SUPER_OVER/.test(won.outcome) ? ' in a super over' :
        /FORFEIT/.test(won.outcome) ? ' by forfeit' : '');
  }

  function homeFirst(teams) {
    return (teams || []).slice().sort(function (a, b) { return (b.isHomeTeam ? 1 : 0) - (a.isHomeTeam ? 1 : 0); });
  }

  // Proxy game -> the summary shape documented at the top of mock-feed.js.
  function normalise(g) {
    var teams = homeFirst(g.teams);
    var nameOf = function (id) {
      return shortTeam((teams.filter(function (t) { return t.id === id; })[0] || {}).name);
    };
    var innings = (g.periods || []).slice()
      .sort(function (a, b) { return a.sequenceNo - b.sequenceNo; })
      .filter(function (p) { return p.teams.length; })
      .map(function (p) {
        var t = p.teams[0], v = {};
        (t.statistics || []).forEach(function (s) { v[s.type] = s.value; });
        var who = function (id, fallback) {
          return ((g.players || []).filter(function (x) { return x.id === id; })[0] || {}).name || fallback;
        };
        var people = function (list, fallback, map) {
          return list.slice().sort(function (a, b) { return a.order - b.order; }).map(function (a) {
            var s = {};
            a.statistics.forEach(function (x) { s[x.type] = Number(x.value) || 0; });
            var row = map(s);
            row.name = who(a.id, fallback);
            row.status = a.status;
            return row;
          });
        };
        return {
          // null until the proxy sends player lines (older proxy code did not)
          batting: t.batting ? people(t.batting, 'Batter', function (s) {
            return { runs: s.TOTAL_RUNS || 0, balls: s.BALLS_FACED || 0, fours: s.FOURS || 0, sixes: s.SIXES || 0 };
          }) : null,
          bowling: people(p.bowling || [], 'Bowler', function (s) {
            return { overs: s.OVERS || 0, runs: s.RUNS || 0, wickets: s.WICKETS || 0 };
          }),
          bowlingTeam: shortTeam((teams.filter(function (x) { return x.id !== t.id; })[0] || {}).name),
          extras: {
            total: Number(v.TOTAL_EXTRAS) || 0, wides: Number(v.EXTRA_WIDES) || 0, noBalls: Number(v.EXTRA_NO_BALLS) || 0,
            byes: Number(v.EXTRA_BYES) || 0, legByes: Number(v.EXTRA_LEG_BYES) || 0, penalty: Number(v.EXTRA_PENALTY_RUNS) || 0
          },
          fow: (t.fallOfWickets || []).filter(function (f) { return f.runs != null; })
            .sort(function (a, b) { return a.sequenceNo - b.sequenceNo; }).map(function (f) { return { runs: f.runs }; }),
          id: t.id, team: nameOf(t.id), runs: Number(v.TOTAL_SCORE) || 0, wickets: Number(v.TOTAL_OUTS) || 0,
          balls: oversToBalls(v.TOTAL_OVERS), limit: oversToBalls(v.OVER_LIMIT), out: t.fallOfWickets || []
        };
      });
    var started = innings.filter(function (i) { return i.balls || i.runs || i.wickets; });
    var now = started[started.length - 1] || innings[0] || { runs: 0, wickets: 0, balls: 0, limit: 0, out: [], team: '' };
    var number = Math.max(1, innings.indexOf(now) + 1);
    var home = shortTeam((teams[0] || {}).name), away = shortTeam((teams[1] || {}).name);
    var other = teams.filter(function (t) { return t.id !== now.id; })[0] || {};
    var first = innings[0], second = innings[1];

    var done = g.status === 'FINAL' || g.status === 'ABANDONED';
    var firstOver = number === 1 && started.length && (now.wickets >= 10 || (now.limit && now.balls >= now.limit));
    var status = done ? 'completed' : !started.length ? 'not_started' : firstOver ? 'innings_break' : 'in_progress';

    // Different over limits mean a rain-adjusted target, which PlayHQ does not send.
    var target = null;
    if (first && (firstOver || number === 2) && !(second && second.limit && second.limit !== first.limit)) target = first.runs + 1;

    // Name a batter only when the latest wicket is on record.
    var last = now.out.slice().sort(function (a, b) { return b.sequenceNo - a.sequenceNo; })[0];
    var lastOut = null;
    if (last && last.sequenceNo === now.wickets) {
      var p = (g.players || []).filter(function (x) { return x.id === last.appearanceId; })[0];
      lastOut = { name: (p && p.name) || 'Batter', runs: last.batterScore || 0 };
    }

    return {
      gameId: g.id, homeTeam: home, awayTeam: away, ground: g.ground || 'Ground to be confirmed',
      oversPerInnings: (now.limit || 120) / 6, status: status, inningsNumber: number,
      battingTeam: now.team || home, bowlingTeam: shortTeam(other.name),
      runs: now.runs, wickets: now.wickets, balls: now.balls,
      striker: { name: '', runs: 0 }, nonStriker: { name: '', runs: 0 }, // PlayHQ does not say who is on strike
      lastOut: lastOut, target: target, innings: innings,
      result: !done ? null : g.status === 'ABANDONED' ? 'Match abandoned' : resultFrom(teams),
      inningsSummary: firstOver ? now.team + ' finished on ' + now.runs + ' for ' + now.wickets + '.' +
        (target ? ' ' + shortTeam(other.name) + ' need ' + target + ' to win.' : '') : null,
      resultText: !done ? null : g.status === 'ABANDONED' ? 'Match abandoned' : resultFrom(teams) +
        (started.length ? '. ' + started.map(function (i) { return i.team + ' ' + i.runs + ' for ' + i.wickets; }).join(', ') : ''),
      resultHasScores: done
    };
  }

  function dayLabel(date) {
    if (!date) return 'Date to be confirmed';
    return new Date(date + 'T00:00:00Z').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  }
  function timeLabel(time) {
    if (!time) return 'Time to be confirmed';
    var h = Number(time.slice(0, 2));
    return (h % 12 || 12) + ':' + time.slice(3, 5) + (h < 12 ? ' am' : ' pm');
  }

  // Proxy list -> list rows: today and later first, then results, newest first.
  function normaliseList(games, today) {
    var key = function (g) { return ((g.schedule || {}).date || '9999') + ((g.schedule || {}).time || ''); };
    var asc = games.slice().sort(function (a, b) { return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0; });
    var ahead = asc.filter(function (g) { return key(g).slice(0, 10) >= today; });
    var past = asc.filter(function (g) { return key(g).slice(0, 10) < today; }).reverse();
    return ahead.concat(past).map(function (g) {
      var teams = homeFirst(g.teams), s = g.schedule || {};
      var status = g.status === 'FINAL' || g.status === 'ABANDONED' ? 'completed' : g.status === 'UPCOMING' ? 'not_started' : 'in_progress';
      var line = status === 'in_progress' ? 'In play' : 'Starts ' + timeLabel(s.time);
      var note = line.replace('Starts ', ''); // the short version, for the list on screen
      if (g.status === 'ABANDONED') line = note = 'Match abandoned';
      else if (g.status === 'FINAL') {
        note = resultFrom(teams);
        line = note + '. ' + teams.map(function (t) { return shortTeam(t.name) + ' ' + (t.scoreTotal == null ? 'no score' : t.scoreTotal); }).join(', ');
      }
      return {
        gameId: g.id, homeTeam: shortTeam((teams[0] || {}).name), awayTeam: shortTeam((teams[1] || {}).name),
        ground: g.ground || 'Ground to be confirmed', group: dayLabel(s.date), round: g.round || '',
        // Runs stay on the list once a game ends. PlayHQ's list has no wickets.
        homeRuns: (teams[0] || {}).scoreTotal, awayRuns: (teams[1] || {}).scoreTotal,
        date: s.date || '', time: s.time || '', past: !!s.date && s.date < today,
        ready: teams.length === 2, status: status, scoreLine: line, note: note, available: true
      };
    });
  }

  function RealFeed(proxyUrl, deps) {
    deps = deps || {};
    var get = deps.fetch || function (url, opts) { return fetch(url, opts); };
    var now = deps.now || function () { return Date.now(); };
    var base = proxyUrl.replace(/\/$/, '');
    var list = [], listAt = null, listOk = null, summaries = {};

    function load(path) {
      var stop = new AbortController();
      var timer = setTimeout(function () { stop.abort(); }, 15000);
      return get(base + path, { signal: stop.signal }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).finally(function () { clearTimeout(timer); });
    }

    return {
      real: true,
      listState: function () { return listOk; }, // null loading, true loaded, false failed
      getGames: function () { return list; },
      getSummary: function (id) {
        var s = summaries[id];
        return s && s.ok ? { ok: true, summary: s.summary } : { ok: false, error: s ? 'feed unavailable' : 'loading', loading: !s };
      },
      tick: function (id) {
        var jobs = [];
        if (listAt === null || now() - listAt >= LIST_MS || !listOk) {
          listAt = now();
          jobs.push(load('/games').then(function (d) {
            var today = new Date(now()).toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' });
            list = normaliseList(d.games, today);
            listOk = true;
          }).catch(function () { listOk = false; }));
        }
        if (id) {
          jobs.push(load('/games/' + encodeURIComponent(id) + '/summary').then(function (d) {
            summaries[id] = { ok: true, summary: normalise(d.game) };
          }).catch(function () { summaries[id] = { ok: false }; }));
        }
        return Promise.all(jobs);
      }
    };
  }

  return { create: RealFeed, normalise: normalise, normaliseList: normaliseList, shortTeam: shortTeam, oversToBalls: oversToBalls };
});
