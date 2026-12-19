// Realtime Database rules tests. Run against the local emulator:
//   cd tests/rules && npm install && npm test
// (npm test starts the emulator with firebase.json and database.rules.json from the repo root.)
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/database';

const TS = firebase.database.ServerValue.TIMESTAMP;
// Same shape the app writes in push(): { s, t, title, o }
const game = (uid, s = '{"innings":[]}') => ({ s, t: TS, title: 'ACT v NSW', o: uid });

let env;
const anon = () => env.unauthenticatedContext().database();
const as = uid => env.authenticatedContext(uid).database();
const seed = data => env.withSecurityRulesDisabled(c => c.database().ref().set(data));

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-blind-cricket',
    database: { rules: readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8') }
  });
});
after(() => env.cleanup());
beforeEach(() => env.clearDatabase());

// Public spectator read
test('spectator with no account can read a game', async () => {
  await seed({ games: { ABC23: { s: '{}', t: 1, title: 'x', o: 'alice' } } });
  await assertSucceeds(anon().ref('games/ABC23').once('value'));
});
test('reading a code that does not exist returns empty, not an error', async () => {
  await assertSucceeds(anon().ref('games/ZZZ99').once('value'));
});
test('nobody can list every game', async () => {
  await assertFails(anon().ref('games').once('value'));
  await assertFails(as('alice').ref('games').once('value'));
  await assertFails(anon().ref('/').once('value'));
});

// Owner write
test('scorer creates, updates and ends their own game', async () => {
  const db = as('alice');
  await assertSucceeds(db.ref('games/ABC23').set(game('alice')));
  await assertSucceeds(db.ref('games/ABC23').set(game('alice', '{"innings":[1]}')));
  await assertSucceeds(db.ref('games/ABC23').remove());
});
test('realistic worst-case match (about 115 KB, two custom logos) is accepted', async () => {
  await assertSucceeds(as('alice').ref('games/ABC23').set(game('alice', 'x'.repeat(115000))));
});
test('title is optional', async () => {
  const { title, ...g } = game('alice');
  await assertSucceeds(as('alice').ref('games/ABC23').set(g));
});

// Stranger write and delete
test('no-account write is denied', async () => {
  await assertFails(anon().ref('games/ABC23').set(game(null)));
});
test('stranger cannot overwrite another scorer\'s game', async () => {
  await assertSucceeds(as('alice').ref('games/ABC23').set(game('alice')));
  await assertFails(as('mallory').ref('games/ABC23').set(game('mallory')));
  await assertFails(as('mallory').ref('games/ABC23/s').set('{}'));
});
test('stranger cannot delete another scorer\'s game', async () => {
  await assertSucceeds(as('alice').ref('games/ABC23').set(game('alice')));
  await assertFails(as('mallory').ref('games/ABC23').remove());
  await assertFails(as('mallory').ref('games/ABC23/s').remove());
});
test('cannot create a game owned by someone else', async () => {
  await assertFails(as('mallory').ref('games/ABC23').set(game('alice')));
});
test('old no-owner games from test mode cannot be taken over', async () => {
  await seed({ games: { GHK22: { s: '{}', t: 1, title: 'x' } } });
  await assertFails(as('mallory').ref('games/GHK22').set(game('mallory')));
  await assertFails(as('mallory').ref('games/GHK22').remove());
});

// Shape and size
test('oversized match data is denied', async () => {
  await assertFails(as('alice').ref('games/ABC23').set(game('alice', 'x'.repeat(300001))));
});
test('match data must be a string, not a nested object', async () => {
  await assertFails(as('alice').ref('games/ABC23').set({ ...game('alice'), s: { file: 'x' } }));
});
test('empty or missing match data is denied', async () => {
  await assertFails(as('alice').ref('games/ABC23').set(game('alice', '')));
  const { s, ...g } = game('alice');
  await assertFails(as('alice').ref('games/ABC23').set(g));
});
test('extra fields are denied', async () => {
  await assertFails(as('alice').ref('games/ABC23').set({ ...game('alice'), blob: 'x' }));
});
test('overlong title is denied', async () => {
  await assertFails(as('alice').ref('games/ABC23').set({ ...game('alice'), title: 'x'.repeat(501) }));
});
test('future-dated timestamp is denied', async () => {
  await assertFails(as('alice').ref('games/ABC23').set({ ...game('alice'), t: Date.now() + 864e5 }));
});
test('game codes outside the app\'s format are denied', async () => {
  for (const code of ['abc23', 'ABC2', 'ABC234', 'ABCI2', 'ABC0O', 'ABL23']) {
    await assertFails(as('alice').ref('games/' + code).set(game('alice')));
  }
});
test('writes outside games/ are denied', async () => {
  await assertFails(as('alice').ref('files/x').set('x'));
  await assertFails(as('alice').ref('games').set({}));
});
