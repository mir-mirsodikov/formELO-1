import { describe, expect, it } from "vitest";
import { assignDriverColors, TEAM_COLORS } from "./colors";

describe("assignDriverColors", () => {
  it("gives the first driver of a team the team colour", () => {
    const out = assignDriverColors([{ driverId: "a", teamId: "ferrari", races: 23 }]);
    expect(out.get("a")).toBe(TEAM_COLORS.ferrari);
  });

  it("gives every driver of a team a distinct shade", () => {
    const out = assignDriverColors([
      { driverId: "a", teamId: "haas", races: 23 },
      { driverId: "b", teamId: "haas", races: 20 },
      { driverId: "c", teamId: "haas", races: 3 },
      { driverId: "d", teamId: "haas", races: 1 },
    ]);
    expect(new Set(out.values()).size).toBe(4);
  });

  it("orders shades by races, then id, so output is deterministic", () => {
    const rows = [
      { driverId: "b", teamId: "mclaren", races: 23 },
      { driverId: "a", teamId: "mclaren", races: 23 },
    ];
    expect(assignDriverColors(rows)).toEqual(assignDriverColors([...rows].reverse()));
    expect(assignDriverColors(rows).get("a")).toBe(TEAM_COLORS.mclaren);
  });

  it("falls back to a neutral grey for an unknown team", () => {
    const out = assignDriverColors([{ driverId: "a", teamId: "new_team", races: 1 }]);
    expect(out.get("a")).toMatch(/^#[0-9a-f]{6}$/);
  });
});
