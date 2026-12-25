/* Run: node listen/tests/music-tests.js */
'use strict';
const fs = require('fs'), path = require('path');
const TV = require('../music.js');
const Pair = require('../pair-voice.js');
let passed = 0, failed = 0;
function check(name, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !extra ? '' : ': ' + extra)); ok ? passed++ : failed++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

function fakeCtx(state) {
  const log = [];
  const param = v => ({ value: v, cancelScheduledValues() {}, setTargetAtTime(x) { this.value = x; } });
  return { log, state, currentTime: 0, destination: {}, resume() { return Promise.resolve(); },
    createGain() { const g = { gain: param(1), connect() {} }; log.push(['gain', g]); return g; },
    createBufferSource() { const s = { connect() {}, start(at) { log.push(['start', s, at]); }, stop() { log.push(['stop', s]); } }; return s; } };
}
function setup(mode, state) {
  const ctx = fakeCtx(state || 'running');
  const music = new TV.Music({ ctx: () => ctx, mode: () => mode });
  Object.keys(TV.CUES).concat('bed').forEach(k => { music.buffers[k] = { duration: 5 }; });
  const spoken = [];
  const voice = { play(item, end) { spoken.push(item.text); setTimeout(end, 10); }, cancel() { spoken.push('cancel'); } };
  return { ctx, music, spoken, player: new TV.CuedPlayer(voice, music), starts: () => ctx.log.filter(l => l[0] === 'start').length };
}

(async () => {
  const cue = (type, extra) => TV.cueFor(Object.assign({ type }, extra));
  check('each event gets its own sting', cue('four') === 'four' && cue('six') === 'six' && cue('wicket') === 'wicket' && cue('endOfOver') === 'over');
  check('a six that ends the over sounds like a six', cue('endOfOver', { boundary: 6 }) === 'six');
  check('the title plays when listening starts, and for fifties and results', cue('welcome') === 'title' && cue('milestone') === 'title' && cue('result') === 'title');
  check('ordinary runs and games not started have no music', cue('score') === null && cue('notStarted') === null && TV.cueFor(null) === null);
  check('every cue file is in the repo', Object.keys(TV.CUES).concat('bed').every(k => fs.existsSync(path.join(__dirname, '../music', k + '.mp3'))));
  const bytes = fs.readdirSync(path.join(__dirname, '../music')).reduce((n, f) => n + fs.statSync(path.join(__dirname, '../music', f)).size, 0);
  check('music stays under half a megabyte', bytes < 512 * 1024, String(bytes));

  const own = setup('full');
  check('the page title opens unless a listener adds music', own.music.openingCue() === 'title');
  own.music.setOwn({ duration: 180 });
  check('own music opens, and a long file is cut at 6 seconds', own.music.openingCue() === 'own' && own.music.ready('own') &&
    Math.abs(own.music.start('own') - 5.35) < 0.01 && own.ctx.log.some(l => l[0] === 'stop'));
  own.music.setOwn(null);
  check('removing it goes back to the title', own.music.openingCue() === 'title' && !own.music.ready('own'));

  let ended = 0, t = setup('full');
  t.player.play({ text: 'plain', cue: null }, () => ended++);
  check('no cue: the voice speaks at once', t.spoken[0] === 'plain' && t.starts() === 0);
  t = setup('off');
  t.player.play({ text: 'quiet', cue: 'six' }, () => ended++);
  check('music off: the voice speaks at once', t.spoken[0] === 'quiet' && t.starts() === 0);
  t = setup('full'); t.music.buffers = {};
  t.player.play({ text: 'missing', cue: 'six' }, () => ended++);
  check('music not loaded: the voice speaks at once', t.spoken[0] === 'missing');

  const over = setup('full'), stings = setup('stings'), blocked = setup('full', 'suspended'), cut = setup('full'), twice = setup('full');
  over.player.play({ text: 'over', cue: 'over' }, () => ended++);
  stings.player.play({ text: 'over', cue: 'over' }, () => {});
  blocked.player.play({ text: 'blocked', cue: 'over' }, () => {});
  cut.player.play({ text: 'never', cue: 'over' }, () => {});
  twice.player.play({ text: 'old', cue: 'over' }, () => {});
  twice.player.cancel(); twice.player.play({ text: 'new', cue: 'over' }, () => {});
  check('sting first, voice waits', over.spoken.length === 0 && over.starts() === 2);
  check('stings only: no bed is started', stings.starts() === 1);
  over.music.under('clips');
  const g = over.ctx.log.find(l => l[0] === 'gain')[1].gain;
  check('music drops well under the voices', g.value > 0 && g.value < 0.2, String(g.value));
  over.music.under('tts');
  check('music is silent under the phone voice', g.value === 0);
  stings.music.under('clips');
  check('stings only: silent under the voices too', stings.ctx.log.find(l => l[0] === 'gain')[1].gain.value === 0);
  setTimeout(() => cut.player.cancel(), 100);
  await sleep(1100);
  check('voice comes in after the sting and finishes', over.spoken[0] === 'over' && ended === 4, String(ended));
  check('music stops when the call ends', over.ctx.log.filter(l => l[0] === 'stop').length === 2);
  check('blocked audio never blocks the score', blocked.spoken[0] === 'blocked' && blocked.starts() === 0);
  check('Stop during a sting: nothing is spoken later', !cut.spoken.includes('never') && cut.ctx.log.some(l => l[0] === 'stop'));
  check('a cancelled call never speaks over the next one', twice.spoken.filter(x => x !== 'cancel').join() === 'new');

  const first = Pair.segmentsForEvent({ type: 'welcome', summary: { homeTeam: 'ACT', awayTeam: 'QLD', battingTeam: 'QLD', runs: 87, wickets: 3, balls: 68, overs: '11.2', inningsNumber: 2, target: 151, oversPerInnings: 20 } });
  check('Russo and Bruce read the whole first line after the title', first.length === 1 && first[0].clips.slice(0, 4).join() === 'r/queensland,r/batting,r/87,r/for-3', JSON.stringify(first));

  const p = new Pair.PairPlayer({ ctx: () => null, fetchClip: null, tts: {} });
  const tone = (amp) => { const d = new Float32Array(24000); for (let i = 4800; i < 19200; i++) d[i] = amp * Math.sin(i / 5); return { duration: 1, sampleRate: 24000, getChannelData: () => d }; };
  const loud = p._level('a', tone(0.6)), soft = p._level('b', tone(0.15));
  check('loud and soft clips come out equal', Math.abs(loud.gain * 0.6 - soft.gain * 0.15) < 0.005);
  check('silence at each end is trimmed', loud.from > 0.15 && loud.length < 0.7);

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
