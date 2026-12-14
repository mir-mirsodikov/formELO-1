import fs from "node:fs";
import path from "node:path";
import type { RoundRecord, SeasonRecord } from "./types";

function seasonPath(dataDir: string, year: number): string {
  return path.join(dataDir, "seasons", `${year}.json`);
}

function roundsDir(dataDir: string, year: number): string {
  return path.join(dataDir, "races", String(year));
}

function writeJson(file: string, value: unknown): boolean {
  const text = JSON.stringify(value, null, 2) + "\n";
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) {
    return false;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return true;
}

export function readSeason(dataDir: string, year: number): SeasonRecord | null {
  const file = seasonPath(dataDir, year);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as SeasonRecord;
}

export function writeSeason(dataDir: string, season: SeasonRecord): boolean {
  return writeJson(seasonPath(dataDir, season.year), season);
}

export function storedRounds(dataDir: string, year: number): Set<number> {
  const dir = roundsDir(dataDir, year);
  if (!fs.existsSync(dir)) return new Set();
  const rounds = new Set<number>();
  for (const name of fs.readdirSync(dir)) {
    const match = /^(\d+)\.json$/.exec(name);
    if (match) rounds.add(Number(match[1]));
  }
  return rounds;
}

export function writeRound(dataDir: string, round: RoundRecord): boolean {
  return writeJson(path.join(roundsDir(dataDir, round.year), `${round.round}.json`), round);
}
