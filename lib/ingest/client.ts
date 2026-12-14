export class BudgetExhausted extends Error {}
export class FetchFailed extends Error {}

export interface Client {
  get(path: string, params?: Record<string, number>): Promise<unknown | null>;
  used(): number;
}

const BACKOFF_MS = [1000, 2000, 4000];
const PAGE_SIZE = 30;
const REQUEST_TIMEOUT_MS = 15000;

export function createClient(opts: {
  baseUrl: string;
  budget: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  minGapMs?: number;
}): Client {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep =
    opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const minGapMs = opts.minGapMs ?? 250;
  let used = 0;

  async function get(
    path: string,
    params?: Record<string, number>,
  ): Promise<unknown | null> {
    const qs = params
      ? `?${new URLSearchParams(
          Object.entries(params).map(([k, v]) => [k, String(v)]),
        ).toString()}`
      : "";
    const url = `${opts.baseUrl}${path}${qs}`;
    let lastStatus: number | string = "none";

    for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
      if (used >= opts.budget) {
        throw new BudgetExhausted(`request budget of ${opts.budget} exhausted`);
      }
      // Retries already waited out a backoff, so the gap applies only to a fresh call.
      if (attempt === 0 && used > 0 && minGapMs > 0) await sleep(minGapMs);
      used++;

      let status: number;
      let response: Response | null = null;
      try {
        response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        status = response.status;
      } catch (err) {
        status = 0;
        lastStatus = `network error: ${err instanceof Error ? err.message : String(err)}`;
      }

      if (response) {
        if (response.ok) return await response.json();
        if (status === 404) return null;
        lastStatus = status;
        if (status !== 429 && status < 500) {
          throw new FetchFailed(`GET ${path} failed with status ${status}`);
        }
      }

      if (attempt < BACKOFF_MS.length) await sleep(BACKOFF_MS[attempt]);
    }
    throw new FetchFailed(`GET ${path} failed after retries: ${lastStatus}`);
  }

  return { get, used: () => used };
}

export async function getPaged(
  client: Client,
  path: string,
  rows: (body: any) => unknown[],
): Promise<{ first: unknown; rows: unknown[] } | null> {
  const first = (await client.get(path, { limit: PAGE_SIZE, offset: 0 })) as any;
  if (first === null) return null;

  const total = first.total;
  if (!Number.isInteger(total) || total < 0) {
    throw new FetchFailed(
      `GET ${path} returned an invalid total: ${JSON.stringify(total)}`,
    );
  }

  const collected = [...rows(first)];
  let offset = PAGE_SIZE;
  while (collected.length < total) {
    const body = await client.get(path, { limit: PAGE_SIZE, offset });
    if (body === null) {
      throw new FetchFailed(`GET ${path} returned 404 at offset ${offset}`);
    }
    const page = rows(body);
    if (page.length === 0) {
      throw new FetchFailed(
        `GET ${path} returned an empty page at offset ${offset}: collected ${collected.length} of ${total}`,
      );
    }
    collected.push(...page);
    offset += PAGE_SIZE;
  }
  if (collected.length !== total) {
    throw new FetchFailed(
      `GET ${path} collected ${collected.length} rows but total is ${total}`,
    );
  }
  return { first, rows: collected };
}
