# NCIC Listen Mode — demo build

Spoken live scores for blind cricket, built and tested against a mock
PlayHQ feed so it works the day an API key arrives. Follows the plan at
`~/workspace/your_files/playhq-listen-mode-build-plan.md`.

## Run the demo

Open `index.html` in any browser (double-click works; no server needed).
Pick a game, tap **Listen**, and the simulated match is read aloud:
short score lines for runs, fuller calls for wickets, milestones, end
of over, innings break and result. **Just the scores** is ticked by
default. Untick it to hear the filler rotation (trivia, jokes, score
recaps, fake ads) in quiet gaps. **Team tent mode** enlarges the
text and keeps the screen awake.

Demo timing is sped up: polls every 4 seconds, filler after about
25 seconds of quiet. Production values are in comments at the top of
the script in `index.html` (poll 18s, filler after about 3 minutes).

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
- `filler.js` — trivia/jokes/fake ads + rotation and gap controller.
  **Draft content: Jason to approve before Ballarat.**
- `proxy/` — serverless key-proxy scaffold and slug test script.
- `tests/run-tests.js` — headless test suite (`node tests/run-tests.js`).

## How the mock feed maps to the real API

Both feeds expose the same interface; the page only ever calls:

- `Feed.getGames()` — games with score lines for the list.
- `Feed.getSummary(gameId)` — `{ ok, summary }` for one game.
- `Feed.tick()` — mock only; a no-op in production.

Real PlayHQ call: `GET https://api.playhq.com/v2/games/:id/summary`
with headers `x-api-key` and `x-phq-tenant: ca`, made through the proxy
so the key stays server-side. The real feed module fetches
`{PROXY_URL}/games/:id/summary` and normalises the response into the
summary shape documented at the top of `mock-feed.js` (batting team,
runs, wickets, balls, striker, target, status, result). The listen
engine consumes only that shape, so nothing else changes.

Blind cricket totals: PlayHQ records B1 batters' doubled runs in the
team total. The page announces totals exactly as recorded and never
recalculates.

## Go live when a key arrives

1. **Settle the slug question:** `PLAYHQ_API_KEY=xxxx node proxy/test-slug.js <game-centre-slug>`.
   Slugs OK → use slugs in the fixture list. 404 → use numeric game
   IDs. 401/403 with a club key → the Cricket Australia tournament key
   is required.
2. **Deploy the proxy** with the key as a secret (see `proxy/README.md`).
3. **Write the real feed module** (`real-feed.js`) implementing the
   three functions above against the proxy, normalising PlayHQ's
   response into the documented summary shape. Fixture list: hard-code
   each day's game IDs/slugs each morning from the draw (takes minutes),
   or list via API if the key supports it.
4. **Swap one line** in `index.html`: `var Feed = window.MockFeed;` →
   `var Feed = window.RealFeed;` and load `real-feed.js` instead of
   `mock-feed.js`.
5. **Set production timings:** `POLL_MS = 18000`,
   `FILLER_IDLE_MS = 180000`, `FEED_DOWN_ANNOUNCE_MS = 60000`.
6. **Trial at Thursday training** with B1 players listening; fix what
   they flag. Then print QR codes per ground and team tent pointing at
   `?game=<id>` links.

## Voice: Scotty

One voice per line. **Scotty** (the recorded voice from the scorecard)
says every call and score total in one go. The device voice (Australian
English) never cuts into the middle of a score. It reads separate lines
for the words Scotty has no clips for. A voice selector on the page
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

## Reliability behaviour (already built)

- Feed failure: page shows "Waiting for score update", keeps the last
  score on screen and repeatable; announces reconnect only if the feed
  was down past the threshold.
- Polling pauses while the page is hidden (except tent mode) and
  catches up with one announcement on return.
- Speech never overlaps; a newer score replaces a pending older one;
  filler stops the instant a score change arrives.
- Fallback if no key arrives: the community scorecard's spectator mode
  still gives spoken scores for ACT games with a volunteer scorer.
