# Teammate head-to-head redesign

## Intent
The current section pools every season into one card per pair, picked through a team dropdown. A pair who shared a car for several years shows a blended number. It also labels each result ("X ahead", "Too close to call"), which the reader can see from the bars.

Replace it with a driver-first view: choose a driver, choose one of their teammates (current or former), and see their whole history together, broken out by year.

## Goals
- Pick a Driver, then a Teammate. The teammate list holds everyone who has shared a team with that driver, with years shown, e.g. `Antonelli · 2025–2026`.
- Show the career total for the pair (races together, race finish, qualifying, points, mean qualifying gap), then one row per season.
- Keep the data. Remove the verdict badges and the "called too close" copy.

## Non-goals
- No team dropdown, no Season dropdown, no by-season card grid. The per-year rows replace them.
- No verdict or significance labels. The 95% range stays in the data but is not shown.
- No change to the rating model.

## Approaches considered
1. **Pre-aggregate every pair in the build script.** Larger JSON, and a second shape to maintain.
2. **Per-year data from the build script, aggregate in the UI (chosen).** The build script writes `{ years: { "2025": <TeammatesByTeam> } }`. The client groups by driver and sums the years. The builder is reused unchanged per year, so there is one source of truth.
3. **Keep the team dropdown and add a driver tab.** Rejected by the user in favour of replacing it.

## Design
- `run.ts` calls `buildTeammates` once per season and writes `teammates.json` as `{ years: Record<year, TeammatesByTeam> }`.
- Add `gapN` (sessions with a lap-time gap) to the qualifying block so the career mean gap can be weighted correctly.
- A pure helper in `lib/teammates/` turns the per-year data into: the driver list (surname order, with year range), the teammates for a driver, and a pair's career total plus per-season rows. Teammates at different teams in different years are summed, and each season row names its team.
- `components/teammate-h2h.tsx` is rewritten: two selects, a career block, a per-season list. Each metric is the A count, a split bar, then the B count. Draws appear as a small "level N" note. The existing "too few races" note is kept as muted text.
- Update `app/page.tsx` for the new data shape and section blurb, and check methodology section 5 for verdict wording.

## Left to the builder
- If the driver list is long, make it type-to-search.
- Default selection (suggest: the most recent season's top team's first driver).
- Tests: per-year grouping, career totals, weighted gap, teammates across different teams.
