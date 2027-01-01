/*
 * filler.js: extras for gaps in play. Cricket trivia, clean jokes and score
 * recaps.
 *
 * Jason approved the jokes and all the trivia on 26 December 2026. The fake
 * ads are ON HOLD at his direction: kept below, never played. To bring them
 * back, add 'ad' to KINDS once he says so.
 *
 * Bruce tells the jokes. Russo asks the trivia and Bruce answers, recorded
 * as voice/russo/quiz-N, voice/bruce/answer-N and voice/bruce/joke-N, where
 * N is the place in the lists below. Change the words or the order and the
 * recordings must change too.
 *
 * FillerDeck rotates categories (trivia, joke, recap) and draws
 * from shuffled bags so nothing repeats until its bag is exhausted.
 * FillerController starts filler after a configurable idle gap (about
 * 3 minutes in production, shorter in the demo) and stops it the instant
 * a score change arrives.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Filler = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Trivia: question, then answer after a pause.
  var TRIVIA = [
    { q: 'How many ways can a batter be out in cricket?', a: 'Nine. Bowled, caught, leg before wicket, run out, stumped, hit wicket, hit the ball twice, obstructing the field, and timed out. It was ten until twenty seventeen, when handled the ball became part of obstructing the field.' },
    { q: 'How long is a cricket pitch?', a: 'Twenty-two yards, about twenty metres, stump to stump.' },
    { q: 'Who scored the highest individual score in Test cricket?', a: 'Brian Lara, four hundred not out for the West Indies against England in two thousand and four.' },
    { q: 'What was Don Bradman\'s Test batting average?', a: 'Ninety-nine point nine four. The most famous number in cricket.' },
    { q: 'Who has taken the most Test wickets?', a: 'Muttiah Muralitharan of Sri Lanka, with eight hundred.' },
    { q: 'When was the first one-day international played?', a: 'In nineteen seventy-one, at the MCG, Australia against England. Australia won.' },
    { q: 'Which team won the first Cricket World Cup, in nineteen seventy-five?', a: 'The West Indies.' },
    { q: 'Why is a score of zero called a duck?', a: 'Because the zero looks like a duck\'s egg. A golden duck is out first ball.' },
    { q: 'How many balls were in an over in Australia until nineteen seventy-nine?', a: 'Eight. Australia moved to six-ball overs in the nineteen seventy-nine eighty season.' },
    { q: 'Where does the name The Ashes come from?', a: 'After Australia beat England in eighteen eighty-two, a newspaper published a mock obituary for English cricket, saying the body would be cremated and the ashes taken to Australia.' },
    { q: 'What is the longest Test match ever played?', a: 'The timeless Test at Durban in nineteen thirty-nine. It ran ten days and was abandoned as a draw so England could catch their ship home.' },
    // Batch 2 Australian-focused trivia, approved by Jason 7 Dec 2026
    { q: 'How many runs did each team score in the famous tied Test between Australia and the West Indies in nineteen sixty?', a: 'Seven hundred and thirty-seven each. It was the first tied Test in history, at the Gabba.' },
    { q: 'Who captained Australia to its first World Cup win in nineteen eighty-seven?', a: 'Allan Border. Australia beat England by seven runs in the final at Kolkata.' },
    { q: 'Who is Australia\'s highest Test run scorer?', a: 'Ricky Ponting, with thirteen thousand three hundred and seventy-eight runs.' },
    { q: 'Which Australian took the most Test wickets?', a: 'Shane Warne, with seven hundred and eight.' },
    { q: 'How close was the Boxing Day Test between Australia and England at the MCG in nineteen seventy-four?', a: 'Very close. It was a draw. Australia finished just eight runs short, with two wickets in hand.' },
    { q: 'Who scored the fastest one-day international century by an Australian?', a: 'Glenn Maxwell, one hundred off forty balls against the Netherlands at the two thousand and twenty-three World Cup.' },
    { q: 'Who was the first Australian woman to take three hundred international wickets?', a: 'Ellyse Perry. Megan Schutt became the second, in twenty twenty-five.' },
    { q: 'What is the highest score by an Australian in a Test innings?', a: 'Three hundred and eighty, by Matthew Hayden against Zimbabwe in Perth in two thousand and three.' },
    { q: 'Which Australian bowler took a hat-trick on his birthday?', a: 'Peter Siddle, at the Gabba in two thousand and ten, on his twenty-sixth birthday, against England.' }
    // Blind cricket trivia removed 7 Dec 2026 at Jason's direction; general cricket only.
  ];

  var JOKES = [
    // Kept by Jason 7 Dec 2026
    'Why did the cricketer bring string to the match? To tie the score.',
    'What did the bat say to the ball? See you round the boundary.',
    'How do you know a cricket team is having a bad day? The ducks have started asking for autographs.',
    'Why are blind cricketers so good at keeping secrets? Because they always play it by ear.',
    // Replacements kept by Jason 7 Dec 2026
    'What do you call a B1 bowler who never misses? A sound investment.',
    'What did the stumps say to the bowler? You really knock us out.',
    'Why do cricket balls make terrible comedians? Their delivery is all over the place.',
    'How does a blind cricket team celebrate a win? Loudly. Very, very loudly.',
    // Batch 3 keeper (Jason, 7 Dec 2026)
    'What is a B1 batter\'s favourite song? Anything with a good beat, as long as it is not the ball bouncing past.'
  ];

  // ON HOLD, not played (Jason, 26 Dec 2026). Fake ads: invented products, clearly silly, no real brands.
  // Fake ads approved by Jason 7 Dec 2026
  var FAKE_ADS = [
    'This break is brought to you by Invisible Sunscreen. You will never see it coming. Just like a B1 bowler\'s slower ball.',
    'Tired of chasing the audible ball? Try the new Ball Magnet Gloves. Now with twenty percent more optimism. Side effects include confidence.',
    'Introducing Dehydrated Water. Just add water. Perfect for the team tent. Batteries not included, water sold separately.',
    'This innings pause is sponsored by Left-Handed Bats for Right-Handed Batters. Confusion guaranteed, or your money back.',
    'New from the makers of nothing at all: Silent Whistles for umpires who prefer interpretive dance. Now in mime.',
    'Try Stump Polish. For stumps that deserve to shine before they get knocked over. Results may vary. Stumps may fall.',
    'Brought to you by the Australian Society for Very Patient Scorers. We see you. We appreciate you. We will wait for the over to finish.',
    'Feeling the heat at Ballarat? Try the Portable Shade Tree. Folds flat, grows nowhere, casts shade in theory only.'
  ];

  // Trivia with a recorded answer: the first RECORDED in the list. The phone
  // voice reads the rest in full, so a question never changes voice halfway.
  var RECORDED = 20;

  function shuffled(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor((rng || Math.random)() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function Bag(items, rng) {
    this.items = items;
    this.rng = rng;
    this.queue = shuffled(items, rng);
  }
  Bag.prototype.next = function () {
    if (this.queue.length === 0) this.queue = shuffled(this.items, this.rng);
    return this.queue.pop();
  };

  var KINDS = ['trivia', 'joke', 'recap']; // fake ads on hold

  // Rotates through KINDS.
  // getRecap() supplies the current score recap text.
  function FillerDeck(getRecap, rng) {
    this.trivia = new Bag(TRIVIA, rng);
    this.jokes = new Bag(JOKES, rng);
    this.ads = new Bag(FAKE_ADS, rng);
    this.getRecap = getRecap || function () { return ''; };
    this.step = 0;
  }
  FillerDeck.prototype.next = function () {
    var kind = KINDS[this.step % KINDS.length];
    this.step++;
    if (kind === 'trivia') {
      var t = this.trivia.next(), n = TRIVIA.indexOf(t) + 1;
      return { kind: 'trivia', parts: ['Trivia time. ' + t.q, t.a],
        clips: n <= RECORDED ? [['r/quiz-time', '|', 'r/quiz-' + n], ['b/answer-' + n]] : null };
    }
    if (kind === 'joke') {
      var joke = this.jokes.next();
      return { kind: 'joke', parts: [joke], clips: [['b/joke-' + (JOKES.indexOf(joke) + 1)]] };
    }
    if (kind === 'ad') return { kind: 'ad', parts: [this.ads.next()] };
    var recap = this.getRecap();
    if (!recap) return this.next();
    return { kind: 'recap', parts: [recap] };
  };

  /*
   * FillerController: watches for quiet gaps and fills them.
   * Options: idleMs (gap before filler starts), gapMs (pause between
   * filler items), partPauseMs (pause between trivia question and answer),
   * deck, speakFiller(text, done, kind, clips, nextClips)->bool (done runs
   * when it has been spoken; clips are its recordings, if any), stopFiller(), isBusy(),
   * enabled() -> bool (the "Jokes and quiz" setting),
   * timers: { setTimeout, clearTimeout } injectable for tests.
   */
  function FillerController(opts) {
    this.idleMs = opts.idleMs;
    this.gapMs = opts.gapMs;
    this.partPauseMs = opts.partPauseMs || 2500;
    this.deck = opts.deck;
    this.speakFiller = opts.speakFiller;
    this.stopFiller = opts.stopFiller;
    this.isBusy = opts.isBusy;
    this.enabled = opts.enabled || function () { return true; };
    // Wrapped: browsers throw "Illegal invocation" if these run as methods.
    this.timers = opts.timers || {
      setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
      clearTimeout: function (id) { clearTimeout(id); }
    };
    this.active = false;
    this._idleTimer = null;
    this._gapTimer = null;
    this._partTimer = null;
  }

  FillerController.prototype._clearTimers = function () {
    var t = this.timers;
    if (this._idleTimer) t.clearTimeout(this._idleTimer);
    if (this._gapTimer) t.clearTimeout(this._gapTimer);
    if (this._partTimer) t.clearTimeout(this._partTimer);
    this._idleTimer = this._gapTimer = this._partTimer = null;
  };

  // Call when listening starts or after every score announcement.
  FillerController.prototype.notifyActivity = function () {
    this._clearTimers();
    this.stopFiller();
    if (!this.active) return;
    var self = this;
    this._idleTimer = this.timers.setTimeout(function () { self._playNext(); }, this.idleMs);
  };

  // A score change arrived: filler stops instantly, idle clock restarts.
  FillerController.prototype.notifyScoreChange = function () {
    this.notifyActivity();
  };

  // Innings break / known pause: filler can start straight away.
  FillerController.prototype.notifyBreak = function () {
    this._clearTimers();
    this.stopFiller();
    if (!this.active) return;
    var self = this;
    this._idleTimer = this.timers.setTimeout(function () { self._playNext(); }, 1500);
  };

  FillerController.prototype._playNext = function () {
    if (!this.active || !this.enabled()) return;
    if (this.isBusy()) {
      var self = this;
      this._gapTimer = this.timers.setTimeout(function () { self._playNext(); }, 1000);
      return;
    }
    var item = this.deck.next();
    this._speakParts(item, 0);
  };

  FillerController.prototype._speakParts = function (item, i) {
    var parts = item.parts, clips = item.clips || [];
    if (!this.active || !this.enabled()) return;
    if (i >= parts.length) {
      var self = this;
      this._gapTimer = this.timers.setTimeout(function () { self._playNext(); }, this.gapMs);
      return;
    }
    var self2 = this;
    var again = function (n, ms) {
      if (self2.active) self2._partTimer = self2.timers.setTimeout(function () { self2._speakParts(item, n); }, ms);
    };
    // Pauses count from the end of the speech, so a slow voice or a fast one keeps the same rhythm.
    var spoken = this.speakFiller(parts[i], function () {
      if (i + 1 < parts.length) again(i + 1, self2.partPauseMs);
      else self2._speakParts(item, i + 1); // starts the gap to the next item
    }, item.kind, clips[i], clips[i + 1]);
    if (!spoken) again(i, 1000);
  };

  FillerController.prototype.start = function () {
    this.active = true;
    this.notifyActivity();
  };

  FillerController.prototype.stop = function () {
    this.active = false;
    this._clearTimers();
    this.stopFiller();
  };

  return {
    TRIVIA: TRIVIA,
    JOKES: JOKES,
    FAKE_ADS: FAKE_ADS,
    RECORDED: RECORDED,
    FillerDeck: FillerDeck,
    FillerController: FillerController
  };
});
