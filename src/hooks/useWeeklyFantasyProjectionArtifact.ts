import { useEffect, useMemo, useState } from "react";
import { useNflMatchupInjuries } from "@/hooks/useNflMatchupInjuries";
import { readFantasyAvailability, withAvailableRows } from "@/lib/fantasy/playerAvailability";
import {
  loadWeeklyFantasyProjectionState,
  weeklyFantasyProjectionArtifactLoadingState,
  type WeeklyFantasyProjectionArtifactLoadState,
} from "@/lib/fantasy/weekly/projections/production/artifactLoader";

/**
 * The SOLE canonical loader for the production `projectedFantasyPoints`
 * artifact. It never calculates or re-sorts rankings -- `artifact.rows` is
 * already the ranking authority, pre-sorted with `positionRank` assigned.
 * Both the weekly rankings page and the NFL Command Center use this same
 * hook so they read the identical model authority for a given player/week.
 *
 * `rows` leaves out players who are injured, off the roster or backup QBs right
 * now (see playerAvailability.ts); `artifact` stays exactly as published.
 */
export function useWeeklyFantasyProjectionArtifact(season: number, week: number): WeeklyFantasyProjectionArtifactLoadState & { hiddenCount?: number } {
  const [state, setState] = useState<WeeklyFantasyProjectionArtifactLoadState>(() =>
    weeklyFantasyProjectionArtifactLoadingState(season, week),
  );

  useEffect(() => {
    let cancelled = false;
    setState(weeklyFantasyProjectionArtifactLoadingState(season, week));
    void loadWeeklyFantasyProjectionState(season, week).then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [season, week]);

  const injuries = useNflMatchupInjuries();
  return useMemo(() => {
    if (state.status !== "ready") return state;
    // Wait, so a ruled-out player never flashes up and then disappears.
    if (injuries.loading) return weeklyFantasyProjectionArtifactLoadingState(season, week);
    const rows = withAvailableRows(state.rows, readFantasyAvailability(injuries.artifact), state.artifact.week);
    const count = (lists: typeof rows) => Object.values(lists).reduce((total, list) => total + list.length, 0);
    return { ...state, rows, hiddenCount: count(state.rows) - count(rows) };
  }, [state, injuries, season, week]);
}
