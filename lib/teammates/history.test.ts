import { describe, expect, it } from "vitest";
import { listDrivers, pairHistory, teammatesOf, type YearsData } from "./history";
import type { TeammatePair } from "./teammates";

const ref = (id: string, name: string) => ({ id, name, color: "#111111" });

function pair(
  a: [string, string],
  b: [string, string],
  rounds: number,
  gapPct: number | null,
  gapN: number,
  raceA = 2,
  raceB = 1,
): TeammatePair {
  return {
    a: ref(...a),
    b: ref(...b),
    rounds,
    race: { a: raceA, b: raceB, draws: 0, share: { p: 0.7, lo: 0.5, hi: 0.9 } },
    qualy: { a: 3, b: 1, draws: 0, n: 4, gapPct, gapN, share: { p: 0.75, lo: 0.4, hi: 0.95 } },
    points: { a: 30, b: 10 },
  };
}

const A: [string, string] = ["a", "Alice Zed"];
const B: [string, string] = ["b", "Bob Young"];
const D: [string, string] = ["d", "Dan Alpha"];

const data: YearsData = {
  "2023": { w: { name: "Team W", pairs: [pair(A, D, 5, -0.5, 5)] } },
  "2024": { x: { name: "Team X", pairs: [pair(A, B, 10, -1.0, 3)] } },
  "2025": {
    y: { name: "Team Y", pairs: [pair(A, B, 8, 0.0, 1)] },
    z: { name: "Team Z", pairs: [] },
  },
};

describe("listDrivers", () => {
  it("lists only drivers with a teammate, with first/last year, sorted by surname", () => {
    const list = listDrivers(data);
    expect(list.map((d) => d.id)).toEqual(["d", "b", "a"]);
    const a = list.find((d) => d.id === "a")!;
    expect([a.firstYear, a.lastYear]).toEqual([2023, 2025]);
    const dd = list.find((d) => d.id === "d")!;
    expect([dd.firstYear, dd.lastYear]).toEqual([2023, 2023]);
  });
});

describe("teammatesOf", () => {
  it("returns each teammate once with summed rounds, lastYear desc", () => {
    const mates = teammatesOf(data, "a");
    expect(mates.map((m) => m.id)).toEqual(["b", "d"]);
    expect(mates[0].rounds).toBe(18);
    expect([mates[0].firstYear, mates[0].lastYear]).toEqual([2024, 2025]);
  });

  it("works from the stored b side", () => {
    expect(teammatesOf(data, "b").map((m) => m.id)).toEqual(["a"]);
  });
});

describe("pairHistory", () => {
  it("flips counts, refs and gap sign when asked from the other side", () => {
    const fwd = pairHistory(data, "a", "b")!;
    const rev = pairHistory(data, "b", "a")!;
    expect(rev.career.race.a).toBe(fwd.career.race.b);
    expect(rev.career.race.b).toBe(fwd.career.race.a);
    expect(rev.career.qualy.a).toBe(fwd.career.qualy.b);
    expect(rev.career.points.a).toBe(fwd.career.points.b);
    expect(rev.career.qualy.gapPct).toBeCloseTo(-(fwd.career.qualy.gapPct as number), 10);
    expect(rev.seasons[0].pair.a.id).toBe("b");
    expect(rev.seasons[0].pair.b.id).toBe("a");
    expect(rev.seasons[0].pair.qualy.gapPct).toBeCloseTo(-(fwd.seasons[0].pair.qualy.gapPct as number), 10);
    expect(rev.seasons[0].pair.race.share).toEqual({ p: 0.30000000000000004, lo: 0.09999999999999998, hi: 0.5 });
  });

  it("weights career gap by gapN", () => {
    expect(pairHistory(data, "a", "b")!.career.qualy.gapPct).toBe(-0.75);
  });

  it("gives null career gap when no season has gap data", () => {
    const d: YearsData = { "2024": { x: { name: "X", pairs: [pair(A, B, 3, null, 0)] } } };
    expect(pairHistory(d, "a", "b")!.career.qualy.gapPct).toBeNull();
    expect(pairHistory(d, "b", "a")!.career.qualy.gapPct).toBeNull();
  });

  it("returns one line per team-season, newest first, with summed rounds", () => {
    const h = pairHistory(data, "a", "b")!;
    expect(h.seasons.map((s) => [s.year, s.teamName])).toEqual([
      [2025, "Team Y"],
      [2024, "Team X"],
    ]);
    expect(h.career.rounds).toBe(18);
  });

  it("returns null for drivers never teammates", () => {
    expect(pairHistory(data, "b", "d")).toBeNull();
  });
});
