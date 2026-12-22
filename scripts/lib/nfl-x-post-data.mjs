/** Reads the committed public artifacts the NFL X posts are written from. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SEASON = 2026;
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../public/data/nfl");
const read = (file) => JSON.parse(readFileSync(path.join(DATA, file), "utf8"));

export function loadNflXPostData() {
  const handicapDir = path.join(DATA, `${SEASON}/ai-handicaps`);
  const handicapFiles = existsSync(handicapDir) ? readdirSync(handicapDir).filter((f) => f.endsWith(".json")) : [];
  return {
    season: SEASON,
    teams: read("teams.json").teams,
    matchups: read(`${SEASON}/situational-trend-matchups.json`).games,
    handicaps: Object.fromEntries(handicapFiles.map((f) => [f.slice(0, -5), read(`${SEASON}/ai-handicaps/${f}`)])),
    market: read("matchup-market.json"),
    projections: read(`${SEASON}/yardage-projections.json`),
    yardageMarket: read("nfl-yardage-market.json"),
    injuries: read("matchup-injuries.json"),
    yardsVsAverage: read("yards-vs-average-by-position.json"),
    teamStats: read("matchup-metrics.json"),
    splits: read("betting-splits/current.json"),
  };
}
