import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BudgetExhausted, type Client } from "./client";
import { runIngest } from "./run";

const fixture = (name: string) =>
  JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../tests/fixtures", name), "utf8"),
  );

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ingest-run-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function defaultRoutes(): Record<string, unknown> {
  return {
    "/api/2026": fixture("season-2026.json"),
    "/api/2026/1/race": fixture("race-2026-1.json"),
    "/api/2026/1/qualy": fixture("qualy-2026-1.json"),
  };
}

function fakeClient(
  routes: Record<string, unknown>,
  budget = Infinity,
): { client: Client; calls: string[] } {
  const calls: string[] = [];
  const client: Client = {
    async get(p) {
      if (calls.length >= budget) throw new BudgetExhausted("budget");
      calls.push(p);
      return p in routes ? routes[p] : null;
    },
    used: () => calls.length,
  };
  return { client, calls };
}

const opts = (client: Client) => ({
  dataDir: dir,
  startYear: 2026,
  today: "2026-03-10",
  client,
});

const roundFile = () => path.join(dir, "races", "2026", "1.json");

describe("runIngest", () => {
  it("writes the season and the due round only", async () => {
    const { client, calls } = fakeClient(defaultRoutes());
    const summary = await runIngest(opts(client));
    expect(summary).toEqual({
      requests: 3,
      seasonsWritten: 1,
      roundsWritten: 1,
      roundsSkipped: 0,
      stoppedByBudget: false,
    });
    expect(fs.existsSync(path.join(dir, "seasons", "2026.json"))).toBe(true);
    expect(fs.existsSync(roundFile())).toBe(true);
    expect(fs.existsSync(path.join(dir, "races", "2026", "2.json"))).toBe(false);
    expect(calls).toEqual(["/api/2026", "/api/2026/1/race", "/api/2026/1/qualy"]);
    const written = JSON.parse(fs.readFileSync(roundFile(), "utf8"));
    const raceFixture = fixture("race-2026-1.json");
    expect(written.raceName).toBe(raceFixture.races.raceName);
    expect(written.date).toBe(raceFixture.races.date);
  });

  it("is idempotent on a second run", async () => {
    await runIngest(opts(fakeClient(defaultRoutes()).client));
    const before = fs.readFileSync(roundFile(), "utf8");
    const seasonBefore = fs.readFileSync(path.join(dir, "seasons", "2026.json"), "utf8");
    // Round 1 (03-08) is within 7 days of 03-10, so it is refetched but unchanged.
    const summary = await runIngest(opts(fakeClient(defaultRoutes()).client));
    expect(summary.roundsWritten).toBe(0);
    expect(summary.seasonsWritten).toBe(0);
    expect(fs.readFileSync(roundFile(), "utf8")).toBe(before);
    expect(fs.readFileSync(path.join(dir, "seasons", "2026.json"), "utf8")).toBe(seasonBefore);
  });

  it("skips a round whose qualy route is missing", async () => {
    const routes = defaultRoutes();
    delete routes["/api/2026/1/qualy"];
    const summary = await runIngest(opts(fakeClient(routes).client));
    expect(summary.roundsSkipped).toBe(1);
    expect(summary.roundsWritten).toBe(0);
    expect(fs.existsSync(roundFile())).toBe(false);
  });

  it("skips a round whose race route is missing, without a qualy request", async () => {
    const routes = defaultRoutes();
    delete routes["/api/2026/1/race"];
    const { client, calls } = fakeClient(routes);
    const summary = await runIngest(opts(client));
    expect(summary.roundsSkipped).toBe(1);
    expect(summary.roundsWritten).toBe(0);
    expect(fs.existsSync(roundFile())).toBe(false);
    expect(calls.some((c) => c.endsWith("/qualy"))).toBe(false);
  });

  it("skips the round when the race result is empty, without a qualy request", async () => {
    const routes = defaultRoutes();
    const race = fixture("race-2026-1.json");
    race.total = 0;
    race.races.results = [];
    routes["/api/2026/1/race"] = race;
    const { client, calls } = fakeClient(routes);
    const summary = await runIngest(opts(client));
    expect(summary.roundsSkipped).toBe(1);
    expect(summary.roundsWritten).toBe(0);
    expect(fs.existsSync(roundFile())).toBe(false);
    expect(calls.some((c) => c.endsWith("/qualy"))).toBe(false);
  });

  it("skips the round when the qualy result is empty", async () => {
    const routes = defaultRoutes();
    const qualy = fixture("qualy-2026-1.json");
    qualy.total = 0;
    qualy.races.results = [];
    routes["/api/2026/1/qualy"] = qualy;
    const summary = await runIngest(opts(fakeClient(routes).client));
    expect(summary.roundsSkipped).toBe(1);
    expect(summary.roundsWritten).toBe(0);
    expect(fs.existsSync(roundFile())).toBe(false);
  });

  it("skips the round when both results are empty", async () => {
    const routes = defaultRoutes();
    const race = fixture("race-2026-1.json");
    race.total = 0;
    race.races.results = [];
    const qualy = fixture("qualy-2026-1.json");
    qualy.total = 0;
    qualy.races.results = [];
    routes["/api/2026/1/race"] = race;
    routes["/api/2026/1/qualy"] = qualy;
    const summary = await runIngest(opts(fakeClient(routes).client));
    expect(summary.roundsSkipped).toBe(1);
    expect(fs.existsSync(roundFile())).toBe(false);
  });

  it("rejects when the race response is for a different round", async () => {
    const routes = defaultRoutes();
    const race = fixture("race-2026-1.json");
    race.races.round = 2;
    routes["/api/2026/1/race"] = race;
    await expect(runIngest(opts(fakeClient(routes).client))).rejects.toThrow(
      /race.*round.*expected 1.*got 2/i,
    );
    expect(fs.existsSync(roundFile())).toBe(false);
  });

  it("rejects when the qualy response has a different raceId", async () => {
    const routes = defaultRoutes();
    const qualy = fixture("qualy-2026-1.json");
    qualy.races.raceId = "other_2026";
    routes["/api/2026/1/qualy"] = qualy;
    await expect(runIngest(opts(fakeClient(routes).client))).rejects.toThrow(
      /qualy.*raceId.*expected australian_2026.*got other_2026/i,
    );
    expect(fs.existsSync(roundFile())).toBe(false);
  });

  it("stops cleanly when the budget runs out mid-round", async () => {
    const summary = await runIngest(opts(fakeClient(defaultRoutes(), 2).client));
    expect(summary.stoppedByBudget).toBe(true);
    expect(summary.requests).toBe(2);
    expect(summary.roundsWritten).toBe(0);
    expect(fs.existsSync(roundFile())).toBe(false);
  });

  it("rejects on a disqualified row and writes no round", async () => {
    const routes = defaultRoutes();
    const race = fixture("race-2026-1.json");
    race.races.results[0].time = "Disqualified";
    race.races.results[0].position = null;
    routes["/api/2026/1/race"] = race;
    const err = await runIngest(opts(fakeClient(routes).client)).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/^2026 round 1 \(race\+qualy\): /);
    expect(err.message).toContain(race.races.results[0].driverId);
    expect(err.message).toContain("Disqualified");
    expect(fs.existsSync(roundFile())).toBe(false);
  });

  it("prefixes identity mismatches with year and round", async () => {
    const routes = defaultRoutes();
    const race = fixture("race-2026-1.json");
    race.races.round = 2;
    routes["/api/2026/1/race"] = race;
    await expect(runIngest(opts(fakeClient(routes).client))).rejects.toThrow(
      /^2026 round 1 \(race\+qualy\): race response round/,
    );
  });

  it("prefixes season failures with the year", async () => {
    const routes = defaultRoutes();
    routes["/api/2026"] = { total: 1, races: [{ nope: true }] };
    await expect(runIngest(opts(fakeClient(routes).client))).rejects.toThrow(
      /^2026 season: /,
    );
  });

  it("skips the year when the season route is missing", async () => {
    const summary = await runIngest(opts(fakeClient({}).client));
    expect(summary).toEqual({
      requests: 1,
      seasonsWritten: 0,
      roundsWritten: 0,
      roundsSkipped: 0,
      stoppedByBudget: false,
    });
    expect(fs.existsSync(path.join(dir, "seasons", "2026.json"))).toBe(false);
  });
});
