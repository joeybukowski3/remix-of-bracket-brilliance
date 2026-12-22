/**
 * Generates the in-season Rest-of-Season rankings artifact.
 *
 *   npx tsx scripts/generate-fantasy-ros-current.ts [--season=2026] [--out=<file>] [--now=<iso>]
 *
 * Reads committed files only (never the network), so `postbuild` can run it on
 * every deploy and pick up whatever the scheduled NFL data jobs last saved:
 *   - data/nfl/nflverse/stats-player-week (this season and last)
 *   - public/data/nfl/<season>/games.json
 *   - public/data/fantasy/projections/<season>/ for each player's August PPG
 *
 * Methodology: docs/models/fantasy-ros-in-season.md
 */
import { readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { FantasyPosition } from "../src/lib/fantasy/rankings";
import {
  blendProjectedPpg,
  resolveRemainingWeeks,
  ROS_CURRENT_SCHEMA_VERSION,
  ROS_POSITIONS,
  type RosCurrentArtifact,
  type RosCurrentRow,
} from "../src/lib/fantasy/rosCurrent";
import type { HistoricalPlayerWeek } from "../src/lib/fantasy/weekly/history";
import { fpaForOpponent } from "../src/lib/fantasy/weekly/projections/build";
import { getCurrentFrozenModelAuthority } from "../src/lib/fantasy/weekly/projections/model/frozenSpec";
import {
  computeOpponentFpaContext,
  leagueAverageBlendedOpponentFpa,
} from "../src/lib/fantasy/weekly/projections/production/context";
import { normalizeNflTeamAbbr } from "../src/lib/nfl/identity/identity";
import type { NflGameRecord } from "../src/lib/nfl/standings";
import { loadGames, loadPlayerWeekRows, readJson, writeJsonAtomic } from "./lib/nflAllowedByPositionIo";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_OUT = join(ROOT, "public", "data", "fantasy", "rest-of-season.json");
const NEXT_WEEK = 99; // "every game so far" for the before-week arguments below
const MAX_ROWS: Readonly<Record<FantasyPosition, number>> = { QB: 45, RB: 100, WR: 120, TE: 55 };

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number, digits = 2) => Number(value.toFixed(digits));

/** August PPG by player id, as copied onto the published weekly projection rows. */
function loadPreseasonPpg(season: number): Map<string, number> {
  const dir = join(ROOT, "public", "data", "fantasy", "projections", String(season));
  const result = new Map<string, number>();
  for (const file of readdirSync(dir).filter((name) => /^week-\d\d\.json$/.test(name)).sort()) {
    const lists = Object.values(readJson(join(dir, file)).rows) as Array<Array<{ playerId: string; rosProjectedPpg: number | null }>>;
    for (const row of lists.flat()) if (row.rosProjectedPpg != null) result.set(row.playerId, row.rosProjectedPpg);
  }
  return result;
}

export function buildRosCurrentArtifact(input: {
  season: number;
  now: Date;
  /** This season's and last season's player weeks. */
  history: readonly HistoricalPlayerWeek[];
  games: readonly NflGameRecord[];
  preseasonPpg: ReadonlyMap<string, number>;
}): RosCurrentArtifact {
  const { season, now, history, games, preseasonPpg } = input;
  const current = history.filter((row) => row.season === season);
  if (!current.length) throw new Error(`No ${season} player-week rows.`);
  const remainingWeeks = resolveRemainingWeeks(games, now);

  const matchups = new Map<string, Parameters<typeof computeOpponentFpaContext>[2]>();
  const leagueAverage = Object.fromEntries(ROS_POSITIONS.map((position) =>
    [position, leagueAverageBlendedOpponentFpa(history, season, NEXT_WEEK, position)])) as Record<FantasyPosition, number | null>;
  const matchupFor = (position: FantasyPosition, opponent: string) => {
    const key = `${position}|${opponent}`;
    let value = matchups.get(key);
    if (!value) {
      const allowed = fpaForOpponent(history, season, position, opponent, NEXT_WEEK);
      value = {
        priorSeasonFpa: fpaForOpponent(history, season - 1, position, opponent, null).value,
        currentSeasonFpa: allowed.value,
        currentSeasonGames: allowed.games,
        leagueAverageFpa: leagueAverage[position],
      };
      matchups.set(key, value);
    }
    return value;
  };

  const byPlayer = new Map<string, HistoricalPlayerWeek[]>();
  for (const row of current) byPlayer.set(row.playerId, [...(byPlayer.get(row.playerId) ?? []), row]);

  const rows: RosCurrentRow[] = [];
  for (const [playerId, unsorted] of byPlayer) {
    const played = [...unsorted].sort((a, b) => a.week - b.week);
    const latest = played[played.length - 1];
    const { position, team } = latest;
    const points = played.map((row) => row.actualFantasyPoints);
    const seasonPpg = mean(points);
    const august = preseasonPpg.get(playerId) ?? null;
    const projectedPpg = blendProjectedPpg(
      seasonPpg,
      points.length,
      august ?? getCurrentFrozenModelAuthority(position).rookieFallback.positionMeanPpgFromTraining,
    );
    const weeks = remainingWeeks.map((week) => {
      const game = games.find((candidate) => candidate.seasonType === "REG" && candidate.week === week &&
        [candidate.homeAbbr, candidate.awayAbbr].some((abbr) => normalizeNflTeamAbbr(abbr) === team));
      if (!game) return { week, opponent: null, homeAway: null, matchupRatio: null, points: 0 };
      const isHome = normalizeNflTeamAbbr(game.homeAbbr) === team;
      const opponent = normalizeNflTeamAbbr(isHome ? game.awayAbbr : game.homeAbbr);
      if (!opponent) throw new Error(`Unresolved opponent for ${team} in week ${week}.`);
      const matchup = computeOpponentFpaContext(position, projectedPpg, matchupFor(position, opponent));
      return {
        week,
        opponent,
        homeAway: game.neutralSite ? "neutral" as const : isHome ? "home" as const : "away" as const,
        matchupRatio: matchup.opponentFpaRatio == null ? null : round(matchup.opponentFpaRatio, 3),
        points: round(projectedPpg + matchup.opponentFpaAdjustment),
      };
    });
    rows.push({
      playerId,
      player: latest.playerName,
      position,
      team,
      games: points.length,
      lastPlayedWeek: latest.week,
      seasonPpg: round(seasonPpg),
      last5Ppg: round(mean(points.slice(-5))),
      preseasonPpg: august == null ? null : round(august),
      projectedPpg: round(projectedPpg),
      projectedPoints: round(weeks.reduce((sum, week) => sum + week.points, 0)),
      weeks,
    });
  }

  return {
    schemaVersion: ROS_CURRENT_SCHEMA_VERSION,
    season,
    generatedAt: now.toISOString(),
    statsThroughWeek: Math.max(...current.map((row) => row.week)),
    remainingWeeks,
    rows: remainingWeeks.length
      ? ROS_POSITIONS.flatMap((position) => rows
        .filter((row) => row.position === position)
        .sort((a, b) => b.projectedPoints - a.projectedPoints || a.playerId.localeCompare(b.playerId))
        .slice(0, MAX_ROWS[position]))
      : [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = { season: 2026, out: DEFAULT_OUT, now: new Date() };
  for (const raw of process.argv.slice(2)) {
    if (raw.startsWith("--season=")) args.season = Number(raw.slice(9));
    else if (raw.startsWith("--out=")) args.out = resolve(raw.slice(6));
    else if (raw.startsWith("--now=")) args.now = new Date(raw.slice(6));
    else throw new Error(`Unknown argument: ${raw}`);
  }
  const artifact = buildRosCurrentArtifact({
    season: args.season,
    now: args.now,
    history: [...loadPlayerWeekRows(ROOT, args.season - 1), ...loadPlayerWeekRows(ROOT, args.season)],
    games: loadGames(ROOT, args.season),
    preseasonPpg: loadPreseasonPpg(args.season),
  });
  writeJsonAtomic(args.out, artifact);
  console.log(`[fantasy:ros:current] stats through week ${artifact.statsThroughWeek}, projecting weeks ${artifact.remainingWeeks.join(", ") || "none"}, ${artifact.rows.length} players`);
}
