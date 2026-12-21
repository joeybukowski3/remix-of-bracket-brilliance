/**
 * Hides players who cannot help a fantasy lineup from the ranking pages.
 *
 * Reads `fantasyAvailability` from public/data/nfl/matchup-injuries.json, which
 * the injury workflow refreshes twice a day. Every rostered QB/RB/WR/TE has an
 * entry keyed by GSIS id, so an id that is missing is not on any NFL roster.
 *
 * This only decides who is listed. It never changes a projection, a PAR value
 * or the order of the players who remain. Without the data nobody is hidden.
 */
import type { FantasyPosition } from "@/lib/fantasy/rankings";

export type FantasyAvailabilityStatus = "active" | "out" | "reserve" | "off-roster" | "backup-qb";

export type FantasyAvailability = {
  /** The reporting week an `out` status applies to. */
  week: number;
  depthChartAsOf: string | null;
  players: Record<string, FantasyAvailabilityStatus>;
};

/** A real roster file carries several hundred players; anything less is a broken artifact. */
const MIN_ROSTERED_PLAYERS = 300;

export function readFantasyAvailability(
  artifact: { isHistorical: boolean; fantasyAvailability?: FantasyAvailability } | null,
): FantasyAvailability | null {
  const availability = artifact?.fantasyAvailability;
  if (!availability?.players || artifact?.isHistorical) return null;
  return Object.keys(availability.players).length >= MIN_ROSTERED_PLAYERS ? availability : null;
}

/** `week` null means rest of season: a one-week absence does not hide a player. */
export function isFantasyUnavailable(
  availability: FantasyAvailability | null,
  playerId: string | undefined,
  week: number | null,
): boolean {
  // An unresolved id is unknown, not unavailable.
  if (!availability || !playerId?.startsWith("gsis:")) return false;
  const status = availability.players[playerId.slice(5)] ?? "off-roster";
  if (status === "active") return false;
  return status !== "out" || week === availability.week;
}

type RankedRow = { playerId: string; positionRank: number };

/**
 * Removes unavailable players from a weekly artifact's rows and closes the gaps
 * in `positionRank`. A week before the availability data is history and is
 * returned as published.
 */
export function withAvailableRows<Row extends RankedRow>(
  rows: Record<FantasyPosition, Row[]>,
  availability: FantasyAvailability | null,
  week: number,
): Record<FantasyPosition, Row[]> {
  if (!availability || week < availability.week) return rows;
  const keep = (list: Row[]) => list
    .filter((row) => !isFantasyUnavailable(availability, row.playerId, week))
    .map((row, index) => ({ ...row, positionRank: index + 1 }));
  return { QB: keep(rows.QB), RB: keep(rows.RB), WR: keep(rows.WR), TE: keep(rows.TE) };
}
