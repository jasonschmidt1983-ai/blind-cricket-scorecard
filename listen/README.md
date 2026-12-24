# NCIC Listen Mode — demo build

Spoken scores for blind cricket, read from PlayHQ. Practice games are at
`?demo` or `?game=act-nsw`. Follows the plan at
`~/workspace/your_files/playhq-listen-mode-build-plan.md`.

## Run the demo

Open `index.html` in any browser (double-click works; no server needed).
Pick a game, tap **Listen**, and the simulated match is read aloud:
short score lines for runs, fuller calls for wickets, milestones, end
of over, innings break and result. **Just the scores** is ticked by
default. Untick it to hear the filler rotation (trivia, jokes, score
recaps, fake ads) in quiet gaps. The game page also shows the full scorecard. **Display** sets the colours
(team, dark, high contrast) and text size. **Big board** enlarges the
text and keeps the screen awake.

Practice games are sped up: polls every 4 seconds, filler after about
25 seconds of quiet. Settings are at the top of
the script in `index.html`. PlayHQ games poll once a minute.

Deep link: `index.html?game=act-nsw` opens straight into that game's
listen view — this is what the ground/tent QR codes will point to.

## Files

- `index.html` — game list + listen view, polling, speech wiring.
- `listen-engine.js` — pure diff-and-speak logic: turns consecutive
  feed summaries into structured events + announcements;
  `SpeechQueue` guarantees speech never overlaps and the score always
  cuts filler off.
- `voice.js` — Scotty's recorded clips (copied from the scorecard
  repo; ElevenLabs, non-commercial use).
- `scotty-voice.js` — Scotty segment builder + player: assembles
  announcements from clips where the clip set allows and falls back to
  device speech (en-AU) for the rest.
- `mock-feed.js` — simulated PlayHQ feed (see mapping below).
- `scorecard.js` — draws the ball, ring and the batting and bowling tables.
- `img/ball.webp` — 3D ball rendered in Blender. Plain, no holes: check against a real one.
- `fonts/` — Atkinson Hyperlegible Next and Archivo, SIL Open Font License.
- `real-feed.js` — PlayHQ feed: draw, results and scores via the proxy.
- `filler.js` — trivia/jokes/fake ads + rotation and gap controller.
  **Draft content: Jason to approve before Ballarat.**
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

## Voice: Scotty

One voice per line. **Scotty** (the recorded voice from the scorecard)
says every call and score total in one go. The device voice (Australian
English) never cuts into the middle of a score. It reads separate lines
for the words Scotty has no clips for. After the opening music Scotty
gives the score first, then the device voice says who is batting. A voice selector on the page
switches between Scotty and device-only. The speaking speed slider
drives both.

**What Scotty says** (46 clips in `voice.js`):

- Event calls: four (`c4`), six (`c6`), wicket, end of over
  (`overdone`), fifty up, hundred up, innings over.
- Every score total, 0 to 999: "148 for 8".
- Completed overs, from 2 up: "20 overs".

**What the device voice says, as its own line:**

- Welcome (with the batting team), second innings and result lines.
- Batter names: "Roles out for 20", "Roles 35 not out".
- Chase maths ("need 55 from 48 balls, required rate 6.88").
- All filler content (trivia, jokes, fake ads, recaps).

**Shown on screen but not spoken by Scotty:** the team name on each
score, part overs ("6.3 overs", no "point" clip) and "1 over".

Example wicket announcement:
`[Scotty: "wicket, 40 for 3"] {device: "Roles out for 20."}`

If `voice.js` is missing or fewer than 40 clips decode, the page
falls back to device voice for everything and says so in the voice
status line. Unused clips (`wide`, `noball`, `dot`, `duck`, `penalty`,
`bye`, `legbye`) are ready if the PlayHQ feed ever supplies
last-ball detail.

**Extra clips to record for a pure-Scotty experience** (same voice,
one word or short phrase each; full list with keys in
`scotty-voice.js` → `CLIPS_TO_RECORD`):

1. Team names: ACT, New South Wales, Victoria, Queensland, South
   Australia, Western Australia, Tasmania, Northern Territory.
2. `point` (for 6.3 overs and required rates), `over` (singular).
3. Chase words: `need`, `from`, `balls`, `required rate`.
4. Wicket/batter words: `out for`, `not out` (batter names still
   need device voice, or per-player name clips for each squad).
5. Result words: `finished on`, `to win`, `won by`, `runs`, `wickets`.
6. Lines: `Now listening to`, `versus`, `Second innings under way`,
   `Score feed reconnected`, `Waiting for score update`.
7. Filler stings: `Trivia time`, `Score recap`.

## Music: "Summer of Cricket"

`music.js` plays a short sting before the voice for a four, six, wicket and
end of over, an opening when listening starts, and the title for fifties,
hundreds and results. Ordinary runs have no music. In the default setting a quiet bed
carries on under Scotty. It always fades out for the phone voice.

- **Sound settings, Music**: TV sound, stings only, or no music. Saved on the device.
- Repeat, and a second tap on Listen for the same game, go straight to the score.
- If the music hasn't loaded or the phone blocks it, the voice speaks at once.
- The opening delays the first word by about 4.4 seconds, a four by 1.5, a six
  by 3.3, a wicket by 2.2 and the end of an over by 0.9. "No music" removes this.
- Scotty's clips are evened out in loudness and trimmed as they play. `voice.js` is unchanged.

**Opening (`start.mp3`):** a 5-second cut from a track supplied by the project
owner, who confirms it can be used. The source and licence are not recorded
here yet. To remove it, point `welcome` at `title` in `cueFor`.

**Everything else** is original. It was rendered from CC0 (public domain) recordings:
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
