import { describe, expect, it } from "vitest";
import type { QualyEntry, RaceEntry, RoundRecord } from "../ingest/types";
import { buildTeammates, parseLap, wilson } from "./teammates";

const race = (
  driverId: string,
  teamId: string,
  over: Partial<RaceEntry> = {},
): RaceEntry => ({
  driverId,
  driverName: driverId.toUpperCase(),
  teamId,
  teamName: `Team ${teamId}`,
  status: "classified",
  position: 1,
  lapsDown: null,
  gridPosition: 1,
  points: 0,
  ...over,
});

const qualy = (driverId: string, teamId: string, over: Partial<QualyEntry> = {}): QualyEntry => ({
  driverId,
  teamId,
  q1: null,
  q2: null,
  q3: null,
  gridPosition: null,
  ...over,
});

const round = (n: number, results: RaceEntry[], qualifying: QualyEntry[] = []): RoundRecord => ({
  year: 2026,
  round: n,
  raceId: `r${n}`,
  raceName: `Race ${n}`,
  date: "2026-03-01",
  results,
  qualifying,
});

const colors = new Map([
  ["a", "#111111"],
  ["b", "#222222"],
  ["c", "#333333"],
]);

describe("parseLap", () => {
  it("parses m:ss.mmm to seconds and rejects nulls", () => {
    expect(parseLap("1:13.953")).toBeCloseTo(73.953);
    expect(parseLap(null)).toBeNull();
  });
});

describe("wilson", () => {
  it("is wide for small samples and straddles 0.5 for a 12-10 split", () => {
    const w = wilson(12, 22);
    expect(w!.lo).toBeLessThan(0.5);
    expect(w!.hi).toBeGreaterThan(0.5);
  });
  it("is null with no decisive results", () => {
    expect(wilson(0, 0)).toBeNull();
  });
});

describe("buildTeammates", () => {
  it("counts race wins, draws (two DNFs) and skips DNS", () => {
    const rounds = [
      round(1, [race("a", "x", { position: 1, points: 25 }), race("b", "x", { position: 2, points: 18 })]),
      round(2, [
        race("a", "x", { status: "dnf", position: null }),
        race("b", "x", { status: "dnf", position: null }),
      ]),
      round(3, [race("a", "x", { position: 5, points: 10 }), race("b", "x", { status: "dns", position: null })]),
    ];
    const [pair] = buildTeammates(rounds, colors).x.pairs;
    expect(pair.rounds).toBe(2);
    expect(pair.race).toMatchObject({ a: 1, b: 0, draws: 1 });
    expect(pair.points).toEqual({ a: 25, b: 18 });
  });

  it("scores a DNF as a loss to a finisher", () => {
    const rounds = [
      round(1, [race("a", "x", { status: "dnf", position: null }), race("b", "x", { position: 9 })]),
    ];
    expect(buildTeammates(rounds, colors).x.pairs[0].race).toMatchObject({ a: 0, b: 1 });
  });

  it("compares qualifying on the latest session both reached and gives the gap", () => {
    const rounds = [
      round(
        1,
        [race("a", "x"), race("b", "x", { position: 2 })],
        [
          qualy("a", "x", { q1: "1:20.000", q2: "1:19.000", q3: "1:18.000", gridPosition: 1 }),
          qualy("b", "x", { q1: "1:20.100", q2: "1:19.500", q3: null, gridPosition: 2 }),
        ],
      ),
    ];
    const q = buildTeammates(rounds, colors).x.pairs[0].qualy;
    expect(q).toMatchObject({ a: 1, b: 0, n: 1 });
    // a faster in Q2: (79.0 - 79.5) / 79.5 * 100
    expect(q.gapPct).toBeCloseTo(-0.629, 2);
    expect(q.gapN).toBe(1);
  });

  it("falls back to grid position when no common timed session exists", () => {
    const rounds = [
      round(
        1,
        [race("a", "x"), race("b", "x", { position: 2 })],
        [
          qualy("a", "x", { gridPosition: 4 }),
          qualy("b", "x", { gridPosition: 3 }),
        ],
      ),
    ];
    const q = buildTeammates(rounds, colors).x.pairs[0].qualy;
    expect(q).toMatchObject({ a: 0, b: 1, n: 1, gapPct: null, gapN: 0 });
  });

  it("makes a pair for each combination within a team, only counting shared rounds", () => {
    const rounds = [
      round(1, [race("a", "x"), race("b", "x", { position: 2 })]),
      round(2, [race("a", "x"), race("c", "x", { position: 2 })]),
    ];
    const pairs = buildTeammates(rounds, colors).x.pairs;
    expect(pairs.map((p) => [p.a.id, p.b.id, p.rounds])).toEqual([
      ["a", "b", 1],
      ["a", "c", 1],
    ]);
  });
});
