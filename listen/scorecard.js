/*
 * scorecard.js — draws the score panel and the batting and bowling tables.
 *
 * Pure functions: a summary goes in (shape in mock-feed.js), HTML comes out.
 * summary.innings holds the full card. Without it only the score panel shows.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Scorecard = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Colours to suit the state logos: background, text on it, ring, logo file. ACT royal blue is Jason's call.
  var COLOURS = [
    [/^(ACT)/i, '#1243A8', '#FFFFFF', '#FFC72C', 'act'],
    [/^(NSW|New South)/i, '#8CCBEF', '#002855', '#002855', 'nsw'],
    [/^(QLD|Queensland)/i, '#7A1A28', '#FFFFFF', '#FFC72C', 'qld'],
    [/^(SA\b|South Aus)/i, '#B3122A', '#FFFFFF', '#F4F1EA', 'sa'],
    [/^(TAS)/i, '#1F4D2B', '#FFFFFF', '#E9B824'],
    [/^(VIC)/i, '#17284F', '#FFFFFF', '#FFFFFF', 'vic'],
    [/^(WA\b|Western)/i, '#FFD21F', '#1A1A1A', '#1A1A1A', 'wa']
  ];
  function colours(team) {
    var c = COLOURS.filter(function (x) { return x[0].test(team || ''); })[0] || [null, '#3A4252', '#FFFFFF', '#FFC72C'];
    var pale = c[2] !== '#FFFFFF'; // New South Wales and Western Australia
    // num: large text on the team colour. pop: numbers on white.
    return { back: c[1], text: c[2], bar: c[3], num: c[3], logo: c[4] ? 'img/logo-' + c[4] + '.webp' : '', pop: pale ? c[2] : c[1], track: pale ? 'rgba(255,255,255,.6)' : 'rgba(0,0,0,.5)' };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }
  function overs(balls) { return Math.floor(balls / 6) + (balls % 6 ? '.' + balls % 6 : ''); }
  function andList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function current(s) { return (s.innings || [])[s.inningsNumber - 1] || null; }

  // Whose colours fill the panel: the batting team, then the winner.
  function lead(s) {
    var won = s.status === 'completed' && [s.homeTeam, s.awayTeam].filter(function (t) {
      return (s.result || s.resultText || '').indexOf(t + ' won') === 0;
    })[0];
    return won || s.battingTeam;
  }

  function need(s) {
    if (s.status !== 'in_progress' || s.inningsNumber !== 2 || !s.target || s.runs >= s.target) return '';
    return 'Need ' + (s.target - s.runs) + ' from ' + plural(Math.max(0, Math.round(s.oversPerInnings * 6) - s.balls), 'ball');
  }

  // The ball: the score printed on it, a ring for progress, sound waves around it.
  // Screen readers get the same facts as text; the drawing is hidden from them.
  function ball(top, under, share, gaps) {
    var waves = '', q, a;
    for (q = 0; q < 3; q++) {
      for (a = 0; a < 4; a++) {
        waves += '<circle class="w' + q + '" cx="200" cy="200" r="' + (202 + q * 20) + '" pathLength="100" stroke-dasharray="7 93" stroke-dashoffset="' + -(9 + a * 25) + '"/>';
      }
    }
    var part = function (cls, len, from) {
      return '<circle class="' + cls + '" cx="200" cy="200" r="168" pathLength="100" stroke-dasharray="' + len.toFixed(2) + ' 100" stroke-dashoffset="' + (-from).toFixed(2) + '"/>';
    };
    return '<svg class="ball" viewBox="0 0 400 400" aria-hidden="true"><g transform="rotate(-90 200 200)"><g class="waves">' + waves + '</g>' +
      part('track', 100, 0) + part('fill', Math.max(0, Math.min(1, share)) * 100, 0) +
      gaps.map(function (g) { return part('gap', 1.4, Math.min(1, g) * 100 - 0.7); }).join('') + '</g>' +
      '<circle class="skin" cx="200" cy="200" r="150"/><image href="img/ball.webp" x="46" y="46" width="308" height="308"/>' +
      '<text class="runs' + (String(top).length > 2 ? ' long' : '') + '" x="200" y="' + (under ? 236 : 218) + '">' + esc(top) + '</text>' +
      '<text class="wkts" x="200" y="290">' + esc(under) + '</text></svg>';
  }
  function score(i) { return ball(i.runs, 'for ' + i.wickets, 1, []) + '<p class="sr">' + i.runs + ' for ' + i.wickets + '</p>'; }

  // row: the game's line in the list, for the start time.
  function hero(s, row) {
    var c = current(s), title = '<h2 class="team">' + esc(s.homeTeam + ' v ' + s.awayTeam) + '</h2>', h;
    if (s.status === 'not_started') {
      var at = /(\d+:\d+) (am|pm)/.exec((row && row.scoreLine) || '');
      return title + (at ? ball(at[1], at[2], 0, []) : '') + '<div class="chase"><p class="need">No score yet</p><p>' +
        esc([row && row.scoreLine, row && row.group, s.ground].filter(Boolean).join(', ')) + '</p></div>';
    }
    if (s.status === 'completed') {
      var played = (s.innings || []).filter(function (i) { return i.balls || i.runs || i.wickets; });
      var best = played.filter(function (i) { return i.team === lead(s); })[0];
      return title + (best ? score(best) : '') + '<div class="chase"><p class="need">' + esc(s.result || s.resultText) + '</p></div>' +
        (played.length ? '<div class="side"><h3>Final scores</h3>' + played.map(function (i) {
          return '<p class="line"><span>' + esc(i.team) + '</span> <b>' + i.runs + ' for ' + i.wickets + '</b></p>';
        }).join('') + '</div>' : '');
    }

    var n = need(s), all = Math.round(s.oversPerInnings * 6), fell = c ? c.fow.map(function (f) { return f.runs; }) : [];
    h = '<h2 class="team">' + esc(s.battingTeam) + '</h2>' +
      ball(s.runs, 'for ' + s.wickets, n ? s.runs / s.target : s.balls / all, n ? fell.map(function (r) { return r / s.target; }) : []) +
      '<p class="sr">' + s.runs + ' for ' + s.wickets + '</p><div class="chase">';
    if (s.status === 'innings_break') h += '<p class="need">' + (s.target ? esc(s.bowlingTeam) + ' need ' + s.target + ' to win' : 'Innings finished') + '</p>';
    if (n) h += '<p class="need">' + n + '</p>';
    h += '<p>' + overs(s.balls) + ' of ' + overs(all) + ' overs' +
      (s.status === 'innings_break' ? '' : n ? ', chasing ' + s.target + ' to beat ' + esc(s.bowlingTeam) : s.inningsNumber === 2 ? ', batting second against ' + esc(s.bowlingTeam) : ', batting first against ' + esc(s.bowlingTeam)) + '</p>';
    if (fell.length) h += '<p>' + (fell.length === 1 ? 'Wicket fell at ' : 'Wickets fell at ') + andList(fell) + '</p>';
    if (c && c.batting && c.batting.length) h += '<a class="jump" href="#fullCard">See full scorecard</a>';
    h += '</div>';

    var inNow = c && c.batting ? c.batting.filter(function (b) { return b.status === 'NOT_OUT'; }) : [];
    if (s.status === 'in_progress' && (inNow.length || s.lastOut)) {
      h += '<div class="side">';
      if (inNow.length) {
        h += '<h3>Batting now</h3>' + inNow.map(function (b) { return '<p class="line"><span>' + esc(b.name) + '</span> <b>' + b.runs + '</b></p>'; }).join('');
      }
      if (s.lastOut) h += '<h3>Last wicket</h3><p class="line"><span>' + esc(s.lastOut.name) + '</span> <b>' + s.lastOut.runs + '</b></p>';
      h += '</div>';
    }
    return h;
  }

  var STATUS = { OUT: 'out', NOT_OUT: 'not out', RETIRED_NOT_OUT: 'retired, not out', RETIRED_OUT: 'retired out' };
  function col(shown, spoken, cls) {
    return '<th scope="col"' + (cls ? ' class="' + cls + '"' : '') + '>' +
      (spoken ? '<span aria-hidden="true">' + shown + '</span><span class="sr">' + spoken + '</span>' : shown) + '</th>';
  }

  function batting(i, live) {
    var top = Math.max.apply(null, i.batting.map(function (b) { return b.runs; }).concat(1));
    return '<table class="bat"><caption>' + esc(i.team) + ' batting</caption><thead><tr>' + col('Batter') + col('Runs') + col('Balls') +
      col('4s', 'Fours', 'wide') + col('6s', 'Sixes', 'wide') + '</tr></thead><tbody>' +
      i.batting.map(function (b) {
        var now = live && b.status === 'NOT_OUT';
        return '<tr' + (now ? ' class="now"' : '') + '><th scope="row">' + esc(b.name) + ' <small>' +
          (now ? 'batting, not out' : esc(STATUS[b.status] || '')) + '</small> <small class="narrow">Fours ' + b.fours + ', sixes ' + b.sixes + '</small><i aria-hidden="true" style="width:' + (b.runs / top * 100).toFixed(1) + '%"></i></th>' +
          '<td class="key">' + b.runs + '</td><td>' + b.balls + '</td><td class="wide">' + b.fours + '</td><td class="wide">' + b.sixes + '</td></tr>';
      }).join('') + '</tbody></table>' + extras(i);
  }

  function extras(i) {
    var e = i.extras, parts = [];
    [['wides', 'wide'], ['noBalls', 'no ball'], ['byes', 'bye'], ['legByes', 'leg bye'], ['penalty', 'penalty run']].forEach(function (k) {
      if (e[k[0]]) parts.push(plural(e[k[0]], k[1]));
    });
    return '<p class="sum">Extras ' + e.total + (parts.length ? ' (' + parts.join(', ') + ')' : '') +
      '<br>Total ' + i.runs + ' for ' + i.wickets + ', ' + overs(i.balls) + ' overs</p>';
  }

  function bowling(i) {
    if (!i.bowling.length) return '';
    return '<table><caption>' + esc(i.bowlingTeam) + ' bowling</caption><thead><tr>' + col('Bowler') + col('Overs') + col('Runs') +
      col('Wkts', 'Wickets') + '</tr></thead><tbody>' +
      i.bowling.map(function (b) {
        return '<tr><th scope="row">' + esc(b.name) + '</th><td>' + b.overs + '</td><td>' + b.runs + '</td><td class="key">' + b.wickets + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  // The innings being played comes first. A finished game reads in order.
  function card(s) {
    var list = (s.innings || []).filter(function (i) { return i.batting && i.batting.length; });
    if (!list.length) return s.status === 'not_started' ? '<h2>Full scorecard</h2><p>Batting and bowling appear here once the game starts.</p>' : '';
    var live = s.status !== 'completed', now = current(s);
    if (live) list = list.slice().sort(function (a, b) { return (b === now) - (a === now); });
    return '<h2 id="fullCard" tabindex="-1">Full scorecard</h2>' + list.map(function (i) {
      return '<details open><summary><h3>' + esc(i.team) + ' innings</h3> <span>' + i.runs + ' for ' + i.wickets +
        '</span></summary><div class="cols"><div>' + batting(i, live && s.status === 'in_progress' && i === now) + '</div><div>' + bowling(i) + '</div></div></details>';
    }).join('');
  }

  // One sentence for screen readers when the score changes and Listen is off.
  function sentence(s) {
    if (s.status === 'not_started') return 'No score yet.';
    if (s.status === 'completed') return s.resultText + '.';
    if (s.status === 'innings_break') return s.inningsSummary;
    var n = need(s);
    return s.battingTeam + ' ' + s.runs + ' for ' + s.wickets + ', ' + overs(s.balls) + ' overs.' + (n ? ' ' + n + '.' : '');
  }

  // Changes only what differs, so a screen reader keeps its place and
  // an opened innings stays open.
  function patch(el, html) {
    var t = document.createElement('template');
    t.innerHTML = html;
    sync(el, t.content);
  }
  function sync(a, b) {
    var i, x, y;
    while (a.childNodes.length > b.childNodes.length) a.removeChild(a.lastChild);
    for (i = 0; i < b.childNodes.length; i++) {
      x = a.childNodes[i]; y = b.childNodes[i];
      if (!x) a.appendChild(y.cloneNode(true));
      else if (x.nodeName !== y.nodeName) a.replaceChild(y.cloneNode(true), x);
      else if (x.nodeType === 3) { if (x.data !== y.data) x.data = y.data; }
      else { attrs(x, y); sync(x, y); }
    }
  }
  function attrs(x, y) {
    var i, n;
    for (i = 0; i < y.attributes.length; i++) {
      n = y.attributes[i];
      if (n.name !== 'open' && x.getAttribute(n.name) !== n.value) x.setAttribute(n.name, n.value);
    }
    for (i = x.attributes.length - 1; i >= 0; i--) {
      n = x.attributes[i].name;
      if (n !== 'open' && !y.hasAttribute(n)) x.removeAttribute(n);
    }
  }

  return { lead: lead, hero: hero, card: card, sentence: sentence, need: need, colours: colours, patch: patch, esc: esc };
});
