import fs from "node:fs";
import path from "node:path";
import type { RoundRecord } from "../ingest/types";
import { readRound, readSeason, storedRounds, writeJson } from "../ingest/store";
import {
  COIN_FLIP_LOG_LOSS,
  GRID,
  TOLERANCE,
  backtest,
  scorePairs,
  searchParams,
  type Score,
} from "./backtest";
import { TEAM_COLORS, assignDriverColors } from "./colors";
import { buildTeammates } from "../teammates/teammates";
import { replay } from "./model";
import type { Params, RoundResult } from "./types";

type Missing = { year: number; round: number };

/** Highest year with a season file on disk, or -Infinity when there are none. */
function latestSeasonYear(dataDir: string): number {
  const dir = path.join(dataDir, "seasons");
  if (!fs.existsSync(dir)) return -Infinity;
  const years = fs
    .readdirSync(dir)
    .map((f) => /^(\d+)\.json$/.exec(f))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]));
  return years.length ? Math.max(...years) : -Infinity;
}

export function loadRounds(
  dataDir: string,
  startYear: number,
): { rounds: RoundRecord[]; missing: Missing[] } {
  const rounds: RoundRecord[] = [];
  const missing: Missing[] = [];
  const lastYear = latestSeasonYear(dataDir);
  for (let year = startYear; year <= lastYear; year++) {
    const season = readSeason(dataDir, year);
    if (!season) {
      missing.push({ year, round: 0 }); // round 0 = the whole season file
      continue;
    }
    const stored = storedRounds(dataDir, year);
    // The latest season may be in progress: it only needs every listed round
    // up to the highest stored one. Earlier seasons must be complete.
    const isLatest = year === lastYear;
    const ceiling = isLatest ? Math.max(0, ...stored) : Infinity;
    for (const { round } of season.rounds) {
      if (round > ceiling) continue;
      if (!stored.has(round)) {
        missing.push({ year, round });
        continue;
      }
      const record = readRound(dataDir, year, round);
      if (record) rounds.push(record);
    }
  }
  return { rounds, missing };
}

const round2 = (x: number) => Math.round(x * 100) / 100;

type Entity = {
  name: string;
  races: number;
  final: number;
  /** Drivers: their latest team. Teams: their own id. */
  teamId?: string;
  color?: string;
  series: Array<{ year: number; round: number; rating: number }>;
};

function buildRatings(
  rounds: RoundRecord[],
  results: RoundResult[],
  chosen: Params,
  startYear: number,
) {
  const names = new Map<string, string>();
  const latestTeam = new Map<string, string>();
  for (const r of rounds) {
    for (const x of r.results) {
      latestTeam.set(x.driverId, x.teamId);
      names.set(x.driverId, x.driverName);
      names.set(`team:${x.teamId}`, x.teamName);
    }
  }
  const collect = (key: "drivers" | "teams") => {
    const out = new Map<string, Entity>();
    for (const r of results) {
      for (const [id, rating] of Object.entries(r[key])) {
        const prefix = key === "teams" ? "team:" : "";
        const e = out.get(id) ?? { name: names.get(prefix + id) ?? id, races: 0, final: 0, series: [] };
        e.races += 1;
        e.final = round2(rating);
        e.series.push({ year: r.year, round: r.round, rating: round2(rating) });
        out.set(id, e);
      }
    }
    return Object.fromEntries([...out].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  };
  const drivers = collect("drivers");
  const teams = collect("teams");
  const colors = assignDriverColors(
    Object.entries(drivers).map(([driverId, e]) => ({
      driverId,
      teamId: latestTeam.get(driverId) ?? "",
      races: e.races,
    })),
  );
  for (const [id, e] of Object.entries(drivers)) {
    e.teamId = latestTeam.get(id);
    e.color = colors.get(id);
  }
  for (const [id, e] of Object.entries(teams)) {
    e.teamId = id;
    e.color = TEAM_COLORS[id];
  }
  const first = results[0];
  const last = results[results.length - 1];
  return {
    params: { kDriver: chosen.kDriver, kTeam: chosen.kTeam, scale: chosen.scale, startYear },
    coverage: {
      first: { year: first.year, round: first.round },
      last: { year: last.year, round: last.round },
      rounds: results.length,
    },
    rounds: results.map(({ year, round, raceName, date }) => ({ year, round, raceName, date })),
    drivers,
    teams,
  };
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const roundScore = (s: Score): Score => ({
  logLoss: round6(s.logLoss),
  brier: round6(s.brier),
  n: s.n,
});

const pairsOf = (results: RoundResult[]) => results.flatMap((r) => r.pairs);

export function runCompute(opts: { dataDir: string; startYear: number }): {
  written: boolean;
  missing: Missing[];
} {
  const { rounds, missing } = loadRounds(opts.dataDir, opts.startYear);
  if (missing.length > 0 || rounds.length === 0) return { written: false, missing };

  const { chosen, best } = searchParams(rounds);
  const { chosen: singleChosen } = searchParams(rounds, "single");
  const split = replay(rounds, chosen);
  const single = replay(rounds, singleChosen);

  const ratings = buildRatings(rounds, split, chosen, opts.startYear);
  const splitScore = roundScore(scorePairs(pairsOf(split)));
  const splitExclRound1 = roundScore(backtest(rounds, chosen, { skipFirstRound: true }));
  const backtestOut = {
    inSample: true,
    includesRound1: true,
    selectionExcludesRound1: true,
    searched: GRID,
    tolerance: TOLERANCE,
    chosen: { kDriver: chosen.kDriver, kTeam: chosen.kTeam, scale: chosen.scale },
    best: { kDriver: best.kDriver, kTeam: best.kTeam, scale: best.scale },
    singleParams: { kDriver: singleChosen.kDriver, kTeam: singleChosen.kTeam, scale: singleChosen.scale },
    scores: {
      split: splitScore,
      splitExclRound1,
      single: roundScore(scorePairs(pairsOf(single))),
      coinFlip: { logLoss: round6(COIN_FLIP_LOG_LOSS), brier: 0.25, n: splitScore.n },
    },
  };

  const derived = path.join(opts.dataDir, "derived");
  const a = writeJson(path.join(derived, "ratings.json"), ratings);
  const b = writeJson(path.join(derived, "backtest.json"), backtestOut);
  const colors = new Map(
    Object.entries(ratings.drivers).map(([id, e]) => [id, e.color ?? "#8a8f98"]),
  );
  const byYear = new Map<number, typeof rounds>();
  for (const r of rounds) byYear.set(r.year, [...(byYear.get(r.year) ?? []), r]);
  const years: Record<string, ReturnType<typeof buildTeammates>> = {};
  for (const y of [...byYear.keys()].sort((p, q) => p - q)) {
    const teammates = buildTeammates(byYear.get(y)!, colors);
    for (const [id, t] of Object.entries(teammates)) t.color = TEAM_COLORS[id];
    years[String(y)] = teammates;
  }
  const c = writeJson(path.join(derived, "teammates.json"), { years });
  return { written: a || b || c, missing };
}
