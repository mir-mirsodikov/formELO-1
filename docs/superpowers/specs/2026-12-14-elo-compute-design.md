# ELO Compute: Design

Status: draft for approval. Date: 2026-12-14.
Parent: `2026-12-13-f1-ratings-design.md` (this doc narrows its ratings model
into a first buildable slice). Math: `docs/elo-and-teammate-math.md`.

## Intent and why

The ingest pipeline has collected all 23 rounds of 2026, but nothing turns
them into ratings, so there is nothing to chart. The site's headline charts
(rating over time, driver versus car) all need driver and team ratings. This
slice builds the compute step: read the stored races, replay them in order,
write ratings to `data/derived/`. Charts are a separate, later project that
reads those files.

The reader is someone interested in F1 statistics. The numbers must be explainable
and checkable, so the design favours a small, tested model and an honest
backtest over a clever one.

## Goals, non-goals, anti-goals

Goals:
- Driver and team ratings after every race, from a driver-plus-team model
  (math doc section 3).
- A backtest (log-loss, Brier, against the coin-flip baseline) that decides K
  and the scale, and is reported, not hidden.
- Deterministic output: same files in, same files out.
- Runs in the existing GitHub Actions workflow after ingest.

Non-goals (this slice):
- Uncertainty bands, "provisional" labels, between-season reversion. The output
  carries per-entrant race counts so the UI can label provisional later.
- Teammate statistics, extras (positions gained, DNF rate), sprint sessions.
- Any chart or page. Any change to ingest.

Anti-goals:
- Publishing ratings from a partial season.
- Tuning parameters on the same 23 races and presenting the score as if it
  were out-of-sample.
- Claiming the driver/car split is well identified. In one season, drivers are
  pinned only relative to their teammate.

## Approaches

- **A. Single rating per driver first.** Smallest and easiest to verify, but
  cannot separate driver from car, so it does not support the driver-versus-car
  chart.
- **B. Driver plus team split from the start (chosen by the project owner).**
  The spec model. Risk: weakly identified with one season and few driver
  swaps. Mitigation: the backtest harness is part of this slice, so the split
  is judged by log-loss, not assumed to help.
- **C. A, then B, then bands.** Safest order but more than the owner wanted
  for this slice.

## Constraints

- Input is `data/races/{year}/{round}.json` and `data/seasons/{year}.json`
  (types in `lib/ingest/types.ts`). Reuse the readers in `lib/ingest/store.ts`
  where they fit.
- TypeScript, vitest, run via `tsx` like `scripts/ingest.ts`. No new runtime
  dependencies.
- Next.js code is out of scope here, so the `AGENTS.md` Next.js warning does
  not apply to this slice. It applies when the charts are built.

## Design

### Layout (my proposal; builder may adjust)

```
lib/ratings/matchups.ts   result rows -> ordered entrants -> pairwise scores
lib/ratings/model.ts      expected score, race update, replay over rounds
lib/ratings/backtest.ts   predict-then-update scoring, parameter search
lib/ratings/*.test.ts
scripts/compute.ts        read data, replay, write data/derived/
data/derived/ratings.json
data/derived/backtest.json
```

### Matchups (from the spec, restated)

Per race, entrants are the result rows with status other than `dns`.
For a pair (i, j), S_ij is:
- classified vs classified: by `position`.
- classified vs lapped or dnf: the classified driver wins (S = 1).
- lapped vs lapped: fewer `lapsDown` wins; equal is a draw (0.5).
- lapped vs dnf: lapped wins. A lapped driver finished; a DNF did not.
- dnf vs dnf: draw (0.5). The lap retired on is not used.

DNF cause is never used (not available for 2024 onward).

### Model

Each entrant has a driver rating D and each team a rating T. Both start at
1500. Performance P_i = D_i + T_team(i). The constant offset cancels in every
expected score, so it has no effect.

For a race with N entrants:
1. E_ij = 1 / (1 + 10^((P_j - P_i) / scale)), scale = 400 initially.
2. r_i = (1/(N-1)) * sum over j != i of (S_ij - E_ij).
3. Team shared surprise: rbar_T = mean of r_i over team T's entrants in that
   race. Driver unique surprise: d_i = r_i - rbar_T.
4. D_i += K_driver * d_i. T_T += K_team * rbar_T.

Cases (my calls):
- **Mid-season driver swaps:** the team mean uses only the drivers who raced
  that round, so a swap needs no special code.
- **One entrant for a team in a race** (teammate DNS or a one-car entry): there
  is no teammate to net out, so treat the missing teammate as having surprise
  0. Then rbar_T = r_i / 2 and d_i = r_i / 2: the driver and the team each get
  half the surprise, at their own K. Decided with the project owner (the
  driver must still be updated); the even split is my call. In 2026 this
  affects 4 team-races (rounds 1 and 2), so the backtest will show it is
  immaterial. With two entrants nothing changes.
- **Same driver, new team:** the driver keeps D and joins the new team at that
  team's current T. New entrants start at 1500.
- **Multiple seasons:** replay loops over seasons from `startYear`. No
  reversion yet; ratings carry over unchanged. The loop structure leaves room
  to add reversion later.

### Parameters and backtest

Parameters: `kDriver`, `kTeam`, `scale`. Initial guess K = 20 each, scale 400,
as starting points only.

The backtest replays all races. Before each race it predicts every pairwise
result with current ratings, scores the predictions, then applies the update.
It reports log-loss and Brier over all pairs, the coin-flip baseline (ln 2 =
0.693), and the same scores for a single-rating variant (team rating pinned
at 1500) so the split can be seen to help or not.

Race 1 is predicted at 0.5 for everyone (all ratings equal). Score with and
without it and say which is reported. The headline `split` score includes
round 1 (`includesRound1: true`) and `splitExclRound1` is reported beside it.
Parameter selection, however, scores every setting without round 1
(`selectionExcludesRound1: true`), because round 1 is 0.5 whatever the
parameters and only dilutes differences between settings.

The single-rating variant is tuned separately by the same search. kTeam is
irrelevant to it, so only kDriver and scale are searched (4 x 3 = 12 settings,
kTeam fixed at the first grid value). `backtest.json` reports the `single`
scores at the single variant's own chosen parameters (`singleParams`), not at
the split model's.

A coarse grid search over `kDriver`, `kTeam` and `scale` picks the published
parameters. This is in-sample on 23 races, so `backtest.json` labels it
in-sample and the methodology page must say so. To limit overfitting: a
coarse grid, and prefer the simplest setting within a small tolerance of the
best score (my call; builder picks the tolerance).

### Output (shape is the builder's; these fields are required)

`ratings.json`:
- `params`: the chosen parameters and `startYear`.
- `rounds`: for each replayed round in order: year, round, raceName, date.
- `drivers` and `teams`: per entrant, the series of rating after each round
  they raced (with year and round), and a final rating and races-raced count.
- `generatedFrom`: first and last round included, so a reader can see what
  the numbers cover.

`backtest.json`: parameters searched, log-loss and Brier for the chosen
setting, for the single-rating variant, and for the 0.5 baseline; flagged
in-sample.

Write files with the same "skip if unchanged" approach as `store.ts` so the
workflow commits only real changes. Ratings are rounded to a fixed number of
decimals so float noise does not cause diffs.

### Completeness gate

Compute writes `data/derived/` only if the stored rounds are complete, with no
clock dependence. For every season year from `startYear` to the latest season
file, a season that is not the latest must have every listed round stored (a
missing season file in the range is reported as round 0). The latest season
only needs every listed round with a round number at or below the highest
stored round of that season: gaps below the last stored round are missing,
rounds after it are not required, because the season file lists the whole
calendar while ingest stores only races already run. If the latest season has
no stored rounds it contributes nothing and requires nothing. Otherwise compute
exits successfully without writing and logs what is missing. This keeps a
half-finished backfill from producing a misleading chart, keeps the last
complete files in place, and lets a season in progress publish ratings for the
races run so far.

### Workflow

Add `npm run compute` (tsx `scripts/compute.ts`) after `npm run ingest` in
`.github/workflows/update.yml`. Two commit steps, so ingested data is never
lost when compute fails: after ingest, a step stages only `data/races` and
`data/seasons` (message `data: update from f1api`); then compute runs; then a
second step stages only `data/derived` (message `data: update ratings`). Each
step is a no-op when `git status --porcelain` for its paths is empty, and each
pushes. Compute failure fails the run, after the ingest commit has been pushed.

### Tests

- Matchup ordering: classified, lapped (including equal `lapsDown`), DNF, DNS
  skipped, DNF vs lapped. Use the existing fixture
  `tests/fixtures/race-2026-1.json` plus small hand-built rows.
- Expected score: equal ratings give 0.5; a 100-point gap gives the value in
  the math doc.
- Reproduce the three-driver worked example in math doc section 2 (single
  rating, K = 20: changes -14, +10, +4).
- Sum of r_i over a race is 0, and within each two-entrant team the d_i sum
  to 0. (A solo entrant is the exception: d_i = r_i / 2 by design.)
- A swap case behaves as described above. A one-entrant-team case gives the
  driver r_i / 2 and the team r_i / 2 (use rounds 1 and 2 of 2026 as real
  examples).
- Determinism: computing twice gives byte-identical output.
- Completeness gate: a missing round means nothing is written.

## What the builder decides

The final parameter values and grid; the tolerance for preferring the simpler
setting; file field names and rounding; whether `matchups.ts` and `model.ts`
stay separate files; how to reuse `store.ts`.

## Open risks

- With one season, driver and team components trade off against each other.
  Teams that never swap drivers cannot have driver quality separated from car
  quality except through the within-team gap. The output is a defensible
  estimate, not a clean decomposition. The methodology page must say so.
- Lapped finishers: the spec follows the API even when the official
  classification dropped a driver for completing under 90% of the distance.
  This is a known mismatch with official results.
- Results on the real 2026 data (23 races, 5,194 pairwise predictions,
  in-sample): split log-loss 0.5347, single-rating 0.5353, coin flip 0.6931.
  The single variant is tuned separately (its own best is kDriver 40, scale
  200, kTeam fixed at 5), so it is now almost level with the split model: the
  split wins by only 0.0007, well inside the 0.002 tolerance. Both beat the
  coin flip clearly; the data do not show the driver/car split improving
  predictions over a single rating. Selection scores settings without round 1.
  On that basis the unconstrained best (kDriver 20, kTeam 40, scale 200,
  0.5275 without round 1) is interior in kDriver but sits on the edge of the
  grid in kTeam (maximum 40) and scale (minimum 200). The top four split
  combinations are all kTeam 40 and scale 200 (0.5275 to 0.5287, kDriver 20,
  10, 40, 5). The single variant's best sits on two grid edges (kDriver 40
  maximum, scale 200 minimum). So the true optimum is probably outside the
  grid for both. The grid was not widened.
- The chosen parameters are kDriver 5, kTeam 40, scale 200 (the tolerance rule
  picked the smaller kDriver over the best 20). The chosen kDriver of 5 is the
  lower edge of the grid (5, 10, 20, 40), and kTeam and scale are on grid edges
  as above, so the search may not have found the true minimum. The grid has not
  been widened.
- Driver ratings barely leave 1500 (final range about 1493 to 1507) because the
  team term carries most of the signal in a single 23-race season. Team ratings
  span about 1370 to 1619. Mercedes is the top team (1618.6, then Red Bull
  1598.0 and McLaren 1595.9), but driver ratings are not a reliable ordering:
  Antonelli is first among drivers (1507.5) while his teammate Russell is near
  the bottom (1492.5).
