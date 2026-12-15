/**
 * Team colours, kept here because f1api.dev exposes no colour field.
 * Keyed by f1api `teamId`; picked to match each team's livery as closely as
 * stays legible on both light and dark surfaces. Unknown teams fall back to grey.
 */
export const TEAM_COLORS: Record<string, string> = {
  mercedes: "#27f4d2",
  ferrari: "#e8002d",
  red_bull: "#3671c6",
  mclaren: "#ff8000",
  aston_martin: "#229971",
  alpine: "#ff87bc",
  williams: "#1868db",
  rb: "#6692ff",
  haas: "#8f949a",
  audi: "#8a1538",
  cadillac: "#5b6470",
};

const FALLBACK = "#8a8f98";

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (c: Rgb) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** Mix `hex` toward white (t > 0) or black (t < 0) by |t|. */
function shade(hex: string, t: number): string {
  const target = t >= 0 ? 255 : 0;
  const k = Math.abs(t);
  return toHex(toRgb(hex).map((v) => v + (target - v) * k) as Rgb);
}

/** First driver keeps the team colour; teammates step lighter, then darker. */
const STEPS = [0, 0.35, -0.3, 0.5, -0.55];

export type ColorInput = { driverId: string; teamId: string; races: number };

/** One distinct colour per driver, in the colour of their team. Deterministic. */
export function assignDriverColors(drivers: ColorInput[]): Map<string, string> {
  const byTeam = new Map<string, ColorInput[]>();
  for (const d of drivers) byTeam.set(d.teamId, [...(byTeam.get(d.teamId) ?? []), d]);
  const out = new Map<string, string>();
  for (const [teamId, members] of byTeam) {
    const base = TEAM_COLORS[teamId] ?? FALLBACK;
    members
      .sort((a, b) => b.races - a.races || (a.driverId < b.driverId ? -1 : 1))
      .forEach((d, i) => out.set(d.driverId, shade(base, STEPS[Math.min(i, STEPS.length - 1)])));
  }
  return out;
}
