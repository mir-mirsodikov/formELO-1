export type Params = {
  kDriver: number;
  kTeam: number;
  scale: number;
  variant?: "split" | "single";
};

export type Ratings = {
  drivers: Map<string, number>;
  teams: Map<string, number>;
};

/** Driver `i`'s expected and actual score against `j`; one per unordered pair. */
export type PairPrediction = { e: number; s: number };

export type RoundResult = {
  year: number;
  round: number;
  raceName: string;
  date: string;
  pairs: PairPrediction[];
  /** Ratings after the round, for entrants who raced it. */
  drivers: Record<string, number>;
  teams: Record<string, number>;
};
