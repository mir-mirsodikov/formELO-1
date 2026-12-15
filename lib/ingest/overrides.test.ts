import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyRaceOverrides } from "./overrides";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "overrides-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function write(race: unknown[]) {
  fs.mkdirSync(path.join(dir, "overrides", "2024"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "overrides", "2024", "24.json"),
    JSON.stringify({ reason: "r", source: "s", race }),
  );
}

const rows = [
  { driverId: "perez", gridPosition: 10, time: "DNF (0)", driver: { name: "Sergio", surname: "Pérez" } },
  { driverId: "perez", gridPosition: 9, time: "DNF (38)", driver: { name: "Sergio", surname: "Pérez" } },
];

describe("applyRaceOverrides", () => {
  it("returns rows unchanged when there is no override file", () => {
    expect(applyRaceOverrides(dir, 2024, 24, rows)).toBe(rows);
  });

  it("patches the single matching row and deep-merges nested objects", () => {
    write([
      {
        match: { driverId: "perez", gridPosition: 9 },
        set: { driverId: "lawson", driver: { name: "Liam", surname: "Lawson" } },
      },
    ]);
    const out = applyRaceOverrides(dir, 2024, 24, rows) as typeof rows;
    expect(out[0]).toEqual(rows[0]);
    expect(out[1]).toMatchObject({ driverId: "lawson", gridPosition: 9, driver: { surname: "Lawson" } });
  });

  it("throws when a patch matches zero or several rows", () => {
    write([{ match: { driverId: "perez" }, set: { time: "x" } }]);
    expect(() => applyRaceOverrides(dir, 2024, 24, rows)).toThrow(/matched 2 rows/);
    write([{ match: { driverId: "nobody" }, set: {} }]);
    expect(() => applyRaceOverrides(dir, 2024, 24, rows)).toThrow(/matched 0 rows/);
  });
});
