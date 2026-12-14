# ELO Compute Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Note:** the project owner writes the code themselves; this plan is written to be implemented by them. Steps give signatures, tests and values, not bodies.

**Goal:** Replay the stored 2026 races into driver and team ratings (driver + team model), backtest and tune the parameters, and write `data/derived/ratings.json` and `data/derived/backtest.json`.

**Architecture:** Pure functions in `lib/ratings/` (matchups, model, backtest) wrapped by `lib/ratings/run.ts`, which reads stored rounds, applies a completeness gate and writes deterministic JSON. `scripts/compute.ts` is the CLI entry, run in the existing workflow after ingest.

**Tech Stack:** TypeScript, `vitest`, `tsx`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-14-elo-compute-design.md`. Math: `docs/elo-and-teammate-math.md` (sections 2, 3, 4).

## Global Constraints

- Ratings: driver rating `D` and team rating `T`, both start at 1500. Performance `P_i = D_i + T_team(i)`.
- Expected score `E_ij = 1 / (1 + 10^((P_j - P_i) / scale))`, initial `scale = 400`, initial `kDriver = kTeam = 20`.
- Per race: `r_i = (1/(N-1)) * sum_{j != i} (S_ij - E_ij)`; `rbar_T` = mean of `r_i` over the team's entrants that race; `d_i = r_i - rbar_T`; `D_i += kDriver * d_i`; `T_T += kTeam * rbar_T`.
- Solo team entrant (teammate absent): treat the missing teammate as surprise 0, so `rbar_T = r_i / 2` and `d_i = r_i / 2`.
- Pair outcomes: classified vs classified by `position`; classified beats lapped and dnf; lapped vs lapped by fewer `lapsDown` (equal = 0.5); lapped beats dnf; dnf vs dnf = 0.5; `dns` rows are excluded from the race entirely.
- Output files: `data/derived/ratings.json`, `data/derived/backtest.json`. Deterministic (stable key order, 2-space indent, trailing newline, no timestamps); ratings rounded to 2 decimals; write only if changed (reuse the `store.ts` approach).
- Completeness gate: write nothing unless every round listed in every season file from `startYear` to the latest stored season file has a stored race file. Exit code 0 in that case, with the missing rounds logged.
- Use relative imports (no `@/` alias). Tests live beside code as `*.test.ts` under `lib/`.
- Backtest scores are in-sample (23 races) and must be labelled so in `backtest.json`.

## Review Focus

Inputs the spec implies but no task's main tests cover. Each has a test in its owning task.

1. A race with fewer than 2 non-DNS entrants (N-1 = 0) must be skipped, not divide by zero. (Task 2)
2. A season file listing rounds with no stored race file (season in progress) writes nothing and exits 0. (Task 4)
3. `startYear` with no season file at all must not crash; nothing is written. (Task 4)
4. A driver id appearing twice in one race throws, naming the round. (Task 2)
5. A malformed race JSON file fails the run and names the file, instead of writing bad ratings. (Task 4)

---

## File structure

```
lib/ratings/types.ts       Params, Ratings, PairPrediction, RoundResult types
lib/ratings/matchups.ts    entrants of a race, pair outcome
lib/ratings/model.ts       expected score, pair predictions, race update, replay
lib/ratings/backtest.ts    scoring, parameter search
lib/ratings/run.ts         load rounds, gate, build and write output
lib/ingest/store.ts        (modify) export writeJson, add readRound
scripts/compute.ts         CLI entry
```

---

### Task 1: Matchups

**Files:**
- Create: `lib/ratings/types.ts`, `lib/ratings/matchups.ts`
- Test: `lib/ratings/matchups.test.ts`

**Interfaces:**
- Consumes: `RaceEntry` from `lib/ingest/types.ts`.
- Produces:
  - `entrantsOf(results: RaceEntry[]): RaceEntry[]` removes `dns` rows, keeps order.
  - `pairScore(a: RaceEntry, b: RaceEntry): 0 | 0.5 | 1` is `a`'s outcome against `b`.
  - `types.ts` exports `Params = { kDriver: number; kTeam: number; scale: number; variant?: "split" | "single" }`.

- [ ] **Step 1: Write the failing tests** in `matchups.test.ts` using a small `row(partial)` helper that builds a `RaceEntry`:
  - `entrantsOf` drops a `dns` row and keeps the rest in order.
  - `pairScore(classified p1, classified p2) === 1` and the reverse `=== 0`.
  - classified beats lapped (`1`); classified beats dnf (`1`).
  - lapped vs lapped: `lapsDown 1` beats `lapsDown 2` (`1`); equal `lapsDown` gives `0.5`.
  - lapped beats dnf (`1`); dnf vs dnf `0.5`.
- [ ] **Step 2: Run** `npx vitest run lib/ratings/matchups.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `types.ts` (the `Params` type above) and `matchups.ts`. Rank statuses classified < lapped < dnf; within classified compare `position`, within lapped compare `lapsDown`, otherwise draw.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ratings): add race matchup ordering`.

---

### Task 2: Model (expected score, race update, replay)

**Files:**
- Create: `lib/ratings/model.ts`
- Modify: `lib/ratings/types.ts` (add types below)
- Test: `lib/ratings/model.test.ts`

**Interfaces:**
- Consumes: `entrantsOf`, `pairScore`, `Params`, `RoundRecord`.
- Produces (in `types.ts`):
  - `Ratings = { drivers: Map<string, number>; teams: Map<string, number> }`
  - `PairPrediction = { e: number; s: number }` (driver `i`'s expected and actual score against `j`, one entry per unordered pair)
  - `RoundResult = { year: number; round: number; raceName: string; date: string; pairs: PairPrediction[]; drivers: Record<string, number>; teams: Record<string, number> }` where `drivers` and `teams` are the ratings after the round for entrants who raced it.
- Produces (in `model.ts`):
  - `expectedScore(pi: number, pj: number, scale: number): number`
  - `newRatings(): Ratings`
  - `predictPairs(entrants: RaceEntry[], ratings: Ratings, params: Params): PairPrediction[]` (reads missing ratings as 1500, does not mutate)
  - `raceSurprises(entrants: RaceEntry[], ratings: Ratings, params: Params): Map<string, number>` (`r_i` per `driverId`)
  - `applyRace(entrants: RaceEntry[], ratings: Ratings, params: Params): Ratings` (returns a new `Ratings`; returns the input unchanged if fewer than 2 entrants)
  - `replay(rounds: RoundRecord[], params: Params): RoundResult[]` (sorts by year then round; first round's `pairs` are predictions from all-1500 ratings)

- [ ] **Step 1: Write the failing tests** in `model.test.ts`:
  - `expectedScore(1500, 1500, 400) === 0.5`; `expectedScore(1600, 1500, 400)` is close to `0.640` (4 decimals).
  - **Worked example, math doc section 2:** `variant: "single"`, K = 20, three drivers A 1600, B 1500, C 1400, each on its own team, order B, C, A. After `applyRace`, driver ratings change by `-14`, `+10`, `+4` (to 3 decimals). To set up, seed `ratings.drivers` and `ratings.teams` directly with team values of 1500.
  - Split model, two teams of two on a fixture race: with `kDriver = kTeam = 1`, the `T` change of a team equals `rbar_T` and the `D` changes within each team sum to 0. Also export `raceSurprises(entrants, ratings, params): Map<string, number>` from `model.ts` and assert its values sum to 0 (math doc section 2).
  - Solo team: team with one entrant gets `D` change equal to `kDriver * r/2` and `T` change equal to `kTeam * r/2` (use a 3-entrant race, one team solo).
  - Swap: a driver who raced for team X in round 1 and team Y in round 2 keeps their `D` and joins Y at Y's current `T`.
  - Review Focus 1: `applyRace` on a race with one entrant (and on an all-`dns` race) returns ratings with no change and does not throw; `predictPairs` returns `[]`.
  - Review Focus 4: `replay` throws when a round contains the same `driverId` twice, with a message that includes `${year}/${round}`.
  - `replay` returns results ordered by year, round even if rounds are passed shuffled; `replay` is deterministic (two calls deep-equal).
- [ ] **Step 2: Run** `npx vitest run lib/ratings/model.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the signatures above. In `"single"` variant, performance is `D` only and `d_i = r_i` (teams untouched). Build `applyRace` and `predictPairs` on a shared per-pair loop so `r_i` comes from the same `e` and `s` values the backtest scores.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ratings): driver plus team ELO model and replay`.

---

### Task 3: Backtest and parameter search

**Files:**
- Create: `lib/ratings/backtest.ts`
- Test: `lib/ratings/backtest.test.ts`

**Interfaces:**
- Consumes: `replay`, `RoundResult`, `Params`, `RoundRecord`.
- Produces:
  - `scorePairs(pairs: PairPrediction[]): { logLoss: number; brier: number; n: number }` (clip `e` to `[1e-12, 1 - 1e-12]`; draws score via the same formula with `s = 0.5`)
  - `backtest(rounds: RoundRecord[], params: Params, opts?: { skipFirstRound?: boolean }): { logLoss: number; brier: number; n: number }`
  - `COIN_FLIP_LOG_LOSS: number` equal to `Math.LN2`
  - `GRID = { kDriver: [5, 10, 20, 40], kTeam: [5, 10, 20, 40], scale: [200, 400, 800] }`
  - `TOLERANCE = 0.002`
  - `searchParams(rounds: RoundRecord[]): { chosen: Params; best: Params; results: Array<{ params: Params; logLoss: number; brier: number }> }`. `best` has the lowest log-loss. `chosen` is the setting within `TOLERANCE` of `best.logLoss` with the smallest `kDriver + kTeam`, ties broken by `scale` closest to 400.

- [ ] **Step 1: Write the failing tests**:
  - `scorePairs([{ e: 0.5, s: 1 }]).logLoss` is `Math.LN2` (6 decimals) and `brier` is `0.25`.
  - `scorePairs([{ e: 0.9, s: 1 }]).logLoss` is lower than for `{ e: 0.5, s: 1 }`.
  - `scorePairs([{ e: 1, s: 0 }])` returns a finite `logLoss` (clipping).
  - `backtest` on `tests/fixtures/race-2026-1.json` alone with `skipFirstRound: false` equals `Math.LN2` for a decisive field (all `e` are 0.5 because ratings are equal; draws also give `LN2`).
  - `searchParams` on a small synthetic two-season set where the same team always wins returns a `chosen` whose log-loss is within `TOLERANCE` of `best`, and `results.length === 4 * 4 * 3`.
- [ ] **Step 2: Run** `npx vitest run lib/ratings/backtest.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the signatures above. `backtest` runs `replay` and pools `pairs` across rounds (dropping round 1's if `skipFirstRound`).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ratings): backtest scoring and parameter search`.

---

### Task 4: Compute runner and CLI

**Files:**
- Create: `lib/ratings/run.ts`, `scripts/compute.ts`
- Modify: `lib/ingest/store.ts` (export `writeJson`; add `readRound(dataDir: string, year: number, round: number): RoundRecord | null`), `package.json` (add script `"compute": "tsx scripts/compute.ts"`)
- Test: `lib/ratings/run.test.ts`

**Interfaces:**
- Consumes: `readSeason`, `storedRounds`, `readRound`, `writeJson`, `replay`, `searchParams`, `backtest`, `scorePairs`.
- Produces:
  - `loadRounds(dataDir: string, startYear: number): { rounds: RoundRecord[]; missing: Array<{ year: number; round: number }> }`. Reads seasons from `startYear` upward until a year has no season file; if `startYear` has none, returns empty `rounds` and empty `missing`. A malformed round file throws an error that includes the file path.
  - `runCompute(opts: { dataDir: string; startYear: number }): { written: boolean; missing: Array<{ year: number; round: number }> }`. Writes only if `missing` is empty and `rounds` is non-empty.

**Output shapes** (field names are the builder's call; these are required content):
- `ratings.json`: `params` (chosen, plus `startYear`), `coverage: { first: {year, round}, last: {year, round}, rounds: number }`, `rounds` (year, round, raceName, date), `drivers` and `teams` keyed by id with `name`, `races` (count raced), `final`, and `series` (array of `{ year, round, rating }` for rounds they raced).
- `backtest.json`: `inSample: true`, `searched` grid, `chosen` and `best` params, scores (`logLoss`, `brier`, `n`) for the chosen split model, for the `"single"` variant at the same K and scale, and for the coin-flip baseline; state whether round 1 is included.

- [ ] **Step 1: Write the failing tests** in `run.test.ts` using a temp dir (pattern from `lib/ingest/store.test.ts`) and 3 tiny hand-built rounds of 4 drivers on 2 teams written with `writeSeason` / `writeRound`:
  - complete data: `runCompute` returns `written: true`; both files exist; `ratings.json` ends with a newline.
  - Determinism: running twice yields byte-identical files and the second run returns `written: false` (nothing changed).
  - Review Focus 2: season file lists 4 rounds, only 3 stored: `written: false`, `missing` equals `[{ year: 2026, round: 4 }]`, and `data/derived` does not exist.
  - Review Focus 3: empty data dir: `written: false`, no throw, no `derived` directory.
  - Review Focus 5: a race file containing invalid JSON, and another missing `results`, each make `runCompute` throw with the file name in the message.
  - Rating values in `ratings.json` have at most 2 decimals.
- [ ] **Step 2: Run** `npx vitest run lib/ratings/run.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `store.ts` changes, `loadRounds`, `runCompute` (search parameters, replay with `chosen`, replay `"single"` for comparison, build both documents, write via `writeJson`), and `scripts/compute.ts` mirroring `scripts/ingest.ts` (read `data/config.json` with `parseConfig`, print a one-line summary, exit code 1 on throw, exit 0 when gated). Round ratings with `Math.round(x * 100) / 100`.
- [ ] **Step 4: Run** `npx vitest run` (whole suite). Expected: PASS. Then `npm run compute` against the real data; expected: both files written, summary printed.
- [ ] **Step 5: Commit** `feat(ratings): compute runner, CLI and derived output`.

---

### Task 5: Check the output, then wire up the workflow

**Files:**
- Modify: `.github/workflows/update.yml`, `README.md`, `docs/superpowers/specs/2026-12-14-elo-compute-design.md` (only if results change a stated call)
- Test: none new; verification is the sanity check below.

**Interfaces:**
- Consumes: `npm run compute`.
- Produces: the workflow commits `data/derived` along with `data`.

- [ ] **Step 1: Sanity-check the real output.** Open `data/derived/backtest.json` and confirm: chosen split log-loss is below `0.693`; note whether it beats the `"single"` variant; Mercedes and the Mercedes drivers sit near the top of the final ratings. If the split does not beat the single rating, record that in the design doc's open risks. Do not hide it.
- [ ] **Step 2: Edit the workflow** to run `npm run compute` after `npm run ingest`. The commit step already stages `data`, so `data/derived` is included.
- [ ] **Step 3: Update `README.md`** status line and "What it will show" to say ratings are computed; link `docs/elo-and-teammate-math.md`.
- [ ] **Step 4: Run** `npm test && npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `ci: compute ratings after ingest` (include the generated `data/derived` files in a separate commit `data: add 2026 ratings`).

---

## Self-review notes

- Spec coverage: matchups (Task 1), model with solo-entrant rule and swaps (2), backtest, single-variant comparison, in-sample label, tolerance rule (3, 4), output files, gate, determinism, rounding (4), workflow (5). Non-goals (bands, reversion, teammate stats, sprints, charts) have no tasks.
- Types: `Params`, `Ratings`, `PairPrediction` and `RoundResult` are defined once (Tasks 1 and 2) and used with the same names in 3 and 4.
