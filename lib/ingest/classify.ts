import type { ResultStatus } from "./types";

export function classifyResult(
  row: {
    position: number | null;
    time: string | null;
  },
  driverId?: string,
): { status: ResultStatus; lapsDown: number | null } {
  if (row.position !== null) return { status: "classified", lapsDown: null };

  const time = row.time;
  const lapped = time?.match(/^\+(\d+) laps?$/i);
  if (lapped) return { status: "lapped", lapsDown: Number(lapped[1]) };

  const dnf = time?.match(/^DNF \((\d+)\)$/);
  if (dnf) {
    // "DNF (0)" means the car never completed a lap: did not start.
    return { status: Number(dnf[1]) === 0 ? "dns" : "dnf", lapsDown: null };
  }

  const who = driverId ? ` (driverId ${driverId})` : "";
  throw new Error(
    `Unrecognised result time for unclassified row${who}: ${JSON.stringify(time)}`,
  );
}
