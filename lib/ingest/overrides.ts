import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const patchSchema = z.object({
  match: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  set: z.record(z.string(), z.unknown()),
});

const overrideSchema = z.object({
  reason: z.string(),
  source: z.string(),
  race: z.array(patchSchema),
});

type Row = Record<string, unknown>;

function isPlainObject(v: unknown): v is Row {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function merge(row: Row, set: Row): Row {
  const out: Row = { ...row };
  for (const [k, v] of Object.entries(set)) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? merge(out[k] as Row, v) : v;
  }
  return out;
}

/**
 * Applies hand-written corrections to raw race rows from the API, for rounds
 * where the upstream data is known to be wrong. Each patch must match exactly
 * one row; anything else throws, so a stale override fails loudly.
 */
export function applyRaceOverrides(
  dataDir: string,
  year: number,
  round: number,
  rows: unknown[],
): unknown[] {
  const file = path.join(dataDir, "overrides", String(year), `${round}.json`);
  if (!fs.existsSync(file)) return rows;
  const override = overrideSchema.parse(JSON.parse(fs.readFileSync(file, "utf8")));
  let out = rows as Row[];
  for (const patch of override.race) {
    const hits = out.filter((r) =>
      Object.entries(patch.match).every(([k, v]) => r[k] === v),
    );
    if (hits.length !== 1) {
      throw new Error(
        `Override ${file}: ${JSON.stringify(patch.match)} matched ${hits.length} rows, expected 1`,
      );
    }
    out = out.map((r) => (r === hits[0] ? merge(r, patch.set as Row) : r));
  }
  return out;
}
