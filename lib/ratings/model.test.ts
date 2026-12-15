import { describe, expect, it } from "vitest";
import type { RaceEntry, RoundRecord } from "../ingest/types";
import {
  applyRace,
  expectedScore,
  newRatings,
  predictPairs,
  raceSurprises,
  replay,
} from "./model";
import type { Params, Ratings } from "./types";

function row(driverId: string, teamId: string, partial: Partial<RaceEntry> = {}): RaceEntry {
  return {
    driverId,
    driverName: driverId,
    teamId,
    teamName: teamId,
    status: "classified",
    position: null,
    lapsDown: null,
    gridPosition: null,
    points: 0,
    ...partial,
  };
}

function ratingsOf(drivers: Record<string, number>, teams: Record<string, number>): Ratings {
  return { drivers: new Map(Object.entries(drivers)), teams: new Map(Object.entries(teams)) };
}

function round(year: number, rnd: number, results: RaceEntry[]): RoundRecord {
  return { year, round: rnd, raceId: `${year}-${rnd}`, raceName: `GP ${rnd}`, date: `${year}-01-0${rnd}`, results, qualifying: [] };
}

const split: Params = { kDriver: 1, kTeam: 1, scale: 400 };

describe("expectedScore", () => {
  it("is 0.5 for equal ratings and about 0.640 for +100", () => {
    expect(expectedScore(1500, 1500, 400)).toBe(0.5);
    expect(expectedScore(1600, 1500, 400)).toBeCloseTo(0.64, 3);
  });
});

describe("applyRace single variant (math doc section 2)", () => {
  it("moves A, B, C by -14, +10, +4", () => {
    const params: Params = { kDriver: 20, kTeam: 20, scale: 400, variant: "single" };
    const entrants = [
      row("B", "tb", { position: 1 }),
      row("C", "tc", { position: 2 }),
      row("A", "ta", { position: 3 }),
    ];
    const before = ratingsOf({ A: 1600, B: 1500, C: 1400 }, { ta: 1500, tb: 1500, tc: 1500 });
    const after = applyRace(entrants, before, params);
    // The doc rounds E to two places, so exact values differ slightly (A is -13.998).
    expect(after.drivers.get("A")! - 1600).toBeCloseTo(-13.998, 2);
    expect(after.drivers.get("B")! - 1500).toBeCloseTo(10, 2);
    expect(after.drivers.get("C")! - 1400).toBeCloseTo(3.998, 2);
    expect(after.teams).toEqual(before.teams);
  });
});

describe("applyRace split variant", () => {
  const entrants = [
    row("a1", "A", { position: 1 }),
    row("b1", "B", { position: 2 }),
    row("a2", "A", { position: 3 }),
    row("b2", "B", { position: 4 }),
  ];

  it("surprises sum to zero", () => {
    const sur = raceSurprises(entrants, newRatings(), split);
    const total = [...sur.values()].reduce((x, y) => x + y, 0);
    expect(total).toBeCloseTo(0, 12);
  });

  it("team change equals the team mean surprise and driver changes net to zero", () => {
    const sur = raceSurprises(entrants, newRatings(), split);
    const after = applyRace(entrants, newRatings(), split);
    for (const [team, ids] of [["A", ["a1", "a2"]], ["B", ["b1", "b2"]]] as const) {
      const rbar = (sur.get(ids[0])! + sur.get(ids[1])!) / 2;
      expect(after.teams.get(team)! - 1500).toBeCloseTo(rbar, 12);
      const dSum = ids.reduce((acc, id) => acc + (after.drivers.get(id)! - 1500), 0);
      expect(dSum).toBeCloseTo(0, 12);
    }
  });

  it("gives a solo team entrant half the surprise to driver and team", () => {
    const params: Params = { kDriver: 3, kTeam: 5, scale: 400 };
    const race = [
      row("a1", "A", { position: 1 }),
      row("b1", "B", { position: 2 }),
      row("b2", "B", { position: 3 }),
    ];
    const r = raceSurprises(race, newRatings(), params).get("a1")!;
    expect(r).not.toBe(0);
    const after = applyRace(race, newRatings(), params);
    expect(after.drivers.get("a1")! - 1500).toBeCloseTo(3 * (r / 2), 12);
    expect(after.teams.get("A")! - 1500).toBeCloseTo(5 * (r / 2), 12);
  });

  it("moves drivers and teams in the direction of their surprise from unequal ratings", () => {
    // Team A is strong (1600) with a1 > a2; team B is weak (1400), b1 = b2.
    // Finish: b1, a2, b2, a1. a1 is the favourite and finishes last: r < 0.
    // b1 is an underdog and wins: r > 0. a2 beats a1 and b2 (both expected or
    // narrowly) but loses to b1: r is about 0. b2 beats a1 only: r about 0.
    // Team A mean r is negative, team B mean r is positive, so team A falls and
    // team B rises. d_i = r_i - team mean: a1 < 0, a2 > 0, b1 > 0, b2 < 0.
    const params: Params = { kDriver: 20, kTeam: 20, scale: 400 };
    const race = [
      row("b1", "B", { position: 1 }),
      row("a2", "A", { position: 2 }),
      row("b2", "B", { position: 3 }),
      row("a1", "A", { position: 4 }),
    ];
    const before = ratingsOf(
      { a1: 1520, a2: 1480, b1: 1500, b2: 1500 },
      { A: 1600, B: 1400 },
    );
    const after = applyRace(race, before, params);
    const dd = (id: string) => after.drivers.get(id)! - before.drivers.get(id)!;
    expect(Math.sign(dd("a1"))).toBe(-1);
    expect(Math.sign(dd("a2"))).toBe(1);
    expect(Math.sign(dd("b1"))).toBe(1);
    expect(Math.sign(dd("b2"))).toBe(-1);
    expect(after.teams.get("A")! - 1600).toBeLessThan(0);
    expect(after.teams.get("B")! - 1400).toBeGreaterThan(0);
    expect(dd("a1") + dd("a2")).toBeCloseTo(0, 12);
    expect(dd("b1") + dd("b2")).toBeCloseTo(0, 12);
  });

  it("does not mutate its input", () => {
    const before = ratingsOf({ a1: 1510 }, { A: 1490 });
    applyRace(entrants, before, split);
    expect(before).toEqual(ratingsOf({ a1: 1510 }, { A: 1490 }));
  });
});

describe("degenerate races", () => {
  it("one entrant or all dns changes nothing and predicts no pairs", () => {
    const before = ratingsOf({ a: 1520 }, { A: 1480 });
    const one = [row("a", "A", { position: 1 })];
    const dns = [row("a", "A", { status: "dns" }), row("b", "B", { status: "dns" })];
    for (const race of [one, dns]) {
      expect(applyRace(race, before, split)).toEqual(before);
      expect(predictPairs(race, before, split)).toEqual([]);
    }
  });
});

describe("replay", () => {
  const r1 = round(2024, 1, [row("x", "X", { position: 1 }), row("y", "Y", { position: 2 }), row("x2", "X", { position: 3 })]);
  const r2 = round(2024, 2, [row("x", "Y", { position: 2 }), row("y", "Y", { position: 3 }), row("z", "Z", { position: 1 })]);
  const r3 = round(2025, 1, [row("x", "X", { position: 1 }), row("y", "Y", { position: 2 })]);

  it("keeps a driver's D and joins the new team at its current T on a swap", () => {
    const out = replay([r1, r2], split);
    const afterR1 = out[0];
    const afterR2 = out[1];
    const sur = raceSurprises(r2.results, ratingsOf({ x: afterR1.drivers.x, y: afterR1.drivers.y }, { Y: afterR1.teams.Y }), split);
    const rbar = (sur.get("x")! + sur.get("y")!) / 2;
    expect(afterR2.teams.Y).toBeCloseTo(afterR1.teams.Y + rbar, 12);
    expect(afterR2.drivers.x).toBeCloseTo(afterR1.drivers.x + (sur.get("x")! - rbar), 12);
  });

  it("predicts the first round from all-1500 ratings", () => {
    const out = replay([r1], split);
    expect(out[0].pairs).toEqual(predictPairs(r1.results, newRatings(), split));
    expect(out[0].pairs.every((p) => p.e === 0.5)).toBe(true);
  });

  it("orders by year then round and is deterministic", () => {
    const a = replay([r3, r2, r1], split);
    expect(a.map((x) => `${x.year}/${x.round}`)).toEqual(["2024/1", "2024/2", "2025/1"]);
    expect(replay([r3, r2, r1], split)).toEqual(a);
  });

  it("throws on a duplicate driverId, naming year/round", () => {
    const bad = round(2024, 5, [row("x", "X", { position: 1 }), row("x", "Y", { position: 2 })]);
    expect(() => replay([bad], split)).toThrow("2024/5");
  });
});
