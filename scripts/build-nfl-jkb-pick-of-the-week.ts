/**
 * Rebuilds and grades the JKB Pick of the Week file (docs/features/nfl-jkb-breakdowns.md).
 *   npx tsx scripts/build-nfl-jkb-pick-of-the-week.ts [--season=2026] [--dry-run]
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rebuildPickOfTheWeek } from "./lib/nfl-jkb-pick-of-the-week-build";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const season = Number(argv.map((a) => /^--season=(\d{4})$/.exec(a)?.[1]).find(Boolean) ?? 2026);
  const result = rebuildPickOfTheWeek(ROOT, season, { dryRun: argv.includes("--dry-run") });
  const record = JSON.parse(result.text).record as { w: number; l: number; p: number };
  console.log(`JKB Pick of the Week ${season}: ${result.picks} picks, record ${record.w}-${record.l}-${record.p} (${result.status}).`);
}
