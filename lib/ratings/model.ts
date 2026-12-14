import type { RaceEntry, RoundRecord } from "../ingest/types";
import { entrantsOf, pairScore } from "./matchups";
import type { Params, PairPrediction, Ratings, RoundResult } from "./types";

const START = 1500;

export function expectedScore(pi: number, pj: number, scale: number): number {
  return 1 / (1 + 10 ** ((pj - pi) / scale));
}

export function newRatings(): Ratings {
  return { drivers: new Map(), teams: new Map() };
}

function performance(entry: RaceEntry, ratings: Ratings, params: Params): number {
  const d = ratings.drivers.get(entry.driverId) ?? START;
  if (params.variant === "single") return d;
  return d + (ratings.teams.get(entry.teamId) ?? START);
}

type Pair = { i: number; j: number; e: number; s: number };

/** The one per-pair loop: every unordered pair of entrants, i before j. */
function pairsOf(field: RaceEntry[], ratings: Ratings, params: Params): Pair[] {
  const perf = field.map((x) => performance(x, ratings, params));
  const pairs: Pair[] = [];
  for (let i = 0; i < field.length; i++) {
    for (let j = i + 1; j < field.length; j++) {
      pairs.push({
        i,
        j,
        e: expectedScore(perf[i], perf[j], params.scale),
        s: pairScore(field[i], field[j]),
      });
    }
  }
  return pairs;
}

export function predictPairs(
  entrants: RaceEntry[],
  ratings: Ratings,
  params: Params,
): PairPrediction[] {
  return pairsOf(entrantsOf(entrants), ratings, params).map(({ e, s }) => ({ e, s }));
}

export function raceSurprises(
  entrants: RaceEntry[],
  ratings: Ratings,
  params: Params,
): Map<string, number> {
  const field = entrantsOf(entrants);
  const sums = field.map(() => 0);
  for (const { i, j, e, s } of pairsOf(field, ratings, params)) {
    sums[i] += s - e;
    sums[j] += e - s; // j's score against i is 1 - s, expected 1 - e
  }
  const out = new Map<string, number>();
  field.forEach((x, k) => out.set(x.driverId, sums[k] / (field.length - 1)));
  return out;
}

export function applyRace(
  entrants: RaceEntry[],
  ratings: Ratings,
  params: Params,
): Ratings {
  const field = entrantsOf(entrants);
  if (field.length < 2) return ratings;

  const r = raceSurprises(field, ratings, params);
  const drivers = new Map(ratings.drivers);
  const teams = new Map(ratings.teams);

  if (params.variant === "single") {
    for (const x of field) {
      drivers.set(
        x.driverId,
        (drivers.get(x.driverId) ?? START) + params.kDriver * r.get(x.driverId)!,
      );
    }
    return { drivers, teams };
  }

  // A solo entrant's missing teammate counts as surprise 0, so divide by at least 2.
  const teamSum = new Map<string, number>();
  const teamCount = new Map<string, number>();
  for (const x of field) {
    teamSum.set(x.teamId, (teamSum.get(x.teamId) ?? 0) + r.get(x.driverId)!);
    teamCount.set(x.teamId, (teamCount.get(x.teamId) ?? 0) + 1);
  }
  const rbar = (teamId: string) =>
    teamSum.get(teamId)! / Math.max(teamCount.get(teamId)!, 2);

  for (const x of field) {
    const d = r.get(x.driverId)! - rbar(x.teamId);
    drivers.set(x.driverId, (drivers.get(x.driverId) ?? START) + params.kDriver * d);
  }
  for (const teamId of teamSum.keys()) {
    teams.set(teamId, (teams.get(teamId) ?? START) + params.kTeam * rbar(teamId));
  }
  return { drivers, teams };
}

function assertUnique(record: RoundRecord): void {
  const seen = new Set<string>();
  for (const x of record.results) {
    if (seen.has(x.driverId)) {
      throw new Error(
        `Duplicate driverId ${x.driverId} in round ${record.year}/${record.round}`,
      );
    }
    seen.add(x.driverId);
  }
}

export function replay(rounds: RoundRecord[], params: Params): RoundResult[] {
  const ordered = [...rounds].sort((a, b) => a.year - b.year || a.round - b.round);
  let ratings = newRatings();
  return ordered.map((record) => {
    assertUnique(record);
    const field = entrantsOf(record.results);
    const pairs = predictPairs(field, ratings, params);
    ratings = applyRace(field, ratings, params);
    const drivers: Record<string, number> = {};
    const teams: Record<string, number> = {};
    for (const x of field) {
      drivers[x.driverId] = ratings.drivers.get(x.driverId) ?? START;
      if (params.variant !== "single") {
        teams[x.teamId] = ratings.teams.get(x.teamId) ?? START;
      }
    }
    return {
      year: record.year,
      round: record.round,
      raceName: record.raceName,
      date: record.date,
      pairs,
      drivers,
      teams,
    };
  });
}
