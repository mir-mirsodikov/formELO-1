# Teammate head-to-head redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the team-dropdown teammate cards with a Driver → Teammate picker that shows the pair's full history, career total plus one row per season, with no verdict labels.

**Architecture:** `run.ts` builds teammate stats once per season and writes `teammates.json` as `{ years }`. A pure helper module turns that into driver lists, teammate lists, and a pair's career total and season rows. The client component only renders.

**Tech Stack:** Next.js (app router, `"use cache"` page), React client component, vitest, existing `components/ui/combobox.tsx` and `select.tsx`.

**Spec:** `docs/superpowers/specs/2026-12-17-teammate-h2h-redesign-design.md`

## Global Constraints

- No verdict text anywhere: no "ahead", "Too close to call", "No decisive results", no `Badge` in the H2H component.
- The `share` (Wilson) fields stay in the data and types, and are not rendered.
- No Team dropdown, no Season dropdown, no by-season card grid.
- Pair data from the builder is stored with `a.id < b.id`. The helper must re-orient so the chosen driver is always on the left, swapping counts and negating `qualy.gapPct`.
- Career `gapPct` is the mean weighted by `gapN`, rounded to 4 decimals as in `round4`.
- Do not commit. The user has not asked for commits. Leave changes in the working tree.
- Follow the existing style: surname display via `name.split(" ").slice(-1)[0]`, `tabular-nums`, `text-muted-foreground`.

## Review Focus

- Driver with no teammates (sole entrant for a team in every season they raced): teammate select shows an empty state, not a crash.
- Same two drivers teammates at different teams in different years: career sums both, each season row shows its own team.
- Pair where every qualifying comparison fell back to grid position (`gapN` 0): career gap line is omitted, not "NaN%".
- Switching driver when the current teammate is not valid for the new driver: teammate resets to the new driver's most recent teammate.
- A pair with fewer than 5 shared races: "too few to say much" note still shows, on the career block.
- A season in `years` with no teams entry for a driver: skipped, not an error.

---

### Task 1: Per-season teammate data

**Files:**
- Modify: `lib/teammates/teammates.ts` (qualy type and accumulator, add `gapN`)
- Modify: `lib/ratings/run.ts:181-187` (group rounds by year, write `{ years }`)
- Test: `lib/teammates/teammates.test.ts`, `lib/ratings/run.test.ts:86-88`

**Interfaces:**
- Produces: `TeammatePair.qualy` gains `gapN: number` (sessions that had a lap-time gap). `teammates.json` becomes `{ years: Record<string, TeammatesByTeam> }`, keyed by year string, each value exactly what `buildTeammates` returns for that year's rounds, with `color` set from `TEAM_COLORS`.

- [ ] **Step 1: Write the failing tests**
  - In `teammates.test.ts`, extend the existing "compares qualifying on the latest session both reached and gives the gap" test with `expect(pair.qualy.gapN).toBe(1)` (adjust to that test's session count), and in "falls back to grid position…" assert `pair.qualy.gapN` is `0` and `gapPct` is `null`.
  - In `run.test.ts`, replace the `mates.teams.x…` assertions with `mates.years["2026"].x.pairs[0].a.id === "a"` and `.rounds === 3`, plus `expect(mates.teams).toBeUndefined()`.
- [ ] **Step 2: Run** `npx vitest run lib/teammates lib/ratings/run.test.ts` — Expected: FAIL (`gapN` undefined, `mates.years` undefined).
- [ ] **Step 3: Implement** `gapN` in the `Acc` type, the returned `qualy` object, and the `TeammatePair` type (it already tracks `gapN` internally as `s.qualy.gapN`). In `run.ts`, group `rounds` by `r.year`, call `buildTeammates(yearRounds, colors)` per year, apply `TEAM_COLORS[id]` to each team, and write `{ years }` in ascending year order.
- [ ] **Step 4: Run** the same command — Expected: PASS.

### Task 2: History helper

**Files:**
- Create: `lib/teammates/history.ts`
- Test: `lib/teammates/history.test.ts`

**Interfaces:**
- Consumes: `TeammatePair`, `TeammatesByTeam` from `./teammates`.
- Produces (exact names):
  ```ts
  export type YearsData = Record<string, TeammatesByTeam>;
  export type DriverRef = { id: string; name: string; color: string };
  export type DriverEntry = DriverRef & { firstYear: number; lastYear: number };
  export type Mate = DriverEntry & { rounds: number }; // rounds together, all years
  export type SeasonLine = { year: number; teamName: string; pair: TeammatePair }; // pair oriented so pair.a is the chosen driver
  export type Career = {
    rounds: number;
    race: { a: number; b: number; draws: number };
    qualy: { a: number; b: number; draws: number; gapPct: number | null };
    points: { a: number; b: number };
  };
  export function listDrivers(data: YearsData): DriverEntry[]; // only drivers with ≥1 teammate; sorted by surname then name
  export function teammatesOf(data: YearsData, driverId: string): Mate[]; // sorted lastYear desc, then name
  export function pairHistory(data: YearsData, aId: string, bId: string): { career: Career; seasons: SeasonLine[] } | null; // seasons newest first; null when never teammates
  ```

- [ ] **Step 1: Write failing tests** in `history.test.ts` using a small hand-built `YearsData` fixture (two years, three drivers, one pair stored with ids in b<a UI order):
  - `listDrivers` omits a driver who never had a teammate and reports `firstYear`/`lastYear`.
  - `teammatesOf` returns a teammate from both years once, with summed `rounds`, ordered by `lastYear` desc.
  - `pairHistory(…, "b", "a")` on a pair stored as `a`/`b` swaps counts and negates `gapPct` versus `pairHistory(…, "a", "b")`.
  - Career `gapPct` equals the `gapN`-weighted mean of the season gaps (use gaps 1.0 with `gapN` 3 and 0.0 with `gapN` 1 → `0.75`), and is `null` when every season's `gapN` is 0.
  - A pair at team X in 2024 and team Y in 2025 returns two `SeasonLine`s with different `teamName` and summed career `rounds`.
  - `pairHistory` returns `null` for two drivers who were never teammates.
- [ ] **Step 2: Run** `npx vitest run lib/teammates/history.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the three functions. Flip a pair by swapping every `a`/`b` pair of counts and `a`/`b` refs and negating `qualy.gapPct` (null stays null). Season lines are collected from every year/team where the ids appear together.
- [ ] **Step 4: Run** the same command — Expected: PASS.

### Task 3: UI, page wiring, methodology, regenerated data

**Files:**
- Rewrite: `components/teammate-h2h.tsx`
- Modify: `app/page.tsx:41-60, 187-193` (data shape, blurb), `app/methodology/page.tsx` section 5
- Regenerate: `data/derived/teammates.json` via `npm run compute`

**Interfaces:**
- Consumes: everything from Task 2; the `{ years }` file from Task 1.
- Produces: `TeammateH2H({ years, defaultDriverId }: { years: YearsData; defaultDriverId?: string })`. Remove the old `TeamH2H` export and update the import in `app/page.tsx`.

- [ ] **Step 1: Implement the component.**
  - **Driver select:** a type-to-search combobox (`components/ui/combobox.tsx`), because there are 108 drivers. Items come from `listDrivers`, labelled `Name` with the years `2018–2026` in muted text.
  - **Teammate select:** a standard `Select` fed by `teammatesOf`, labelled `Name · 2025–2026`.
  - **Teammate reset:** when the driver changes and the current teammate is not in the new list, reset to the first (most recent) teammate.
  - **Empty state:** a driver with no teammates gets a muted line saying so.
  - **Career block:** heading `A vs B`, the line `N races together` (plus ` (too few to say much)` when under 5), and three metric rows (Race finish, Qualifying, Points). Each row is the A count, a split bar (draws as a muted middle segment), then the B count, with `level N` under the bar when draws > 0. The Points row has no draws. Add the qualifying gap line only when `gapPct !== null`: `{faster} faster by {abs.toFixed(2)}% of a lap on average.`
  - **Season rows:** one per `SeasonLine`, newest first, in a table (wrapped in `overflow-x-auto`), with columns Year, Team, Races, Race, Qualy, Points, each as `A–B`. Keep the existing split-bar `role="img"` aria-label.
  - **No verdicts:** remove `verdict()`, `Badge`, and the 95% text.
- [ ] **Step 2: Wire the page.** `TeammatesFile` becomes `{ years: YearsData }`. In `loadRatings`, run each team's `name` through `teamShort` when passing `years` down. Compute `defaultDriverId` as the first pair's `a.id` for the strongest-rated team in the latest year (reuse the `data.teams[id].final` ordering). Update the section blurb: drop "called too close", say it shows every season the pair shared a team.
- [ ] **Step 3: Methodology section 5.** Remove the Wilson formula paragraph and "called too close" sentence, state that the career total adds up every season and that a pair's qualifying gap is the **mean** percentage of lap time (the page currently says "median", and the code uses mean), and keep the Math import only if still used elsewhere (otherwise remove it).
- [ ] **Step 4: Regenerate and verify.**
  - Run `npm run compute`. Expected: `data/derived/teammates.json` now has a top-level `years` key and no `teams` key.
  - Run `npx tsc --noEmit`, `npm run lint` and `npm test`. Expected: all clean and passing.
  - Run `npm run dev` and open the home page. Check: Russell/Antonelli career equals the sum of its season rows. A driver who changed teams shows the right teams. Typing in the driver box filters. The theme works in light and dark. A 400px width has no horizontal page scroll. No "ahead" or "too close" text appears anywhere.
