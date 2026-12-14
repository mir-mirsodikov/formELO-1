import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readSeason, storedRounds, writeRound, writeSeason } from "./store";
import type { RoundRecord, SeasonRecord } from "./types";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ingest-store-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const round = (n: number): RoundRecord => ({
  year: 2026,
  round: n,
  raceId: `race_${n}`,
  raceName: `Race ${n}`,
  date: "2026-03-15",
  results: [],
  qualifying: [],
});

describe("writeRound", () => {
  it("returns true when created, false when identical, and ends with newline", () => {
    const rec = round(3);
    expect(writeRound(dir, rec)).toBe(true);
    const file = path.join(dir, "races", "2026", "3.json");
    const text = fs.readFileSync(file, "utf8");
    expect(text).toBe(JSON.stringify(rec, null, 2) + "\n");
    expect(text.endsWith("\n")).toBe(true);

    const old = new Date("2020-01-01T00:00:00Z");
    fs.utimesSync(file, old, old);
    expect(writeRound(dir, { ...rec })).toBe(false);
    expect(fs.statSync(file).mtime.getTime()).toBe(old.getTime());
  });

  it("returns true when content changes", () => {
    writeRound(dir, round(3));
    expect(writeRound(dir, { ...round(3), raceName: "Renamed" })).toBe(true);
  });
});

describe("season store", () => {
  const season: SeasonRecord = {
    year: 2026,
    rounds: [{ round: 1, raceId: "a", raceName: "A", date: "2026-03-01", hasSprint: false }],
  };

  it("readSeason returns null when absent", () => {
    expect(readSeason(dir, 2026)).toBeNull();
  });

  it("round-trips and detects changes", () => {
    expect(writeSeason(dir, season)).toBe(true);
    expect(fs.existsSync(path.join(dir, "seasons", "2026.json"))).toBe(true);
    expect(readSeason(dir, 2026)).toEqual(season);
    expect(writeSeason(dir, { ...season })).toBe(false);
  });
});

describe("storedRounds", () => {
  it("returns empty set when directory is missing", () => {
    expect(storedRounds(dir, 2026)).toEqual(new Set());
  });

  it("returns numeric stems and ignores other files", () => {
    writeRound(dir, round(1));
    writeRound(dir, round(12));
    fs.writeFileSync(path.join(dir, "races", "2026", "notes.txt"), "x");
    fs.writeFileSync(path.join(dir, "races", "2026", "abc.json"), "{}");
    expect(storedRounds(dir, 2026)).toEqual(new Set([1, 12]));
  });
});
