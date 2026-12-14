import { BudgetExhausted, getPaged, type Client } from "./client";
import { dueRounds } from "./due";
import { normalizeRound, normalizeSeason } from "./normalize";
import { qualyResponseSchema, raceResponseSchema } from "./schemas";
import { storedRounds, writeRound, writeSeason } from "./store";

export interface IngestSummary {
  requests: number;
  seasonsWritten: number;
  roundsWritten: number;
  roundsSkipped: number;
  stoppedByBudget: boolean;
}

function assertIdentity(
  side: "race" | "qualy",
  got: { round: number; raceId: string },
  round: number,
  raceId: string,
): void {
  if (got.round !== round) {
    throw new Error(`${side} response round mismatch: expected ${round}, got ${got.round}`);
  }
  if (got.raceId !== raceId) {
    throw new Error(`${side} response raceId mismatch: expected ${raceId}, got ${got.raceId}`);
  }
}

export async function runIngest(opts: {
  dataDir: string;
  startYear: number;
  today: string;
  client: Client;
}): Promise<IngestSummary> {
  const { dataDir, startYear, today, client } = opts;
  const summary: IngestSummary = {
    requests: 0,
    seasonsWritten: 0,
    roundsWritten: 0,
    roundsSkipped: 0,
    stoppedByBudget: false,
  };
  const endYear = Number(today.slice(0, 4));

  try {
    for (let year = startYear; year <= endYear; year++) {
      const seasonRes = await getPaged(client, `/api/${year}`, (b) => b.races);
      if (seasonRes === null) continue;
      const season = normalizeSeason(year, seasonRes.rows);
      if (writeSeason(dataDir, season)) summary.seasonsWritten++;

      for (const round of dueRounds(season, storedRounds(dataDir, year), today)) {
        const base = `/api/${year}/${round}`;
        const race = await getPaged(client, `${base}/race`, (b) => b.races.results);
        const hasRows = race !== null && race.rows.length > 0;
        const qualy = hasRows
          ? await getPaged(client, `${base}/qualy`, (b) => b.races.results)
          : null;
        if (!race || !qualy || race.rows.length === 0 || qualy.rows.length === 0) {
          summary.roundsSkipped++;
          continue;
        }
        const entry = season.rounds.find((r) => r.round === round)!;
        assertIdentity("race", raceResponseSchema.pick({ races: true }).parse(race.first).races, round, entry.raceId);
        assertIdentity("qualy", qualyResponseSchema.pick({ races: true }).parse(qualy.first).races, round, entry.raceId);
        const record = normalizeRound(year, race.rows, race.first, qualy.rows);
        if (writeRound(dataDir, record)) summary.roundsWritten++;
      }
    }
  } catch (err) {
    if (!(err instanceof BudgetExhausted)) throw err;
    summary.stoppedByBudget = true;
  }

  summary.requests = client.used();
  return summary;
}
