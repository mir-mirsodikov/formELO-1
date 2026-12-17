/** RGB distance (0–441) below which two colours read as the same in a thin bar. */
export const MIN_DISTANCE = 80;

type Rgb = [number, number, number];

function parseHex(c: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

const toHex = (rgb: Rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Darken a light colour or lighten a dark one by 45%, so it stands apart in either theme. */
function shift(rgb: Rgb): string {
  const light = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.5;
  return toHex(rgb.map((v) => (light ? v * 0.55 : v + (255 - v) * 0.45)) as Rgb);
}

/**
 * Colours for the two sides of a split bar. Teammates usually share a team colour, so when
 * A and B are within MIN_DISTANCE, B is shifted (see `shift`) so the segments can be told
 * apart. Non-hex colours: equal strings get a theme-relative mix, anything else is kept.
 */
export function sideColors(a: string, b: string): { a: string; b: string } {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (pa && pb) {
    const close = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) < MIN_DISTANCE;
    return close ? { a, b: shift(pb) } : { a, b };
  }
  return a.trim().toLowerCase() === b.trim().toLowerCase()
    ? { a, b: `color-mix(in srgb, ${b} 55%, var(--foreground))` }
    : { a, b };
}
