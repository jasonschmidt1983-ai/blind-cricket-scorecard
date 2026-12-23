# PlayHQ key proxy

Holds the PlayHQ API key so it never appears in the public listen page.

**Status: written and tested, not deployed.** Deploying needs Jason's yes.

## What it does

- `GET /games`: draw and results for the allowed grades.
- `GET /games/:id/summary`: one game's score, only if it is in an allowed grade.
- Anything else is refused without calling PlayHQ.
- Sends only what the page reads out. The only player names are batters who
  are out. Players PlayHQ hides are sent without a name.
- Asks PlayHQ at most about once a minute per game, however many listen.
- Only the scorecard's own website can use it from a browser.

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
| `ALLOW_ORIGIN` | No | The website allowed to use the proxy |

If the key leaks, ask PlayHQ to reissue it and update the secret. The page
needs no change.
