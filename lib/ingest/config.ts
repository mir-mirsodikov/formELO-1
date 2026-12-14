import { z } from "zod";

const configSchema = z.object({ startYear: z.number().int() });

export function parseConfig(raw: unknown): { startYear: number } {
  return configSchema.parse(raw);
}
