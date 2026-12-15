import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeRound } from "../ingest/normalize";
import type { RaceEntry, RoundRecord } from "../ingest/types";
import { COIN_FLIP_LOG_LOSS, GRID, TOLERANCE, backtest, scorePairs, searchParams } from "./backtest";

function row(driverId: string, teamId: string, position: number): RaceEntry {
  return {
    driverId,
    driverName: driverId,
    teamId,
    teamName: teamId,
    status: "classified",
    position,
    lapsDown: null,
    gridPosition: null,
    points: 0,
  };
}

function round(year: number, rnd: number): RoundRecord {
  return {
    year,
    round: rnd,
    raceId: `${year}-${rnd}`,
    raceName: `GP ${rnd}`,
    date: `${year}-01-0${rnd}`,
    results: [row("a1", "A", 1), row("a2", "A", 2), row("b1", "B", 3), row("b2", "B", 4)],
    qualifying: [],
  };
}

describe("scorePairs", () => {
  it("scores a coin-flip prediction as ln 2 and Brier 0.25", () => {
    const r = scorePairs([{ e: 0.5, s: 1 }]);
    expect(r.logLoss).toBeCloseTo(Math.LN2, 6);
    expect(r.brier).toBe(0.25);
    expect(r.n).toBe(1);
  });

  it("rewards a confident correct prediction", () => {
    expect(scorePairs([{ e: 0.9, s: 1 }]).logLoss).toBeLessThan(scorePairs([{ e: 0.5, s: 1 }]).logLoss);
  });

  it("clips so a certain wrong prediction stays finite", () => {
    expect(Number.isFinite(scorePairs([{ e: 1, s: 0 }]).logLoss)).toBe(true);
  });
});

describe("backtest", () => {
  it("gives ln 2 on a single race from equal ratings", () => {
    // Every e is 0.5 when ratings are equal, whatever the outcomes (draws included).
    const load = (name: string) =>
      JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}`, import.meta.url), "utf8"));
    const race = load("race-2026-1.json");
    const qualy = load("qualy-2026-1.json");
    const rounds = [normalizeRound(2026, race.races.results, race, qualy.races.results)];
    const r = backtest(rounds, { kDriver: 20, kTeam: 20, scale: 400 }, { skipFirstRound: false });
    expect(r.logLoss).toBeCloseTo(COIN_FLIP_LOG_LOSS, 9);
    expect(COIN_FLIP_LOG_LOSS).toBe(Math.LN2);
  });
});

describe("searchParams", () => {
  const rounds = [1, 2, 3, 4].map((n) => round(2025, n)).concat([1, 2, 3, 4].map((n) => round(2026, n)));

  it("covers the whole grid and picks the best-scoring setting", () => {
    const s = searchParams(rounds);
    expect(s.results).toHaveLength(GRID.kDriver.length * GRID.kTeam.length * GRID.scale.length);
    expect(s.results).toHaveLength(48);
    const loss = (p: typeof s.best) =>
      s.results.find((r) => r.params.kDriver === p.kDriver && r.params.kTeam === p.kTeam && r.params.scale === p.scale)!.logLoss;
    expect(loss(s.chosen)).toBe(loss(s.best));
    const minLoss = Math.min(...s.results.map((r) => r.logLoss));
    expect(loss(s.best)).toBe(minLoss);
  });

  it("chooses the smallest kDriver + kTeam among the best-scoring settings, ties by scale nearest 400", () => {
    const s = searchParams(rounds);
    const best = Math.min(...s.results.map((r) => r.logLoss));
    const within = s.results.filter((r) => r.logLoss <= best + TOLERANCE);
    const minK = Math.min(...within.map((r) => r.params.kDriver + r.params.kTeam));
    expect(s.chosen.kDriver + s.chosen.kTeam).toBe(minK);
    const tied = within.filter((r) => r.params.kDriver + r.params.kTeam === minK);
    const minDist = Math.min(...tied.map((r) => Math.abs(r.params.scale - 400)));
    expect(Math.abs(s.chosen.scale - 400)).toBe(minDist);
  });

  it("tunes the single variant over kDriver and scale only", () => {
    const s = searchParams(rounds, "single");
    expect(s.chosen.variant).toBe("single");
    expect(s.chosen.kTeam).toBe(GRID.kTeam[0]);
    expect(s.results).toHaveLength(GRID.kDriver.length * GRID.scale.length);
    expect(s.results).toHaveLength(12);
    const loss = (p: typeof s.best) =>
      s.results.find((r) => r.params.kDriver === p.kDriver && r.params.scale === p.scale)!.logLoss;
    expect(loss(s.chosen)).toBe(loss(s.best));
  });

  it("breaks exact ties toward the smaller kDriver + kTeam", () => {
    // One round is predicted at 0.5 whatever the parameters: every setting ties.
    const s = searchParams([round(2026, 1)]);
    expect(new Set(s.results.map((r) => r.logLoss)).size).toBe(1);
    expect(s.chosen).toEqual({ kDriver: 5, kTeam: 5, scale: 400 });
  });

  it("scores each setting without round 1", () => {
    const s = searchParams(rounds);
    const p = s.results[0].params;
    expect(s.results[0].logLoss).toBe(backtest(rounds, p, { skipFirstRound: true }).logLoss);
    expect(s.results[0].logLoss).not.toBe(backtest(rounds, p).logLoss);
  });
});
