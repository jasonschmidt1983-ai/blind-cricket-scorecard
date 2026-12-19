// Tests for database.rules.json. Run: cd tests/rules && npm install && npm test
// Needs Java (the Firebase emulator runs on it). Uses a demo project, so nothing touches the live database.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, set, get, remove, update, serverTimestamp } from 'firebase/database';

const RULES = readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8');
const CODE = 'K7MQ2';          // same alphabet and length as newCode() in index.html
let env;

// Same shape push() writes in index.html: { s: JSON.stringify(S), t: server timestamp, title, o: uid }
const game = (uid, s = '{"title":"ACT v NSW","inn":0}') => ({ s, t: serverTimestamp(), title: 'ACT v NSW', o: uid });
const db = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database();
const seed = (code, value) => env.withSecurityRulesDisabled(c => set(ref(c.database(), 'games/' + code), value));

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-blind-cricket', database: { rules: RULES, host: '127.0.0.1', port: 9000 } });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearDatabase(); });

// Owner (the scorer's device)
test('owner can create a new game', async () => {
  await assertSucceeds(set(ref(db('scorerA'), 'games/' + CODE), game('scorerA')));
});
test('owner can keep updating their own game', async () => {
  await set(ref(db('scorerA'), 'games/' + CODE), game('scorerA'));
  await assertSucceeds(set(ref(db('scorerA'), 'games/' + CODE), game('scorerA', '{"inn":1}')));
});
test('owner can end (delete) their own game', async () => {
  await set(ref(db('scorerA'), 'games/' + CODE), game('scorerA'));
  await assertSucceeds(remove(ref(db('scorerA'), 'games/' + CODE)));
});
test('a full 100-over match with two uploaded logos (about 113 KB) still fits', async () => {
  const s = '{' + 'x'.repeat(113224 - 2) + '}';
  await assertSucceeds(set(ref(db('scorerA'), 'games/' + CODE), game('scorerA', s)));
});
test('owner cannot hand the game to another device by changing o', async () => {
  await set(ref(db('scorerA'), 'games/' + CODE), game('scorerA'));
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), game('scorerB')));
});

// Strangers
test('stranger cannot overwrite another scorer\'s game', async () => {
  await set(ref(db('scorerA'), 'games/' + CODE), game('scorerA'));
  await assertFails(set(ref(db('stranger'), 'games/' + CODE), game('stranger')));
});
test('stranger cannot change one field of another scorer\'s game', async () => {
  await set(ref(db('scorerA'), 'games/' + CODE), game('scorerA'));
  await assertFails(update(ref(db('stranger'), 'games/' + CODE), { title: 'hijacked' }));
});
test('stranger cannot delete another scorer\'s game', async () => {
  await set(ref(db('scorerA'), 'games/' + CODE), game('scorerA'));
  await assertFails(remove(ref(db('stranger'), 'games/' + CODE)));
});
test('device with no sign-in at all cannot write', async () => {
  await assertFails(set(ref(db(null), 'games/' + CODE), { s: '{}', t: serverTimestamp(), title: 'x' }));
});
test('old Test Mode game with no owner cannot be taken over', async () => {
  await seed(CODE, { s: '{}', t: 1, title: 'old' });
  await assertFails(set(ref(db('stranger'), 'games/' + CODE), game('stranger')));
});

// Spectators
test('spectator with no sign-in can read a game', async () => {
  await seed(CODE, { s: '{}', t: 1, title: 'x', o: 'scorerA' });
  await assertSucceeds(get(ref(db(null), 'games/' + CODE)));
});
test('spectator can check a code that does not exist (join shows "No live game")', async () => {
  await assertSucceeds(get(ref(db(null), 'games/ZZZZZ')));
});
test('nobody can list every game', async () => {
  await assertFails(get(ref(db(null), 'games')));
  await assertFails(get(ref(db('scorerA'), 'games')));
});

// Shape and size
test('oversized score payload is refused', async () => {
  const s = '{' + 'x'.repeat(250000) + '}';
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), game('scorerA', s)));
});
test('score that is not a JSON object string is refused', async () => {
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), game('scorerA', 'data:image/png;base64,AAAA')));
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), { ...game('scorerA'), s: 12345 }));
});
test('extra fields are refused', async () => {
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), { ...game('scorerA'), file: 'x' }));
});
test('missing owner field is refused', async () => {
  const { o, ...noOwner } = game('scorerA');
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), noOwner));
});
test('client clock instead of server time is refused', async () => {
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), { ...game('scorerA'), t: 1700000000000 }));
});
test('long title is refused', async () => {
  await assertFails(set(ref(db('scorerA'), 'games/' + CODE), { ...game('scorerA'), title: 'x'.repeat(201) }));
});
test('game codes the app never makes are refused', async () => {
  for (const c of ['k7mq2', 'K7MQ', 'K7MQ22', 'K7MQ1', 'K7MQO', '../x0']) {
    await assertFails(set(ref(db('scorerA'), 'games/' + c), game('scorerA')));
  }
});

// Everything else
test('paths outside games/ are closed', async () => {
  await assertFails(set(ref(db('scorerA'), 'files/big'), 'x'));
  await assertFails(get(ref(db(null), 'files/big')));
  await assertFails(set(ref(db('scorerA'), '/'), { games: null }));
});
