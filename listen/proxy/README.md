# PlayHQ key proxy

Holds the PlayHQ API key so it never appears in the public listen page.

**Status: live** at `https://playhq-scores.jasonschmidt-1983.workers.dev`
since 23 Dec 2026. Changing `worker.js` here does not update it: paste the
new code into Cloudflare and deploy.

## What it does

- `GET /games`: draw and results for the allowed grades.
- `GET /games/:id/summary`: one game's score, only if it is in an allowed grade.
- Anything else is refused without calling PlayHQ.
- Sends only what the page shows or reads out. Names are sent only for
  players who have batted or bowled, and never for players PlayHQ hides.
- Asks PlayHQ at most about once a minute per game, however many listen.
- Only blindcricket.com.au and the scorecard's GitHub address can read it from a browser.

## Deploy (Cloudflare Workers)

1. Create a Worker and paste in `worker.js`.
2. Settings, Variables and Secrets: add `PLAYHQ_API_KEY` as a **secret**.
   Never put the key in a repo, a page, a chat or an issue.
3. Open `https://<worker>/games`. It should list the NCIC draw.
4. Put the worker address in `PLAYHQ_PROXY_URL` in `../index.html`.

## Settings

| Name | Needed | Purpose |
|---|---|---|
| `PLAYHQ_API_KEY` | Yes, secret | The key PlayHQ issued |
| `GRADE_IDS` | No | Comma separated grade IDs. The default is the two NCIC 2026/27 blind and low vision grades. IDs change every season. |
| `ALLOW_ORIGIN` | No | Websites allowed to use the proxy, comma separated. The default is blindcricket.com.au and the scorecard's GitHub address. |

If the key leaks, ask PlayHQ to reissue it and update the secret. The page
needs no change.
