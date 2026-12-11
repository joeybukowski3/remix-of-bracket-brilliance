/**
 * JKB game breakdowns -- imports the owner's weekly report JSON
 * (docs/features/nfl-jkb-breakdowns.md). Offline: no network, no paid API.
 *
 *   npx tsx scripts/import-nfl-jkb-breakdowns.ts --file=<report.json> --dry-run
 *   npx tsx scripts/import-nfl-jkb-breakdowns.ts --file=<report.json>
 *
 * Writes public/data/nfl/<season>/jkb-breakdowns/<gameId>.json for every game, and
 * keeps the report exactly as supplied at
 * data/nfl/jkb-breakdowns/<season>/week-NN.<generated_date>.json. Nothing is written
 * unless every game in the report validates. A refreshed report for the same games
 * (for example a Friday update) replaces the published artifacts and is archived
 * next to the earlier edition. It then rebuilds the season Pick of the Week file
 * (public/data/nfl/<season>/jkb-pick-of-the-week.json) from the game marked
 * `"pick_of_the_week": "ats" | "total"`, if any.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildJkbBreakdownArtifacts, type ScheduledGame } from "./lib/nfl-jkb-breakdown-import";
import { rebuildPickOfTheWeek } from "./lib/nfl-jkb-pick-of-the-week-build";
import { nflJkbBreakdownPath } from "../src/lib/nfl/jkbBreakdown";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function main(): void {
  const argv = process.argv.slice(2);
  const file = argv.map((a) => /^--file=(.+)$/.exec(a)?.[1]).find(Boolean);
  const dryRun = argv.includes("--dry-run");
  if (!file) throw new Error("--file=<report.json> is required.");

  const text = readFileSync(file, "utf8");
  const report = JSON.parse(text) as { season?: number; week?: number; generated_date?: string };
  const season = Number(report.season);
  const schedulePath = join(ROOT, "public", "data", "nfl", String(season), "games.json");
  if (!existsSync(schedulePath)) throw new Error(`No schedule at ${schedulePath}.`);
  const raw = JSON.parse(readFileSync(schedulePath, "utf8")) as { games?: ScheduledGame[] } | ScheduledGame[];
  const schedule = Array.isArray(raw) ? raw : (raw.games ?? []);

  const result = buildJkbBreakdownArtifacts(report, schedule);
  if (!result.ok) {
    console.error(`Report rejected; nothing written (${result.errors.length} problems):`);
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  for (const artifact of result.artifacts) {
    const a = artifact.game;
    const line = `${artifact.gameId}: ${a.away.code} ${a.prediction.away_score} - ${a.home.code} ${a.prediction.home_score} | ATS ${a.ats.team} ${a.ats.line > 0 ? "+" : ""}${a.ats.line} ${a.ats.decision} | ${a.total.direction} ${a.total.line} ${a.total.decision}`;
    if (dryRun) {
      console.log(`[dry run] ${line}`);
      continue;
    }
    const out = join(ROOT, "public", nflJkbBreakdownPath(artifact.season, artifact.gameId));
    const body = `${JSON.stringify(artifact, null, 2)}\n`;
    const unchanged = existsSync(out) && readFileSync(out, "utf8") === body;
    if (!unchanged) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, body, "utf8");
    }
    console.log(`${unchanged ? "unchanged" : "wrote    "} ${line}`);
  }

  if (!dryRun) {
    const week = String(report.week).padStart(2, "0");
    const archive = join(ROOT, "data", "nfl", "jkb-breakdowns", String(season), `week-${week}.${report.generated_date}.json`);
    mkdirSync(dirname(archive), { recursive: true });
    writeFileSync(archive, text.endsWith("\n") ? text : `${text}\n`, "utf8");
    console.log(`archived report at ${archive.replace(`${ROOT}/`, "")}`);
    const potw = result.artifacts.find((a) => a.pickOfTheWeek);
    console.log(potw ? `Pick of the Week: ${potw.gameId} (${potw.pickOfTheWeek})` : "No game is marked pick_of_the_week in this report.");
    const rebuilt = rebuildPickOfTheWeek(ROOT, season);
    console.log(`Pick of the Week file: ${rebuilt.status} (${rebuilt.picks} picks).`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}
