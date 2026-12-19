# Database rules: what they do

`database.rules.json` replaces Firebase Test Mode (which stops all reads and writes about Thu 24 Dec 2026). Jason publishes it himself in the Firebase Console.

What the app stores (read from `index.html`, `push()` and `createGame()`): one record per live game at `games/<CODE>`, where CODE is 5 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`:

| Field | What it is |
|---|---|
| `s` | the whole match as a JSON string |
| `t` | Firebase server time of the last update |
| `title` | match title |
| `o` | the scorer device's invisible anonymous sign-in ID |

Nothing else in Firebase is used. Score alerts run through Supabase, not Firebase.

## Rule by rule

- **Everything is closed by default.** Root `.read` and `.write` are false. Any path the app does not use is refused.
- **Anyone can watch one game.** `games/<CODE>` can be read with no sign-in, so the spectator link and QR code keep working with no account.
- **Nobody can list all games.** Reading `games/` itself is refused, so game codes cannot be harvested.
- **Only the scorer's device can write its game.** A write needs the invisible anonymous sign-in. A new code can be claimed by anyone signed in; after that only the device whose ID is in `o` can change or end (delete) that game.
- **Owner cannot be swapped.** `o` must always equal the ID of the device writing, so a game cannot be handed over or hijacked.
- **Only real game codes.** Exactly 5 characters from the app's alphabet.
- **Exact shape.** `s`, `t` and `o` are required, `title` is optional, any other field is refused.
- **Size limit.** `s` must be a JSON object string (starts with `{`) of at most 250,000 characters. A 100-over match with two uploaded logos measured about 113,000 characters, so normal games have room to spare. `title` is at most 200 characters.
- **Server time only.** `t` must be the Firebase server timestamp, so clients cannot write junk numbers.

## Known limits (honest list)

- Anyone can still create many small games, each up to 250 KB. Rules cannot rate-limit. On the free Spark plan Firebase stops at the free quota rather than billing. Restricting the API key to the site (see the pull request notes) and Firebase App Check are the next steps if spam appears.
- Clearing the scorer phone's site data loses its anonymous ID. That phone can no longer update a game it started; it creates a new live game instead. Offline scoring on the phone is not affected.
- Live games created under Test Mode have no owner, so nobody can update them after these rules go live. Publish when no game is live, or the scorer taps End live game and creates a new one.

## Tests

`tests/rules/rules.test.mjs` runs these rules in the Firebase emulator (demo project, never the live database). Run locally with Java installed: `cd tests/rules && npm install && npm test`. The GitHub Action `Database rules tests` runs it on every pull request that touches the rules.
