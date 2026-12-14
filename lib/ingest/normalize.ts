import { z } from "zod";
import { classifyResult } from "./classify";
import {
  qualyRowSchema,
  raceResponseSchema,
  raceRowSchema,
  seasonRowSchema,
} from "./schemas";
import type { RoundRecord, SeasonRecord } from "./types";

export function normalizeSeason(year: number, rows: unknown[]): SeasonRecord {
  const parsed = z.array(seasonRowSchema).parse(rows);
  return {
    year,
    rounds: parsed.map((r) => ({
      round: r.round,
      raceId: r.raceId,
      raceName: r.raceName,
      date: r.schedule.race.date,
      hasSprint: r.schedule.sprintRace.date !== null,
    })),
  };
}

function assertUnique(rows: { driverId: string }[], label: string): void {
  const seen = new Set<string>();
  for (const { driverId } of rows) {
    if (seen.has(driverId)) {
      throw new Error(`Duplicate driverId in ${label}: ${driverId}`);
    }
    seen.add(driverId);
  }
}

export function normalizeRound(
  year: number,
  raceRows: unknown[],
  raceMeta: unknown,
  qualyRows: unknown[],
): RoundRecord {
  const meta = raceResponseSchema.pick({ races: true }).parse(raceMeta).races;
  const race = z.array(raceRowSchema).parse(raceRows);
  const qualy = z.array(qualyRowSchema).parse(qualyRows);
  assertUnique(race, "results");
  assertUnique(qualy, "qualifying");

  return {
    year,
    round: meta.round,
    raceId: meta.raceId,
    raceName: meta.raceName,
    date: meta.date,
    results: race.map((r) => ({
      driverId: r.driverId,
      driverName: `${r.driver.name} ${r.driver.surname}`,
      teamId: r.teamId,
      teamName: r.team.teamName,
      ...classifyResult(r, r.driverId),
      position: r.position,
      gridPosition: r.gridPosition,
      points: r.points,
    })),
    qualifying: qualy.map((q) => ({
      driverId: q.driverId,
      teamId: q.teamId,
      q1: q.q1,
      q2: q.q2,
      q3: q.q3,
      gridPosition: q.gridPosition,
    })),
  };
}
