import { describe, expect, it } from "vitest";
import { dueRounds } from "./due";
import type { SeasonRecord } from "./types";

const season = (dates: string[]): SeasonRecord => ({
  year: 2026,
  rounds: dates.map((date, i) => ({
    round: i + 1,
    raceId: `r${i + 1}`,
    raceName: `R${i + 1}`,
    date,
    hasSprint: false,
  })),
});

describe("dueRounds", () => {
  it("selects unstored past rounds and recently stored ones, never future", () => {
    // round 1: 03-08 stored, 2: 03-12 unstored, 3: 03-15 stored, 4: 03-29 future
    const s = season(["2026-03-08", "2026-03-12", "2026-03-15", "2026-03-29"]);
    expect(dueRounds(s, new Set([1, 3]), "2026-03-20")).toEqual([2, 3]);
  });

  it("includes a stored round exactly 7 days back but not 8", () => {
    const s = season(["2026-03-13", "2026-03-12"]);
    expect(dueRounds(s, new Set([1, 2]), "2026-03-20")).toEqual([1]);
  });

  it("includes a round dated today and honors recentDays", () => {
    const s = season(["2026-03-20", "2026-03-18"]);
    expect(dueRounds(s, new Set([1, 2]), "2026-03-20", 1)).toEqual([1]);
  });

  it("returns ascending order", () => {
    const s = { ...season(["2026-03-01", "2026-03-02"]) };
    s.rounds = [...s.rounds].reverse();
    expect(dueRounds(s, new Set(), "2026-03-20")).toEqual([1, 2]);
  });
});
