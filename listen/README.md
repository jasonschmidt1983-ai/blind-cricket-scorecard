# NCIC Listen Mode — demo build

Spoken scores for blind cricket, read from PlayHQ. Practice games are at
`?demo` or `?game=act-nsw`. Follows the plan at
`~/workspace/your_files/playhq-listen-mode-build-plan.md`.

## Run the demo

Open `index.html` in any browser (double-click works; no server needed).
Pick a game, tap **Listen**, and the simulated match is read aloud:
short score lines for runs, fuller calls for wickets, milestones, end
of over, innings break and result. **Just the scores** is ticked by
default. Untick it to hear the filler rotation (trivia, jokes and score
recaps) in quiet gaps. The game page also shows the full scorecard. **Settings**, top right, holds picture and sound. Picture sets the colours
(team, dark, high contrast) and text size. **Big board** enlarges the
text and keeps the screen awake.

Practice games are sped up: polls every 4 seconds. They rarely go quiet, so
the filler plays at the innings break, about 3 minutes in, and stops at the
result. `?game=act-nsw&at=break` starts just before that break. Settings are at the top of
the script in `index.html`. PlayHQ games poll once a minute.

Deep link: `index.html?game=act-nsw` opens straight into that game's
listen view — this is what the ground/tent QR codes will point to.

## Files

- `index.html` — game list + listen view, polling, speech wiring.
- `listen-engine.js` — pure diff-and-speak logic: turns consecutive
  feed summaries into structured events + announcements;
  `SpeechQueue` guarantees speech never overlaps and the score always
  cuts filler off.
- `pair-voice.js`: Russo and Bruce. Turns an event into recorded phrases
  and plays them. The phone voice covers the rest.
- `voice/russo`, `voice/bruce`: one MP3 per phrase, 4.6 MB in all. The page
  fetches only the ones a line needs.
- `mock-feed.js` — simulated PlayHQ feed (see mapping below).
- `scorecard.js` — draws the ball, ring and the batting and bowling tables.
- `img/ball.webp` — 3D ball rendered in Blender. Plain, no holes: check against a real one.
- `fonts/` — Atkinson Hyperlegible Next and Archivo, SIL Open Font License.
- `real-feed.js` — PlayHQ feed: draw, results and scores via the proxy.
- `filler.js` — trivia, jokes and the gap controller. Bruce tells the jokes; Russo
  asks the trivia and Bruce answers. `RECORDED` says how many questions have
  recorded answers. Fake ads are on hold: in the file, never played.
- `proxy/` — key proxy (live on Cloudflare) and a script to test one game ID.
- `tests/run-tests.js`, `tests/real-feed-tests.js` — headless tests, run
  with `node`. No network or key needed.

## How the mock feed maps to the real API

Both feeds expose the same interface; the page only ever calls:

- `Feed.getGames()` — games with score lines for the list.
- `Feed.getSummary(gameId)` — `{ ok, summary }` for one game.
- `Feed.tick()` — mock only; a no-op in production.

The real feed is `real-feed.js`. It reads PlayHQ through `proxy/worker.js`,
which holds the key, and turns the reply into the same summary shape.
Its `tick(id)` fetches and returns a promise.

Blind cricket totals: PlayHQ records B1 batters' doubled runs in the
team total. The page announces totals exactly as recorded and never
recalculates.

## PlayHQ feed: what we know (checked 23 Dec 2026)

- The key works. It covers "Cricket Australia State Competitions", which
  includes the NCIC draw, results and full scorecards.
- **It is not a ball-by-ball feed.** PlayHQ says so, and its
  replies are marked to be reused for up to 5 minutes. The page says
  "It may be a few minutes old".
- **Not yet known:** whether a score changes at all during play. The first
  chance to test is a match on 4 January 2027.
- PlayHQ does not say who is on strike, so batter milestones and "not out"
  scores are only heard in the practice games.
- In a rain-reduced chase no target is announced, because PlayHQ does not
  send the adjusted one.
- Game links need the full game ID. The short code in a PlayHQ web address
  is refused (HTTP 400).

## Switching the feed on or off

`PLAYHQ_PROXY_URL` in `index.html` holds the proxy address (see
`proxy/README.md`). Empty it to put every visitor back on practice games.

Still to do:

1. Watch a real match and confirm the score moves before promising anyone
   in-play scores.
2. Print QR codes per game pointing at `?game=<full game id>`.

## Voices: Russo and Bruce

**Russo** calls the ball and gives the score. **Bruce** adds a short comment
and the runs needed. Example:

> Russo: "Four!" Bruce: "Beauty! They'll take that." Russo: "44, for 2."

- Russo reads chases over 100 runs or 60 balls, and targets over 100, from
  his score numbers. Bruce does the rest.
- Bruce only says what the score proves. PlayHQ doesn't say how a shot was
  played, so he never describes one.
- **Settings, Sound, Voice**: the pair, the pair without comments, or the phone
  voice only. Saved on the device. The speaking speed slider changes them all.
- **The phone voice says, as its own line at the end:** who is out, who made
  fifty or a hundred, and chases or targets over 260.
- **The phone voice reads the whole line for:** scores over 260, unusual
  results (forfeit, super over, rain-adjusted), teams with no recording, and
  any line whose recordings don't arrive within 2.5 seconds.
- **On screen only:** part overs, the required rate, and the batter's score at
  the end of an over.

Made on 24 December 2026 with ElevenLabs, model `eleven_v4`, on the free plan:
non-commercial use, credit required (the credit is in Settings). Voices:
"Russo - Dramatic Australian TV" and "Aussie Bruce". No player names were sent.

Russo's "need", "from", "balls" and "to win" were added on 26 December 2026.
The jokes and trivia were added on 31 December 2026. Trivia 11 to 20 have
Russo's questions but not yet Bruce's answers, so the phone voice reads those.

The scorer app still uses Scotty (`voice.js` in the main folder). Nothing in
listen mode changes it.

## Landing page

- **Main game**: a live game, else the next one with a countdown, else the latest
  result.
- **Follow a state** filters the draw. The choice stays on the device
  (`bc-listen-follow`). Finals with no teams yet always show.
- Live games come first. Finished games keep their runs, and move under Results
  the next day. PlayHQ's list gives runs only, so wickets are on the scorecard.
- **Hear today's games** reads one day of the draw in the phone voice.
- State logos (`img/logo-*.webp`) are the ones PlayHQ holds for each state
  association. They belong to those associations. The project owner reports
  permission was given by phone (recorded 25 December 2026). Not yet in writing.

## Music: "Summer of Cricket"

`music.js` plays a short sting before the voice for a four, six, wicket and
end of over, and the title when listening starts and for fifties, hundreds
and results. Ordinary runs have no music. In the default setting a quiet bed
carries on under the commentators. It always fades out for the phone voice.

- **Settings, Sound, Music**: TV sound, stings only, or no music. Saved on the device.
- Repeat, and a second tap on Listen for the same game, go straight to the score.
- If the music hasn't loaded or the phone blocks it, the voice speaks at once.
- If a call or a locked phone freezes a recording, or a line never reports its
  end, the page moves on after a few seconds so the next score is still read.
- The screen stays on while listening. A phone locked by hand can still pause
  the scores until the page is opened again.
- iPhones are asked to play the recordings even with the silent switch on.
  Not yet tested on a real iPhone.
- The title delays the first word by about 4.6 seconds, a four by 1.5, a six
  by 3.3, a wicket by 2.2 and the end of an over by 0.9. "No music" removes this.

**My opening music (hidden):** open the page once with `?mymusic=1` to show a file
picker in Settings, Sound. The chosen file replaces the title when listening
starts, for up to 6 seconds. It stays in that browser's storage: it is never
uploaded, shared or put in this repo. We don't own the rights to music added this
way, so it is for private listening only. `?mymusic=0` hides the picker and
deletes the file.

All the music in this repo is original. Don't add a broadcaster's theme or any other recording
without written permission recorded here. It was rendered from CC0 (public domain) recordings:
[VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) for the
orchestra and [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums)
for the kit. The render script is not in this repo.

## Reliability behaviour (already built)

- Feed failure: page shows "Waiting for score update", keeps the last
  score on screen and repeatable; announces reconnect only if the feed
  was down past the threshold.
- Polling pauses while the page is hidden (except Big board) and
  catches up with one announcement on return.
- Speech never overlaps; a newer score replaces a pending older one;
  filler stops the instant a score change arrives.
- Fallback if no key arrives: the community scorecard's spectator mode
  still gives spoken scores for ACT games with a volunteer scorer.

## Watch on YouTube

Each real game and the draw link to Cricket Australia's live streams.
`WATCH_URL` in `index.html` holds the address. Swap it for the 2027 NCIC
playlist once Cricket Australia puts one up, or empty it to hide the link.
Practice games and the big board don't show it.
