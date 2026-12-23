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

  // One voice per line: the whole score call is Scotty, "148 for 8", plus
  // "20 overs" at the end of an over. Part overs have no "point" clip and
  // "1 over" has no singular clip, so both are left out, not handed to TTS.
  function scoreClips(s) {
    var clips = numClips(s.runs).concat(['for'], numClips(s.wickets));
    if (s.balls > 6 && s.balls % 6 === 0) clips = clips.concat(numClips(s.balls / 6), ['overs']);
    return clips;
  }

  // Scotty first, then at most one device-voice line for words he lacks.
  function plan(clips, words) {
    var tts = words.filter(Boolean).join(' ');
    return [{ clips: clips }].concat(tts ? [{ tts: tts }] : []);
  }

  function strikerLine(s) {
    return s.striker && s.striker.name ? s.striker.name + ' ' + s.striker.runs + ' not out.' : '';
  }

  // Build the segment plan for a diff event from listen-engine.js.
  function segmentsForEvent(ev) {
    if (!ev) return null;
    var s = ev.summary;
    switch (ev.type) {
      case 'welcome':
        return [{ tts: ['Now listening to ' + s.homeTeam + ' versus ' + s.awayTeam + '.',
          s.battingTeam + ' batting.', chasePhrase(s)].filter(Boolean).join(' ') },
          { clips: scoreClips(s) }];
      case 'four':
        return plan(['c4'].concat(scoreClips(s)), []);
      case 'six':
        return plan(['c6'].concat(scoreClips(s)), []);
      case 'score':
        return plan(scoreClips(s), []);
      case 'wicket':
        return plan(['wicket'].concat(ev.endOfOver ? ['overdone'] : [], scoreClips(s)),
          [ev.fell > 1 ? ev.fell + ' wickets since the last update.' : s.lastOut ? s.lastOut.name + ' out for ' + s.lastOut.runs + '.' : '',
            ev.endOfOver ? strikerLine(s) : '', ev.endOfOver ? chasePhrase(s) : '']);
      case 'milestone':
        return plan([ev.milestone === 100 ? 'hundredup' : 'fiftyup'].concat(scoreClips(s)),
          [strikerLine(s), ev.endOfOver ? chasePhrase(s) : '']);
      case 'endOfOver':
        return plan((ev.boundary === 6 ? ['c6'] : ev.boundary === 4 ? ['c4'] : [])
          .concat(['overdone'], scoreClips(s)), [strikerLine(s), chasePhrase(s)]);
      case 'break':
        return plan(['inningsover'].concat(scoreClips(s)), [s.target ? s.bowlingTeam + ' need ' + s.target + ' to win.' : '']);
      case 'secondInnings':
        return [{ tts: 'Second innings under way. ' + s.battingTeam + (s.target ? ' need ' + s.target + ' to win.' : ' batting.') }];
      default:
        return [{ tts: ev.text }];
    }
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
   */
  function ScottyPlayer(deps) {
    this.audio = deps.audio;
    this.tts = deps.tts;
    this.rate = deps.rate || function () { return 1; };
    this.onText = deps.onText || function () {};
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
    var segments = (item.segments && this.ready()) ? item.segments : [{ tts: item.text }];
    this._playSegments(segments, 0, token, onend);
  };

  ScottyPlayer.prototype._playSegments = function (segments, i, token, onend) {
    if (token !== this._token) return;
    if (i >= segments.length) { onend(); return; }
    var seg = segments[i];
    var self = this;
    if (seg.clips) {
      this._playClips(seg.clips, token, function () { self._playSegments(segments, i + 1, token, onend); });
    } else {
      this.tts.speak(seg.tts, function () { self._playSegments(segments, i + 1, token, onend); });
    }
  };

  ScottyPlayer.prototype._playClips = function (keys, token, done) {
    var ctx = this.audio.ctx();
    if (!ctx) { done(); return; }
    var gain = ctx.createGain();
    gain.gain.value = 1;
    gain.connect(ctx.destination);
    var rate = this.rate();
    var t = ctx.currentTime + 0.03;
    var last = null;
    var self = this;
    keys.forEach(function (k) {
      var buf = self.audio.buffers[k];
      if (!buf) return;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.connect(gain);
      src.start(t);
      self._sources.push(src);
      last = src;
      // Gap tuning mirrors the scorecard: tight inside numbers, looser
      // before "for"/"overs", longest after event calls.
      var gap = 0.12;
      if (/^n(20|30|40|50|60|70|80|90)$/.test(k)) gap = 0.05;
      else if (k === 'and') gap = 0.08;
      else if (CALL_CLIPS.indexOf(k) !== -1) gap = 0.3;
      t += buf.duration / rate + gap;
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
    { key: 'team-act', say: 'ACT', why: 'team name at the start of every score line' },
    { key: 'team-nsw', say: 'New South Wales', why: 'team name' },
    { key: 'team-vic', say: 'Victoria', why: 'team name' },
    { key: 'team-qld', say: 'Queensland', why: 'team name' },
    { key: 'team-sa', say: 'South Australia', why: 'team name' },
    { key: 'team-wa', say: 'Western Australia', why: 'team name' },
    { key: 'team-tas', say: 'Tasmania', why: 'team name' },
    { key: 'team-nt', say: 'Northern Territory', why: 'team name' },
    { key: 'point', say: 'point', why: 'overs like 6.3 and required rates like 6.88' },
    { key: 'over', say: 'over', why: 'singular, for "1 over"' },
    { key: 'need', say: 'need', why: 'chase lines: "need 55 from 48 balls"' },
    { key: 'from', say: 'from', why: 'chase lines' },
    { key: 'balls', say: 'balls', why: 'chase lines' },
    { key: 'required-rate', say: 'required rate', why: 'chase lines' },
    { key: 'out-for', say: 'out for', why: 'wicket lines: "Roles out for 20" (names still need TTS or per-player clips)' },
    { key: 'not-out', say: 'not out', why: 'batter scores at end of over and milestones' },
    { key: 'finished-on', say: 'finished on', why: 'innings break and result lines' },
    { key: 'to-win', say: 'to win', why: 'target lines' },
    { key: 'won-by', say: 'won by', why: 'result lines' },
    { key: 'runs', say: 'runs', why: 'result margins' },
    { key: 'wickets', say: 'wickets', why: 'result margins' },
    { key: 'now-listening', say: 'Now listening to', why: 'welcome line' },
    { key: 'versus', say: 'versus', why: 'welcome line' },
    { key: 'second-innings', say: 'Second innings under way', why: 'chase start' },
    { key: 'trivia-time', say: 'Trivia time', why: 'filler intro sting' },
    { key: 'score-recap', say: 'Score recap', why: 'filler recap intro' },
    { key: 'feed-reconnected', say: 'Score feed reconnected', why: 'reliability line' },
    { key: 'waiting-update', say: 'Waiting for score update', why: 'reliability line' }
  ];

  return {
    numClips: numClips,
    segmentsForEvent: segmentsForEvent,
    scoreClips: scoreClips,
    ScottyPlayer: ScottyPlayer,
    TtsPlayer: TtsPlayer,
    CALL_CLIPS: CALL_CLIPS,
    CLIPS_TO_RECORD: CLIPS_TO_RECORD
  };
});
