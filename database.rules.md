# Realtime Database rules: plain-English notes

The rules live in `database.rules.json`. JSON can't hold comments, so the notes are here.

## What the app stores

One path only: `games/<CODE>`, where CODE is the 5-character live game code.

| Field | What it is | Written by |
|---|---|---|
| `s` | The whole match as a JSON string | Scorer, on every save |
| `t` | Server time of the last save | Scorer |
| `title` | Match title | Scorer |
| `o` | The scorer's hidden anonymous ID | Scorer |

The scorer's phone signs in to Firebase anonymously in the background. There is no sign-in screen, no email and no password. Spectators don't sign in at all.

## What each rule does

| Rule | Plain English |
|---|---|
| `".read": false, ".write": false` at the top | Everything is shut unless a rule below opens it |
| `games/$code` `.read: true` | Anyone with the code or QR link can watch. No account needed |
| (no read on `games`) | Nobody can download the list of every game |
| `games/$code` `.write` | You must have the hidden scorer ID. The code must look like a real app code (5 characters, no I, L, O, 0 or 1). You can create a new game, or change or end a game only if its `o` is your ID |
| `.validate` hasChildren | A save must include `s`, `t` and `o` |
| `s` | Must be text, not empty, at most 300,000 characters. A full 50-over match with two custom logos is about 115,000 |
| `t` | Must be a number, not in the future |
| `title` | Optional text, at most 500 characters |
| `o` | Must be the ID of the phone doing the save, so nobody can create a game in someone else's name |
| `$other: false` | No extra fields, so the database can't be used to store files |

Ending a game (delete) is allowed only for the owner. Shape checks don't apply to a delete.

## Known limits

- Clear browser data, or switch phone, mid-game and that phone loses control of the code. Create a new live game.
- Games made under Test Mode have no owner, so nobody can change them after the rules go live. Publish when no game is live.
- Someone determined could still make many anonymous IDs and many games of up to 300 KB each. On the free Spark plan that can't cost money, but filling the 1 GB limit would stop live sync. Firebase App Check is the next step if it ever happens.

## Simulator checks (Firebase Console > Realtime Database > Rules > Rules Playground)

| Type | Location | Authenticated | Data | Expect |
|---|---|---|---|---|
| Read | `/games/ABC23` | Off | | Allowed |
| Read | `/games` | Off | | Denied |
| Set | `/games/ABC23` | On, anonymous, UID `alice` | `{"s":"{}","t":1,"o":"alice"}` | Allowed |
| Set | `/games/ABC23` | On, anonymous, UID `alice` | `{"s":"{}","t":1,"o":"bob"}` | Denied |
| Set | `/games/ABC23` | Off | `{"s":"{}","t":1,"o":"alice"}` | Denied |

The full test suite is `tests/rules/rules.test.mjs`. It runs in GitHub Actions on every pull request that touches the rules.
