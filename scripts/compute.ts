import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseConfig } from "../lib/ingest/config";
import { runCompute } from "../lib/ratings/run";

function main(): void {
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

  const { written, missing } = runCompute({ dataDir, startYear: config.startYear });
  if (missing.length > 0) {
    const list = missing.map((m) => `${m.year}/${m.round}`).join(", ");
    console.log(`Skipped: ${missing.length} round(s) not yet stored: ${list}`);
  } else {
    console.log(written ? "Wrote data/derived" : "No changes");
  }
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
