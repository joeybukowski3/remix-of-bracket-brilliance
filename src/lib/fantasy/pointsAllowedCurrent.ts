import { NFL_POWER_RATINGS } from "@/data/nflPreseason2026";
import type { PointsAllowedEntry, PointsAllowedPosition } from "@/lib/fantasy/pointsAllowed2025";
import type { FantasyAllowedArtifact } from "@/lib/nfl/fantasyAllowed/types";

/** The current-season feed covers skill positions only; it has no K or DST. */
export const CURRENT_POINTS_ALLOWED_POSITIONS = ["QB", "RB", "WR", "TE"] as const satisfies readonly PointsAllowedPosition[];

export type CurrentPointsAllowedTeam = {
  abbr: string;
  name: string;
  byPosition: Partial<Record<PointsAllowedPosition, PointsAllowedEntry>>;
};

const NAME_BY_ABBR = new Map(NFL_POWER_RATINGS.map((team) => [team.abbr, team.team]));

/**
 * 2026 points allowed per game, from the feed behind /nfl/fantasy-points-allowed.
 * That feed ranks the stingiest defense 1. This page ranks the most generous
 * defense 1, so ranks are rebuilt from the per-game values. Ties share a rank.
 */
export function buildCurrentPointsAllowed(artifact: FantasyAllowedArtifact): CurrentPointsAllowedTeam[] {
  const valueOf = (row: FantasyAllowedArtifact["rows"][number], position: (typeof CURRENT_POINTS_ALLOWED_POSITIONS)[number]) =>
    row.samples["2026"][position.toLowerCase() as "qb" | "rb" | "wr" | "te"]?.fantasyPointsAllowedPerGame ?? null;

  return artifact.rows.map((row) => {
    const byPosition: CurrentPointsAllowedTeam["byPosition"] = {};
    for (const position of CURRENT_POINTS_ALLOWED_POSITIONS) {
      const pointsAllowed = valueOf(row, position);
      if (pointsAllowed === null) continue;
      const rank = 1 + artifact.rows.filter((other) => (valueOf(other, position) ?? -Infinity) > pointsAllowed).length;
      byPosition[position] = { rank, pointsAllowed };
    }
    return { abbr: row.team, name: NAME_BY_ABBR.get(row.team) ?? row.team.toUpperCase(), byPosition };
  });
}
