import type { RoundRecord } from "../ingest/types";
import { replay } from "./model";
import type { PairPrediction, Params } from "./types";

export type Score = { logLoss: number; brier: number; n: number };

export const COIN_FLIP_LOG_LOSS = Math.LN2;

export const GRID = {
  kDriver: [5, 10, 20, 40],
  kTeam: [5, 10, 20, 40],
  scale: [200, 400, 800],
};

// Zero: the best-scoring setting wins and only exact ties fall to the simplest.
// A nonzero tolerance picked kDriver 5 over the best kDriver 20 for a 0.001
// log-loss gain, which compressed driver ratings to a 15-point spread.
export const TOLERANCE = 0;

const EPS = 1e-12;

export function scorePairs(pairs: PairPrediction[]): Score {
  let logLoss = 0;
  let brier = 0;
  for (const { e, s } of pairs) {
    const p = Math.min(1 - EPS, Math.max(EPS, e));
    logLoss -= s * Math.log(p) + (1 - s) * Math.log(1 - p);
    brier += (s - e) ** 2;
  }
  const n = pairs.length;
  return { logLoss: logLoss / n, brier: brier / n, n };
}

export function backtest(
  rounds: RoundRecord[],
  params: Params,
  opts: { skipFirstRound?: boolean } = {},
): Score {
  const results = replay(rounds, params);
  const scored = opts.skipFirstRound ? results.slice(1) : results;
  return scorePairs(scored.flatMap((r) => r.pairs));
}

export function searchParams(
  rounds: RoundRecord[],
  variant: "split" | "single" = "split",
): {
  chosen: Params;
  best: Params;
  results: Array<{ params: Params; logLoss: number; brier: number }>;
} {
  const results: Array<{ params: Params; logLoss: number; brier: number }> = [];
  // Round 1 is predicted at 0.5 whatever the parameters, so it only dilutes
  // differences. Skip it when there is anything else to score.
  const skipFirstRound = rounds.length > 1;
  // kTeam does not affect the single variant, so it is fixed rather than searched.
  const kTeams = variant === "single" ? [GRID.kTeam[0]] : GRID.kTeam;
  for (const kDriver of GRID.kDriver) {
    for (const kTeam of kTeams) {
      for (const scale of GRID.scale) {
        const params: Params = variant === "single" ? { kDriver, kTeam, scale, variant } : { kDriver, kTeam, scale };
        const { logLoss, brier } = backtest(rounds, params, { skipFirstRound });
        results.push({ params, logLoss, brier });
      }
    }
  }
  const best = results.reduce((a, b) => (b.logLoss < a.logLoss ? b : a));
  const within = results.filter((r) => r.logLoss <= best.logLoss + TOLERANCE);
  const chosen = within.reduce((a, b) => {
    const ka = a.params.kDriver + a.params.kTeam;
    const kb = b.params.kDriver + b.params.kTeam;
    if (kb !== ka) return kb < ka ? b : a;
    return Math.abs(b.params.scale - 400) < Math.abs(a.params.scale - 400) ? b : a;
  });
  return { chosen: chosen.params, best: best.params, results };
}
