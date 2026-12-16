import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseConfig } from "../lib/ingest/config";
import { createClient } from "../lib/ingest/client";
import { runIngest } from "../lib/ingest/run";

async function main(): Promise<void> {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const dataDir = path.join(repoRoot, "data");
  let config: { startYear: number };
  try {
    config = parseConfig(
      JSON.parse(fs.readFileSync(path.join(dataDir, "config.json"), "utf8")),
    );
  } catch (err) {
    console.error(
      `Invalid data/config.json: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(1);
  }
  const today = new Date().toISOString().slice(0, 10);
  const client = createClient({ baseUrl: "https://f1api.dev", budget: 100 });

  const summary = await runIngest({
    dataDir,
    startYear: config.startYear,
    today,
    client,
  });
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
