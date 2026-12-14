import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ZodError } from "zod";
import { normalizeRound, normalizeSeason } from "./normalize";

const load = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../tests/fixtures/${name}`, import.meta.url), "utf8"),
  );

const season = load("season-2026.json");
const race = load("race-2026-1.json");
const qualy = load("qualy-2026-1.json");

describe("normalizeSeason", () => {
  it("normalizes rounds and sprint flags", () => {
    const rec = normalizeSeason(2026, season.races);
    expect(rec.year).toBe(2026);
    expect(rec.rounds).toHaveLength(2);
    expect(rec.rounds[0]).toEqual({
      round: 1,
      raceId: "australian_2026",
      raceName: "Formula 1 Qatar Airways Australian Grand Prix",
      date: "2026-03-08",
      hasSprint: false,
    });
    expect(rec.rounds[1].hasSprint).toBe(true);
  });
});

describe("normalizeRound", () => {
  const rec = normalizeRound(2026, race.races.results, race, qualy.races.results);
  const byId = (id: string) => rec.results.find((r) => r.driverId === id)!;

  it("copies meta and keeps API order", () => {
    expect(rec).toMatchObject({ year: 2026, round: 1, raceId: "australian_2026", date: "2026-03-08" });
    expect(rec.results.map((r) => r.driverId)).toEqual([
      "russell", "antonelli", "stroll", "alonso", "piastri",
    ]);
  });

  it("classifies results", () => {
    expect(byId("russell")).toMatchObject({
      status: "classified", position: 1, driverName: "George Russell",
    });
    expect(byId("stroll")).toMatchObject({ status: "lapped", lapsDown: 15, position: null });
    expect(byId("alonso").status).toBe("dnf");
    expect(byId("piastri").status).toBe("dns");
  });

  it("drops birthday and retired keys", () => {
    for (const r of rec.results) {
      expect(r).not.toHaveProperty("birthday");
      expect(r).not.toHaveProperty("retired");
    }
  });

  it("preserves all-null qualifying rows", () => {
    expect(rec.qualifying.find((q) => q.driverId === "stroll")).toMatchObject({
      q1: null, q2: null, q3: null,
    });
    expect(rec.qualifying[0]).toMatchObject({ driverId: "russell", q3: "1:18.518" });
  });

  it("throws when a race row lacks driverId", () => {
    const bad = race.races.results.map((r: object) => ({ ...r }));
    delete bad[0].driverId;
    expect(() => normalizeRound(2026, bad, race, qualy.races.results)).toThrow(ZodError);
  });
});

describe("normalizeRound duplicate drivers", () => {
  it("throws naming the driverId when results repeat a driver", () => {
    const rows = [...race.races.results, race.races.results[0]];
    const id = race.races.results[0].driverId;
    expect(() => normalizeRound(2026, rows, race, qualy.races.results)).toThrow(
      new RegExp(`duplicate.*${id}`, "i"),
    );
  });

  it("throws naming the driverId when qualifying repeats a driver", () => {
    const rows = [...qualy.races.results, qualy.races.results[0]];
    const id = qualy.races.results[0].driverId;
    expect(() => normalizeRound(2026, race.races.results, race, rows)).toThrow(
      new RegExp(`duplicate.*${id}`, "i"),
    );
  });
});
