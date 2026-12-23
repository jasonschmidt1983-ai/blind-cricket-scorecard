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

  // Same team colours as the scorer: background, text on it, chase bar.
  var COLOURS = [
    [/^(ACT)/i, '#002855', '#FFFFFF', '#FFC72C'],
    [/^(NSW|New South)/i, '#3B5BDB', '#FFFFFF', '#F5C542'],
    [/^(QLD|Queensland)/i, '#5E1520', '#FFFFFF', '#E8C98A'],
    [/^(SA\b|South Aus)/i, '#B3122A', '#FFFFFF', '#F4F1EA'],
    [/^(TAS)/i, '#1F4D2B', '#FFFFFF', '#E9B824'],
    [/^(VIC)/i, '#17284F', '#FFFFFF', '#FFFFFF'],
    [/^(WA\b|Western)/i, '#E8751A', '#1A1A1A', '#1A1A1A']
  ];
  function colours(team) {
    var c = COLOURS.filter(function (x) { return x[0].test(team || ''); })[0] || COLOURS[0];
    return { back: c[1], text: c[2], bar: c[3] };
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

  function big(runs, wickets) {
    return '<p class="score"><span class="runs">' + runs + '</span> <span class="wkts">for ' + wickets + '</span></p>';
  }

  // row: the game's line in the list, for the start time.
  function hero(s, row) {
    var c = current(s), h = '';
    if (s.status === 'not_started') {
      return '<h2 class="team">' + esc(s.homeTeam + ' v ' + s.awayTeam) + '</h2><p class="need">No score yet</p>' +
        '<p>' + esc([row && row.scoreLine, row && row.group, s.ground].filter(Boolean).join(', ')) + '</p>';
    }
    if (s.status === 'completed') {
      h = '<h2 class="team">' + esc(s.homeTeam + ' v ' + s.awayTeam) + '</h2><p class="result">' + esc(s.result || s.resultText) + '</p>';
      (s.innings || []).filter(function (i) { return i.balls || i.runs || i.wickets; }).forEach(function (i) {
        h += '<p class="line"><span>' + esc(i.team) + '</span> <span><b>' + i.runs + ' for ' + i.wickets + '</b></span></p>';
      });
      return h;
    }
    h = '<div class="main"><h2 class="team">' + esc(s.battingTeam) + '</h2>' + big(s.runs, s.wickets) +
      '<p>' + overs(s.balls) + ' of ' + overs(Math.round(s.oversPerInnings * 6)) + ' overs, ' +
      (s.status === 'innings_break' ? 'innings finished' : s.inningsNumber === 2 ? 'chasing ' + esc(s.bowlingTeam) : 'batting first against ' + esc(s.bowlingTeam)) + '</p></div>';

    var inNow = c && c.batting ? c.batting.filter(function (b) { return b.status === 'NOT_OUT'; }) : [];
    if (s.status === 'in_progress' && (inNow.length || s.lastOut)) {
      h += '<div class="side">';
      if (inNow.length) {
        h += '<h3>Batting now</h3>' + inNow.map(function (b) { return '<p class="line"><span>' + esc(b.name) + '</span> <b>' + b.runs + '</b></p>'; }).join('');
      }
      if (s.lastOut) h += '<h3>Last wicket</h3><p class="line"><span>' + esc(s.lastOut.name) + '</span> <b>' + s.lastOut.runs + '</b></p>';
      h += '</div>';
    }

    var n = need(s), fell = c ? c.fow.map(function (f) { return f.runs; }) : [];
    h += '<div class="chase">';
    if (s.status === 'innings_break' && s.target) h += '<p class="need">' + esc(s.bowlingTeam) + ' need ' + s.target + ' to win</p>';
    if (n) {
      var pct = function (r) { return Math.min(100, r / s.target * 100).toFixed(1) + '%'; };
      h += '<p class="need">' + n + '</p><div class="bar" aria-hidden="true"><i class="fill" style="width:' + pct(s.runs) + '"></i>' +
        fell.map(function (r) { return '<i class="gap" style="left:' + pct(r) + '"></i>'; }).join('') + '</div>' +
        '<p class="ends"><span>' + s.runs + ' made</span> <span>Target ' + s.target + '</span></p>';
    }
    if (fell.length) h += '<p>' + (fell.length === 1 ? 'Wicket fell at ' : 'Wickets fell at ') + andList(fell) + '</p>';
    return h + '</div>';
  }

  var STATUS = { OUT: 'out', NOT_OUT: 'not out', RETIRED_NOT_OUT: 'retired, not out', RETIRED_OUT: 'retired out' };
  function col(shown, spoken, cls) {
    return '<th scope="col"' + (cls ? ' class="' + cls + '"' : '') + '>' +
      (spoken ? '<span aria-hidden="true">' + shown + '</span><span class="sr">' + spoken + '</span>' : shown) + '</th>';
  }

  function batting(i, live) {
    return '<table><caption>' + esc(i.team) + ' batting</caption><thead><tr>' + col('Batter') + col('Runs') + col('Balls') +
      col('4s', 'Fours', 'wide') + col('6s', 'Sixes', 'wide') + '</tr></thead><tbody>' +
      i.batting.map(function (b) {
        var now = live && b.status === 'NOT_OUT';
        return '<tr' + (now ? ' class="now"' : '') + '><th scope="row">' + esc(b.name) + ' <small>' +
          (now ? 'batting, not out' : esc(STATUS[b.status] || '')) + '</small> <small class="narrow">Fours ' + b.fours + ', sixes ' + b.sixes + '</small></th>' +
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
    if (!list.length) return '';
    var live = s.status !== 'completed', now = current(s);
    if (live) list = list.slice().sort(function (a, b) { return (b === now) - (a === now); });
    return list.map(function (i) {
      return '<details' + (!live || i === now ? ' open' : '') + '><summary><h3>' + esc(i.team) + ' innings</h3> <span>' + i.runs + ' for ' + i.wickets +
        '</span></summary>' + batting(i, live && s.status === 'in_progress' && i === now) + bowling(i) + '</details>';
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
    ['class', 'style'].forEach(function (n) {
      var v = y.getAttribute(n);
      if (v === null) x.removeAttribute(n); else if (x.getAttribute(n) !== v) x.setAttribute(n, v);
    });
  }

  return { lead: lead, hero: hero, card: card, sentence: sentence, need: need, colours: colours, patch: patch, esc: esc };
});
