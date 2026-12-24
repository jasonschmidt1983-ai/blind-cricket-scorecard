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
const Scotty = require('../scotty-voice.js');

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
  q.sayScore('ACT 12 for 1.');
  q.sayScore('ACT 15 for 1.');
  player.finish();
  eq('latest pending score wins', player.spoken[3], 'ACT 15 for 1.');
  eq('repeat-last holds latest score', q.lastScoreText, 'ACT 15 for 1.');
}

console.log('Scotty voice: number assembly');
eq('numClips 0', Scotty.numClips(0).join(','), 'n0');
eq('numClips 7', Scotty.numClips(7).join(','), 'n7');
eq('numClips 20', Scotty.numClips(20).join(','), 'n20');
eq('numClips 45', Scotty.numClips(45).join(','), 'n40,n5');
eq('numClips 99', Scotty.numClips(99).join(','), 'n90,n9');
eq('numClips 100', Scotty.numClips(100).join(','), 'n1,hundred');
eq('numClips 148', Scotty.numClips(148).join(','), 'n1,hundred,and,n40,n8');
eq('numClips 999', Scotty.numClips(999).join(','), 'n9,hundred,and,n90,n9');

console.log('Scotty voice: segments per announcement');
function segSummary(segs) {
  return segs.map(s => s.clips ? '[' + s.clips.join(' ') + ']' : '{' + s.tts + '}').join(' ');
}
{
  const s = state({ runs: 148, wickets: 8, balls: 119 });
  eq('score line is all Scotty',
    segSummary(Scotty.segmentsForEvent(Engine.diffEvent(state({ runs: 146, wickets: 8, balls: 118 }), s))),
    '[n1 hundred and n40 n8 for n8]');
  const wEv = Engine.diffEvent(state(), state({ wickets: 3, balls: 38, lastOut: { name: 'Roles', runs: 20 }, striker: { name: 'Plummer', runs: 0 } }));
  eq('wicket: Scotty call and total, then one device line',
    segSummary(Scotty.segmentsForEvent(wEv)),
    '[wicket n40 for n3] {Roles out for 20.}');
  const mEv = Engine.diffEvent(state({ striker: { name: 'Roles', runs: 48 } }), state({ runs: 44, balls: 39, striker: { name: 'Roles', runs: 52 } }));
  check('milestone starts with fiftyup clip', Scotty.segmentsForEvent(mEv)[0].clips[0] === 'fiftyup');
  const eEv = Engine.diffEvent(
    state({ inningsNumber: 2, battingTeam: 'NSW', bowlingTeam: 'ACT', runs: 90, wickets: 3, balls: 71, target: 149, striker: { name: 'Smith', runs: 30 } }),
    state({ inningsNumber: 2, battingTeam: 'NSW', bowlingTeam: 'ACT', runs: 94, wickets: 3, balls: 72, target: 149, striker: { name: 'Smith', runs: 34 } }));
  const eSegs = Scotty.segmentsForEvent(eEv);
  eq('end of over: four, over done, total and overs in one Scotty line', eSegs[0].clips.join(' '), 'c4 overdone n90 n4 for n3 n12 overs | need n50 n5 from n40 n8 balls | required-rate n6 point n8 n8');
  eq('only the batter is left for the device voice', eSegs[1].tts, 'Smith 34 not out.');
  const bEv = Engine.diffEvent(state(), state({ status: 'innings_break', runs: 148, wickets: 8, balls: 120, target: 149, inningsSummary: 'x' }));
  const bSegs = Scotty.segmentsForEvent(bEv);
  eq('break starts with inningsover clip', bSegs[0].clips[0], 'inningsover');
  eq('break: Scotty reads the target', bSegs[0].clips.slice(-9).join(' '), '| team-nsw need n1 hundred and n40 n9 to-win');
  check('no line swaps voice more than once', [s && Engine.diffEvent(null, s), wEv, mEv, eEv, bEv].every(e => Scotty.segmentsForEvent(e).length <= 2));
  const rEv = Engine.diffEvent(state({ inningsNumber: 2 }), state({ status: 'completed', inningsNumber: 2, battingTeam: 'NSW', runs: 136, wickets: 9, resultText: 'ACT won by 12 runs' }));
  check('a result with unrecorded words is all device voice', Scotty.segmentsForEvent(rEv).every(x => x.tts));
  const real = require('fs').readFileSync(require('path').join(__dirname, '../voice.js'), 'utf8') + require('fs').readFileSync(require('path').join(__dirname, '../voice-more.js'), 'utf8');
  const used = [].concat(...[Engine.diffEvent(null, state({ inningsNumber: 2, target: 149, runs: 90 })), wEv, mEv, eEv, bEv,
    { type: 'result', text: 'Result: Victoria women won. ACT 9 for 1, Victoria women 10 for 0.', summary: state({ resultText: 'Victoria women won. ACT 9 for 1, Victoria women 10 for 0' }) },
    { type: 'result', text: 'Result: Match tied.', summary: state({ resultText: 'Match tied' }) },
    { type: 'secondInnings', summary: state({ target: 149 }) }, { type: 'notStarted', summary: state() }, { type: 'wicket', fell: 3, summary: state({ balls: 6 }) }]
    .map(e => { const g = Scotty.segmentsForEvent(e); check('Scotty reads: ' + e.type, !!g[0].clips); return [].concat(...g.map(x => x.clips || [])); }))
    .concat('team-qld', 'team-sa', 'team-wa', 'team-vic', 'team-nsw', 'age', 'ball');
  check('every word he uses has a recording', used.every(k => k === '|' || real.includes('"' + k + '"')), used.filter(k => k !== '|' && !real.includes('"' + k + '"')).join());
}

console.log('Scotty voice: player sequencing and fallback');
{
  const played = [];
  const buffers = {};
  for (let i = 0; i < 46; i++) buffers['k' + i] = { duration: 0.5 };
  buffers['wicket'] = { duration: 0.7 };
  buffers['n40'] = { duration: 0.6 };
  buffers['for'] = { duration: 0.6 };
  buffers['n3'] = { duration: 0.5 };
  const fakeCtx = {
    currentTime: 0, destination: {},
    createGain() { return { gain: { value: 1 }, connect() {} }; },
    createBufferSource() {
      return { buffer: null, playbackRate: { value: 1 }, connect() {},
        start() { played.push('clip'); const s = this; setTimeout(() => s.onended && s.onended(), 1); },
        stop() { played.push('stopped'); } };
    }
  };
  const ttsLog = [];
  const tts = { speak(t, onend) { ttsLog.push(t); setTimeout(onend, 1); }, cancel() { ttsLog.push('cancel'); } };
  const player = new Scotty.ScottyPlayer({ audio: { ctx: () => fakeCtx, buffers }, tts, rate: () => 1 });
  check('player ready with 46 buffers', player.ready());
  let done = false;
  player.play({ text: 'Wicket. Roles out for 20. ACT 40 for 3, 6.2 overs.', segments: [
    { clips: ['wicket'] }, { tts: 'Roles out for 20.' }, { tts: 'ACT' },
    { clips: ['n40', 'for', 'n3'] }, { tts: '6.2 overs.' }
  ] }, () => { done = true; });
  setTimeout(() => {
    check('segments played in order to completion', done && ttsLog.join('|') === 'Roles out for 20.|ACT|6.2 overs.', ttsLog.join('|'));
    check('clips scheduled', played.filter(x => x === 'clip').length === 4);
    // cancel mid-play
    const p2 = new Scotty.ScottyPlayer({ audio: { ctx: () => fakeCtx, buffers }, tts, rate: () => 1 });
    let done2 = false;
    p2.play({ text: 'x', segments: [{ clips: ['wicket'] }, { tts: 'never heard' }] }, () => { done2 = true; });
    p2.cancel();
    setTimeout(() => {
      check('cancel stops clips and blocks later segments', !done2 && !ttsLog.includes('never heard'));
      // fallback when clips missing
      const p3 = new Scotty.ScottyPlayer({ audio: { ctx: () => fakeCtx, buffers: {} }, tts, rate: () => 1 });
      check('not ready without clips', !p3.ready());
      let done3 = false;
      p3.play({ text: 'Full TTS fallback line.', segments: [{ clips: ['wicket'] }] }, () => { done3 = true; });
      setTimeout(() => {
        check('falls back to full TTS text', done3 && ttsLog.includes('Full TTS fallback line.'));
        finishTests();
      }, 10);
    }, 10);
  }, 30);
}

console.log('Filler deck');
{
  check('at least 15 trivia', Filler.TRIVIA.length >= 15, 'count ' + Filler.TRIVIA.length);
  check('at least 10 jokes', Filler.JOKES.length >= 10, 'count ' + Filler.JOKES.length);
  check('at least 8 fake ads', Filler.FAKE_ADS.length >= 8, 'count ' + Filler.FAKE_ADS.length);
  check('draft notice present', /JASON/.test(Filler.DRAFT_NOTICE));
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
  eq('rotation starts trivia, joke, recap, ad', kinds.slice(0, 4).join(','), 'trivia,joke,recap,ad');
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
  const ctl = new Filler.FillerController({
    idleMs: 3000, gapMs: 2000, partPauseMs: 1000, deck,
    speakFiller: t => { spoken.push(t); return true; },
    stopFiller: () => { stops++; },
    isBusy: () => false,
    enabled: () => true,
    timers: fakeTimers
  });
  ctl.start();
  advance(2999);
  eq('no filler before idle gap', spoken.length, 0);
  advance(1);
  check('filler starts after idle gap', spoken.length >= 1, 'spoken ' + spoken.length);
  const before = spoken.length;
  ctl.notifyScoreChange();
  check('score change stops filler instantly', stops >= 2, 'stops ' + stops);
  advance(2999);
  eq('idle clock restarted after score', spoken.length, before);
  advance(1);
  check('filler resumes after new idle gap', spoken.length > before);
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
  check('wicket announced', /Wicket\. Kent out for 1\./.test(joined));
  check('fifty announced', /Fifty for Roles/.test(joined));
  check('innings break announced', /End of innings\. ACT finished on 148 for 8/.test(joined));
  check('chase required rate announced', /required rate/.test(joined));
  check('result announced', /Result: ACT won by 12 runs/.test(joined));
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
