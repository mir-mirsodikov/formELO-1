import { describe, expect, it } from "vitest";
import {
  BudgetExhausted,
  FetchFailed,
  createClient,
  getPaged,
  type Client,
} from "./client";

function res(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), { status });
}

function setup(
  responses: Array<Response | Error>,
  opts: { budget?: number; minGapMs?: number } = {},
) {
  const urls: string[] = [];
  const signals: Array<AbortSignal | null | undefined> = [];
  const sleeps: number[] = [];
  let i = 0;
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    urls.push(String(url));
    signals.push(init?.signal);
    const next = responses[i++];
    if (next === undefined) throw new Error("no more fake responses");
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  const client = createClient({
    baseUrl: "https://api.test",
    budget: opts.budget ?? 100,
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    minGapMs: opts.minGapMs ?? 0,
  });
  return { client, urls, sleeps, signals };
}

describe("createClient.get", () => {
  it("returns parsed body on 200 and builds the url with params", async () => {
    const { client, urls } = setup([res(200, { a: 1 })]);
    expect(await client.get("/x", { limit: 30, offset: 60 })).toEqual({ a: 1 });
    expect(urls).toEqual(["https://api.test/x?limit=30&offset=60"]);
    expect(client.used()).toBe(1);
  });

  it("returns null on 404 without retrying", async () => {
    const { client, urls, sleeps } = setup([res(404)]);
    expect(await client.get("/x")).toBeNull();
    expect(urls).toEqual(["https://api.test/x"]);
    expect(sleeps).toEqual([]);
  });

  it("retries 503, 503, 200 with 1s then 2s backoff", async () => {
    const { client, sleeps } = setup([res(503), res(503), res(200, { ok: true })]);
    expect(await client.get("/x")).toEqual({ ok: true });
    expect(sleeps).toEqual([1000, 2000]);
    expect(client.used()).toBe(3);
  });

  it("retries 429 and network errors", async () => {
    const { client, sleeps } = setup([res(429), new Error("boom"), res(200, { ok: 1 })]);
    expect(await client.get("/x")).toEqual({ ok: 1 });
    expect(sleeps).toEqual([1000, 2000]);
  });

  it("passes an abort signal and retries a timeout like a network error", async () => {
    const timeout = Object.assign(new Error("The operation timed out"), {
      name: "TimeoutError",
    });
    const { client, sleeps, signals } = setup([timeout, res(200, { ok: 1 })]);
    expect(await client.get("/x")).toEqual({ ok: 1 });
    expect(sleeps).toEqual([1000]);
    expect(signals).toHaveLength(2);
    for (const s of signals) expect(s).toBeInstanceOf(AbortSignal);
  });

  it("throws FetchFailed after four consecutive 503s", async () => {
    const { client, sleeps } = setup([res(503), res(503), res(503), res(503)]);
    await expect(client.get("/x")).rejects.toThrow(FetchFailed);
    expect(sleeps).toEqual([1000, 2000, 4000]);
    expect(client.used()).toBe(4);
  });

  it("includes path and status in the FetchFailed message", async () => {
    const { client } = setup([res(503), res(503), res(503), res(502)]);
    await expect(client.get("/seasons")).rejects.toThrow(/\/seasons.*502/);
  });

  it("throws FetchFailed immediately on other non-2xx statuses", async () => {
    const { client, urls, sleeps } = setup([res(400)]);
    await expect(client.get("/x")).rejects.toThrow(FetchFailed);
    expect(urls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it("throws BudgetExhausted before sending a request past the budget", async () => {
    const { client, urls } = setup([res(200), res(200), res(200)], { budget: 2 });
    await client.get("/a");
    await client.get("/b");
    await expect(client.get("/c")).rejects.toThrow(BudgetExhausted);
    expect(urls).toHaveLength(2);
    expect(client.used()).toBe(2);
  });

  it("propagates BudgetExhausted during a retry sequence", async () => {
    const { client, urls } = setup([res(503), res(503), res(200)], { budget: 2 });
    await expect(client.get("/x")).rejects.toThrow(BudgetExhausted);
    expect(urls).toHaveLength(2);
  });

  it("sleeps minGapMs before every request after the first", async () => {
    const { client, sleeps } = setup([res(200), res(200), res(200)], { minGapMs: 250 });
    await client.get("/a");
    expect(sleeps).toEqual([]);
    await client.get("/b");
    await client.get("/c");
    expect(sleeps).toEqual([250, 250]);
  });
});

describe("getPaged", () => {
  function pagedClient(total: number, pageSizes: number[]) {
    const calls: Array<Record<string, number> | undefined> = [];
    let n = 0;
    const client: Client = {
      used: () => calls.length,
      async get(_path, params) {
        calls.push(params);
        const size = pageSizes[calls.length - 1] ?? 0;
        const rows = Array.from({ length: size }, () => n++);
        return { total, items: rows };
      },
    };
    return { client, calls };
  }

  it("collects all pages in order", async () => {
    const { client, calls } = pagedClient(65, [30, 30, 5]);
    const out = await getPaged(client, "/p", (b) => b.items);
    expect(out?.rows).toEqual(Array.from({ length: 65 }, (_, i) => i));
    expect((out?.first as { total: number }).total).toBe(65);
    expect(calls).toEqual([
      { limit: 30, offset: 0 },
      { limit: 30, offset: 30 },
      { limit: 30, offset: 60 },
    ]);
  });

  it("returns null when the first page is 404", async () => {
    const client: Client = { used: () => 0, get: async () => null };
    expect(await getPaged(client, "/p", (b) => b.items)).toBeNull();
  });

  it("throws FetchFailed on a 404 after the first page", async () => {
    let calls = 0;
    const client: Client = {
      used: () => calls,
      async get() {
        calls++;
        return calls === 1 ? { total: 65, items: new Array(30).fill(0) } : null;
      },
    };
    const err = await getPaged(client, "/p", (b) => b.items).catch((e) => e);
    expect(err).toBeInstanceOf(FetchFailed);
    expect(err.message).toMatch(/\/p.*30/);
  });

  it("throws FetchFailed when an empty page leaves rows short of total", async () => {
    const { client, calls } = pagedClient(65, [30, 0]);
    const err = await getPaged(client, "/p", (b) => b.items).catch((e) => e);
    expect(err).toBeInstanceOf(FetchFailed);
    expect(err.message).toMatch(/\/p.*30.*65/);
    expect(calls).toHaveLength(2);
  });

  it("throws FetchFailed when the first page has no total", async () => {
    const client: Client = { used: () => 1, get: async () => ({ items: [1, 2] }) };
    const err = await getPaged(client, "/p", (b) => b.items).catch((e) => e);
    expect(err).toBeInstanceOf(FetchFailed);
    expect(err.message).toMatch(/\/p/);
  });

  it("throws FetchFailed when total is not a non-negative integer", async () => {
    for (const total of [2.5, -1, "2", null]) {
      const client: Client = { used: () => 1, get: async () => ({ total, items: [1, 2] }) };
      const err = await getPaged(client, "/p", (b) => b.items).catch((e) => e);
      expect(err).toBeInstanceOf(FetchFailed);
      expect(err.message).toMatch(/\/p/);
    }
  });

  it("throws FetchFailed when the server ignores offset and rows exceed total", async () => {
    const client: Client = {
      used: () => 0,
      get: async () => ({ total: 35, items: Array.from({ length: 30 }, (_, i) => i) }),
    };
    const err = await getPaged(client, "/p", (b) => b.items).catch((e) => e);
    expect(err).toBeInstanceOf(FetchFailed);
    expect(err.message).toMatch(/\/p.*60.*35/);
  });

  it("accepts a zero total with no rows", async () => {
    const client: Client = { used: () => 1, get: async () => ({ total: 0, items: [] }) };
    const out = await getPaged(client, "/p", (b) => b.items);
    expect(out?.rows).toEqual([]);
  });
});
