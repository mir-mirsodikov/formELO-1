import { describe, expect, it } from "vitest";
import {
  seasonImprovement,
  type ImprovementInput,
  type SeriesPoint,
} from "./improvement";

function driver(id: string, points: SeriesPoint[], name = id): ImprovementInput {
  return { id, name, color: "#fff", series: points };
}

function season(year: number, ratings: number[]): SeriesPoint[] {
  return ratings.map((rating, i) => ({ year, round: i + 1, rating }));
}

describe("seasonImprovement", () => {
  it("start is the last rating before the season", () => {
    const d = driver("a", [
      ...season(2018, [1510, 1520]),
      ...season(2019, [1530, 1540, 1550, 1555, 1560]),
    ]);
    const [row] = seasonImprovement([d], 2019, 2010);
    expect(row.start).toBe(1520);
    expect(row.end).toBe(1560);
    expect(row.change).toBe(40);
  });

  it("uses the last earlier season across a gap year", () => {
    const d = driver("a", [
      ...season(2018, [1510, 1520]),
      ...season(2020, [1530, 1540, 1550, 1555, 1560]),
    ]);
    const [row] = seasonImprovement([d], 2020, 2010);
    expect(row.start).toBe(1520);
  });

  it("debutant starts at 1500 and is a rookie", () => {
    const d = driver("a", season(2012, [1510, 1520, 1530, 1540, 1550]));
    const [row] = seasonImprovement([d], 2012, 2010);
    expect(row.start).toBe(1500);
    expect(row.rookie).toBe(true);
  });

  it("not a rookie in the first season of data", () => {
    const d = driver("a", season(2010, [1510, 1520, 1530, 1540, 1550]));
    const [row] = seasonImprovement([d], 2010, 2010);
    expect(row.start).toBe(1500);
    expect(row.rookie).toBe(false);
  });

  it("drops drivers with fewer than 5 races", () => {
    const four = driver("a", season(2012, [1, 2, 3, 4]));
    const five = driver("b", season(2012, [1, 2, 3, 4, 5]));
    const rows = seasonImprovement([four, five], 2012, 2010);
    expect(rows.map((r) => r.id)).toEqual(["b"]);
  });

  it("sorts by change descending, ties by name", () => {
    const mk = (id: string, name: string, end: number) =>
      driver(id, season(2012, [1500, 1500, 1500, 1500, end]), name);
    const rows = seasonImprovement(
      [mk("1", "Zed", 1520), mk("2", "Amy", 1520), mk("3", "Bob", 1540)],
      2012,
      2010,
    );
    expect(rows.map((r) => r.name)).toEqual(["Bob", "Amy", "Zed"]);
  });

  it("trajectory is [start, ...season ratings]", () => {
    const d = driver("a", [
      ...season(2011, [1510]),
      ...season(2012, [1520, 1530, 1540, 1550, 1560, 1570]),
    ]);
    const [row] = seasonImprovement([d], 2012, 2010);
    expect(row.trajectory).toEqual([1510, 1520, 1530, 1540, 1550, 1560, 1570]);
    expect(row.trajectory).toHaveLength(row.races + 1);
  });
});
