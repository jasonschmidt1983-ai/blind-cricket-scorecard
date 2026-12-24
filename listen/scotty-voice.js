/*
 * scotty-voice.js — "Scotty's voice" for NCIC listen mode.
 *
 * Scotty is the recorded voice from Jason's blind cricket scorecard
 * (voice.js, ElevenLabs recordings, non-commercial use). The clip set
 * (46 clips) contains:
 *   Calls: c4, c6, wicket, wide, noball, dot, duck, overdone,
 *          fiftyup, hundredup, inningsover, penalty, bye, legbye
 *   Numbers: n0-n20, n30, n40 ... n90, hundred, and
 *   Glue: for, overs
 * Numbers 0-999 assemble from clips exactly as the scorecard does
 * (numClips below mirrors the scorecard's algorithm).
 *
 * How announcements are voiced (segments):
 *   - One voice per line. Scotty says every call and score total in one
 *     go; device speech never cuts into the middle of it.
 *   - Welcome, batter names, chase maths, results and all filler are
 *     separate device speechSynthesis (en-AU) lines, because the clip set
 *     has no words for them. The team name is spoken once, at the start.
 *   - If voice.js is missing or clips fail to load, everything falls
 *     back to device speech and the page says so.
 *
 * Extra clips that would make every line pure Scotty are listed in
 * CLIPS_TO_RECORD below and in the README.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.ScottyVoice = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CALL_CLIPS = ['c4', 'c6', 'wicket', 'wide', 'noball', 'dot', 'duck',
    'overdone', 'fiftyup', 'hundredup', 'inningsover', 'penalty', 'bye', 'legbye'];

  // Same assembly as the scorecard: 0-20 direct, tens+unit, hundreds with "and".
  function numClips(n) {
    n = Math.max(0, Math.min(999, n | 0));
    if (n <= 20) return ['n' + n];
    if (n < 100) {
      var t = Math.floor(n / 10) * 10, o = n % 10;
      return o ? ['n' + t, 'n' + o] : ['n' + t];
    }
    var r = n % 100, a = ['n' + Math.floor(n / 100), 'hundred'];
    if (r) { a.push('and'); a.push.apply(a, numClips(r)); }
    return a;
  }

  function chasePhrase(s) {
    if (!s.target) return '';
    var need = s.target - s.runs;
    var ballsLeft = s.oversPerInnings * 6 - s.balls;
    if (need <= 0 || ballsLeft <= 0) return '';
    var rrr = (need / (ballsLeft / 6)).toFixed(2);
    return s.battingTeam + ' need ' + need + ' from ' + ballsLeft + ' balls, required rate ' + rrr + '.';
  }

  var TEAMS = { 'act': 'team-act', 'nsw': 'team-nsw', 'new south wales': 'team-nsw', 'vic': 'team-vic',
    'victoria': 'team-vic', 'qld': 'team-qld', 'queensland': 'team-qld', 'sa': 'team-sa', 'south australia': 'team-sa',
    'wa': 'team-wa', 'western australia': 'team-wa' };

  // Clips for a team name, or null if Scotty has no recording of it.
  function teamClips(name) {
    var n = String(name || '').toLowerCase(), base = n.replace(/ women$/, '');
    return TEAMS[base] ? [TEAMS[base]].concat(base !== n ? ['women'] : []) : null;
  }

  // One voice per line: the whole score call is Scotty, "148 for 8", plus
  // "20 overs" at the end of an over. Part overs are shown on screen only.
  function scoreClips(s) {
    var clips = numClips(s.runs).concat(['for'], numClips(s.wickets));
    if (s.balls === 6) clips = clips.concat(['n1', 'over']);
    else if (s.balls && s.balls % 6 === 0) clips = clips.concat(numClips(s.balls / 6), ['overs']);
    return clips;
  }

  // "need 64 from 52 balls, required rate 7 point 3 8". Same sums as chasePhrase.
  function chaseClips(s) {
    var m = /need (\d+) from (\d+) balls, required rate (\d+)\.(\d)(\d)/.exec(chasePhrase(s));
    if (!m) return [];
    return ['|', 'need'].concat(numClips(+m[1]), ['from'], numClips(+m[2]), [+m[2] === 1 ? 'ball' : 'balls', '|', 'required-rate'],
      numClips(+m[3]), ['point', 'n' + m[4], 'n' + m[5]]);
  }

  // Scotty first, then at most one device-voice line for words he lacks.
  function plan(clips, words) {
    var tts = words.filter(Boolean).join(' ');
    return [{ clips: clips }].concat(tts ? [{ tts: tts }] : []);
  }

  function strikerLine(s) {
    return s.striker && s.striker.name ? s.striker.name + ' ' + s.striker.runs + ' not out.' : '';
  }

  // "Queensland won. ACT 87 for 3, Queensland 88 for 4", or null if any
  // part of it uses words Scotty has not recorded.
  function resultClips(text) {
    var parts = String(text || '').split('. '), won = /^(.+) won$/.exec(parts[0]);
    var clips = parts[0] === 'Match tied' ? ['tied'] : won && teamClips(won[1]) ? teamClips(won[1]).concat('won') : null;
    if (!clips || parts.length > 2) return null;
    var scores = parts[1] ? parts[1].split(', ') : [];
    for (var i = 0; i < scores.length; i++) {
      var m = /^(.+) (\d+) for (\d+)$/.exec(scores[i]);
      if (!m || !teamClips(m[1])) return null;
      clips = clips.concat('|', teamClips(m[1]), numClips(+m[2]), 'for', numClips(+m[3]));
    }
    return clips;
  }

  // Build the segment plan for a diff event from listen-engine.js.
  // '|' in a clip list is a short pause between phrases.
  function segmentsForEvent(ev) {
    if (!ev) return null;
    var s = ev.summary, team = teamClips(s.battingTeam), clips;
    switch (ev.type) {
      case 'welcome':
        // The listener chose this game a moment ago, so its name isn't repeated.
        return plan((team ? team.concat('batting', '|') : []).concat(scoreClips(s), chaseClips(s)),
          [team ? '' : s.battingTeam + ' batting.']);
      case 'four':
        return plan(['c4'].concat(scoreClips(s)), []);
      case 'six':
        return plan(['c6'].concat(scoreClips(s)), []);
      case 'score':
        return plan(scoreClips(s), []);
      case 'wicket':
        return plan(['wicket'].concat(ev.fell > 1 ? numClips(ev.fell).concat('wickets', '|') : [], ev.endOfOver ? ['overdone'] : [],
          scoreClips(s), ev.endOfOver ? chaseClips(s) : []),
          [ev.fell === 1 && s.lastOut ? s.lastOut.name + ' out for ' + s.lastOut.runs + '.' : '', ev.endOfOver ? strikerLine(s) : '']);
      case 'milestone':
        return plan([ev.milestone === 100 ? 'hundredup' : 'fiftyup'].concat(scoreClips(s), ev.endOfOver ? chaseClips(s) : []),
          [strikerLine(s)]);
      case 'endOfOver':
        return plan((ev.boundary === 6 ? ['c6'] : ev.boundary === 4 ? ['c4'] : [])
          .concat(['overdone'], scoreClips(s), chaseClips(s)), [strikerLine(s)]);
      case 'break':
        clips = ['inningsover'].concat(scoreClips(s));
        team = teamClips(s.bowlingTeam);
        if (s.target && team) return plan(clips.concat('|', team, 'need', numClips(s.target), 'to-win'), []);
        return plan(clips, [s.target ? s.bowlingTeam + ' need ' + s.target + ' to win.' : '']);
      case 'secondInnings':
        if (!team) break;
        return plan(['second-innings', '|'].concat(team, s.target ? ['need'].concat(numClips(s.target), 'to-win') : ['batting']), []);
      case 'result':
        clips = resultClips(s.resultText);
        if (clips && ev.text === 'Result: ' + s.resultText + '.') return plan(clips, []);
        break;
      case 'notStarted':
        if (!teamClips(s.homeTeam) || !teamClips(s.awayTeam)) break;
        return plan(teamClips(s.homeTeam).concat('versus', teamClips(s.awayTeam), '|', 'no-score'), []);
    }
    return [{ tts: ev.text }];
  }

  /*
   * ScottyPlayer renders an item's segments in order: clip segments via
   * WebAudio buffers, tts segments via injected device speech.
   * Injected dependencies (for browser and tests):
   *   audio: { ctx(), buffers: {key: buffer}, } — ctx() returns an
   *          AudioContext-like object with createBufferSource/createGain.
   *   tts:   { speak(text, onend), cancel() }
   *   rate:  () => playback rate applied to clips and TTS
   *   onText(text): called when an item starts (for on-screen display)
   *   onPart(kind): called as each part starts, 'clips' or 'tts'
   */
  function ScottyPlayer(deps) {
    this.audio = deps.audio;
    this.tts = deps.tts;
    this.rate = deps.rate || function () { return 1; };
    this.onText = deps.onText || function () {};
    this.onPart = deps.onPart || function () {};
    this._levels = {};
    this._sources = [];
    this._token = 0;
  }

  ScottyPlayer.prototype.ready = function () {
    return !!(this.audio && this.audio.buffers && Object.keys(this.audio.buffers).length >= 40);
  };

  ScottyPlayer.prototype.play = function (item, onend) {
    var token = ++this._token;
    var self = this;
    this.onText(item.text);
    // If any clip is missing, the phone voice reads the whole line, so no word is dropped.
    var buffers = this.audio && this.audio.buffers;
    var whole = item.segments && this.ready() && item.segments.every(function (seg) {
      return !seg.clips || seg.clips.every(function (k) { return k === '|' || buffers[k]; });
    });
    var segments = whole ? item.segments : [{ tts: item.text }];
    this._playSegments(segments, 0, token, onend);
  };

  ScottyPlayer.prototype._playSegments = function (segments, i, token, onend) {
    if (token !== this._token) return;
    if (i >= segments.length) { onend(); return; }
    var seg = segments[i];
    var self = this;
    this.onPart(seg.clips ? 'clips' : 'tts');
    if (seg.clips) {
      this._playClips(seg.clips, token, function () { self._playSegments(segments, i + 1, token, onend); });
    } else {
      this.tts.speak(seg.tts, function () { self._playSegments(segments, i + 1, token, onend); });
    }
  };

  // The recordings differ in loudness by about 7 dB ("six" was the quietest)
  // and carry silence at each end. Measure each clip once and even them out.
  ScottyPlayer.prototype._level = function (k, buf) {
    if (this._levels[k]) return this._levels[k];
    var out = { gain: 1, from: 0, length: buf.duration };
    if (buf.getChannelData) {
      var d = buf.getChannelData(0), peak = 0, i, a = 0, b = d.length - 1, sum = 0, n = 0;
      for (i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      if (peak > 0) {
        while (Math.abs(d[a]) < peak * 0.04) a++;
        while (Math.abs(d[b]) < peak * 0.04) b--;
        for (i = a; i <= b; i++) if (Math.abs(d[i]) > peak * 0.05) { sum += d[i] * d[i]; n++; }
        out.gain = Math.min(3, 0.14 / Math.sqrt(sum / n));
        out.from = Math.max(0, a / buf.sampleRate - 0.012);
        out.length = Math.min(buf.duration, b / buf.sampleRate + 0.04) - out.from;
      }
    }
    return (this._levels[k] = out);
  };

  // A broadcast-style voice chain: less boxiness, more clarity, steady level.
  ScottyPlayer.prototype._output = function (ctx) {
    if (this._out && this._outCtx === ctx) return this._out;
    var input = ctx.createGain();
    if (ctx.createBiquadFilter && ctx.createDynamicsCompressor) {
      var low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(), comp = ctx.createDynamicsCompressor();
      low.type = 'peaking'; low.frequency.value = 420; low.Q.value = 0.9; low.gain.value = -2.5;
      high.type = 'highshelf'; high.frequency.value = 3000; high.gain.value = 3;
      comp.threshold.value = -24; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.09;
      input.connect(low); low.connect(high); high.connect(comp); comp.connect(ctx.destination);
    } else input.connect(ctx.destination);
    this._outCtx = ctx;
    return (this._out = input);
  };

  ScottyPlayer.prototype._playClips = function (keys, token, done) {
    var ctx = this.audio.ctx();
    if (!ctx) { done(); return; }
    var output = this._output(ctx);
    var rate = this.rate();
    var t = ctx.currentTime + 0.03;
    var last = null;
    var self = this;
    keys.forEach(function (k) {
      if (k === '|') { t += 0.2; return; }
      var buf = self.audio.buffers[k];
      if (!buf) return;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      var level = self._level(k, buf);
      var gain = ctx.createGain();
      gain.gain.value = level.gain;
      src.connect(gain);
      gain.connect(output);
      src.start(t, level.from, level.length);
      self._sources.push(src);
      last = src;
      // Tight inside numbers, looser before "for"/"overs", longest after event calls.
      var gap = 0.05;
      if (/^n(20|30|40|50|60|70|80|90)$/.test(k)) gap = 0.01;
      else if (k === 'and') gap = 0.02;
      else if (CALL_CLIPS.indexOf(k) !== -1) gap = 0.18;
      t += level.length / rate + gap;
    });
    if (!last) { done(); return; }
    last.onended = function () { if (token === self._token) done(); };
  };

  ScottyPlayer.prototype.cancel = function () {
    this._token++;
    this._sources.forEach(function (s) { try { s.stop(); } catch (e) {} });
    this._sources = [];
    this.tts.cancel();
  };

  // Device-voice-only player (same interface), used when Scotty is off
  // or his clips are unavailable.
  function TtsPlayer(tts, onText) {
    this.tts = tts;
    this.onText = onText || function () {};
  }
  TtsPlayer.prototype.play = function (item, onend) {
    this.onText(item.text);
    this.tts.speak(item.text, onend);
  };
  TtsPlayer.prototype.cancel = function () { this.tts.cancel(); };
  TtsPlayer.prototype.ready = function () { return true; };

  // Clips that would let every announcement be pure Scotty.
  var CLIPS_TO_RECORD = [
    { key: 'team-tas', say: 'Tasmania', why: 'team name' },
    { key: 'team-nt', say: 'Northern Territory', why: 'team name' },
    { key: 'out-for', say: 'out for', why: 'wicket lines: "Roles out for 20" (names still need TTS or per-player clips)' },
    { key: 'not-out', say: 'not out', why: 'batter scores at end of over and milestones' },
    { key: 'runs', say: 'runs', why: 'result margins' },
    { key: 'now-listening', say: 'Now listening to', why: 'welcome line' },
    { key: 'trivia-time', say: 'Trivia time', why: 'filler intro sting' },
    { key: 'score-recap', say: 'Score recap', why: 'filler recap intro' },
    { key: 'feed-reconnected', say: 'Score feed reconnected', why: 'reliability line' },
    { key: 'waiting-update', say: 'Waiting for score update', why: 'reliability line' }
  ];

  return {
    numClips: numClips,
    segmentsForEvent: segmentsForEvent,
    scoreClips: scoreClips,
    teamClips: teamClips,
    ScottyPlayer: ScottyPlayer,
    TtsPlayer: TtsPlayer,
    CALL_CLIPS: CALL_CLIPS,
    CLIPS_TO_RECORD: CLIPS_TO_RECORD
  };
});
