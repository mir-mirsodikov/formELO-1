# formelo1

Formula 1 data visualization: ELO ratings for drivers and teams, and teammate
comparisons that ask how much of a driver's results come from the driver and
how much from the car.

Data comes from the [f1api.dev](https://f1api.dev/docs#description/introduction)
API.

> **Status:** early development. Driver and team ELO ratings and a backtest are
> now computed from the 2026 data and written to `data/derived`; the charts,
> teammate comparisons and methodology page below are not built yet. The math is
> in [`docs/elo-and-teammate-math.md`](docs/elo-and-teammate-math.md).

## What it will show

Computed today: driver and team ELO ratings, plus a backtest that scores the
model's race predictions. The rest of this list is still planned.

1. **Driver and team ELO ratings**, tracked race by race over time, with
   uncertainty shown instead of bare numbers.
2. **Teammate head-to-heads.** Teammates share a car, so the gap between them
   isolates the driver. The comparison covers race finishes, qualifying gaps and
   points, each with a confidence interval so small samples are not read as
   dominance.
3. **A few simpler extras**, such as positions gained from grid to finish, team
   reliability and qualifying versus race performance.
4. **A methodology page** explaining how the ratings work and where they fall
   short.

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
