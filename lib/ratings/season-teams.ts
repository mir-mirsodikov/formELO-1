export type RaceTeams = {
  year: number;
  round: number;
  results: { driverId: string; teamName: string }[];
};

/** Key `${year}:${driverId}` → teamName from that driver's last race of the year. */
export function seasonTeams(races: RaceTeams[]): Map<string, string> {
  const sorted = [...races].sort((a, b) => a.year - b.year || a.round - b.round);
  const teams = new Map<string, string>();
  for (const race of sorted) {
    for (const r of race.results) teams.set(`${race.year}:${r.driverId}`, r.teamName);
  }
  return teams;
}
