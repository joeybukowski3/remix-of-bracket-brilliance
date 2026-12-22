/**
 * nflverse can post a week's rosters a day or more after the rollover. When the
 * target week has no rows at all, use the previous week's; a partly posted week
 * is never mixed with an older one, so assertFantasySlateCoverage still decides.
 * No "@/" imports here: the chat function loads this file on Vercel.
 */
export function resolveRosterWeek(rows: readonly { week: string; game_type: string }[], week: number): number {
  const has = (target: number) => rows.some((row) => Number(row.week) === target && row.game_type.toUpperCase() === "REG");
  return !has(week) && has(week - 1) ? week - 1 : week;
}

/** Reader-facing note, or null when the projections used their own week's rosters. */
export function rosterFallbackNote(artifact: { week: number; rosterWeek?: number }): string | null {
  if (artifact.rosterWeek === undefined || artifact.rosterWeek === artifact.week) return null;
  return `Built from Week ${artifact.rosterWeek} rosters because Week ${artifact.week} rosters weren't posted yet. A player who just changed teams may be listed with the old team.`;
}
