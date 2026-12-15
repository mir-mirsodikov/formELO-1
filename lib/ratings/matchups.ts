import type { RaceEntry, ResultStatus } from "../ingest/types";

// Lower rank finished ahead. dns rows never reach pairScore (see entrantsOf).
const STATUS_RANK: Record<ResultStatus, number> = {
  classified: 0,
  lapped: 1,
  dnf: 2,
  dns: 3,
};

export function entrantsOf(results: RaceEntry[]): RaceEntry[] {
  return results.filter((r) => r.status !== "dns");
}

function compare(x: number | null, y: number | null): 0 | 0.5 | 1 {
  if (x === null || y === null || x === y) return 0.5;
  return x < y ? 1 : 0;
}

/** `a`'s outcome against `b`: 1 win, 0.5 draw, 0 loss. */
export function pairScore(a: RaceEntry, b: RaceEntry): 0 | 0.5 | 1 {
  const rankA = STATUS_RANK[a.status];
  const rankB = STATUS_RANK[b.status];
  if (rankA !== rankB) return rankA < rankB ? 1 : 0;
  if (a.status === "classified") return compare(a.position, b.position);
  if (a.status === "lapped") return compare(a.lapsDown, b.lapsDown);
  return 0.5;
}
