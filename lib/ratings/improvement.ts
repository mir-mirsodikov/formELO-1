export const START_RATING = 1500;
export const MIN_RACES = 5;

export type SeriesPoint = { year: number; round: number; rating: number };
export type ImprovementInput = {
  id: string;
  name: string;
  color: string;
  series: SeriesPoint[];
};
export type ImprovementRow = {
  id: string;
  name: string;
  color: string;
  start: number;
  end: number;
  change: number;
  races: number;
  rookie: boolean;
  /** [start, ...rating after each race of the season] */
  trajectory: number[];
};

/** Rating change per driver over `year`, eligible drivers only. Series must be chronological. */
export function seasonImprovement(
  drivers: ImprovementInput[],
  year: number,
  firstYear: number,
): ImprovementRow[] {
  const rows: ImprovementRow[] = [];
  for (const d of drivers) {
    const earlier = d.series.filter((p) => p.year < year);
    const inSeason = d.series.filter((p) => p.year === year);
    if (inSeason.length < MIN_RACES) continue;
    const hasEarlier = earlier.length > 0;
    const start = hasEarlier ? earlier[earlier.length - 1].rating : START_RATING;
    const end = inSeason[inSeason.length - 1].rating;
    rows.push({
      id: d.id,
      name: d.name,
      color: d.color,
      start,
      end,
      change: end - start,
      races: inSeason.length,
      rookie: !hasEarlier && year > firstYear,
      trajectory: [start, ...inSeason.map((p) => p.rating)],
    });
  }
  return rows.sort((a, b) => b.change - a.change || a.name.localeCompare(b.name));
}
