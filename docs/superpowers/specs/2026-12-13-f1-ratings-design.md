# F1 Ratings & Teammate Analysis: Design

Status: draft for approval. Date: 2026-12-13.

## Intent and why

A portfolio project for an Associate Developer application at Nate Silver's
Silver Bulletin. The audience reads rating systems and forecasts. The project
should look like that work: ratings with stated assumptions, honest uncertainty,
a methodology page, and a data pipeline that updates itself. It should show
data visualization, statistical care and data engineering in one repo.

Data source: https://f1api.dev (free, no key, 100 requests per 10 minutes).

## What it shows

1. **Driver and team ELO ratings**, as a time series updated after every race.
2. **Teammate head-to-heads.** Teammates share a car, so the gap between them
   isolates the driver. The page shows how big the gap is relative to noise,
   and where the data cannot separate driver from car, it says so.
3. **A few cheap extras:** positions gained from grid to finish, team
   reliability (DNF rate, all causes), and qualifying-versus-race gap.
4. **A methodology page** explaining the model and where it fails.

## Goals, non-goals, anti-goals

Goals: correct, explainable ratings; charts that read well; a pipeline that
runs unattended; a repo that reads well to a reviewer.

Non-goals: live timing, race predictions or betting, user accounts, a
database, full history in v1.

Anti-goals (a failure even if it technically works):
- Ratings shown as bare numbers with no uncertainty or methodology.
- Claiming to separate driver from car more cleanly than the data allows.
- Hammering the API or breaking its rate limit.
- A pipeline that silently publishes wrong numbers after the API changes shape.

## Constraints

- Rate limit: 100 requests per 10 minutes.
- There is no bulk results endpoint. Each race and each qualifying session is
  its own call. `/api/{year}` returns a season's schedule in one call.
- The API lists 50 seasons (1950 to 2026). Spot checks of 2010, 2015 and 2018
  showed complete race and qualifying data.
- This repo is Next.js 16 with React 19 and Tailwind 4. `AGENTS.md` says this
  Next.js has breaking changes: read the relevant guide in
  `node_modules/next/dist/docs/` before writing any Next.js code.
- Data quirks to normalize: birthdays come in mixed formats (ISO and
  dd/mm/yyyy); some lap-time and circuit fields use nonstandard formats. The
  model does not use birthdays, so ingest drops them.
- Race result rows (checked on 2026 rounds 1 to 4): `retired` is always `null`
  and carries no information. Non-finishers have `position: null` and a `time`
  of `DNF (n)` (n = lap retired on) or `+N laps`. No source gives retirement
  reasons for 2024 onward (f1api: no; Jolpica: only "Retired"; OpenF1: no), so
  the model does not use reasons.
- Qualifying rows: drivers knocked out early have `q2` and `q3` as `null`;
  some have all three `null`. `gridPosition` is always present.
- Pages are capped at 30 rows (`limit`, `offset`, `total`). A 2026 field is 22
  drivers, but older seasons can exceed 30, so ingest follows `offset`.
- Sprint results live at `/api/{year}/{round}/sprint/race` and
  `/sprint/qualy`, and return 404 on non-sprint rounds.

## Decisions made with the project owner

- **Approach A:** files in the repo, no server or database.
- **v1 covers the 2026 season only.** The 2026 season is complete (23 rounds).
- **A GitHub Actions workflow does the API requests and computes the results
  and ratings.** It runs on a schedule.
- **The schedule also drives the backfill,** so the data can later extend
  back as far as 1950 without code changes.

## Approaches considered

- **A. Files in the repo, computed in the workflow (chosen).** Ingest writes
  JSON per race, a compute step writes derived JSON, a static Next.js site
  reads it. Cheap, reliable, and git history is an audit trail. Cost: changing
  the model means recomputing everything, which is fast at this size.
- **B. Database behind API routes.** More flexible queries, but more
  infrastructure than a few thousand rows need and it hides the pipeline.
- **C. Compute ELO in the browser.** Lets visitors tweak parameters, but puts
  core logic on the client and is harder to test. Can be added later on top of A.

## Design

### Repository layout (my proposal; builder may adjust)

```
data/config.json          { "startYear": 2026 }
data/seasons/{year}.json  schedule
data/races/{year}/{round}.json   normalized race + qualifying
data/derived/             ratings, teammate stats (written by compute)
scripts/ingest.ts         fetch missing data within a request budget
scripts/compute.ts        read data/races, write data/derived
.github/workflows/update.yml
app/                      the site (reads data/derived at build time)
```

TypeScript throughout, run in CI with a TS runner such as `tsx`.

### Ingest (budgeted and resumable)

- Reads `startYear` from config. Walks seasons from `startYear` to the current
  season in chronological order, fetching the schedule then each completed
  round's race and qualifying results, skipping anything already stored.
  Routes used: `/api/{year}`, `/api/{year}/{round}/race`,
  `/api/{year}/{round}/qualy`. Not used: `/drivers` and `/teams` (the same
  fields are embedded in each result row) and the sprint routes (v1 ignores
  sprint sessions; revisit later). Full 2026 is 1 + 23 + 23 = 47 requests.
- Spends at most about 80 requests per run (my call: under the 100 per 10
  minutes limit with headroom), then stops cleanly. The next scheduled run
  continues. Lowering `startYear` therefore starts a backfill automatically.
- Re-fetches rounds from the last 7 days, because results can change after
  penalties (my call).
- Validates every response against a schema and fails the run loudly on an
  unexpected shape, instead of writing bad data.
- Retries with backoff on 429 and 5xx responses; stops on repeated failure.
- Estimated full backfill from 2010: about 700 requests, so about 9 runs.

### Workflow (my calls)

- Triggers: a cron schedule (hourly; ingest exits in one request when there is
  nothing missing) plus manual dispatch.
- Steps: checkout, install, ingest, compute, commit changes to `main` as the
  actions bot if any file changed. Needs `contents: write`.
- Ratings are published only when every race in `startYear..current` is
  present, so a half-finished backfill never produces a misleading chart.
- Hosting: Vercel's git integration rebuilds the site on each commit. The repo
  should be public (free Actions minutes, and a reviewer can read it).

### Ratings model (my proposal; builder tunes and backtests)

- Every driver and team starts at 1500 when they first appear in the data.
  A driver's expected performance in a
  race is driver rating plus team rating.
- Each race is treated as pairwise matchups between all entrants who started.
  The within-team difference updates drivers (the teammate comparison). The
  shift in a team's combined result updates the team rating. This is what
  lets the model attribute performance to driver versus car.
- Finishing order and DNFs (decided with the project owner). Every DNF counts
  as a loss whatever the cause, because the rating is driver plus car and a
  retirement should cost both. Read each result row as follows:
  - `position` is a number: classified finisher, ordered by position.
  - `position` is `null` and `time` is `+N laps`: lapped finisher, placed after
    all classified finishers, fewer laps down first. This follows the API even
    when the official classification dropped the driver for completing under
    90% of the distance.
  - `position` is `null` and `time` is `DNF (n)` with n > 0: DNF. Loses to every
    finisher and draws with every other DNF (the lap retired on is not used).
  - `time` is `DNF (0)`: did not start. Left out of that race's matchups
    entirely.
- Ratings show an uncertainty band that is wide early and narrows with
  races, and carry a "provisional" label under a minimum number of races.
- Tune K and the DNF treatment by backtesting: how well do ratings before a
  race predict its pairwise results (log-loss)? Report the result on the
  methodology page.

**Recompute from the earliest season, always.** Compute replays every stored
race in chronological order, starting from the earliest season present, with
new drivers and teams entering at 1500. Ratings are never patched in place.
So if the workflow adds 2025 an hour after 2026 was first computed, the next
compute starts from 2025 and 2026 begins from each driver's and team's
end-of-2025 rating, replacing the earlier 2026 numbers. A driver or team that
first appears in a later season enters at 1500 at that point.

**Between seasons (my proposal):** drivers carry their rating over as is.
Team ratings revert part of the way toward 1500 at each season boundary,
because a regulation change can reset how good a car is. The reversion
amount is a parameter the builder backtests; it can be zero.

**Extending history must not destabilize current ratings (cascade control).**
Replaying from an earlier start changes every later rating, so the model must
forget old results fast enough that this is small:
- *Washout test (required):* a test replays the data from two different start
  years (for example 2010 and 2014) and asserts that ratings for the final
  season differ by less than a stated tolerance for drivers who were not racing
  at the earlier start. The tolerance and K are chosen together; if the test
  fails, the model has too long a memory.
- *Burn-in:* config has `startYear` (where replay begins) and `displayFrom`
  (where charts begin, at least one season later). Early seasons warm up the
  ratings and are not shown as results.
- *Stable range:* `startYear` is changed deliberately, not casually, and a
  change is a visible, reviewed commit.
- *Team lineage:* before `startYear` goes back past a team rename, a lineage
  map (for example Toro Rosso to AlphaTauri to RB) is added so a renamed team
  keeps its rating. Without it, backfilling is blocked for those seasons.

**While a backfill is partial,** the site keeps serving the last complete
set of derived files. Ratings switch over only once the whole range is
present, so there are no half-finished charts in between.

**Known limit of v1:** with one season, everyone starts equal and early
ratings are noisy. This is why the model shows uncertainty and why extending
the range backwards is the main future improvement.

### Teammate comparison (my proposal)

For each teammate pair (per lineup, since drivers swap mid-season):
- Race finish head-to-head using the ordering above: a DNF loses to a
  finisher, two DNFs draw, a DNS is skipped.
- Qualifying head-to-head and the gap as a percentage of lap time, using the
  latest session both reached (grid position if times are missing).
- Points and average gap, each with an interval so a 12-10 split reads as
  noise rather than dominance.
- A summary chart: x = team strength, y = driver edge over teammate.

### Site (my proposal)

Overview (current ratings, rating over time), Drivers, Teams, Teammates,
Methodology. Chart library and visual design are the builder's call, using the
`dataviz` guidance; it must support lines with uncertainty bands and labelled
scatter plots, and work in light and dark themes and on phones.

### Quality

- Unit tests for the rating math and the result-row classifier (finisher,
  lapped, DNF, DNS), using small recorded API fixtures.
- Schema validation in ingest (above).
- Compute is deterministic: the same files always give the same output.

## Left to the builder

Rating parameters; the exact minimum-races threshold;
chart library and look; which of the extras to ship first; cron cadence.

## Future (not v1)

Sprint sessions (fetch `/sprint/race` and `/sprint/qualy` only on rounds where
the season schedule has `hasSprint`; decide whether they count as separate
matchups); lower `startYear` to 2010 and then 1950; a team lineage map for renamed teams
(for example Toro Rosso to AlphaTauri to RB); era effects; qualifying-less
early seasons; shared cars in the 1950s; interactive parameters (approach C).
