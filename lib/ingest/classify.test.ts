import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { classifyResult } from "./classify";
import {
  qualyResponseSchema,
  raceResponseSchema,
  seasonResponseSchema,
} from "./schemas";

const fixture = (name: string) =>
  JSON.parse(readFileSync(`tests/fixtures/${name}`, "utf8"));

describe("classifyResult", () => {
  it("includes the driverId in the error when given", () => {
    expect(() =>
      classifyResult({ position: null, time: "Disqualified" }, "hamilton"),
    ).toThrow(/hamilton.*Disqualified/);
  });

  it("classifies a finisher with a position", () => {
    expect(classifyResult({ position: 1, time: "1:23:06.801" })).toEqual({
      status: "classified",
      lapsDown: null,
    });
  });

  it("classifies lapped runners and extracts laps down", () => {
    expect(classifyResult({ position: null, time: "+15 laps" })).toEqual({
      status: "lapped",
      lapsDown: 15,
    });
    expect(classifyResult({ position: null, time: "+1 lap" })).toEqual({
      status: "lapped",
      lapsDown: 1,
    });
  });

  it("classifies DNF and treats DNF (0) as did-not-start", () => {
    expect(classifyResult({ position: null, time: "DNF (21)" })).toEqual({
      status: "dnf",
      lapsDown: null,
    });
    expect(classifyResult({ position: null, time: "DNF (0)" })).toEqual({
      status: "dns",
      lapsDown: null,
    });
  });

  it("throws on unrecognised or missing time, naming the value", () => {
    expect(() => classifyResult({ position: null, time: "Disqualified" })).toThrow(
      /Disqualified/,
    );
    expect(() => classifyResult({ position: null, time: null })).toThrow(/null/);
  });
});

describe("response schemas", () => {
  it("parses the recorded fixtures", () => {
    const season = seasonResponseSchema.parse(fixture("season-2026.json"));
    expect(season.races[0].schedule.sprintRace.date).toBeNull();
    expect(season.races[1].schedule.sprintRace.date).toBe("2026-03-14");

    const race = raceResponseSchema.parse(fixture("race-2026-1.json"));
    expect(race.races.results).toHaveLength(5);
    expect(race.races.results[2].position).toBeNull();
    expect(race.races.results[0].driver.surname).toBe("Russell");

    const qualy = qualyResponseSchema.parse(fixture("qualy-2026-1.json"));
    expect(qualy.races.results[0].q3).toBe("1:18.518");
    expect(qualy.total).toBe(5);
  });

  it("fails when results are removed", () => {
    const race = fixture("race-2026-1.json");
    delete race.races.results;
    expect(raceResponseSchema.safeParse(race).success).toBe(false);
    const qualy = fixture("qualy-2026-1.json");
    delete qualy.races.results;
    expect(qualyResponseSchema.safeParse(qualy).success).toBe(false);
  });
});
