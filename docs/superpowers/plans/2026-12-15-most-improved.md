# Most Improved Driver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-season "Most improved" section: a ranked table of start rating, end rating and change, plus a trajectory chart, with one season picker driving both.

**Architecture:** Pure functions in `lib/ratings/` derive each driver's season start/end/change and their team that season from data already on disk (`data/derived/ratings.json`, `data/races/<year>/*.json`). `app/page.tsx` computes the rows on the server and passes them to a new client component, `MostImproved`, which owns the season state, renders the table, and renders the existing `RatingsChart` for the same season.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before touching `app/`; `app/page.tsx` uses `"use cache"`), React 19, chart.js via react-chartjs-2, Tailwind/shadcn `components/ui/*`, vitest (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-15-most-improved-design.md`

## Global Constraints

- Start rating = driver's last rating before the season's round 1; 1500 for a debut.
- Eligible drivers: at least 5 races in the season (`MIN_RACES = 5`).
- Rank by change = end − start, biggest first. Sortable by change, start, end; search and paging (10 per page) like `components/driver-table.tsx`.
- Rookie = no rating before this season AND season is after the first season of data (2010). Rookies get a "rookie" badge; there is no rookie filter.
- Default season is the latest. One season picker drives table and chart.
- Caption states ratings are relative to teammates, so a gain can reflect a teammate leaving.
- No change to `ratings.json` or the compute step.

## Review Focus

- Driver with a gap year (raced 2018, skipped 2019, raced 2020): 2020 start is their 2018 end, not 1500.
- Driver who changes team mid-season: table shows the team of their last race that season.
- Driver with fewer than 5 races in the season is absent, even if their change is large.
- Season picker change resets table page to 1 and keeps sort.
- Ties in change keep a stable order (by name).

---

### Task 1: Season improvement derivation

**Files:**
- Create: `lib/ratings/improvement.ts`
- Test: `lib/ratings/improvement.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const START_RATING = 1500;
  export const MIN_RACES = 5;
  export type SeriesPoint = { year: number; round: number; rating: number };
  export type ImprovementInput = { id: string; name: string; color: string; series: SeriesPoint[] };
  export type ImprovementRow = {
    id: string; name: string; color: string;
    start: number; end: number; change: number; races: number; rookie: boolean;
    /** [start, ...rating after each race of the season] */
    trajectory: number[];
  };
  export function seasonImprovement(
    drivers: ImprovementInput[], year: number, firstYear: number,
  ): ImprovementRow[]; // eligible drivers only, sorted by change desc then name
  ```

- [ ] **Step 1: Write failing tests** in `improvement.test.ts` (build inputs with a small `driver(id, points)` helper), one `it` each:
  - `start is the last rating before the season`: points 2018 r1..r2 = 1510, 1520; 2019 r1..r5 ending 1560 → row for 2019 has `start 1520`, `end 1560`, `change 40`.
  - `uses the last earlier season across a gap year`: raced 2018 (end 1520) and 2020 (5 races) → 2020 `start` is 1520.
  - `debutant starts at 1500 and is a rookie` for year 2012 with `firstYear` 2010; `not a rookie in the first season of data` (year === firstYear, start 1500, `rookie false`).
  - `drops drivers with fewer than 5 races` (4 races → absent; 5 → present).
  - `sorts by change descending, ties by name`.
  - `trajectory is [start, ...season ratings]` and has `races + 1` entries.
- [ ] **Step 2: Run** `npx vitest run lib/ratings/improvement.test.ts` — expect FAIL (module not found).
- [ ] **Step 3: Implement `seasonImprovement`** in `lib/ratings/improvement.ts` per the signature above. A driver with no points in `year` is skipped.
- [ ] **Step 4: Run** the same command — expect PASS.
- [ ] **Step 5: Commit** `git add lib/ratings/improvement.ts lib/ratings/improvement.test.ts && git commit -m "feat: derive season rating improvement"`

### Task 2: Team per driver-season

**Files:**
- Create: `lib/ratings/season-teams.ts`
- Test: `lib/ratings/season-teams.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type RaceTeams = { year: number; round: number; results: { driverId: string; teamName: string }[] };
  /** Key `${year}:${driverId}` → teamName from that driver's last race of the year. */
  export function seasonTeams(races: RaceTeams[]): Map<string, string>;
  ```

- [ ] **Step 1: Write failing tests**: `takes the team of the last round of the season` (driver moves teams at round 12 of 20 → later team; pass races out of order to prove it sorts by round), and `keeps seasons separate` (same driver, two years, two teams).
- [ ] **Step 2: Run** `npx vitest run lib/ratings/season-teams.test.ts` — expect FAIL.
- [ ] **Step 3: Implement `seasonTeams`.**
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: team per driver per season"` (add both files).

### Task 3: Controlled season in `RatingsChart`

**Files:**
- Modify: `components/ratings-chart.tsx:145-167` (props and `season` state)

**Interfaces:**
- Produces: two optional props on `RatingsChart`: `season?: number` (when set, the chart uses it instead of its internal state) and `hideSeasonPicker?: boolean` (hides the built-in `Select` at the `seasons.length > 1` block). Existing call sites in `app/page.tsx` keep working unchanged.

- [ ] **Step 1: Implement** the two props: internal `useState` stays as the fallback, effective season is `props.season ?? state`.
- [ ] **Step 2: Verify** `npx tsc --noEmit` is clean and `npm run lint` shows no new errors.
- [ ] **Step 3: Commit** `git commit -m "feat: let RatingsChart take its season from a parent"`

### Task 4: `MostImproved` component

**Files:**
- Create: `components/most-improved.tsx`

**Interfaces:**
- Consumes: `ImprovementRow` (Task 1); `RatingsChart`, `EntitySeries`, `RoundInfo` and the `season`/`hideSeasonPicker` props (Task 3); `Sparkline` from `components/sparkline.tsx` (`values`, `color`, `label`); table/Select/Input/Button primitives as used in `components/driver-table.tsx`.
- Produces:
  ```ts
  export type SeasonRow = ImprovementRow & { team: string };
  export function MostImproved(props: {
    seasons: number[];                       // ascending
    rowsBySeason: Record<number, SeasonRow[]>; // each already ranked by change desc
    items: EntitySeries[];                   // all drivers, as for the driver chart
    rounds: RoundInfo[];
  }): JSX.Element;
  ```

- [ ] **Step 1: Implement** the client component (`"use client"`): season `Select` (newest first, default latest) above a table, then the chart (`<RatingsChart noun="driver" season={season} hideSeasonPicker .../>`). Table columns: rank (by change, fixed under sorting/search), Driver (colour dash + name, "rookie" `Badge` when `rookie`), Team, Start, End, Change (signed, e.g. `+42`, green when positive and red when negative via existing theme tokens), Races, Trajectory (`Sparkline` of `trajectory`). Sort keys: change (default, desc), start, end, name. Search by driver/team (accent-insensitive, as `fold` in `driver-table.tsx`). Page size 10; changing season resets to page 1.
- [ ] **Step 2: Verify** `npx tsc --noEmit` and `npm run lint` are clean.
- [ ] **Step 3: Commit** `git commit -m "feat: MostImproved table and chart"`

### Task 5: Wire into the page

**Files:**
- Modify: `app/page.tsx` (`loadRatings`, JSX)

**Interfaces:**
- Consumes: `seasonImprovement`, `seasonTeams`, `MostImproved`, `SeasonRow`.

- [ ] **Step 1: In `loadRatings`**, read every `data/races/<year>/*.json` for seasons present in `ratings.json` (all years in `allRounds`), build `seasonTeams`, then for each season build `rowsBySeason[year]` = `seasonImprovement(...)` rows plus `team` (use the existing `teamShort`; empty string if missing). `firstYear` = min year in `allRounds`. Replace local `START_RATING` with the one exported from `lib/ratings/improvement.ts`.
- [ ] **Step 2: Add a section** "Most improved" after "Lifetime leaderboard", with the caption from Global Constraints, rendering `<MostImproved .../>` with `items={drivers}`.
- [ ] **Step 3: Verify** `npm test` passes, `npm run build` succeeds, then `npm run dev` and check in a browser: latest season default, picking 2012 shows rookie badges, 2010 shows none, chart and table follow the picker, a driver with a gap year starts from their earlier rating.
- [ ] **Step 4: Commit** `git commit -m "feat: most improved section on the home page"`
