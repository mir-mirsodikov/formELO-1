# Data Ingest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A budgeted, resumable script that fetches F1 schedules, race results and qualifying results from f1api.dev and stores normalized JSON in `data/`.

**Architecture:** Pure functions (classify, normalize, plan) wrapped around a thin HTTP client that enforces a per-run request budget and retries. `lib/ingest/run.ts` orchestrates them against an injected client so it is testable without the network; `scripts/ingest.ts` is the CLI entry. A GitHub Actions workflow runs it hourly and commits changed files. Ratings compute is out of scope.

**Tech Stack:** TypeScript, `zod` (response validation), `vitest` (tests), `tsx` (run scripts), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-13-f1-ratings-design.md` (sections: Constraints, Ingest, Workflow, Ratings model "Finishing order and DNFs").

## Global Constraints

- Rate limit 100 requests per 10 minutes; ingest spends at most **100 requests per run** (retries count) and then stops cleanly with exit code 0.
- Routes used: `/api/{year}`, `/api/{year}/{round}/race`, `/api/{year}/{round}/qualy`. Not used: `/drivers`, `/teams`, sprint routes.
- Pages are capped at 30 rows (`limit`, `offset`, `total`); follow `offset` until all rows are read.
- Retry 429 and 5xx with backoff, at most 3 retries (1s, 2s, 4s); then fail the run (exit 1).
- Re-fetch rounds whose race date is within the last 7 days; fetch rounds with race date <= today that are not stored.
- A response that fails schema validation fails the run loudly and writes nothing for that round.
- A round is written only when both its race and qualifying responses were fetched and valid (both or neither).
- Row classification (from the spec): `position` number = `classified`; `position` null with `time` `+N laps` = `lapped`; `DNF (n)` with n > 0 = `dnf`; `DNF (0)` = `dns`. Anything else throws.
- `retired` is ignored. Birthdays are dropped. Stored JSON is deterministic (stable key order, 2-space indent, trailing newline, no timestamps) so unchanged data produces no git diff.
- Use relative imports in `lib/` and `scripts/` (no `@/` alias) so `tsx` and `vitest` need no path config.
- Read the relevant guide in `node_modules/next/dist/docs/` before touching anything under `app/` (this plan does not).

## Review Focus

- A completed round whose race or qualy route returns 404 (results not published yet): skip the round, store nothing, do not fail the run.
- An unrecognised `time` string on a row with `position: null` (e.g. `"Disqualified"`): throw naming the driver and round, never guess a status.
- The budget runs out between the race call and the qualy call of one round: that round is not written, and the next run redoes both.
- A results page larger than 30 rows: rows from every page are present, in order.
- Qualifying rows where `q1`, `q2` and `q3` are all `null`: stored as nulls, not rejected.

---

### Task 1: Tooling, config and fixtures

**Files:**
- Modify: `package.json` (scripts `test`, `ingest`; deps)
- Create: `vitest.config.ts`, `data/config.json`, `tests/fixtures/season-2026.json`, `tests/fixtures/race-2026-1.json`, `tests/fixtures/qualy-2026-1.json`

**Interfaces:**
- Produces: `npm test` runs vitest; `npm run ingest` runs `tsx scripts/ingest.ts`; `data/config.json` is `{ "startYear": 2026 }`; fixture files are real recorded responses trimmed as below.

- [ ] **Step 1: Install** `npm i zod` and `npm i -D vitest tsx`. Add scripts `"test": "vitest run"` and `"ingest": "tsx scripts/ingest.ts"`.
- [ ] **Step 2: Create `vitest.config.ts`** with `include: ["lib/**/*.test.ts", "scripts/**/*.test.ts"]` and node environment.
- [ ] **Step 3: Record fixtures** from the live API and trim with `jq` (or by hand):
  - `curl -s https://f1api.dev/api/2026 | jq '.races |= .[0:2] | .total = 2'` -> `season-2026.json`
  - `curl -s https://f1api.dev/api/2026/1/race` and `/qualy`, keeping only rows for `russell`, `antonelli`, `stroll` (lapped), `alonso` (DNF 21), `piastri` (DNS) in `.races.results`, and set `.total = 5`.
- [ ] **Step 4: Create `data/config.json`** as `{ "startYear": 2026 }`.
- [ ] **Step 5: Verify** `npm test` exits with "no test files found" (non-error with `passWithNoTests: true` in the config) and `npx tsc --noEmit` passes.
- [ ] **Step 6: Commit** `chore: add vitest, zod, tsx and ingest fixtures`.

### Task 2: Types, schemas and row classifier

**Files:**
- Create: `lib/ingest/types.ts`, `lib/ingest/schemas.ts`, `lib/ingest/classify.ts`
- Test: `lib/ingest/classify.test.ts`

**Interfaces:**
- Produces, in `types.ts`:
  ```ts
  export type ResultStatus = "classified" | "lapped" | "dnf" | "dns";
  export interface RaceEntry { driverId: string; driverName: string; teamId: string; teamName: string; status: ResultStatus; position: number | null; lapsDown: number | null; gridPosition: number | null; points: number }
  export interface QualyEntry { driverId: string; teamId: string; q1: string | null; q2: string | null; q3: string | null; gridPosition: number | null }
  export interface RoundRecord { year: number; round: number; raceId: string; raceName: string; date: string; results: RaceEntry[]; qualifying: QualyEntry[] }
  export interface SeasonRound { round: number; raceId: string; raceName: string; date: string; hasSprint: boolean }
  export interface SeasonRecord { year: number; rounds: SeasonRound[] }
  ```
- Produces, in `schemas.ts`: zod schemas `seasonResponseSchema`, `raceResponseSchema`, `qualyResponseSchema` covering only the fields the model reads (`races[].round/raceId/raceName/schedule.race.date/schedule.sprintRace.date` for season; `races.{round,raceId,raceName,date,results[]}` with `position|driverId|teamId|gridPosition|points|time|driver.name|driver.surname|team.teamName` for race; `races.results[].driverId|teamId|q1|q2|q3|gridPosition` for qualy; plus `total` on all).
- Produces, in `classify.ts`: `classifyResult(row: { position: number | null; time: string | null }): { status: ResultStatus; lapsDown: number | null }`.

- [ ] **Step 1: Write failing tests** in `classify.test.ts`:
  - `classifyResult({position: 1, time: "1:23:06.801"})` -> `{status: "classified", lapsDown: null}`
  - `classifyResult({position: null, time: "+15 laps"})` -> `{status: "lapped", lapsDown: 15}`; `"+1 lap"` -> lapsDown 1
  - `classifyResult({position: null, time: "DNF (21)"})` -> `{status: "dnf", lapsDown: null}`
  - `classifyResult({position: null, time: "DNF (0)"})` -> `{status: "dns", lapsDown: null}`
  - `classifyResult({position: null, time: "Disqualified"})` and `{position: null, time: null}` both throw
  - the three recorded fixtures parse with their schemas (`schemas.test` cases in the same file or a sibling `schemas.test.ts`), and a fixture with `results` removed fails parsing.
- [ ] **Step 2: Run** `npx vitest run lib/ingest` and confirm failure (modules missing).
- [ ] **Step 3: Implement** `types.ts`, `schemas.ts`, `classify.ts` per the Interfaces. `classify` matches `/^\+(\d+) laps?$/i` and `/^DNF \((\d+)\)$/`; thrown error messages include the offending `time` string.
- [ ] **Step 4: Run** the same command; expect PASS.
- [ ] **Step 5: Commit** `feat(ingest): response schemas and result classifier`.

### Task 3: Normalizers

**Files:**
- Create: `lib/ingest/normalize.ts`
- Test: `lib/ingest/normalize.test.ts`

**Interfaces:**
- Consumes: schemas and `classifyResult` from Task 2.
- Produces:
  ```ts
  export function normalizeSeason(year: number, rows: unknown[]): SeasonRecord;
  export function normalizeRound(year: number, raceRows: unknown[], raceMeta: unknown, qualyRows: unknown[]): RoundRecord;
  ```
  `rows` are the already-concatenated result/race rows across pages; `raceMeta` is the first page body (for `round`, `raceId`, `raceName`, `date`). Both validate with the Task 2 schemas and throw `ZodError` on shape mismatch.

- [ ] **Step 1: Write failing tests** against the fixtures:
  - `normalizeSeason` gives 2 rounds; round 1 is `{round: 1, raceId: "australian_2026", date: "2026-03-08", hasSprint: false}`; a round with `schedule.sprintRace.date` set has `hasSprint: true`.
  - `normalizeRound` for round 1: `russell` is `classified` position 1 with `driverName: "George Russell"`; `stroll` is `lapped` with `lapsDown: 15` and `position: null`; `alonso` is `dnf`; `piastri` is `dns`; no result row has a `birthday` or `retired` key.
  - A qualy row with `q1/q2/q3` all null is preserved as nulls.
  - A race row missing `driverId` throws.
- [ ] **Step 2: Run** `npx vitest run lib/ingest/normalize` and confirm failure.
- [ ] **Step 3: Implement** both functions. `driverName` is `` `${driver.name} ${driver.surname}` ``. Keep result rows in API order.
- [ ] **Step 4: Run** the same command; expect PASS.
- [ ] **Step 5: Commit** `feat(ingest): normalize season and round responses`.

### Task 4: HTTP client with budget, retry and pagination

**Files:**
- Create: `lib/ingest/client.ts`
- Test: `lib/ingest/client.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export class BudgetExhausted extends Error {}
  export class FetchFailed extends Error {}
  export interface Client { get(path: string, params?: Record<string, number>): Promise<unknown | null>; used(): number }
  export function createClient(opts: { baseUrl: string; budget: number; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; minGapMs?: number }): Client;
  export function getPaged(client: Client, path: string, rows: (body: any) => unknown[]): Promise<{ first: unknown; rows: unknown[] } | null>;
  ```
  `get` returns `null` on 404, parsed JSON on 200, retries 429/5xx at 1s/2s/4s (via `sleep`) then throws `FetchFailed`, and throws `BudgetExhausted` before sending any request that would exceed `budget` (retries count). `getPaged` requests `limit=30&offset=0,30,...` until `rows` collected >= `body.total`; returns `null` if the first page is 404.

- [ ] **Step 1: Write failing tests** with a fake `fetchImpl` and a recording `sleep`:
  - 200 returns the parsed body; 404 returns `null`.
  - 503, 503, 200 returns the body, `sleep` was called with 1000 then 2000, and `used()` is 3.
  - Four consecutive 503s throw `FetchFailed`.
  - With `budget: 2`, the third `get` throws `BudgetExhausted` and `fetchImpl` was called exactly twice.
  - `getPaged` over a fake `total: 65` served as pages of 30, 30 and 5 returns 65 rows in order, calling with offsets 0, 30, 60; `getPaged` on a 404 first page returns `null`.
- [ ] **Step 2: Run** `npx vitest run lib/ingest/client` and confirm failure.
- [ ] **Step 3: Implement** per the Interfaces. Default `minGapMs` 250 (skipped when a test passes `sleep`-controlled value of 0).
- [ ] **Step 4: Run** the same command; expect PASS.
- [ ] **Step 5: Commit** `feat(ingest): budgeted http client with retry and paging`.

### Task 5: Store and due-round selection

**Files:**
- Create: `lib/ingest/store.ts`, `lib/ingest/due.ts`
- Test: `lib/ingest/store.test.ts`, `lib/ingest/due.test.ts`

**Interfaces:**
- Produces, in `store.ts`:
  ```ts
  export function readSeason(dataDir: string, year: number): SeasonRecord | null;
  export function writeSeason(dataDir: string, season: SeasonRecord): boolean;   // true if file changed
  export function storedRounds(dataDir: string, year: number): Set<number>;
  export function writeRound(dataDir: string, round: RoundRecord): boolean;      // true if file changed
  ```
  Paths: `data/seasons/{year}.json`, `data/races/{year}/{round}.json`. Writes create directories, serialize with 2-space indent and a trailing newline, and skip the write when bytes are identical.
- Produces, in `due.ts`: `dueRounds(season: SeasonRecord, stored: Set<number>, today: string, recentDays?: number): number[]` (ascending). Dates are `YYYY-MM-DD` strings; `recentDays` defaults to 7.

- [ ] **Step 1: Write failing tests** (temp dir via `fs.mkdtempSync`):
  - `writeRound` returns true the first time and false when called again with an equal record; the file ends with `\n`.
  - `storedRounds` returns the round numbers present; empty set when the directory does not exist; `readSeason` returns `null` when absent.
  - `dueRounds` with today `2026-03-20`, rounds on 03-08 (stored), 03-15 (stored), 03-29 (future), 03-12 (unstored) returns the unstored past round plus any stored round within 7 days (03-15), and never the future round.
- [ ] **Step 2: Run** `npx vitest run lib/ingest/store lib/ingest/due` and confirm failure.
- [ ] **Step 3: Implement** both modules per the Interfaces.
- [ ] **Step 4: Run** the same command; expect PASS.
- [ ] **Step 5: Commit** `feat(ingest): json store and due-round selection`.

### Task 6: Orchestrator and CLI

**Files:**
- Create: `lib/ingest/run.ts`, `scripts/ingest.ts`
- Test: `lib/ingest/run.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 2 to 5.
- Produces:
  ```ts
  export interface IngestSummary { requests: number; seasonsWritten: number; roundsWritten: number; roundsSkipped: number; stoppedByBudget: boolean }
  export function runIngest(opts: { dataDir: string; startYear: number; today: string; client: Client }): Promise<IngestSummary>;
  ```
  For each year `startYear..yearOf(today)` ascending: fetch `/api/{year}` with `getPaged` (rows = `body.races`), `normalizeSeason`, `writeSeason`; then for each `dueRounds`, fetch `/race` and `/qualy` with `getPaged` (rows = `body.races.results`); if either is `null`, count the round as skipped; otherwise `normalizeRound` and `writeRound`. `BudgetExhausted` ends the run cleanly with `stoppedByBudget: true`. Any other error propagates.
- `scripts/ingest.ts` reads `data/config.json`, builds a client (`https://f1api.dev`, budget 100), runs, prints the summary, exits 0 normally and 1 on a thrown error.

- [ ] **Step 1: Write failing tests** with a fake `Client` serving the fixtures from a route map and a temp `dataDir`:
  - Fresh dir, `today: "2026-03-10"`, fixtures contain rounds 1 and 2: writes the season file and `races/2026/1.json`; round 2 (date 03-15) is not fetched.
  - Second run with the same inputs: `roundsWritten` is 0 and `git`-style byte comparison shows files unchanged.
  - Client whose `/qualy` route returns `null`: `roundsSkipped` 1, no round file exists.
  - Client with `budget: 2` and one due round (the season call and the race call use the budget, so the qualy call throws `BudgetExhausted`): `stoppedByBudget` is true and no round file is written.
  - A race fixture with a row `time: "Disqualified"`, `position: null`: `runIngest` rejects and no round file exists.
- [ ] **Step 2: Run** `npx vitest run lib/ingest/run` and confirm failure.
- [ ] **Step 3: Implement** `runIngest` and the CLI per the Interfaces.
- [ ] **Step 4: Run** `npm test`; expect all PASS. Then run once against the real API: `npm run ingest`. Expect `requests: 47`, `roundsWritten: 23` and files under `data/`; run again and expect `roundsWritten: 0` apart from rounds in the last 7 days, and `git status` showing no change to already-stored files.
- [ ] **Step 5: Spot check** `data/races/2026/1.json`: Alonso `dnf`, Piastri and Hülkenberg `dns`, Stroll `lapped` with `lapsDown: 15`, 22 rows total.
- [ ] **Step 6: Commit** `feat(ingest): orchestrator and CLI` (include the generated `data/` files).

### Task 7: Scheduled workflow

**Files:**
- Create: `.github/workflows/update.yml`

**Interfaces:**
- Consumes: `npm run ingest` from Task 6.

- [ ] **Step 1: Create the workflow** with triggers `schedule: cron "0 * * * *"` and `workflow_dispatch`; `permissions: contents: write`; steps: checkout, setup-node (Node 20), `npm ci`, `npm test`, `npm run ingest`, then commit and push `data/` as `github-actions[bot]` only if `git status --porcelain data` is non-empty (message `data: update from f1api`).
- [ ] **Step 2: Validate** the YAML locally (`npx --yes yaml-lint .github/workflows/update.yml` or equivalent) and, after pushing the branch, trigger `workflow_dispatch` once and confirm the run is green with no commit when nothing changed.
- [ ] **Step 3: Commit** `ci: hourly data ingest workflow`.

---

## Self-review notes

- Spec coverage: routes, 100-request budget, 7-day refetch, schema validation, retry/backoff, resumable backfill (lowering `startYear` just adds due rounds), deterministic files, classification rules, DNS exclusion at the data level (status `dns`, excluded later by compute). Not covered here by design: ratings compute, the "publish only when the range is complete" gate (belongs to compute), the site.
- Open call to confirm: v1 ignores sprint sessions, so `hasSprint` is stored but unused.
