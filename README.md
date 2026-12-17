# formelo1

Formula 1 data visualization: ELO ratings for drivers and teams, and teammate
comparisons that ask how much of a driver's results come from the driver and
how much from the car.

Data comes from the [f1api.dev](https://f1api.dev/docs#description/introduction)
API.

> **Status:** early development. Driver and team ELO ratings and a backtest are
> computed from the race data (2005 to 2026) and written to `data/derived`. The
> home page shows the rating charts, a lifetime leaderboard, most-improved
> drivers by season and teammate head-to-heads, and there is a methodology page.
> The math is in [`docs/elo-and-teammate-math.md`](docs/elo-and-teammate-math.md).

## What it shows

1. **Driver and team ELO ratings**, tracked race by race over time, with a
   lifetime leaderboard and a most-improved table for each season.
2. **Teammate head-to-heads.** Teammates share a car, so the gap between them
   isolates the driver. Pick a driver, then any current or former teammate, to
   see their whole history together: race finishes, qualifying results and mean
   gap, and points, as a career total plus one row per season.
3. **A methodology page** explaining how the ratings work and where they fall
   short.

Planned: a few simpler extras, such as positions gained from grid to finish,
team reliability and qualifying versus race performance.

## How the data flows

- A scheduled GitHub Actions workflow fetches new race and qualifying results
  from the API, stores them as JSON files in this repo, and recomputes the
  ratings and statistics.
- The site is a static Next.js app that reads those computed files, so there is
  no server or database.
- Each run stays within the API's rate limit (100 requests per 10 minutes) and
  picks up where the last run stopped. That also lets the history be extended
  backwards over time, starting from the 2026 season and potentially reaching
  1950.
- Ratings are always recomputed from the earliest season in the data, so adding
  earlier seasons updates later ratings consistently.

## Docs

- [`docs/elo-and-teammate-math.md`](docs/elo-and-teammate-math.md): the math
  behind the ratings and the teammate comparison.
- [`docs/superpowers/specs/2026-12-13-f1-ratings-design.md`](docs/superpowers/specs/2026-12-13-f1-ratings-design.md):
  design notes from the planning discussion.

## Development

Built with Next.js, React and Tailwind CSS.

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).
