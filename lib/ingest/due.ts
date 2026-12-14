import type { SeasonRecord } from "./types";

const DAY_MS = 86_400_000;

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

export function dueRounds(
  season: SeasonRecord,
  stored: Set<number>,
  today: string,
  recentDays = 7,
): number[] {
  const now = dayNumber(today);
  return season.rounds
    .filter((r) => {
      const d = dayNumber(r.date);
      if (d > now) return false;
      return !stored.has(r.round) || d >= now - recentDays;
    })
    .map((r) => r.round)
    .sort((a, b) => a - b);
}
