import type { Interval, TeammatePair } from "./teammates";
import type { TeammatesByTeam } from "./teammates";

export type YearsData = Record<string, TeammatesByTeam>;
export type DriverRef = { id: string; name: string; color: string };
export type DriverEntry = DriverRef & { firstYear: number; lastYear: number };
/** Rounds together, all years. */
export type Mate = DriverEntry & { rounds: number };
/** `pair` is oriented so pair.a is the chosen driver. */
export type SeasonLine = { year: number; teamName: string; pair: TeammatePair };
export type Career = {
  rounds: number;
  race: { a: number; b: number; draws: number };
  qualy: { a: number; b: number; draws: number; gapPct: number | null };
  points: { a: number; b: number };
};

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

const surname = (name: string) => name.trim().split(/\s+/).pop() ?? name;
const byName = (x: { name: string }, y: { name: string }) =>
  surname(x.name).localeCompare(surname(y.name)) || x.name.localeCompare(y.name);

const flipInterval = (i: Interval | null): Interval | null =>
  i && { p: 1 - i.p, lo: 1 - i.hi, hi: 1 - i.lo };

/** Swap sides so the other driver becomes `a`. */
function flip(p: TeammatePair): TeammatePair {
  return {
    a: p.b,
    b: p.a,
    rounds: p.rounds,
    race: { a: p.race.b, b: p.race.a, draws: p.race.draws, share: flipInterval(p.race.share) },
    qualy: {
      a: p.qualy.b,
      b: p.qualy.a,
      draws: p.qualy.draws,
      n: p.qualy.n,
      gapN: p.qualy.gapN,
      gapPct: p.qualy.gapPct === null ? null : -p.qualy.gapPct || 0,
      share: flipInterval(p.qualy.share),
    },
    points: { a: p.points.b, b: p.points.a },
  };
}

/** Every stored pair, with the year and team it belongs to. */
function* allPairs(data: YearsData): Generator<{ year: number; teamName: string; pair: TeammatePair }> {
  for (const [y, teams] of Object.entries(data)) {
    for (const team of Object.values(teams)) {
      for (const pair of team.pairs) yield { year: Number(y), teamName: team.name, pair };
    }
  }
}

/** Only drivers with at least one teammate; sorted by surname then name. */
export function listDrivers(data: YearsData): DriverEntry[] {
  const map = new Map<string, DriverEntry>();
  for (const { year, pair } of allPairs(data)) {
    for (const d of [pair.a, pair.b]) {
      const e = map.get(d.id);
      if (!e) map.set(d.id, { ...d, firstYear: year, lastYear: year });
      else {
        e.firstYear = Math.min(e.firstYear, year);
        e.lastYear = Math.max(e.lastYear, year);
      }
    }
  }
  return [...map.values()].sort(byName);
}

/** Everyone who shared a team with `driverId`, most recent first. */
export function teammatesOf(data: YearsData, driverId: string): Mate[] {
  const map = new Map<string, Mate>();
  for (const { year, pair } of allPairs(data)) {
    const other = pair.a.id === driverId ? pair.b : pair.b.id === driverId ? pair.a : null;
    if (!other) continue;
    const e = map.get(other.id);
    if (!e) map.set(other.id, { ...other, firstYear: year, lastYear: year, rounds: pair.rounds });
    else {
      e.firstYear = Math.min(e.firstYear, year);
      e.lastYear = Math.max(e.lastYear, year);
      e.rounds += pair.rounds;
    }
  }
  return [...map.values()].sort((x, y) => y.lastYear - x.lastYear || byName(x, y));
}

/** Career totals and per-season lines for `aId` vs `bId`; null when never teammates. */
export function pairHistory(
  data: YearsData,
  aId: string,
  bId: string,
): { career: Career; seasons: SeasonLine[] } | null {
  const seasons: SeasonLine[] = [];
  for (const { year, teamName, pair } of allPairs(data)) {
    if (pair.a.id === aId && pair.b.id === bId) seasons.push({ year, teamName, pair });
    else if (pair.a.id === bId && pair.b.id === aId) seasons.push({ year, teamName, pair: flip(pair) });
  }
  if (!seasons.length) return null;
  seasons.sort((x, y) => y.year - x.year);

  const career: Career = {
    rounds: 0,
    race: { a: 0, b: 0, draws: 0 },
    qualy: { a: 0, b: 0, draws: 0, gapPct: null },
    points: { a: 0, b: 0 },
  };
  let gapSum = 0;
  let gapN = 0;
  for (const { pair: p } of seasons) {
    career.rounds += p.rounds;
    career.race.a += p.race.a;
    career.race.b += p.race.b;
    career.race.draws += p.race.draws;
    career.qualy.a += p.qualy.a;
    career.qualy.b += p.qualy.b;
    career.qualy.draws += p.qualy.draws;
    career.points.a += p.points.a;
    career.points.b += p.points.b;
    if (p.qualy.gapPct !== null) {
      gapSum += p.qualy.gapPct * p.qualy.gapN;
      gapN += p.qualy.gapN;
    }
  }
  career.qualy.gapPct = gapN ? round4(gapSum / gapN) : null;
  return { career, seasons };
}
