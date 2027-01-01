#!/usr/bin/env node
/*
 * run-tests.js — headless tests for the listen mode build.
 * Run: node tests/run-tests.js
 * Covers: diff announcements (runs, boundary, wicket, milestone,
 * end of over + required rate, innings break, result, no-change),
 * speech queue behaviour (score cuts filler, latest wins, no overlap),
 * filler deck rotation (no repeats until exhausted, recap interleave),
 * filler controller (idle trigger, instant stop on score change),
 * and a full mock-feed integration run of the ACT v NSW game.
 */
'use strict';

const Engine = require('../listen-engine.js');
const Filler = require('../filler.js');
const Feed = require('../mock-feed.js');
const Pair = require('../pair-voice.js');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  PASS  ' + name); }
  else { failed++; console.log('  FAIL  ' + name + (detail ? ' — ' + detail : '')); }
}
function eq(name, actual, expected) {
  check(name, actual === expected, 'got: ' + JSON.stringify(actual) + ' want: ' + JSON.stringify(expected));
}

function state(over) {
  return Object.assign({
    gameId: 'x', homeTeam: 'ACT', awayTeam: 'NSW', ground: 'Ground 1',
    oversPerInnings: 20, status: 'in_progress', inningsNumber: 1,
    battingTeam: 'ACT', bowlingTeam: 'NSW',
    runs: 40, wickets: 2, balls: 37,
    striker: { name: 'Roles', runs: 20 }, nonStriker: { name: 'Kent', runs: 5 },
    lastOut: null, target: null, inningsSummary: null, resultText: null
  }, over || {});
}

console.log('Diff engine');
eq('first poll welcomes with score',
  Engine.diffAnnouncement(null, state()),
  'Now listening to ACT versus NSW. ACT 40 for 2, 6.1 overs.');
eq('no change speaks nothing',
  Engine.diffAnnouncement(state(), state()), null);
eq('single run short line',
  Engine.diffAnnouncement(state(), state({ runs: 41, balls: 38, striker: { name: 'Roles', runs: 21 } })),
  'ACT 41 for 2, 6.2 overs.');
eq('four announced',
  Engine.diffAnnouncement(state(), state({ runs: 44, balls: 38, striker: { name: 'Roles', runs: 24 } })),
  'Four. ACT 44 for 2, 6.2 overs.');
eq('six announced',
  Engine.diffAnnouncement(state(), state({ runs: 46, balls: 38, striker: { name: 'Roles', runs: 26 } })),
  'Six! ACT 46 for 2, 6.2 overs.');
eq('wicket with batter out',
  Engine.diffAnnouncement(state(), state({ wickets: 3, balls: 38, lastOut: { name: 'Roles', runs: 20 }, striker: { name: 'Plummer', runs: 0 } })),
  'Wicket. Roles out for 20. ACT 40 for 3, 6.2 overs.');
eq('fifty milestone',
  Engine.diffAnnouncement(state({ striker: { name: 'Roles', runs: 48 } }), state({ runs: 44, balls: 39, striker: { name: 'Roles', runs: 52 } })),
  'Fifty for Roles, 52 not out. ACT 44 for 2, 6.3 overs.');
eq('end of over summary',
  Engine.diffAnnouncement(state({ balls: 41 }), state({ balls: 42, runs: 43, striker: { name: 'Roles', runs: 23 } })),
  'End of over 7. ACT 43 for 2, 7 overs. Roles 23 not out.');
eq('end of over in chase adds required rate',
  Engine.diffAnnouncement(
    state({ inningsNumber: 2, battingTeam: 'NSW', bowlingTeam: 'ACT', runs: 90, wickets: 3, balls: 71, target: 149, striker: { name: 'Smith', runs: 30 } }),
    state({ inningsNumber: 2, battingTeam: 'NSW', bowlingTeam: 'ACT', runs: 94, wickets: 3, balls: 72, target: 149, striker: { name: 'Smith', runs: 34 } })),
  'Four. End of over 12. NSW 94 for 3, 12 overs. Smith 34 not out. NSW need 55 from 48 balls, required rate 6.88.');
eq('innings break full summary',
  Engine.diffAnnouncement(state(), state({
    status: 'innings_break', runs: 148, wickets: 8, balls: 120, target: 149,
    inningsSummary: 'ACT finished on 148 for 8 from 20 overs. NSW need 149 to win.'
  })),
  'End of innings. ACT finished on 148 for 8 from 20 overs. NSW need 149 to win.');
eq('second innings start',
  Engine.diffAnnouncement(
    state({ status: 'innings_break', inningsNumber: 1, target: 149 }),
    state({ inningsNumber: 2, battingTeam: 'NSW', bowlingTeam: 'ACT', runs: 0, wickets: 0, balls: 0, target: 149 })),
  'Second innings under way. NSW need 149 to win. NSW 0 for 0, 0 overs.');
eq('result announced',
  Engine.diffAnnouncement(state({ inningsNumber: 2 }), state({
    status: 'completed', inningsNumber: 2, battingTeam: 'NSW', runs: 136, wickets: 9,
    resultText: 'ACT won by 12 runs'
  })),
  'Result: ACT won by 12 runs. NSW finished on 136 for 9.');

console.log('Speech queue');
function fakePlayer() {
  return {
    spoken: [], cancels: 0, onend: null,
    play(item, onend) { this.spoken.push(item.text); this.onend = onend; },
    cancel() { this.cancels++; this.onend = null; },
    finish() { const f = this.onend; this.onend = null; if (f) f(); }
  };
}
{
  const player = fakePlayer();
  const q = new Engine.SpeechQueue(player);
  q.sayScore('ACT 10 for 0.');
  eq('score speaks immediately', player.spoken[0], 'ACT 10 for 0.');
  q.sayFiller('A joke.');
  eq('filler refused while score speaking', player.spoken.length, 1);
  player.finish();
  q.sayFiller('A joke.');
  eq('filler speaks when idle', player.spoken[1], 'A joke.');
  q.sayScore('Wicket. ACT 10 for 1.');
  eq('score cancels filler instantly', player.cancels, 1);
  eq('score speaks after cancelling filler', player.spoken[2], 'Wicket. ACT 10 for 1.');
  {
    const ends = [], q2 = new Engine.SpeechQueue({ play: (i, end) => ends.push(end), cancel() {} });
    let done = 0;
    q2.sayFiller('A joke.', () => { done++; });
    q2.sayScore('Four.');
    ends[0]();
    check('a cut-off joke ending late does not end the score', q2.isBusy() && done === 0);
    ends[1]();
    q2.sayFiller('Another joke.', () => { done++; });
    ends[2]();
    check('filler reports when it has finished', done === 1 && !q2.isBusy());
  }
  q.sayScore('ACT 12 for 1.');
  q.sayScore('ACT 15 for 1.');
  player.finish();
  eq('latest pending score wins', player.spoken[3], 'ACT 15 for 1.');
  eq('repeat-last holds latest score', q.lastScoreText, 'ACT 15 for 1.');
}

console.log('Commentary pair: lines');
const clipsOf = (ev, o) => [].concat(...Pair.segmentsForEvent(ev, o).map(x => x.clips || []));
const phoneOf = (ev, o) => Pair.segmentsForEvent(ev, o).map(x => x.tts).filter(Boolean).join(' ');
const quiet = { talk: false };
{
  const chaseState = (o) => state(Object.assign({ inningsNumber: 2, battingTeam: 'NSW', bowlingTeam: 'ACT', runs: 94, wickets: 3, balls: 72, target: 149, striker: { name: 'Smith', runs: 34 } }, o));
  eq('a score is Russo alone', clipsOf(Engine.diffEvent(state({ runs: 146, wickets: 8, balls: 118 }), state({ runs: 148, wickets: 8, balls: 119 }))).join(' '), 'r/148 r/for-8');
  const four = Engine.diffEvent(state({ runs: 40, wickets: 2, balls: 37 }), state({ runs: 44, wickets: 2, balls: 38 }));
  const c = clipsOf(four);
  check('four: Russo, then Bruce, then the score', /^r\/.*four$/.test(c[0]) && c[1].startsWith('b/') && c.slice(-2).join(' ') === 'r/44 r/for-2', c.join(' '));
  check('scores only: Bruce makes no comments', !clipsOf(four, quiet).some(k => k.startsWith('b/')));
  check('comments change from one four to the next', clipsOf(four)[1] !== clipsOf(four)[1]);
  const wEv = Engine.diffEvent(state(), state({ wickets: 3, balls: 38, lastOut: { name: 'Roles', runs: 20 }, striker: { name: 'Plummer', runs: 0 } }));
  eq('wicket: the phone voice adds only who is out', phoneOf(wEv), 'Roles out for 20.');
  const eEv = Engine.diffEvent(chaseState({ runs: 90, balls: 71 }), chaseState({}));
  eq('end of over: team, score, overs and Bruce on the chase', clipsOf(eEv, quiet).slice(-7).join(' '), 'r/new-south-wales r/94 r/for-3 r/after-12-overs | b/need-55 b/from-48-balls');
  eq('nothing left for the phone voice', phoneOf(eEv), '');
  const early = Engine.diffEvent(chaseState({ runs: 10, balls: 11 }), chaseState({ runs: 11, balls: 12 }));
  eq('a big chase is Russo, not the phone voice', clipsOf(early, quiet).slice(-6).join(' ') + phoneOf(early), '| r/need r/138 r/from r/108 r/balls');
  const huge = Engine.diffEvent(chaseState({ runs: 10, balls: 11, target: 300 }), chaseState({ runs: 11, balls: 12, target: 300 }));
  eq('a chase beyond the recordings is still spoken', phoneOf(huge), 'NSW need 289 from 108 balls.');
  const bEv = Engine.diffEvent(state(), state({ status: 'innings_break', runs: 148, wickets: 8, balls: 120, target: 149, inningsSummary: 'x' }));
  eq('break: the target is always spoken', clipsOf(bEv).slice(-4).join(' ') + phoneOf(bEv), 'r/new-south-wales r/need r/149 r/to-win');
  check('a short target is all Bruce', clipsOf(Engine.diffEvent(state(), state({ status: 'innings_break', runs: 80, target: 81, inningsSummary: 'x' }))).slice(-2).join(' ') === 'b/need-81 b/to-win');
  const odd = Engine.diffEvent(state({ inningsNumber: 2 }), state({ status: 'completed', inningsNumber: 2, battingTeam: 'NSW', runs: 136, wickets: 9, resultText: 'ACT won by 12 runs' }));
  eq('an unusual result is all phone voice', phoneOf(odd), odd.text);
  const big = Engine.diffEvent(state({ runs: 260, balls: 100 }), state({ runs: 261, balls: 101 }));
  eq('a score past 260 is all phone voice', phoneOf(big), big.text);
  eq('no runs is nought', clipsOf(Engine.diffEvent(null, state({ runs: 0, wickets: 0, balls: 1 })), quiet).join(' '), 'r/act r/batting r/nought r/for-nought');
  const say = (need, balls) => clipsOf(Engine.diffEvent(chaseState({ balls: 120 - balls - 1, runs: 149 - need }), chaseState({ balls: 120 - balls, runs: 149 - need }))).join(' ');
  check('comments fit the chase', /big-ask/.test(say(50, 18)) && /not-many/.test(say(5, 30)) && /game-on|tight/.test(say(14, 12)) && !/ask|many|game-on|tight/.test(say(50, 48)));

  // Every line the app can build must have its recordings on disk.
  const fs = require('fs'), dir = require('path').join(__dirname, '../voice/');
  const used = new Set([].concat(...Object.values(Pair.LINES), Object.values(Pair.TEAMS).map(t => 'r/' + t)));
  const add = (ev, o) => clipsOf(ev, o).forEach(k => used.add(k));
  for (let r = 0; r <= 260; r++) add({ type: 'score', summary: state({ runs: r, wickets: r % 11, balls: (r % 20 + 1) * 6 }) });
  for (let n = 1; n <= 100; n++) { add({ type: 'endOfOver', summary: chaseState({ runs: 149 - n, balls: 60 + n % 60 }) }); add({ type: 'break', summary: state({ target: n }) }); }
  for (let n = 101; n <= 260; n++) { add({ type: 'break', summary: state({ target: n }) }); add({ type: 'endOfOver', summary: chaseState({ target: 260, runs: 260 - n, balls: 120 - (n % 119 + 2) }) }); }
  for (const [n, b] of [[50, 18], [5, 30], [14, 12]]) add({ type: 'endOfOver', summary: chaseState({ runs: 149 - n, balls: 120 - b }) });
  add({ type: 'welcome', summary: state({ target: null }) }, { late: true });
  for (const t of ['Victoria women won. ACT 9 for 1, Victoria women 10 for 0', 'Match tied']) add({ type: 'result', text: 'Result: ' + t + '.', summary: state({ resultText: t }) });
  for (const ev of [{ type: 'secondInnings', summary: state() }, { type: 'notStarted', summary: state() }, { type: 'wicket', fell: 2, summary: state() }, { type: 'wicket', fell: 3, summary: state() },
    { type: 'milestone', milestone: 50, summary: state() }, { type: 'milestone', milestone: 100, summary: state() }]) add(ev);
  // Extras. Questions past Filler.RECORDED are recorded but wait for their answers.
  Filler.JOKES.forEach((j, i) => used.add('b/joke-' + (i + 1)));
  Filler.TRIVIA.forEach((t, i) => { used.add('r/quiz-' + (i + 1)); if (i < Filler.RECORDED) used.add('b/answer-' + (i + 1)); });
  used.add('r/quiz-time');
  used.delete('|');
  const file = k => k.replace('r/', 'russo/').replace('b/', 'bruce/') + '.mp3';
  const missing = [...used].filter(k => !fs.existsSync(dir + file(k)));
  check('every phrase has a recording (' + used.size + ' checked)', used.size > 480 && !missing.length, missing.join());
  const onDisk = ['russo', 'bruce'].flatMap(d => fs.readdirSync(dir + d).map(f => d + '/' + f));
  const spare = onDisk.filter(f => ![...used].some(k => file(k) === f));
  check('no unused recordings', !spare.length, spare.join());
}

console.log('Commentary pair: player and fallback');
{
  const fakeCtx = {
    currentTime: 0, destination: {}, played: 0,
    createGain() { return { gain: { value: 1 }, connect() {} }; },
    decodeAudioData(data, ok) { ok({ duration: 0.5 }); },
    createBufferSource() {
      return { buffer: null, playbackRate: { value: 1 }, connect() {},
        start() { fakeCtx.played++; const s = this; setTimeout(() => s.onended && s.onended(), 1); }, stop() {} };
    }
  };
  const make = (fetchClip, waitMs) => {
    const log = [];
    const tts = { speak(t, onend) { log.push(t); setTimeout(onend, 1); }, cancel() {} };
    return { log, player: new Pair.PairPlayer({ ctx: () => fakeCtx, fetchClip, tts, waitMs }) };
  };
  const item = { text: 'Whole line.', segments: [{ clips: ['r/wicket', '|', 'r/40', 'r/for-3'] }, { tts: 'Roles out for 20.' }] };
  const good = make(() => Promise.resolve({})), lost = make(k => k === 'r/40' ? Promise.reject(new Error('404')) : Promise.resolve({}));
  const slow = make(() => new Promise(() => {}), 20), cut = make(() => Promise.resolve({}));
  const ends = [];
  good.player.play(item, () => ends.push('good'));
  lost.player.play(item, () => ends.push('lost'));
  slow.player.play(item, () => ends.push('slow'));
  cut.player.play(item, () => ends.push('cut'));
  cut.player.cancel();
  setTimeout(() => {
    check('recordings play, then the name', ends.includes('good') && good.log.join('|') === 'Roles out for 20.' && fakeCtx.played === 3, good.log.join('|') + ' ' + fakeCtx.played);
    check('a missing recording: phone voice reads the whole line', ends.includes('lost') && lost.log.join('|') === 'Whole line.');
    check('a slow connection: phone voice reads the whole line', ends.includes('slow') && slow.log.join('|') === 'Whole line.');
    check('Stop while loading: nothing is spoken', !ends.includes('cut') && !cut.log.length);
  }, 80);

  // A phone call pauses the audio, so the recording never reports its end.
  const frozen = { ...fakeCtx, state: 'interrupted', createBufferSource: () => ({ playbackRate: {}, connect() {}, start() {}, stop() {} }) };
  const stuck = (state) => {
    const log = [], tts = { speak(t, onend) { log.push(t); setTimeout(onend, 1); }, cancel() {} };
    const q = new Engine.SpeechQueue(new Pair.PairPlayer({ ctx: () => ({ ...frozen, state }), fetchClip: () => Promise.resolve({}), tts, stuckMs: 20 }));
    q.sayScore({ text: 'First score.', segments: [{ clips: ['r/40'] }] });
    setTimeout(() => q.sayScore({ text: 'Second score.' }), 100);
    return { log, q };
  };
  const call = stuck('interrupted'), glitch = stuck('running'), stopped = stuck('interrupted');
  setTimeout(() => stopped.q.stopAll(), 150);
  setTimeout(() => {
    check('audio frozen by a call: phone voice reads the score, then the next one', call.log.join('|') === 'First score.|Second score.', call.log.join('|'));
    check('a recording that never ends: the next score is still read', glitch.log.join('|') === 'Second score.' && !glitch.q.isBusy(), glitch.log.join('|'));
    check('Stop while frozen: nothing is spoken later', !stopped.log.length, stopped.log.join('|'));
    finishTests();
  }, 900);
}

console.log('Filler deck');
{
  check('at least 15 trivia', Filler.TRIVIA.length >= 15, 'count ' + Filler.TRIVIA.length);
  check('the 9 approved jokes', Filler.JOKES.length === 9, 'count ' + Filler.JOKES.length);
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const deck = new Filler.FillerDeck(() => 'Recap text.', rng);
  const kinds = [];
  const triviaSeen = new Set();
  let triviaRepeats = 0, recaps = 0;
  for (let i = 0; i < 200; i++) {
    const item = deck.next();
    kinds.push(item.kind);
    if (item.kind === 'trivia') {
      const key = item.parts[0];
      if (triviaSeen.has(key)) triviaRepeats++;
      triviaSeen.add(key);
      if (triviaSeen.size === Filler.TRIVIA.length) triviaSeen.clear();
    }
    if (item.kind === 'recap') recaps++;
  }
  eq('trivia never repeats before bag exhausted', triviaRepeats, 0);
  check('recaps interleaved', recaps >= 40, 'recaps ' + recaps);
  eq('rotation is trivia, joke, recap', kinds.slice(0, 4).join(','), 'trivia,joke,recap,trivia');
  check('fake ads stay on hold', !kinds.includes('ad'));

  const clipDeck = new Filler.FillerDeck(() => '', rng), clips = new Set(), whole = [];
  for (let i = 0; i < 400; i++) {
    const item = clipDeck.next();
    (item.clips || []).forEach(c => c.forEach(k => clips.add(k)));
    if (item.clips) whole.push(item.clips.length === item.parts.length);
    if (item.kind === 'joke') whole.push(item.clips[0][0] === 'b/joke-' + (Filler.JOKES.indexOf(item.parts[0]) + 1));
    if (item.kind === 'trivia' && item.clips) whole.push(Filler.TRIVIA[+item.clips[1][0].slice(9) - 1].a === item.parts[1] && item.clips[0][2].slice(7) === item.clips[1][0].slice(9));
  }
  clips.delete('|');
  eq('every joke and recorded question is used', clips.size, 1 + Filler.JOKES.length + 2 * Filler.RECORDED);
  check('each recording goes with its own words', whole.every(Boolean));
  const gone = [...clips].filter(k => !require('fs').existsSync(__dirname + '/../voice/' + k.replace('r/', 'russo/').replace('b/', 'bruce/') + '.mp3'));
  eq('every extras recording exists', gone.join(' '), '');
}

console.log('Filler controller');
{
  const timers = [];
  let now = 0;
  const fakeTimers = {
    setTimeout(fn, ms) { const t = { fn, at: now + ms, dead: false }; timers.push(t); return t; },
    clearTimeout(t) { if (t) t.dead = true; }
  };
  function advance(ms) {
    now += ms;
    let due = timers.filter(t => !t.dead && t.at <= now).sort((a, b) => a.at - b.at);
    while (due.length) {
      const t = due.shift();
      t.dead = true;
      t.fn();
      due = timers.filter(x => !x.dead && x.at <= now).sort((a, b) => a.at - b.at);
    }
  }
  const spoken = [];
  let stops = 0;
  const deck = new Filler.FillerDeck(() => 'Recap.');
  let finish = null, allowed = true;
  const ctl = new Filler.FillerController({
    idleMs: 3000, gapMs: 2000, partPauseMs: 1000, deck,
    speakFiller: (t, done) => { spoken.push(t); finish = done; return true; },
    stopFiller: () => { stops++; },
    isBusy: () => false,
    enabled: () => allowed,
    timers: fakeTimers
  });
  ctl.start();
  advance(2999);
  eq('no filler before idle gap', spoken.length, 0);
  advance(1);
  check('filler starts after idle gap', spoken.length >= 1, 'spoken ' + spoken.length);
  advance(60000);
  eq('filler waits for its own speech to finish', spoken.length, 1);
  finish(); advance(1000);
  eq('trivia answer follows the question after a short pause', spoken.length, 2);
  finish(); advance(2000);
  eq('next item follows after the gap', spoken.length, 3);
  const before = spoken.length;
  ctl.notifyScoreChange();
  check('score change stops filler instantly', stops >= 2, 'stops ' + stops);
  advance(2999);
  eq('idle clock restarted after score', spoken.length, before);
  advance(1);
  check('filler resumes after new idle gap', spoken.length > before);
  allowed = false; ctl.notifyBreak(); advance(60000);
  const quiet = spoken.length;
  allowed = true; ctl.notifyBreak(); advance(1500);
  eq('extras turned on during a break start straight away', spoken.length, quiet + 1);
  ctl.stop();
  const afterStop = spoken.length;
  advance(10000);
  eq('stop silences filler for good', spoken.length, afterStop);

  // Browsers reject setTimeout called as a method. Node does not, which hid
  // a crash that made the page repeat "wicket" on every score.
  const realSet = global.setTimeout, realClear = global.clearTimeout;
  const strict = fn => function () { if (this !== undefined && this !== global) throw new TypeError('Illegal invocation'); return fn.apply(global, arguments); };
  global.setTimeout = strict(realSet); global.clearTimeout = strict(realClear);
  let err = '';
  try {
    const c = new Filler.FillerController({ idleMs: 1e6, gapMs: 1, deck, speakFiller: () => true, stopFiller() {}, isBusy: () => false });
    c.start(); c.notifyScoreChange(); c.stop();
  } catch (e) { err = e.message; }
  global.setTimeout = realSet; global.clearTimeout = realClear;
  eq('default timers work the way browsers call them', err, '');
}

console.log('Mock feed integration: ACT v NSW full game');
{
  Feed._reset();
  const announcements = [];
  let prev = null;
  let guard = 0;
  let last = null;
  while (guard++ < 200) {
    Feed.tick();
    const res = Feed.getSummary('act-nsw');
    if (!res.ok) continue;
    const a = Engine.diffAnnouncement(prev, res.summary);
    if (a) announcements.push(a);
    prev = res.summary;
    last = res.summary;
    if (res.summary.status === 'completed' && guard > 90) break;
  }
  const joined = announcements.join('\n');
  const adds = c => c.batting.reduce((t, b) => t + b.runs, 0) === c.runs && c.bowling.reduce((t, b) => t + b.runs, 0) === c.runs &&
    c.batting.reduce((t, b) => t + b.balls, 0) === c.balls && c.fow.length === c.wickets;
  check('practice game has a full card for both innings, and it adds up', last.innings.length === 2 && last.innings.every(adds));
  check('wicket announced', /Wicket\. Kent out for 1\./.test(joined));
  check('fifty announced', /Fifty for Roles/.test(joined));
  check('innings break announced', /End of innings\. ACT finished on 148 for 8/.test(joined));
  check('chase required rate announced', /required rate/.test(joined));
  check('result announced', /Result: ACT won\. ACT 148 for 8, NSW 136 for 9\./.test(joined));
  eq('final state completed', last.status, 'completed');
  eq('final score NSW 136/9', last.runs + '/' + last.wickets, '136/9');
}

console.log('Mock feed: SA v WA gap and feed drop');
{
  Feed._reset();
  let prev = null, nulls = 0, drops = 0, recovered = false;
  for (let i = 0; i < 12; i++) {
    Feed.tick();
    const res = Feed.getSummary('sa-wa');
    if (!res.ok) { drops++; continue; }
    if (drops > 0 && !recovered) recovered = true;
    const a = Engine.diffAnnouncement(prev, res.summary);
    if (a === null) nulls++;
    prev = res.summary;
  }
  check('gap polls produce no announcement (filler trigger)', nulls >= 3, 'nulls ' + nulls);
  check('feed drop reported as not ok', drops === 2, 'drops ' + drops);
  check('feed recovers after drop', recovered);
}

console.log('Game list');
{
  Feed._reset();
  const games = Feed.getGames();
  eq('five games listed', games.length, 5);
  check('grounds present', games.every(g => g.ground));
  check('completed game shows result', games.some(g => /TAS won by 5 wickets/.test(g.scoreLine)));
}

function finishTests() {
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}
