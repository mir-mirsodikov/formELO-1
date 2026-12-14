export type ResultStatus = "classified" | "lapped" | "dnf" | "dns";

export interface RaceEntry {
  driverId: string;
  driverName: string;
  teamId: string;
  teamName: string;
  status: ResultStatus;
  position: number | null;
  lapsDown: number | null;
  gridPosition: number | null;
  points: number;
}

export interface QualyEntry {
  driverId: string;
  teamId: string;
  q1: string | null;
  q2: string | null;
  q3: string | null;
  gridPosition: number | null;
}

export interface RoundRecord {
  year: number;
  round: number;
  raceId: string;
  raceName: string;
  date: string;
  results: RaceEntry[];
  qualifying: QualyEntry[];
}

export interface SeasonRound {
  round: number;
  raceId: string;
  raceName: string;
  date: string;
  hasSprint: boolean;
}

export interface SeasonRecord {
  year: number;
  rounds: SeasonRound[];
}
