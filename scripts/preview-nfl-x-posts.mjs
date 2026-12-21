/**
 * Prints the day's NFL X post drafts. Preview only: this script has no posting
 * code and needs no credentials.
 *
 *   npm run nfl:x-posts:preview
 *   npm run nfl:x-posts:preview -- --now=2026-12-27T15:00:00Z --json
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDailyNflPosts } from "./lib/nfl-x-daily-posts.mjs";

const SEASON = 2026;
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/data/nfl");
const read = (file) => JSON.parse(readFileSync(path.join(DATA, file), "utf8"));

const nowArg = process.argv.find((a) => a.startsWith("--now="))?.slice(6);
const now = nowArg ? Date.parse(nowArg) : Date.now();
if (!Number.isFinite(now)) throw new Error(`Invalid --now value: ${nowArg}`);

const handicapDir = path.join(DATA, `${SEASON}/ai-handicaps`);
const handicaps = Object.fromEntries(
  (existsSync(handicapDir) ? readdirSync(handicapDir) : [])
    .filter((f) => f.endsWith(".json"))
    .map((f) => [f.slice(0, -5), read(`${SEASON}/ai-handicaps/${f}`)]),
);

const result = buildDailyNflPosts({
  now,
  season: SEASON,
  teams: read("teams.json").teams,
  matchups: read(`${SEASON}/situational-trend-matchups.json`).games,
  handicaps,
  market: read("matchup-market.json"),
  projections: read(`${SEASON}/yardage-projections.json`),
  yardageMarket: read("nfl-yardage-market.json"),
  injuries: read("matchup-injuries.json"),
  yardsVsAverage: read("yards-vs-average-by-position.json"),
  splits: read("betting-splits/current.json"),
});

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`${result.date} (${result.gameDay ? "game day" : "no games today"}) - PREVIEW ONLY, nothing was posted`);
  for (const post of result.posts) console.log(`\n--- ${post.kind} post, ${post.length}/280 characters ---\n${post.text}`);
  for (const note of result.notes) console.log(`\nNote: ${note}`);
}
