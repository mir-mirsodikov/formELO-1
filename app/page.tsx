import Link from "next/link";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { DriverTable, type DriverRow } from "@/components/driver-table";
import { TeammateH2H } from "@/components/teammate-h2h";
import type { YearsData } from "@/lib/teammates/history";
import { MostImproved, type SeasonRow } from "@/components/most-improved";
import { seasonImprovement, START_RATING } from "@/lib/ratings/improvement";
import { seasonTeams, type RaceTeams } from "@/lib/ratings/season-teams";
import { RatingsChart, type EntitySeries, type RoundInfo } from "@/components/ratings-chart";

type Entity = {
  name: string;
  teamId?: string;
  final: number;
  color: string;
  series: { year: number; round: number; rating: number }[];
};
type RatingsFile = {
  rounds: { year: number; round: number; raceName: string }[];
  drivers: Record<string, Entity>;
  teams: Record<string, Entity>;
};

const toSeries = (rows: Record<string, Entity>, short: (name: string) => string): EntitySeries[] =>
  Object.entries(rows).map(([id, d]) => ({
    id,
    name: d.name,
    short: short(d.name),
    final: d.final,
    color: d.color,
    points: d.series.map(({ year, round, rating }) => ({ year, round, rating })),
  }));

const surname = (name: string) => name.split(" ").slice(-1)[0];
const teamShort = (name: string) =>
  name
    .replace(/^Scuderia /, "")
    .replace(/ (Formula 1|F1) Team$/, "")
    .replace(/ Racing$/, "");

type TeammatesFile = { years: YearsData };

async function loadRatings() {
  "use cache";
  const raw = await readFile(path.join(process.cwd(), "data/derived/ratings.json"), "utf8");
  const data = JSON.parse(raw) as RatingsFile;
  const allRounds: RoundInfo[] = data.rounds.map(({ year, round, raceName }) => ({ year, round, raceName }));
  const names = new Map(data.rounds.map((r) => [`${r.year}-${r.round}`, r.raceName]));
  const raceLabel = (p: { year: number; round: number }) =>
    `${p.year} ${(names.get(`${p.year}-${p.round}`) ?? `Round ${p.round}`).replace(/ Grand Prix$/, " GP")}`;
  const latestYear = Math.max(...allRounds.map((r) => r.year));
  const mates = JSON.parse(
    await readFile(path.join(process.cwd(), "data/derived/teammates.json"), "utf8"),
  ) as TeammatesFile;
  const mateYears: YearsData = Object.fromEntries(
    Object.entries(mates.years).map(([y, teams]) => [
      y,
      Object.fromEntries(Object.entries(teams).map(([id, t]) => [id, { ...t, name: teamShort(t.name) }])),
    ]),
  );
  // Open on the first driver of the strongest car in the latest season.
  const latestMates = mateYears[String(Math.max(...Object.keys(mateYears).map(Number)))] ?? {};
  const topTeam = Object.entries(latestMates)
    .filter(([, t]) => t.pairs.length > 0)
    .sort(([a], [b]) => (data.teams[b]?.final ?? 0) - (data.teams[a]?.final ?? 0))[0];
  const defaultDriverId = topTeam?.[1].pairs[0].a.id;
  // Every driver in the data. Active means they raced in the latest season.
  const driverRows: DriverRow[] = Object.entries(data.drivers).map(([id, d]) => {
    // Key by season and round, so rounds from different seasons never collide.
    const byRound = new Map(d.series.map((p) => [`${p.year}-${p.round}`, p.rating]));
    const team = d.teamId ? data.teams[d.teamId]?.name : undefined;
    let peak = d.series[0];
    for (const p of d.series) if (p.rating > peak.rating) peak = p;
    return {
      id,
      name: d.name,
      team: team ? teamShort(team) : "",
      color: d.color,
      races: d.series.length,
      start: START_RATING,
      final: d.final,
      peak: peak.rating,
      peakRace: raceLabel(peak),
      firstYear: d.series[0].year,
      lastYear: d.series[d.series.length - 1].year,
      active: d.series.some((p) => p.year === latestYear),
      trajectory: [START_RATING, ...allRounds.map((r) => byRound.get(`${r.year}-${r.round}`) ?? null)],
    };
  });
  // Team per driver per season comes from the race files of seasons that are rated.
  const years = [...new Set(allRounds.map((r) => r.year))].sort((a, b) => a - b);
  const firstYear = years[0];
  const raceDir = path.join(process.cwd(), "data/races");
  const raceFiles = (
    await Promise.all(
      years.map(async (y) => {
        const dir = path.join(raceDir, String(y));
        let names: string[] = [];
        try {
          names = await readdir(dir);
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
        }
        return names
          .filter((f) => f.endsWith(".json"))
          .map((f) => path.join(dir, f));
      }),
    )
  ).flat();
  const races = await Promise.all(
    raceFiles.map(async (f) => JSON.parse(await readFile(f, "utf8")) as RaceTeams),
  );
  const teamBySeason = seasonTeams(races);
  const inputs = Object.entries(data.drivers).map(([id, d]) => ({
    id,
    name: d.name,
    color: d.color,
    series: d.series,
  }));
  const rowsBySeason: Record<number, SeasonRow[]> = {};
  for (const y of years) {
    rowsBySeason[y] = seasonImprovement(inputs, y, firstYear).map((r) => {
      const team = teamBySeason.get(`${y}:${r.id}`);
      return { ...r, team: team ? teamShort(team) : "" };
    });
  }
  return {
    allRounds,
    years,
    rowsBySeason,
    driverRows,
    drivers: toSeries(data.drivers, surname),
    teams: toSeries(data.teams, teamShort),
    mateYears,
    defaultDriverId,
  };
}

export default async function Home() {
  const { allRounds, years, rowsBySeason, driverRows, drivers, teams, mateYears, defaultDriverId } =
    await loadRatings();
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-14 px-4 py-10 sm:px-6">
      <header className="space-y-1">
        <h1 className="text-4xl font-semibold tracking-tight">FormELO 1</h1>
        <p className="text-muted-foreground">
          Elo ratings for Formula 1 drivers and teams, and how teammates stack up.{" "}
          <Link href="/methodology" className="underline underline-offset-4">
            How the numbers work
          </Link>
          {" · "}
          <a
            href="https://github.com/mir-mirsodikov/formELO-1"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            GitHub
          </a>
        </p>
      </header>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Driver Elo ratings</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          Rating after each grand prix of the chosen season. A new driver starts at 1500 and keeps
          their rating from one season to the next. A driver&apos;s rating is their gap to their
          teammates, so compare within a team, not across teams.
        </p>
        <RatingsChart
          items={drivers}
          rounds={allRounds}
          noun="driver"
          defaultFocus={["max_verstappen", "antonelli"]}
        />
      </section>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Lifetime leaderboard</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          Spans the {years[0]}–{years[years.length - 1]} seasons. Ranked by peak rating, with the
          race it came after. Active drivers are highlighted yellow.
        </p>
        <DriverTable rows={driverRows} />
      </section>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Most improved</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          How far each driver&apos;s rating moved over a season. Ratings are relative to teammates,
          so a gain can reflect a teammate leaving rather than the driver getting faster. Rookies
          (a first season in the data) start at 1500. Drivers need at least 5 races in the season
          to be listed.
        </p>
        <MostImproved seasons={years} rowsBySeason={rowsBySeason} />
      </section>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Team Elo ratings</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          How strong each car is, after each grand prix. Teams start at 1500 and move with the
          combined result of their drivers, so this is the part of the picture the driver ratings
          leave out.
        </p>
        <RatingsChart items={teams} rounds={allRounds} noun="team" />
      </section>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Teammate head-to-head</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          Teammates share a car, so the gap between them is mostly the driver. Pick a driver and
          one of their teammates to see every season the pair shared a team, and the career total
          across them. Each bar splits the races, qualifying sessions or points between the two.
        </p>
        <TeammateH2H years={mateYears} defaultDriverId={defaultDriverId} />
      </section>
    </main>
  );
}
