import type { QualyEntry, RaceEntry, RoundRecord } from "../ingest/types";
import { entrantsOf, pairScore } from "../ratings/matchups";

export type Interval = { p: number; lo: number; hi: number };

export type TeammatePair = {
  a: { id: string; name: string; color: string };
  b: { id: string; name: string; color: string };
  /** Rounds where both started for this team. */
  rounds: number;
  /** Race finish head-to-head from `a`'s side. A DNF loses to a finisher; two DNFs draw. */
  race: { a: number; b: number; draws: number; share: Interval | null };
  /** Qualifying head-to-head and mean gap; gapPct < 0 means `a` was faster. */
  qualy: { a: number; b: number; draws: number; n: number; gapPct: number | null; gapN: number; share: Interval | null };
  points: { a: number; b: number };
};

export type TeammatesByTeam = Record<string, { name: string; color?: string; pairs: TeammatePair[] }>;

/** "1:13.953" -> seconds. */
export function parseLap(t: string | null): number | null {
  if (!t) return null;
  const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 95% Wilson interval for `wins` out of `n` decisive results. */
export function wilson(wins: number, n: number): Interval | null {
  if (n === 0) return null;
  const z = 1.96;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { p, lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
}

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Latest session both drivers set a time in, else grid position. Returns a's score and gap %. */
function qualyCompare(a: QualyEntry, b: QualyEntry): { score: 0 | 0.5 | 1; gapPct: number | null } {
  for (const s of ["q3", "q2", "q1"] as const) {
    const ta = parseLap(a[s]);
    const tb = parseLap(b[s]);
    if (ta !== null && tb !== null) {
      return { score: ta === tb ? 0.5 : ta < tb ? 1 : 0, gapPct: ((ta - tb) / tb) * 100 };
    }
  }
  const ga = a.gridPosition;
  const gb = b.gridPosition;
  if (ga === null || gb === null || ga === gb) return { score: 0.5, gapPct: null };
  return { score: ga < gb ? 1 : 0, gapPct: null };
}

type Acc = {
  rounds: number;
  race: { a: number; b: number; draws: number };
  qualy: { a: number; b: number; draws: number; n: number; gapSum: number; gapN: number };
  points: { a: number; b: number };
};

/** Head-to-heads for every pair of drivers who started together for a team. */
export function buildTeammates(
  rounds: RoundRecord[],
  colors: Map<string, string>,
): TeammatesByTeam {
  const names = new Map<string, string>();
  const teamNames = new Map<string, string>();
  const acc = new Map<string, Acc>(); // key: team|a|b with a < b
  const key = (t: string, a: string, b: string) => `${t}|${a}|${b}`;

  for (const r of rounds) {
    const entrants = entrantsOf(r.results);
    const qualyById = new Map(r.qualifying.map((q) => [`${q.teamId}|${q.driverId}`, q]));
    const byTeam = new Map<string, RaceEntry[]>();
    for (const e of entrants) {
      names.set(e.driverId, e.driverName);
      teamNames.set(e.teamId, e.teamName);
      byTeam.set(e.teamId, [...(byTeam.get(e.teamId) ?? []), e]);
    }
    for (const [teamId, members] of byTeam) {
      const sorted = [...members].sort((x, y) => (x.driverId < y.driverId ? -1 : 1));
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i];
          const b = sorted[j];
          const k = key(teamId, a.driverId, b.driverId);
          const s =
            acc.get(k) ??
            {
              rounds: 0,
              race: { a: 0, b: 0, draws: 0 },
              qualy: { a: 0, b: 0, draws: 0, n: 0, gapSum: 0, gapN: 0 },
              points: { a: 0, b: 0 },
            };
          s.rounds += 1;
          s.points.a += a.points;
          s.points.b += b.points;
          const score = pairScore(a, b);
          if (score === 1) s.race.a += 1;
          else if (score === 0) s.race.b += 1;
          else s.race.draws += 1;

          const qa = qualyById.get(`${teamId}|${a.driverId}`);
          const qb = qualyById.get(`${teamId}|${b.driverId}`);
          if (qa && qb) {
            const { score: qs, gapPct } = qualyCompare(qa, qb);
            s.qualy.n += 1;
            if (qs === 1) s.qualy.a += 1;
            else if (qs === 0) s.qualy.b += 1;
            else s.qualy.draws += 1;
            if (gapPct !== null) {
              s.qualy.gapSum += gapPct;
              s.qualy.gapN += 1;
            }
          }
          acc.set(k, s);
        }
      }
    }
  }

  const out: TeammatesByTeam = {};
  for (const k of [...acc.keys()].sort()) {
    const [teamId, aId, bId] = k.split("|");
    const s = acc.get(k)!;
    const pair: TeammatePair = {
      a: { id: aId, name: names.get(aId) ?? aId, color: colors.get(aId) ?? "#8a8f98" },
      b: { id: bId, name: names.get(bId) ?? bId, color: colors.get(bId) ?? "#8a8f98" },
      rounds: s.rounds,
      race: { ...s.race, share: wilson(s.race.a, s.race.a + s.race.b) },
      qualy: {
        a: s.qualy.a,
        b: s.qualy.b,
        draws: s.qualy.draws,
        n: s.qualy.n,
        gapN: s.qualy.gapN,
        gapPct: s.qualy.gapN ? round4(s.qualy.gapSum / s.qualy.gapN) : null,
        share: wilson(s.qualy.a, s.qualy.a + s.qualy.b),
      },
      points: s.points,
    };
    (out[teamId] ??= { name: teamNames.get(teamId) ?? teamId, pairs: [] }).pairs.push(pair);
  }
  return out;
}
