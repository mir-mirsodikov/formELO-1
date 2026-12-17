import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeRound, writeSeason } from "../ingest/store";
import type { RaceEntry, RoundRecord } from "../ingest/types";
import { GRID } from "./backtest";
import { runCompute } from "./run";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ratings-run-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const entry = (driverId: string, teamId: string, position: number): RaceEntry => ({
  driverId,
  driverName: `Driver ${driverId}`,
  teamId,
  teamName: `Team ${teamId}`,
  status: "classified",
  position,
  lapsDown: null,
  gridPosition: position,
  points: 0,
});

const round = (n: number, year = 2026): RoundRecord => ({
  year,
  round: n,
  raceId: `race_${n}`,
  raceName: `Race ${n}`,
  date: `2026-03-${String(n).padStart(2, "0")}`,
  results: [
    entry("a", "x", 1 + (n % 2)),
    entry("b", "x", 3),
    entry("c", "y", 2 - (n % 2)),
    entry("d", "y", 4),
  ],
  qualifying: [],
});

const season = (count: number, year = 2026) => ({
  year,
  rounds: Array.from({ length: count }, (_, i) => ({
    round: i + 1,
    raceId: `race_${i + 1}`,
    raceName: `Race ${i + 1}`,
    date: `2026-03-${String(i + 1).padStart(2, "0")}`,
    hasSprint: false,
  })),
});

const seed = (seasonRounds: number, stored: number) => {
  writeSeason(dir, season(seasonRounds));
  for (let n = 1; n <= stored; n++) writeRound(dir, round(n));
};

const seedYear = (year: number, seasonRounds: number, stored: number) => {
  writeSeason(dir, season(seasonRounds, year));
  for (let n = 1; n <= stored; n++) writeRound(dir, round(n, year));
};

const derived = (name: string) => path.join(dir, "derived", name);
const read = (name: string) => fs.readFileSync(derived(name), "utf8");
const opts = () => ({ dataDir: dir, startYear: 2026 });

describe("runCompute", () => {
  it("writes both files for complete data", () => {
    seed(3, 3);
    expect(runCompute(opts())).toEqual({ written: true, missing: [] });
    expect(read("ratings.json").endsWith("\n")).toBe(true);
    const ratings = JSON.parse(read("ratings.json"));
    expect(ratings.coverage).toEqual({
      first: { year: 2026, round: 1 },
      last: { year: 2026, round: 3 },
      rounds: 3,
    });
    expect(ratings.drivers.a.races).toBe(3);
    expect(ratings.drivers.a.series).toHaveLength(3);
    expect(ratings.teams.x.name).toBe("Team x");
    const mates = JSON.parse(read("teammates.json"));
    expect(mates.years["2026"].x.pairs[0].a.id).toBe("a");
    expect(mates.years["2026"].x.pairs[0].rounds).toBe(3);
    expect(mates.teams).toBeUndefined();
    expect(ratings.drivers.a.teamId).toBe("x");
    expect(ratings.drivers.a.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(ratings.drivers.a.color).not.toBe(ratings.drivers.b.color);
    const bt = JSON.parse(read("backtest.json"));
    expect(bt.inSample).toBe(true);
    expect(bt.scores.split.n).toBeGreaterThan(0);
    expect(bt.scores.single.n).toBeGreaterThan(0);
    expect(bt.scores.coinFlip.logLoss).toBeCloseTo(Math.LN2);
  });

  it("is deterministic: a second run writes nothing and files are identical", () => {
    seed(3, 3);
    runCompute(opts());
    const first = read("ratings.json");
    const firstBt = read("backtest.json");
    expect(runCompute(opts()).written).toBe(false);
    expect(read("ratings.json")).toBe(first);
    expect(read("backtest.json")).toBe(firstBt);
  });

  it("rounds ratings to at most 2 decimals", () => {
    seed(3, 3);
    runCompute(opts());
    const parsed = JSON.parse(read("ratings.json"));
    const values: number[] = [];
    for (const group of [parsed.drivers, parsed.teams]) {
      for (const v of Object.values<{ final: number; series: { rating: number }[] }>(group)) {
        values.push(v.final, ...v.series.map((s) => s.rating));
      }
    }
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) expect(Math.round(v * 100) / 100).toBe(v);
  });

  it("writes nothing and reports missing rounds when a season is unfinished", () => {
    seedYear(2025, 4, 3);
    seedYear(2026, 2, 2);
    expect(runCompute({ dataDir: dir, startYear: 2025 })).toEqual({
      written: false,
      missing: [{ year: 2025, round: 4 }],
    });
    expect(fs.existsSync(path.join(dir, "derived"))).toBe(false);
  });

  it("does not throw or write for an empty data dir", () => {
    expect(runCompute(opts())).toEqual({ written: false, missing: [] });
    expect(fs.existsSync(path.join(dir, "derived"))).toBe(false);
  });

  it("throws naming the file for invalid JSON", () => {
    seed(3, 3);
    fs.writeFileSync(path.join(dir, "races", "2026", "2.json"), "{nope");
    expect(() => runCompute(opts())).toThrow(/2\.json/);
  });

  it("throws naming the file when results is missing", () => {
    seed(3, 3);
    fs.writeFileSync(
      path.join(dir, "races", "2026", "3.json"),
      JSON.stringify({ year: 2026, round: 3 }),
    );
    expect(() => runCompute(opts())).toThrow(/3\.json/);
  });

  it("reports a gap year as round 0 and writes nothing", () => {
    seedYear(2024, 2, 2);
    seedYear(2026, 2, 2);
    expect(runCompute({ dataDir: dir, startYear: 2024 })).toEqual({
      written: false,
      missing: [{ year: 2025, round: 0 }],
    });
    expect(fs.existsSync(path.join(dir, "derived"))).toBe(false);
  });

  it("reports exactly the missing round of a later season", () => {
    seedYear(2025, 2, 2);
    seedYear(2026, 3, 2);
    seedYear(2027, 2, 2);
    expect(runCompute({ dataDir: dir, startYear: 2025 })).toEqual({
      written: false,
      missing: [{ year: 2026, round: 3 }],
    });
    expect(fs.existsSync(path.join(dir, "derived"))).toBe(false);
  });

  it("replays across the season boundary for two complete seasons", () => {
    seedYear(2025, 2, 2);
    seedYear(2026, 2, 2);
    expect(runCompute({ dataDir: dir, startYear: 2025 })).toEqual({ written: true, missing: [] });
    const ratings = JSON.parse(read("ratings.json"));
    expect(ratings.coverage).toEqual({
      first: { year: 2025, round: 1 },
      last: { year: 2026, round: 2 },
      rounds: 4,
    });
    expect(ratings.rounds.map((r: { year: number; round: number }) => [r.year, r.round])).toEqual([
      [2025, 1],
      [2025, 2],
      [2026, 1],
      [2026, 2],
    ]);
    expect(ratings.drivers.a.series).toHaveLength(4);
  });

  it("writes nothing when no season file is at or after startYear", () => {
    seedYear(2024, 2, 2);
    expect(runCompute({ dataDir: dir, startYear: 2026 })).toEqual({ written: false, missing: [] });
  });

  it("reports splitExclRound1 with fewer pairs and rounds scores to 6 decimals", () => {
    seed(3, 3);
    runCompute(opts());
    const bt = JSON.parse(read("backtest.json"));
    expect(bt.includesRound1).toBe(true);
    expect(bt.scores.splitExclRound1.n).toBeLessThan(bt.scores.split.n);
    expect(bt.scores.coinFlip.n).toBe(bt.scores.split.n);
    for (const score of Object.values<{ logLoss: number; brier: number }>(bt.scores)) {
      for (const v of [score.logLoss, score.brier]) {
        expect(Math.round(v * 1e6) / 1e6).toBe(v);
      }
    }
  });

  it("does not freeze a season in progress: latest season needs only rounds up to the last stored", () => {
    seed(24, 10);
    expect(runCompute(opts())).toEqual({ written: true, missing: [] });
    const ratings = JSON.parse(read("ratings.json"));
    expect(ratings.coverage.last).toEqual({ year: 2026, round: 10 });
    expect(ratings.coverage.rounds).toBe(10);
  });

  it("reports a gap below the last stored round of the latest season", () => {
    writeSeason(dir, season(24));
    for (const n of [1, 2, 3, 5]) writeRound(dir, round(n));
    expect(runCompute(opts())).toEqual({ written: false, missing: [{ year: 2026, round: 4 }] });
    expect(fs.existsSync(path.join(dir, "derived"))).toBe(false);
  });

  it("still blocks when a non-latest season is missing its last round", () => {
    seedYear(2025, 3, 2);
    seedYear(2026, 3, 3);
    expect(runCompute({ dataDir: dir, startYear: 2025 })).toEqual({
      written: false,
      missing: [{ year: 2025, round: 3 }],
    });
    expect(fs.existsSync(path.join(dir, "derived"))).toBe(false);
  });

  it("writes the earlier season only when the latest has no stored rounds", () => {
    seedYear(2025, 2, 2);
    seedYear(2026, 24, 0);
    expect(runCompute({ dataDir: dir, startYear: 2025 })).toEqual({ written: true, missing: [] });
    const ratings = JSON.parse(read("ratings.json"));
    expect(ratings.coverage.last).toEqual({ year: 2025, round: 2 });
    expect(ratings.coverage.rounds).toBe(2);
  });

  it("reports selectionExcludesRound1 and the single variant's own params", () => {
    seed(3, 3);
    runCompute(opts());
    const bt = JSON.parse(read("backtest.json"));
    expect(bt.selectionExcludesRound1).toBe(true);
    expect(bt.singleParams.kTeam).toBe(GRID.kTeam[0]);
  });
});
