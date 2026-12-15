import { describe, expect, it } from "vitest";
import { seasonTeams, type RaceTeams } from "./season-teams";

function race(year: number, round: number, driverId: string, teamName: string): RaceTeams {
  return { year, round, results: [{ driverId, teamName }] };
}

describe("seasonTeams", () => {
  it("takes the team of the last round of the season", () => {
    const races = [
      race(2020, 20, "ham", "Mercedes"),
      race(2020, 1, "ham", "McLaren"),
      race(2020, 12, "ham", "Mercedes"),
      race(2020, 11, "ham", "McLaren"),
    ];
    expect(seasonTeams(races).get("2020:ham")).toBe("Mercedes");
  });

  it("keeps seasons separate", () => {
    const races = [race(2012, 1, "ham", "McLaren"), race(2013, 1, "ham", "Mercedes")];
    const teams = seasonTeams(races);
    expect(teams.get("2012:ham")).toBe("McLaren");
    expect(teams.get("2013:ham")).toBe("Mercedes");
  });
});
