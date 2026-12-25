/*
 * music.js: "Summer of Cricket", the TV-style music for listen mode.
 *
 * Each score event has a cue: a short sting that plays BEFORE the voice.
 * In 'full' mode a quiet music bed then carries on under the commentators. It always
 * fades out for the phone voice, whose loudness the page can't control.
 * If anything fails to load or audio is blocked, the voice speaks at once.
 *
 * Original music, played by CC0 instrument recordings (see README.md).
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.ListenMusic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Seconds from the start of the file: when the voice comes in, and when
  // the bed joins on the beat. Set by the render, so change them together.
  var CUES = {
    title: { voice: 4.56, bed: 5.044 },
    four: { voice: 1.47, bed: 2.622 },
    six: { voice: 3.27, bed: 2.922 },
    wicket: { voice: 2.23, bed: 2.722 },
    over: { voice: 0.87, bed: 2.302 }
  };
  var BED_LOOP = 8.8889;  // four bars. The file runs one second longer.
  var LEVEL = 0.8;
  var UNDER_VOICE = 0.12;
  var OWN_MAX = 6;        // seconds played of a listener's own opening

  // Which cue an event from listen-engine.js gets. Ordinary runs get none.
  function cueFor(ev) {
    if (!ev) return null;
    if (ev.type === 'four' || ev.type === 'six' || ev.type === 'wicket') return ev.type;
    if (ev.type === 'endOfOver') return ev.boundary === 6 ? 'six' : ev.boundary === 4 ? 'four' : 'over';
    if (ev.type === 'secondInnings') return 'over';
    return { welcome: 1, milestone: 1, result: 1, break: 1 }[ev.type] ? 'title' : null;
  }

  // deps: ctx() returns an AudioContext; mode() returns 'full', 'stings' or 'off'.
  function Music(deps) {
    this.ctx = deps.ctx;
    this.mode = deps.mode;
    this.buffers = {};
    this._now = null;
  }

  Music.prototype.load = function (base) {
    var self = this, ctx = this.ctx();
    if (!ctx || this._loading || this.mode() === 'off') return;
    this._loading = true;
    Object.keys(CUES).concat('bed').forEach(function (k) {
      fetch(base + k + '.mp3').then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.arrayBuffer();
      }).then(function (b) {
        ctx.decodeAudioData(b, function (buf) { self.buffers[k] = buf; }, function () {});
      }).catch(function () { self._loading = false; }); // tried again when the next game opens
    });
  };

  // A listener's own opening, kept on their device (see "My opening music" in index.html).
  // It replaces the title when listening starts, nowhere else. null goes back to the title.
  Music.prototype.setOwn = function (buf) {
    this.buffers.own = buf || undefined;
    var voice = buf ? Math.max(0, Math.min(buf.duration, OWN_MAX) - 0.65) : 0;
    this._own = { voice: voice, bed: voice + 0.45 };
  };
  Music.prototype.openingCue = function () { return this.buffers.own ? 'own' : 'title'; };
  Music.prototype._times = function (cue) { return cue === 'own' ? this._own : CUES[cue]; };

  Music.prototype.ready = function (cue) { return !!this._times(cue) && !!this.buffers[cue] && this.mode() !== 'off'; };

  // Starts the sting. Returns how many seconds to wait before the voice.
  Music.prototype.start = function (cue) {
    var ctx = this.ctx(), t = ctx.currentTime + 0.03, gain = ctx.createGain(), sources = [], self = this, times = this._times(cue);
    this.stop(0.05);
    gain.gain.value = LEVEL;
    gain.connect(ctx.destination);
    function add(buf, at, loop) {
      var s = ctx.createBufferSource();
      s.buffer = buf;
      // MP3 decoders add a little silence, so loop inside the file, not end to end.
      if (loop) { s.loop = true; s.loopStart = 0.5; s.loopEnd = 0.5 + BED_LOOP; }
      s.connect(gain);
      s.start(at);
      if (buf === self.buffers.own) s.stop(at + OWN_MAX);
      sources.push(s);
    }
    add(this.buffers[cue], t);
    if (this.mode() === 'full' && this.buffers.bed) add(this.buffers.bed, t + times.bed, true);
    this._now = { gain: gain, sources: sources };
    return times.voice;
  };

  Music.prototype._fade = function (to, secs) {
    if (!this._now) return;
    var t = this.ctx().currentTime, g = this._now.gain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, secs / 3);
  };

  // Called as each part of an announcement starts: 'clips' (Russo and Bruce) or 'tts' (phone voice).
  Music.prototype.under = function (kind) {
    this._fade(kind === 'clips' && this.mode() === 'full' ? UNDER_VOICE : 0, 0.3);
  };

  Music.prototype.stop = function (secs) {
    if (!this._now) return;
    this._fade(0, secs);
    var end = this.ctx().currentTime + secs * 1.5;
    this._now.sources.forEach(function (s) { try { s.stop(end); } catch (e) {} });
    this._now = null;
  };

  // Puts the sting in front of another player. Same play/cancel as PairPlayer.
  function CuedPlayer(voice, music) {
    this.voice = voice;
    this.music = music;
    this._token = 0;
    this._timer = null;
  }

  CuedPlayer.prototype.play = function (item, onend) {
    var self = this, token = ++this._token, music = this.music, begun = false;
    function speak() {
      self.voice.play(item, function () { music.stop(1.4); onend(); });
    }
    function begin(running) {
      if (begun || token !== self._token) return;
      begun = true;
      if (!running) { speak(); return; }
      var wait = music.start(item.cue);
      self._timer = setTimeout(function () { if (token === self._token) speak(); }, wait * 1000);
    }
    if (!music.ready(item.cue)) { music.stop(0.3); speak(); return; }
    var ctx = music.ctx();
    if (ctx.state === 'running') { begin(true); return; }
    // The first tap wakes the audio up. Don't hold the score back if it won't wake.
    setTimeout(function () { begin(ctx.state === 'running'); }, 500);
    Promise.resolve(ctx.resume && ctx.resume()).then(function () { begin(ctx.state === 'running'); }, function () { begin(false); });
  };

  CuedPlayer.prototype.cancel = function () {
    this._token++;
    clearTimeout(this._timer);
    this.music.stop(0.15);
    this.voice.cancel();
  };

  return { CUES: CUES, cueFor: cueFor, Music: Music, CuedPlayer: CuedPlayer };
});
