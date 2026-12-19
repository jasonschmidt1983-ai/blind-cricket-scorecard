# Blind Cricket live scorer

A free, ad-free scorer for blind and low vision cricket. One page, no accounts, no app store.

## The core idea

Anyone, anywhere, can pick this up and score a game. Nobody has to be registered in PlayHQ, and nobody has to sign up for anything. A first-time scorer opens the link, taps Squads to enter the two teams, and starts scoring. Community games and NCIC rules are both supported.

- **No accounts.** Scores are saved on the device and the app works offline.
- **No PlayHQ dependency.** It does not read from or write to PlayHQ.
- **No setup.** Everything below is optional and off until someone turns it on.

## What it does

- Ball-by-ball scoring with B1, B2 and B3 rules, extras, wickets, runners and undo.
- Scorecard, bowling figures and a copy-text match summary.
- Live spectator link with a QR code, and optional score alerts.
- Large buttons, high contrast, sunlight mode and text sizes up to 175 percent.
- Sound effects and the recorded Scotty voice, each switchable.

## Graphs

The Graphs tab shows a worm graph (both innings) and a Manhattan graph (runs per over). Nothing is picture-only: each graph is followed by a plain-language summary and an over-by-over table.

## Spoken over summary

Turn on "Speak a summary at the end of each over" in the Accessibility panel. At the end of each over the app says the runs, wickets, bowler and score. It is off by default.

## Rain target (D/L Standard Edition)

Turn on "Show the rain target calculator" in the Accessibility panel, then open the Scorecard tab.

- Uses the Duckworth-Lewis Standard Edition resource table, worked out on the device, offline.
- Shows its working in words and can read it out.
- The target cannot be applied until you tick that both captains have agreed to use it.
- Par is rounded down and 1 is added. Part overs are worked out between whole overs of the table.
- If Team 2 has more resources than Team 1, the average 50-over score (G50, default 200) is used.
- It is guidance for community games, not an official ruling.

## Files

- `index.html` the app
- `sw.js` offline support (bump the cache version when files change)
- `voice.js` recorded voice clips
- `manifest.webmanifest` install-to-home-screen details
- `database.rules.json` Firebase live-game rules (plain-English notes in `database.rules.md`, tests in `tests/rules/`)
