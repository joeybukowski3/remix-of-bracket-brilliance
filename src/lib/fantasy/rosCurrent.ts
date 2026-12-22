/**
 * In-season Rest-of-Season rankings (`fantasy-ros-in-season-v1`).
 *
 * Projected PPG blends this season's games with the August projection, which
 * counts as `PRESEASON_GAMES_WEIGHT` games. Each remaining week then gets the
 * same small, capped opponent adjustment the weekly projections use. The
 * artifact holds projections only; ranks are assigned here, after the page has
 * removed players who are unavailable right now.
 *
 * Methodology: docs/models/fantasy-ros-in-season.md. This is separate from the
 * August PAR board, which it never reads from or changes.
 */
import { isFantasyUnavailable, type FantasyAvailability } from "@/lib/fantasy/playerAvailability";
import type { FantasyPosition } from "@/lib/fantasy/rankings";

export const ROS_CURRENT_SCHEMA_VERSION = "fantasy-ros-in-season-v1" as const;
export const ROS_CURRENT_PATH = "/data/fantasy/rest-of-season.json";
export const ROS_POSITIONS: readonly FantasyPosition[] = ["QB", "RB", "WR", "TE"];

/** The August projection carries the weight of this many games. */
export const PRESEASON_GAMES_WEIGHT = 4;
/** Fantasy championships are played in Week 17, so later weeks only count once it is over. */
export const FANTASY_FINAL_WEEK = 17;
/** Replacement level by position, matching the labels on the August PAR board. */
export const ROS_REPLACEMENT_RANK: Readonly<Record<FantasyPosition, number>> = { QB: 13, RB: 25, WR: 37, TE: 13 };

export type RosCurrentWeek = {
  week: number;
  /** Null on a bye, which projects zero points. */
  opponent: string | null;
  homeAway: "home" | "away" | "neutral" | null;
  /** Opponent's points allowed to the position relative to the league average; above 1 is easier. */
  matchupRatio: number | null;
  points: number;
};

export type RosCurrentRow = {
  playerId: string;
  player: string;
  position: FantasyPosition;
  team: string;
  games: number;
  lastPlayedWeek: number;
  seasonPpg: number;
  last5Ppg: number;
  preseasonPpg: number | null;
  projectedPpg: number;
  projectedPoints: number;
  weeks: RosCurrentWeek[];
};

export type RosCurrentArtifact = {
  schemaVersion: typeof ROS_CURRENT_SCHEMA_VERSION;
  season: number;
  generatedAt: string;
  /** Latest week with player stats in the numbers. */
  statsThroughWeek: number;
  remainingWeeks: number[];
  rows: RosCurrentRow[];
};

export type RankedRosRow = RosCurrentRow & {
  overallRank: number;
  positionRank: number;
  /** Projected points above the replacement-level player at the position. */
  valueOverReplacement: number;
};

/** Season average pulled toward the August number (or a fallback when a player had none). */
export function blendProjectedPpg(seasonPpg: number, games: number, priorPpg: number): number {
  return (seasonPpg * games + priorPpg * PRESEASON_GAMES_WEIGHT) / (games + PRESEASON_GAMES_WEIGHT);
}

type ScheduleGame = { week: number; seasonType: string; dateUtc: string | null };

/** Weeks with a game still to kick off, through the fantasy final; later weeks once that has passed. */
export function resolveRemainingWeeks(games: readonly ScheduleGame[], now: Date): number[] {
  const open = [...new Set(games
    .filter((game) => game.seasonType === "REG" && (!game.dateUtc || new Date(game.dateUtc) > now))
    .map((game) => game.week))].sort((a, b) => a - b);
  const fantasyWeeks = open.filter((week) => week <= FANTASY_FINAL_WEEK);
  return fantasyWeeks.length ? fantasyWeeks : open;
}

/** A player ruled out who last played this many weeks ago is treated as gone for the season. */
export const LONG_ABSENCE_WEEKS = 3;

/** Reserve, off-roster and backup QBs are never ranked; neither is a player on a long absence. */
export function isRosUnavailable(
  availability: FantasyAvailability | null,
  row: Pick<RosCurrentRow, "playerId" | "lastPlayedWeek">,
  statsThroughWeek: number,
): boolean {
  if (isFantasyUnavailable(availability, row.playerId, null)) return true;
  return availability?.players[row.playerId.slice(5)] === "out" &&
    statsThroughWeek - row.lastPlayedWeek >= LONG_ABSENCE_WEEKS;
}

/** Ranks by projected points above replacement overall, and by projected points within position. */
export function rankRosRows(rows: readonly RosCurrentRow[]): RankedRosRow[] {
  const ranked = ROS_POSITIONS.flatMap((position) => {
    const list = rows
      .filter((row) => row.position === position)
      .sort((a, b) => b.projectedPoints - a.projectedPoints || a.playerId.localeCompare(b.playerId));
    const replacement = list[Math.min(ROS_REPLACEMENT_RANK[position], list.length) - 1]?.projectedPoints ?? 0;
    return list.map((row, index) => ({
      ...row,
      positionRank: index + 1,
      valueOverReplacement: row.projectedPoints - replacement,
    }));
  });
  return ranked
    .sort((a, b) => b.valueOverReplacement - a.valueOverReplacement || b.projectedPoints - a.projectedPoints || a.playerId.localeCompare(b.playerId))
    .map((row, index) => ({ ...row, overallRank: index + 1 }));
}

export async function loadRosCurrentArtifact(fetcher: typeof fetch = fetch): Promise<RosCurrentArtifact> {
  const response = await fetcher(ROS_CURRENT_PATH, { cache: "no-store" });
  if (!response.ok) throw new Error(`Rest-of-season rankings unavailable (${response.status}).`);
  const artifact = (await response.json()) as RosCurrentArtifact;
  if (artifact?.schemaVersion !== ROS_CURRENT_SCHEMA_VERSION || !Array.isArray(artifact.rows)) {
    throw new Error("Rest-of-season rankings file is malformed.");
  }
  return artifact;
}
