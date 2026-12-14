import { z } from "zod";

export const seasonRowSchema = z.object({
  round: z.number(),
  raceId: z.string(),
  raceName: z.string(),
  schedule: z.object({
    race: z.object({ date: z.string() }),
    sprintRace: z.object({ date: z.string().nullable() }),
  }),
});

export const raceRowSchema = z.object({
  position: z.number().nullable(),
  driverId: z.string(),
  teamId: z.string(),
  gridPosition: z.number().nullable(),
  points: z.number(),
  time: z.string().nullable(),
  driver: z.object({ name: z.string(), surname: z.string() }),
  team: z.object({ teamName: z.string() }),
});

export const qualyRowSchema = z.object({
  driverId: z.string(),
  teamId: z.string(),
  q1: z.string().nullable(),
  q2: z.string().nullable(),
  q3: z.string().nullable(),
  gridPosition: z.number().nullable(),
});

export const seasonResponseSchema = z.object({
  total: z.number(),
  races: z.array(seasonRowSchema),
});

export const raceResponseSchema = z.object({
  total: z.number(),
  races: z.object({
    round: z.number(),
    raceId: z.string(),
    raceName: z.string(),
    date: z.string(),
    results: z.array(raceRowSchema),
  }),
});

export const qualyResponseSchema = z.object({
  total: z.number(),
  races: z.object({
    round: z.number(),
    raceId: z.string(),
    results: z.array(qualyRowSchema),
  }),
});
