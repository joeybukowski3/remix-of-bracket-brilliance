/**
 * Rebuilds public/data/nfl/<season>/jkb-pick-of-the-week.json from the published
 * breakdowns and the committed final scores (docs/features/nfl-jkb-breakdowns.md).
 * Called by the breakdown import and by the daily grading workflow. Offline.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isNflJkbBreakdownArtifact, type NflJkbBreakdownArtifact } from "../../src/lib/nfl/jkbBreakdown";
import { buildPickOfTheWeekArtifact, jkbPickOfTheWeekPath, type FinalScore } from "../../src/lib/nfl/jkbPickOfTheWeek";
import { buildMatchupSlug } from "../../src/lib/nfl/matchups";
import { nflMatchupPath } from "../../src/lib/nfl/matchupRoutes";
import { NFL_GUIDE_TEAM_BY_ABBR } from "../../src/lib/nfl/guide2026";

type ScheduleRow = { gameId: string; awayAbbr: string; homeAbbr: string; neutralSite?: boolean };

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** Site matchup paths for the given game ids, built exactly as the site builds them. */
export function matchupPathsFor(root: string, season: number, gameIds: readonly string[]): Map<string, string> {
  const raw = readJson<{ games?: ScheduleRow[] } | ScheduleRow[]>(join(root, "public", "data", "nfl", String(season), "games.json"));
  const schedule = new Map((Array.isArray(raw) ? raw : (raw.games ?? [])).map((g) => [g.gameId, g] as const));
  const paths = new Map<string, string>();
  for (const id of gameIds) {
    const game = schedule.get(id);
    const week = Number(id.split("_")[1]);
    const away = game && NFL_GUIDE_TEAM_BY_ABBR.get(game.awayAbbr.toLowerCase());
    const home = game && NFL_GUIDE_TEAM_BY_ABBR.get(game.homeAbbr.toLowerCase());
    if (game && away && home) paths.set(id, nflMatchupPath({ season, week, slug: buildMatchupSlug(away.slug, home.slug, game.neutralSite === true) }));
  }
  return paths;
}

/** Writes the file when it changed. Returns what happened. Writes nothing when no week has a pick and no file exists yet. */
export function rebuildPickOfTheWeek(root: string, season: number, options: { dryRun?: boolean } = {}): { status: "written" | "unchanged" | "none" | "dry-run"; picks: number; text: string } {
  const dir = join(root, "public", "data", "nfl", String(season), "jkb-breakdowns");
  const breakdowns: NflJkbBreakdownArtifact[] = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => readJson<unknown>(join(dir, f)))
        .filter((a): a is NflJkbBreakdownArtifact => isNflJkbBreakdownArtifact(a))
    : [];
  const resultsPath = join(root, "public", "data", "nfl", String(season), "results.json");
  const results: FinalScore[] = existsSync(resultsPath) ? readJson<{ results: FinalScore[] }>(resultsPath).results.map((r) => ({ gameId: r.gameId, homeScore: r.homeScore, awayScore: r.awayScore, final: r.final === true })) : [];
  const marked = breakdowns.filter((b) => b.pickOfTheWeek);
  const artifact = buildPickOfTheWeekArtifact({ season, breakdowns, matchupPaths: matchupPathsFor(root, season, marked.map((b) => b.gameId)), results });
  const text = `${JSON.stringify(artifact, null, 2)}\n`;
  const out = join(root, "public", jkbPickOfTheWeekPath(season));
  if (options.dryRun) return { status: "dry-run", picks: artifact.picks.length, text };
  if (artifact.picks.length === 0 && !existsSync(out)) return { status: "none", picks: 0, text };
  if (existsSync(out) && readFileSync(out, "utf8") === text) return { status: "unchanged", picks: artifact.picks.length, text };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text, "utf8");
  return { status: "written", picks: artifact.picks.length, text };
}
