import { describe, expect, it } from "vitest";
import type { RaceEntry } from "../ingest/types";
import { entrantsOf, pairScore } from "./matchups";

function row(partial: Partial<RaceEntry>): RaceEntry {
  return {
    driverId: "d",
    driverName: "Driver",
    teamId: "t",
    teamName: "Team",
    status: "classified",
    position: null,
    lapsDown: null,
    gridPosition: null,
    points: 0,
    ...partial,
  };
}

describe("entrantsOf", () => {
  it("drops dns rows and keeps the rest in order", () => {
    const a = row({ driverId: "a", position: 1 });
    const b = row({ driverId: "b", status: "dns" });
    const c = row({ driverId: "c", status: "dnf" });
    expect(entrantsOf([a, b, c])).toEqual([a, c]);
  });
});

describe("pairScore", () => {
  const p1 = row({ position: 1 });
  const p2 = row({ position: 2 });
  const lapped1 = row({ status: "lapped", lapsDown: 1 });
  const lapped2 = row({ status: "lapped", lapsDown: 2 });
  const dnf = row({ status: "dnf" });

  it("orders classified drivers by position", () => {
    expect(pairScore(p1, p2)).toBe(1);
    expect(pairScore(p2, p1)).toBe(0);
  });

  it("ranks classified above lapped and dnf", () => {
    expect(pairScore(p2, lapped1)).toBe(1);
    expect(pairScore(p2, dnf)).toBe(1);
  });

  it("orders lapped drivers by fewer laps down, equal is a draw", () => {
    expect(pairScore(lapped1, lapped2)).toBe(1);
    expect(pairScore(lapped1, row({ status: "lapped", lapsDown: 1 }))).toBe(0.5);
  });

  it("ranks lapped above dnf, and dnf vs dnf is a draw", () => {
    expect(pairScore(lapped2, dnf)).toBe(1);
    expect(pairScore(dnf, lapped2)).toBe(0);
    expect(pairScore(dnf, row({ status: "dnf" }))).toBe(0.5);
  });
});
