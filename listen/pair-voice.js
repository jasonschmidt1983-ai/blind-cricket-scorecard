/*
 * pair-voice.js: Russo and Bruce, the commentary pair for listen mode.
 *
 * Russo calls the ball and gives the score. Bruce adds a short comment and
 * the runs needed. Both are ElevenLabs recordings, one MP3 per phrase in
 * voice/russo and voice/bruce, fetched as they are needed.
 *
 *   - Bruce only says what the score proves. PlayHQ does not say how a shot
 *     was played, so he never describes one.
 *   - Russo reads chases over 100 runs or 60 balls, from his score numbers.
 *   - The phone voice says player names, and anything not recorded (unusual
 *     results), as its own line at the end. No fact is dropped because a recording is missing.
 *   - If a recording doesn't arrive in time, the phone voice reads the
 *     whole line.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.PairVoice = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_RUNS = 260, MAX_OVERS = 20, MAX_NEED = 100, MAX_BALLS = 60;
  var WAIT_MS = 2500;  // how long a line may wait for its recordings

  var TEAMS = { 'act': 'act', 'nsw': 'new-south-wales', 'new south wales': 'new-south-wales', 'vic': 'victoria',
    'victoria': 'victoria', 'qld': 'queensland', 'queensland': 'queensland', 'sa': 'south-australia',
    'south australia': 'south-australia', 'wa': 'western-australia', 'western australia': 'western-australia',
    'nsw women': 'new-south-wales-women', 'new south wales women': 'new-south-wales-women',
    'vic women': 'victoria-women', 'victoria women': 'victoria-women' };

  // Russo's calls and Bruce's comments. Each list is used in turn.
  var LINES = {
    four: ['r/four', 'r/that-s-four'],
    six: ['r/six', 'r/that-s-six'],
    wicket: ['r/wicket', 'r/there-s-a-wicket'],
    fourTalk: ['b/beauty-they-ll-take-that', 'b/lovely-four-more', 'b/good-runs-those', 'b/that-ll-help-the-score'],
    sixTalk: ['b/you-beauty-maximum', 'b/oh-that-s-massive', 'b/six-of-the-best'],
    wicketTalk: ['b/oh-that-s-a-big-wicket', 'b/oh-that-hurts', 'b/that-changes-things', 'b/they-won-t-like-that'],
    milestoneTalk: ['b/well-played', 'b/what-a-knock', 'b/good-stuff'],
    tightTalk: ['b/game-on-here', 'b/this-is-getting-tight']
  };
  var turn = {};
  function next(name) {
    var list = LINES[name];
    turn[name] = ((turn[name] === undefined ? -1 : turn[name]) + 1) % list.length;
    return list[turn[name]];
  }

  function teamClip(name) {
    var t = TEAMS[String(name || '').toLowerCase()];
    return t ? 'r/' + t : null;
  }

  // "87 for 3", or null if the score is beyond the recordings.
  function totalClips(runs, wickets) {
    if (!(runs >= 0 && runs <= MAX_RUNS && wickets >= 0 && wickets <= 10)) return null;
    return ['r/' + (runs || 'nought'), 'r/for-' + (wickets || 'nought')];
  }

  // Adds "after 12 overs" when an over has just finished. Part overs are on screen only.
  function scoreClips(s) {
    var clips = totalClips(s.runs, s.wickets), overs = s.balls / 6;
    if (!clips || !s.balls || s.balls % 6) return clips;
    if (overs > MAX_OVERS) return null;
    return clips.concat('r/after-' + overs + (overs === 1 ? '-over' : '-overs'));
  }

  // Bruce on the chase, or Russo for numbers Bruce hasn't recorded.
  function chase(s, talk) {
    var need = s.target ? s.target - s.runs : 0, balls = s.oversPerInnings * 6 - s.balls;
    if (!(need > 0 && balls > 0)) return { clips: [], tts: '' };
    if (need > MAX_NEED || balls > MAX_BALLS) {
      if (need <= MAX_RUNS && balls > 1) return { clips: ['|', 'r/need', 'r/' + need, 'r/from', 'r/' + balls, 'r/balls'], tts: '' };
      return { clips: [], tts: s.battingTeam + ' need ' + need + ' from ' + balls + ' balls.' };
    }
    var line = [];
    if (talk && need > balls * 2) line = ['b/that-s-a-big-ask'];
    else if (talk && balls <= 24 && need >= balls * 0.8) line = [next('tightTalk')];
    else if (talk && need <= 12) line = ['b/not-many-needed-now'];
    return { clips: ['|'].concat(line, line.length ? '|' : [], 'b/need-' + need, 'b/from-' + balls + (balls === 1 ? '-ball' : '-balls')), tts: '' };
  }

  // "Victoria need 143 to win": the full target, at the innings break.
  function target(s, team) {
    if (!s.target) return { clips: [], tts: '' };
    if (s.target > MAX_RUNS || !teamClip(team)) return { clips: [], tts: team + ' need ' + s.target + ' to win.' };
    return { clips: ['|', teamClip(team)].concat(s.target > MAX_NEED ? ['r/need', 'r/' + s.target, 'r/to-win'] : ['b/need-' + s.target, 'b/to-win']), tts: '' };
  }

  // "Queensland won. ACT 87 for 3, Queensland 88 for 4", or null if any
  // part of it uses words that aren't recorded.
  function resultClips(text, talk) {
    var parts = String(text || '').split('. '), won = /^(.+) won$/.exec(parts[0]);
    var clips = parts[0] === 'Match tied' ? ['r/match-tied'] : won && teamClip(won[1]) ? [teamClip(won[1]), 'r/win-the-match'] : null;
    if (!clips || parts.length > 2) return null;
    if (talk) clips.push('b/what-a-game');
    var scores = parts[1] ? parts[1].split(', ') : [];
    for (var i = 0; i < scores.length; i++) {
      var m = /^(.+) (\d+) for (\d+)$/.exec(scores[i]), total = m && totalClips(+m[2], +m[3]);
      if (!total || !teamClip(m[1])) return null;
      clips = clips.concat('|', teamClip(m[1]), total);
    }
    return clips;
  }

  // Build the line for a diff event from listen-engine.js: recorded clips
  // first, then at most one phone-voice part. '|' is a short pause.
  // opts.talk: include Bruce's comments. opts.late: scores can be minutes old.
  function segmentsForEvent(ev, opts) {
    if (!ev) return null;
    var s = ev.summary, talk = !opts || opts.talk !== false, whole = [{ tts: ev.text }];
    var team = teamClip(s.battingTeam), score = scoreClips(s), c, extra = '';
    function comment(name) { return talk ? [next(name), '|'] : ['|']; }
    function line(clips, tts) {
      var words = tts.filter(Boolean).join(' ');
      return [{ clips: clips }].concat(words ? [{ tts: words }] : []);
    }
    if (ev.type === 'result') {
      c = resultClips(s.resultText, talk);
      return c && ev.text === 'Result: ' + s.resultText + '.' ? line(c, []) : whole;
    }
    if (ev.type === 'notStarted') {
      if (!teamClip(s.homeTeam) || !teamClip(s.awayTeam)) return whole;
      return line([teamClip(s.homeTeam), 'r/versus', teamClip(s.awayTeam), '|', 'r/no-score-yet'], []);
    }
    if (!score) return whole;
    switch (ev.type) {
      case 'welcome':
        c = chase(s, talk);
        return line((team ? [team, 'r/batting'] : []).concat(score, c.clips,
          talk && !s.target ? ['|', 'b/settle-in-folks'] : [], opts && opts.late ? ['|', 'b/scores-can-run-a-few-minutes-behind'] : []),
          [team ? '' : s.battingTeam + ' batting.', c.tts]);
      case 'four':
        return line([next('four')].concat(comment('fourTalk'), score), []);
      case 'six':
        return line([next('six')].concat(comment('sixTalk'), score), []);
      case 'score':
        return line(score, []);
      case 'wicket':
        if (ev.fell > 3) return whole;
        c = ev.endOfOver ? chase(s, talk) : { clips: [], tts: '' };
        if (ev.fell === 1 && s.lastOut) extra = s.lastOut.name + ' out for ' + s.lastOut.runs + '.';
        return line([ev.fell === 2 ? 'r/two-wickets' : ev.fell === 3 ? 'r/three-wickets' : next('wicket')]
          .concat(comment('wicketTalk'), score, c.clips), [extra, c.tts]);
      case 'milestone':
        c = ev.endOfOver ? chase(s, talk) : { clips: [], tts: '' };
        return line([ev.milestone === 100 ? 'r/that-s-a-hundred' : 'r/fifty-up'].concat(comment('milestoneTalk'), score, c.clips),
          [s.striker && s.striker.name ? s.striker.name + ' ' + s.striker.runs + ' not out.' : '', c.tts]);
      case 'endOfOver':
        c = chase(s, talk);
        return line((ev.boundary === 6 ? [next('six')].concat(comment('sixTalk')) : ev.boundary === 4 ? [next('four')].concat(comment('fourTalk')) : [])
          .concat(team || [], score, c.clips), [c.tts]);
      case 'break':
        c = target(s, s.bowlingTeam);
        return line(['r/that-s-the-end-of-the-innings', '|'].concat(totalClips(s.runs, s.wickets), c.clips), [c.tts]);
      case 'secondInnings':
        c = target(s, s.battingTeam);
        return line(['r/second-innings-under-way'].concat(c.clips.length || c.tts || !team ? [] : ['|', team, 'r/batting'], c.clips), [c.tts]);
    }
    return whole;
  }

  /*
   * PairPlayer plays an item's segments in order: clips through WebAudio,
   * tts segments through the phone voice. Injected dependencies:
   *   ctx():  returns an AudioContext
   *   fetchClip(key): resolves to the MP3 as an ArrayBuffer
   *   tts:    { speak(text, onend), cancel() }
   *   rate(): playback rate for clips and tts
   *   onText(text): called when an item starts (for on-screen display)
   *   onPart(kind): called as each part starts, 'clips' or 'tts'
   */
  function PairPlayer(deps) {
    this.audio = { ctx: deps.ctx, buffers: {} };
    this.fetchClip = deps.fetchClip;
    this.waitMs = deps.waitMs || WAIT_MS;
    this.stuckMs = deps.stuckMs || 3000;
    this.tts = deps.tts;
    this.rate = deps.rate || function () { return 1; };
    this.onText = deps.onText || function () {};
    this.onPart = deps.onPart || function () {};
    this._loading = {};
    this._levels = {};
    this._sources = [];
    this._token = 0;
  }

  function keysOf(segments) {
    return (segments || []).reduce(function (all, seg) {
      return all.concat((seg.clips || []).filter(function (k) { return k !== '|'; }));
    }, []);
  }

  // Fetch and decode one clip. Resolves false if it can't be had; a later line tries again.
  PairPlayer.prototype._load = function (key) {
    var self = this, buffers = this.audio.buffers, ctx = this.audio.ctx();
    if (buffers[key]) return Promise.resolve(true);
    if (!ctx) return Promise.resolve(false);
    if (!this._loading[key]) {
      this._loading[key] = this.fetchClip(key).then(function (data) {
        return new Promise(function (ok, no) { ctx.decodeAudioData(data, ok, no); });
      }).then(function (buf) { buffers[key] = buf; delete self._loading[key]; return true; },
        function () { delete self._loading[key]; return false; });
    }
    return this._loading[key];
  };

  // Called while a sting plays or another line is speaking, so the clips are ready in time.
  PairPlayer.prototype.prepare = function (segments) {
    return Promise.all(keysOf(segments).map(this._load, this)).then(function (got) { return got.every(Boolean); });
  };

  PairPlayer.prototype.play = function (item, onend) {
    var token = ++this._token, self = this, begun = false;
    this._text = item.text;
    this._finish = onend;
    this.onText(item.text);
    function begin(ready) {
      if (begun || token !== self._token) return;
      begun = true;
      clearTimeout(timer);
      self._playSegments(ready ? item.segments : [{ tts: item.text }], 0, token, onend);
    }
    var keys = keysOf(item.segments), buffers = this.audio.buffers, timer = null;
    if (!item.segments) { begin(false); return; }
    if (keys.every(function (k) { return buffers[k]; })) { begin(true); return; }
    timer = setTimeout(function () { begin(false); }, this.waitMs);
    this.prepare(item.segments).then(begin);
  };

  PairPlayer.prototype._playSegments = function (segments, i, token, onend) {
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

  // Clips are levelled when exported. This evens out what is left and skips the
  // silence MP3 adds at each end, without touching soft sounds like the "s" in "six".
  PairPlayer.prototype._level = function (k, buf) {
    if (this._levels[k]) return this._levels[k];
    var out = { gain: 1, from: 0, length: buf.duration };
    if (buf.getChannelData) {
      var d = buf.getChannelData(0), peak = 0, i, a = 0, b = d.length - 1, sum = 0, n = 0;
      for (i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      if (peak > 0) {
        while (Math.abs(d[a]) < peak * 0.006) a++;
        while (Math.abs(d[b]) < peak * 0.006) b--;
        for (i = a; i <= b; i++) if (Math.abs(d[i]) > peak * 0.05) { sum += d[i] * d[i]; n++; }
        out.gain = Math.min(3, 0.14 / Math.sqrt(sum / n));
        out.from = Math.max(0, a / buf.sampleRate - 0.012);
        out.length = Math.min(buf.duration, b / buf.sampleRate + 0.04) - out.from;
      }
    }
    return (this._levels[k] = out);
  };

  // A broadcast-style voice chain: less boxiness, more clarity, steady level.
  PairPlayer.prototype._output = function (ctx) {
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

  PairPlayer.prototype._playClips = function (keys, token, done) {
    var ctx = this.audio.ctx();
    if (!ctx) { done(); return; }
    var output = this._output(ctx);
    var rate = this.rate();
    var t = ctx.currentTime + 0.03;
    var last = null;
    var sources = [];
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
      sources.push(src);
      last = src;
      t += level.length / rate + 0.03;
    });
    if (!last) { done(); return; }
    var over = false;
    function end() { if (over || token !== self._token) return; over = true; clearTimeout(limit); done(); }
    // A call or a locked phone can freeze the recordings. Say the line with the phone voice instead.
    var limit = setTimeout(function () {
      if (over || token !== self._token) return;
      over = true;
      sources.forEach(function (s) { try { s.stop(); } catch (e) {} });
      if (ctx.state === 'running') { done(); return; }
      self.onPart('tts');
      self.tts.speak(self._text, function () { if (token === self._token) self._finish(); });
    }, (t - ctx.currentTime) * 1000 + this.stuckMs);
    last.onended = end;
  };

  PairPlayer.prototype.cancel = function () {
    this._token++;
    this._sources.forEach(function (s) { try { s.stop(); } catch (e) {} });
    this._sources = [];
    this.tts.cancel();
  };

  // Device-voice-only player (same interface), used when the pair is off
  // or this browser can't play recordings.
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

  return {
    segmentsForEvent: segmentsForEvent,
    PairPlayer: PairPlayer,
    TtsPlayer: TtsPlayer,
    LINES: LINES,
    TEAMS: TEAMS
  };
});
