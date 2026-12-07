# AGENTS.md: blind-cricket-scorecard

Current as of 2026-12-08. This repo is Jason's community blind cricket scorer.
Live: https://jasonschmidt1983-ai.github.io/blind-cricket-scorecard/

## Read the brain first

Jason's shared brain holds the rulebook, project state and gates for both of
his AIs (Claude Code and Donut).

- Brain repo: https://github.com/jasonschmidt1983-ai/ui-ux-pro-max-skill
  (a rename to `the-brain` was deferred by Jason on 2026-12-08; GitHub
  redirects the old address after a rename, so this link keeps working)
- Local clone: look for a sibling folder named `ui-ux-pro-max-skill` or
  `the-brain` next to this repo. Read its `AGENTS.md` and `HOME.md` first,
  then `context/scorecard-core-idea.md`, `context/accessibility.md` and
  `context/projects.md` (scorecard section), and run
  `checklists/before-building.md`.
- If the brain plugin is installed, use the `brain` skill at the start of
  the task and the `brain-log` skill at the end.
- If no brain clone is available, follow the guardrails embedded below,
  and ask Jason for the brain path before relying on any decision that
  lives in the brain. Do not guess it.
- Current state (open pull requests, trial status, key status) lives in
  the brain, not in this file. Verify anything older than 30 days before
  acting on it.

If this file and the brain disagree, the stricter guardrail wins for this
repo, and the brain gets corrected with a log entry.

## The core idea (never break this)

Jason, 2026-12-06: "The point of this app is that anyone anywhere can pick
it up without the difficulty of having everyone registered in play hq."

- No accounts or registration to score or to watch.
- No PlayHQ dependency inside the scorer. PlayHQ stays the scorer of
  record at NCIC; the listen mode only reads the PlayHQ feed aloud.
- Works offline. Minimal setup for a new scorer.
- Match reports are copy-text only, through the "Copy match summary"
  button. No CSV export, no file download, no print.
- Spectator mode works with no authentication. That is the design, not
  a bug.
- Rain target (D/L Standard Edition) is off by default and labelled an
  estimate.
- Accessibility by ear as well as by sight. Spoken output is a
  first-class feature, not an extra.

## The gate: before any change moves

Before any code change, branch push, pull request, demo or external send
on the scorecard or listen mode, run the `scorecard-gate` skill:

1. Show Jason a short checklist against the guardrails above, naming the
   exact artifact or link.
2. State what was actually tested and what remains untested. Real phone
   audio and screen reader behaviour count as untested until a person
   has tried them on a phone.
3. State the exact cost first if anything paid is involved (voice
   generation, hosting, tools). The default is free. Voice is Scotty's
   recorded clips plus device speech; no paid voice generation without
   Jason's explicit approval and a credit estimate first.
4. Wait for Jason's explicit yes naming that action. A general "go
   ahead" on the project is not a yes to push, merge or send.

Listen mode facts that shape the gate: Kurt Miegel (Cricket Australia,
runs NCIC) approved NCIC use only if scorers do nothing different and it
costs nothing. Listeners use a phone browser link with internet. No app,
no login.

## Skills for this repo

- `scorecard-gate`: every scorecard or listen-mode change, push, demo
  or send.
- `ponytail`: smallest complete change. No unrequested abstractions.
- `unslop`: when a screen looks AI-generated or Jason asks for polish.
- `brain` and `brain-log`: load context at the start, log at the end.
- `humanizer`: prose that sounds AI-written. Emails still follow
  `natural-australian-email`.

## Testing

- Drive a full scoring flow in a real browser before Jason sees it:
  start match, score balls, wicket, over change, innings break. Confirm
  the spectator view updates and spoken lines match the score.
- Playwright MCP (brain `mcp/playwright.md`): act on accessibility
  snapshots first, screenshot for design checks. Keep
  `browser_run_code_unsafe` off.
- Test offline behaviour and the no-account spectator path every time
  scoring or sync code changes.
- Real phone audio and screen reader checks need a person with a phone.
  List them as untested until that happens.
- Filler content (trivia, jokes, fake ads) must stop the moment the
  score changes, and the "just the scores" toggle must silence it.

## Standing rules (summary, brain AGENTS.md wins)

- Show Jason the exact draft, artifact or link before any external
  send, post, push, purchase or sign-up. Wait for an explicit yes
  naming that action.
- State the exact cost before paid generation, purchases or sign-ups.
  Default is free.
- Verify before asserting. Read the branch, pull request or live page
  back before reporting anything as done.
- Include a link with every recommendation, and a picture where
  possible. Jason is dyslexic and visual. Text stays clear, direct and
  quick to skim.
- Australian spelling, plain English, active voice. No em dashes in
  emails.
- Names exactly: Mathew Kent, Sherrie Harris, Courtney Webeck.

## After the work

Verify the result by reading it back, report only the confirmed state,
then log it in the brain with `brain-log`: update
`context/projects.md`, add a dated `log/` entry, refresh `HOME.md`.
