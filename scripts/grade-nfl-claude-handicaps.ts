/**
 * NFL preview engine, Layer 2 -- postgame grading of the frozen Claude handicaps
 * (docs/features/nfl-preview-engine.md). Free and offline: reads the committed
 * records under data/nfl/claude-handicaps/<season>/ and the committed final
 * scores in public/data/nfl/<season>/results.json, and rewrites
 * public/data/nfl/<season>/claude-handicap-results.json.
 *
 * Deterministic: no wall-clock timestamp is written, so a rerun over unchanged
 * inputs is byte-identical and the workflow commits nothing.
 *
 *   npx tsx scripts/grade-nfl-claude-handicaps.ts --dry-run
 *   npx tsx scripts/grade-nfl-claude-handicaps.ts --season=2026
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listClaudeHandicapRecords } from "./lib/nfl-claude-handicap";
import { buildClaudeHandicapResults, claudeHandicapResultsPath, formatRecordLine, type FinalResult } from "../src/lib/nfl/claudeHandicapResults";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

type ResultsFile = { _meta?: { generatedAt?: string }; results: { gameId: string; homeScore: number | null; awayScore: number | null; final: boolean }[] };

function main(): void {
  const argv = process.argv.slice(2);
  const season = Number(argv.map((a) => /^--season=(\d{4})$/.exec(a)?.[1]).find(Boolean) ?? 2026);
  const dryRun = argv.includes("--dry-run");

  const resultsPath = join(ROOT, "public", "data", "nfl", String(season), "results.json");
  if (!existsSync(resultsPath)) throw new Error(`No results file at ${resultsPath}.`);
  const resultsFile = JSON.parse(readFileSync(resultsPath, "utf8")) as ResultsFile;
  const results: FinalResult[] = resultsFile.results.map((r) => ({ gameId: r.gameId, homeScore: r.homeScore, awayScore: r.awayScore, final: r.final === true }));

  const records = listClaudeHandicapRecords(ROOT, season).map(({ week, record }) => ({
    week,
    gameId: record.gameId,
    verdict: record.verdict,
    preferredSide: record.preferredSide,
    preferredTeam: record.preferredTeam,
    preferredLine: record.preferredLine,
  }));

  const artifact = buildClaudeHandicapResults({ season, records, results, resultsAsOf: resultsFile._meta?.generatedAt ?? null });
  const { summary } = artifact;
  console.log(`Claude handicap ${season}: plays ${formatRecordLine(summary.plays)} (BET ${formatRecordLine(summary.bet)}, LEAN ${formatRecordLine(summary.lean)}); PASS ${formatRecordLine(summary.pass)}; pending ${summary.pending}; ${records.length} records.`);

  const outPath = join(ROOT, "public", claudeHandicapResultsPath(season));
  const text = `${JSON.stringify(artifact, null, 2)}\n`;
  if (dryRun) {
    console.log(`[dry run] would write ${outPath.replace(`${ROOT}/`, "")}`);
    return;
  }
  if (records.length === 0 && !existsSync(outPath)) {
    console.log("No Claude handicap records yet; nothing written.");
    return;
  }
  if (existsSync(outPath) && readFileSync(outPath, "utf8") === text) {
    console.log("Grades unchanged.");
    return;
  }
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, text, "utf8");
  console.log(`Wrote ${outPath.replace(`${ROOT}/`, "")}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
