import { readFile } from "node:fs/promises";
import path from "node:path";
import { DriverTable, type DriverRow } from "@/components/driver-table";
import { TeammateH2H, type TeamH2H } from "@/components/teammate-h2h";
import { RatingsChart, type EntitySeries, type RoundInfo } from "@/components/ratings-chart";

type Entity = {
  name: string;
  teamId?: string;
  final: number;
  color: string;
  series: { round: number; rating: number }[];
};
type RatingsFile = {
  rounds: { year: number; round: number; raceName: string }[];
  drivers: Record<string, Entity>;
  teams: Record<string, Entity>;
};

/** Every driver enters at this rating; the model has no other starting point. */
const START_RATING = 1500;

const toSeries = (rows: Record<string, Entity>, short: (name: string) => string): EntitySeries[] =>
  Object.entries(rows).map(([id, d]) => ({
    id,
    name: d.name,
    short: short(d.name),
    final: d.final,
    color: d.color,
    points: d.series.map(({ round, rating }) => ({ round, rating })),
  }));

const surname = (name: string) => name.split(" ").slice(-1)[0];
const teamShort = (name: string) =>
  name
    .replace(/^Scuderia /, "")
    .replace(/ (Formula 1|F1) Team$/, "")
    .replace(/ Racing$/, "");

type TeammatesFile = {
  teams: Record<string, { name: string; color?: string; pairs: TeamH2H["pairs"] }>;
};

async function loadRatings() {
  "use cache";
  const raw = await readFile(path.join(process.cwd(), "data/derived/ratings.json"), "utf8");
  const data = JSON.parse(raw) as RatingsFile;
  const rounds: RoundInfo[] = data.rounds.map(({ round, raceName }) => ({ round, raceName }));
  const mates = JSON.parse(
    await readFile(path.join(process.cwd(), "data/derived/teammates.json"), "utf8"),
  ) as TeammatesFile;
  // Strongest cars first, so the selector opens on the top team.
  const teamH2H: TeamH2H[] = Object.entries(mates.teams)
    .map(([id, t]) => ({ id, name: teamShort(t.name), color: t.color, pairs: t.pairs }))
    .sort((a, b) => (data.teams[b.id]?.final ?? 0) - (data.teams[a.id]?.final ?? 0));
  const driverRows: DriverRow[] = Object.entries(data.drivers).map(([id, d]) => {
    const byRound = new Map(d.series.map((p) => [p.round, p.rating]));
    const team = d.teamId ? data.teams[d.teamId]?.name : undefined;
    return {
      id,
      name: d.name,
      team: team ? teamShort(team) : "",
      color: d.color,
      races: d.series.length,
      start: START_RATING,
      final: d.final,
      trajectory: [START_RATING, ...rounds.map((r) => byRound.get(r.round) ?? null)],
    };
  });
  return {
    rounds,
    driverRows,
    drivers: toSeries(data.drivers, surname),
    teams: toSeries(data.teams, teamShort),
    teamH2H,
  };
}

export default async function Home() {
  const { rounds, driverRows, drivers, teams, teamH2H } = await loadRatings();
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-14 px-4 py-10 sm:px-6">
      <section className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Driver Elo ratings, 2026</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Rating after each of {rounds.length} grands prix. Everyone starts at 1500. A driver&apos;s
          rating is their gap to their teammates, so compare within a team, not across teams.
        </p>
        <RatingsChart
          items={drivers}
          rounds={rounds}
          noun="driver"
          defaultFocus={["max_verstappen", "antonelli"]}
        />
      </section>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">All drivers, 2026</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          Every driver, whatever the chart above shows. Start is the rating everyone enters the
          season with; the line traces each driver from there through all {rounds.length} rounds.
        </p>
        <DriverTable rows={driverRows} />
      </section>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Team Elo ratings, 2026</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          How strong each car is, after each grand prix. Teams start at 1500 and move with the
          combined result of their drivers, so this is the part of the picture the driver ratings
          leave out.
        </p>
        <RatingsChart items={teams} rounds={rounds} noun="team" />
      </section>
      <section className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Teammate head-to-head, 2026</h2>
        <p className="mb-6 text-sm text-muted-foreground">
          Teammates share a car, so the gap between them is mostly the driver. Each bar counts who
          finished ahead; the range shows how much a small sample can mislead, and a split is
          called too close unless the range clears 50%.
        </p>
        <TeammateH2H teams={teamH2H} />
      </section>
    </main>
  );
}
