/*
 * listen-engine.js — diff-and-speak engine for NCIC listen mode.
 *
 * Pure logic, no DOM: diffAnnouncement(prev, next) turns two consecutive
 * feed summaries into one spoken announcement (or null when nothing
 * changed), and SpeechQueue speaks announcements without ever overlapping.
 * Works in the browser and in Node (for tests).
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.ListenEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function oversText(balls) {
    var o = Math.floor(balls / 6), b = balls % 6;
    return b === 0 ? String(o) : o + '.' + b;
  }

  function oversSpoken(balls) {
    var t = oversText(balls);
    return t + (balls === 6 ? ' over' : ' overs');
  }

  function scoreLine(s) {
    return s.battingTeam + ' ' + s.runs + ' for ' + s.wickets + ', ' + oversSpoken(s.balls);
  }

  function chaseLine(s) {
    if (!s.target) return '';
    var need = s.target - s.runs;
    var ballsLeft = s.oversPerInnings * 6 - s.balls;
    if (need <= 0 || ballsLeft <= 0) return '';
    var rrr = (need / (ballsLeft / 6)).toFixed(2);
    return ' ' + s.battingTeam + ' need ' + need + ' from ' + ballsLeft + ' balls, required rate ' + rrr + '.';
  }

  function milestoneCrossed(prev, next) {
    if (!prev || !next.striker || !prev.striker) return null;
    if (prev.striker.name !== next.striker.name) return null;
    var marks = [100, 50];
    for (var i = 0; i < marks.length; i++) {
      if (prev.striker.runs < marks[i] && next.striker.runs >= marks[i]) return marks[i];
    }
    return null;
  }

  // Structured diff: returns an event describing what changed, with the
  // plain-text announcement attached. Voice builders (pair-voice.js)
  // use the structured fields; diffAnnouncement() returns just the text.
  function diffEvent(prev, next) {
    if (!next) return null;

    // A game that has just started gets the full welcome, not a bare score.
    if (prev && prev.status === 'not_started' && next.status === 'in_progress') prev = null;

    if (!prev) {
      if (next.status === 'not_started') {
        return { type: 'notStarted', summary: next, text: next.homeTeam + ' versus ' + next.awayTeam + '. No score yet.' };
      }
      if (next.status === 'completed') return { type: 'result', summary: next, text: 'Result: ' + next.resultText + '.' };
      if (next.status === 'innings_break') return { type: 'break', summary: next, text: 'Innings break. ' + next.inningsSummary };
      return {
        type: 'welcome', summary: next,
        text: 'Now listening to ' + next.homeTeam + ' versus ' + next.awayTeam + '. ' +
          scoreLine(next) + '.' + chaseLine(next)
      };
    }

    if (next.status === 'completed' && prev.status !== 'completed') {
      return {
        type: 'result', summary: next,
        text: 'Result: ' + next.resultText + '.' + (next.resultHasScores ? '' : ' ' + next.battingTeam +
          ' finished on ' + next.runs + ' for ' + next.wickets + '.')
      };
    }

    if (next.status === 'innings_break' && prev.status !== 'innings_break') {
      return { type: 'break', summary: next, text: 'End of innings. ' + next.inningsSummary };
    }

    if (next.inningsNumber !== prev.inningsNumber) {
      return {
        type: 'secondInnings', summary: next,
        text: 'Second innings under way. ' + (next.target ? next.battingTeam + ' need ' + next.target +
          ' to win. ' : '') + scoreLine(next) + '.'
      };
    }

    var changed = next.runs !== prev.runs || next.wickets !== prev.wickets || next.balls !== prev.balls;
    if (!changed) return null;

    var runsDelta = next.runs - prev.runs;
    var ballsDelta = next.balls - prev.balls;
    var endOfOver = next.balls > 0 && next.balls % 6 === 0 && ballsDelta > 0;
    var boundary = ballsDelta === 1 && runsDelta === 6 ? 6 : (ballsDelta === 1 && runsDelta === 4 ? 4 : 0);

    if (next.wickets > prev.wickets) {
      var fell = next.wickets - prev.wickets; // more than one when updates are minutes apart
      var out = fell > 1 ? fell + ' wickets since the last update. ' : next.lastOut ? next.lastOut.name + ' out for ' + next.lastOut.runs + '. ' : '';
      var w = 'Wicket. ' + out + scoreLine(next) + '.';
      if (endOfOver) w += ' End of over ' + (next.balls / 6) + '.' + chaseLine(next);
      return { type: 'wicket', summary: next, fell: fell, endOfOver: endOfOver, text: w };
    }

    var mark = milestoneCrossed(prev, next);
    if (mark) {
      var word = mark === 100 ? 'Century' : 'Fifty';
      return {
        type: 'milestone', summary: next, milestone: mark, endOfOver: endOfOver,
        text: word + ' for ' + next.striker.name + ', ' + next.striker.runs + ' not out. ' +
          scoreLine(next) + '.' + (endOfOver ? chaseLine(next) : '')
      };
    }

    if (endOfOver) {
      var s = '';
      if (boundary === 6) s += 'Six! ';
      else if (boundary === 4) s += 'Four. ';
      s += 'End of over ' + (next.balls / 6) + '. ' + scoreLine(next) + '.';
      if (next.striker && next.striker.name) s += ' ' + next.striker.name + ' ' + next.striker.runs + ' not out.';
      return { type: 'endOfOver', summary: next, boundary: boundary, text: s + chaseLine(next) };
    }

    if (boundary === 6) return { type: 'six', summary: next, text: 'Six! ' + scoreLine(next) + '.' };
    if (boundary === 4) return { type: 'four', summary: next, text: 'Four. ' + scoreLine(next) + '.' };

    return { type: 'score', summary: next, text: scoreLine(next) + '.' };
  }

  // Returns the announcement string for the change from prev to next,
  // or null when nothing worth speaking changed.
  function diffAnnouncement(prev, next) {
    var ev = diffEvent(prev, next);
    return ev ? ev.text : null;
  }

  /*
   * SpeechQueue: speaks one item at a time through an injected player
   * ({ play(item, onend), cancel() }). An item is { text, segments } —
   * text is the plain announcement (shown on screen, used for repeat),
   * segments is an optional voice plan (recorded clips + phone voice pieces) the
   * player renders. Score announcements outrank filler: a score cancels
   * filler instantly, and a newer score replaces a pending older one
   * (latest state wins).
   */
  function SpeechQueue(player) {
    this.player = player;
    this.current = null;   // { item, kind }
    this.pendingScore = null;
    this.lastScoreText = '';
    this.lastScoreItem = null;
  }

  SpeechQueue.prototype._speakNow = function (item, kind, done) {
    var self = this;
    this.current = { item: item, kind: kind, done: done };
    if (kind === 'score') { this.lastScoreText = item.text; this.lastScoreItem = item; }
    var mine = this.current;
    // Browsers report a cancelled line as finished. Ignore that once a newer line is speaking.
    this.player.play(item, function () { if (self.current === mine) self._onEnd(); });
  };

  SpeechQueue.prototype._onEnd = function () {
    var done = this.current && this.current.done;
    this.current = null;
    if (done) done();
    if (this.pendingScore) {
      var p = this.pendingScore;
      this.pendingScore = null;
      this._speakNow(p, 'score');
    }
  };

  SpeechQueue.prototype.sayScore = function (item) {
    if (!item) return;
    if (typeof item === 'string') item = { text: item };
    if (this.current && this.current.kind === 'filler') {
      // The score always wins: cut filler off mid-sentence.
      this.player.cancel();
      this.current = null;
      this._speakNow(item, 'score');
    } else if (this.current) {
      this.pendingScore = item; // latest state wins over any older pending score
    } else {
      this._speakNow(item, 'score');
    }
  };

  // done() runs when the filler finishes by itself, not when a score cuts it off.
  SpeechQueue.prototype.sayFiller = function (item, done) {
    if (typeof item === 'string') item = { text: item };
    if (this.current || this.pendingScore) return false;
    this._speakNow(item, 'filler', done);
    return true;
  };

  SpeechQueue.prototype.stopFiller = function () {
    if (this.current && this.current.kind === 'filler') {
      this.player.cancel();
      this.current = null;
    }
  };

  SpeechQueue.prototype.stopAll = function () {
    this.player.cancel();
    this.current = null;
    this.pendingScore = null;
  };

  SpeechQueue.prototype.isBusy = function () {
    return !!this.current || !!this.pendingScore;
  };

  return {
    diffEvent: diffEvent,
    diffAnnouncement: diffAnnouncement,
    scoreLine: scoreLine,
    chaseLine: chaseLine,
    oversText: oversText,
    SpeechQueue: SpeechQueue
  };
});
