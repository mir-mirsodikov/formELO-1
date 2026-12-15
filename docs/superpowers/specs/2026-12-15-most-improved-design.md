# Most improved driver (per season) — short design

## Intent
Show, for a chosen season, who improved most: the rating each driver started the season on, the rating they ended on, and the change, plus a trajectory chart.

## Goals
- Season picker; table of drivers ranked by change (end − start), biggest gain first.
- Columns: rank, driver, team, start, end, change, races, per-driver sparkline of that season.
- Trajectory chart for the chosen season, one line per driver, reusing `RatingsChart`.

## Non-goals
- No new compute, no changes to `ratings.json`.
- No rookie filter (user's decision).

## Approaches
1. **Derive in `app/page.tsx` from `ratings.json`, new client component** (chosen). Start = driver's last rating before the season's round 1 (1500 for a debut); end = last rating in the season. Reuses the existing data, table patterns and chart.
2. Add a precomputed `data/derived/seasons.json` in the compute step. More moving parts for numbers that are a simple lookup. Rejected.
3. Extend `DriverTable` with a season mode. That table is lifetime-based, so it would grow conditionals. Rejected.

## Decisions
- Include drivers with at least 5 races in the season. (My call.)
- Rookies (first season on record, entering at 1500) stay in and get a "rookie" badge. No filter. (User's decision.)
- Season 2010 is the first season of data, so every driver starts at 1500 there; no rookie badges for that year. (My call.)
- Default season is the latest. Sortable by change, start, end. Paging and search like the lifetime table. (My calls.)
- Caption notes that ratings are relative to teammates, so a gain can reflect a teammate leaving.

## Left to the builder
Component and file naming, chart/table layout details, tests for the start/end derivation (put it in a pure function in `lib/ratings/`).
