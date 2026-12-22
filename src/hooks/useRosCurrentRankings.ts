import { useEffect, useMemo, useState } from "react";
import { useNflMatchupInjuries } from "@/hooks/useNflMatchupInjuries";
import { readFantasyAvailability } from "@/lib/fantasy/playerAvailability";
import {
  isRosUnavailable,
  loadRosCurrentArtifact,
  rankRosRows,
  type RankedRosRow,
  type RosCurrentArtifact,
} from "@/lib/fantasy/rosCurrent";

export type RosCurrentRankingsState =
  | { status: "loading" }
  | { status: "error" }
  | {
    status: "ready";
    artifact: RosCurrentArtifact;
    rows: RankedRosRow[];
    hiddenCount: number;
    /** Players ruled out for the week the injury file covers, but still ranked. */
    outIds: ReadonlySet<string>;
    outWeek: number | null;
  };

/** Loads the in-season rest-of-season projections and ranks the players who are available now. */
export function useRosCurrentRankings(): RosCurrentRankingsState {
  const [artifact, setArtifact] = useState<RosCurrentArtifact | "error" | null>(null);
  const injuries = useNflMatchupInjuries();

  useEffect(() => {
    let cancelled = false;
    loadRosCurrentArtifact().then(
      (next) => { if (!cancelled) setArtifact(next); },
      () => { if (!cancelled) setArtifact("error"); },
    );
    return () => { cancelled = true; };
  }, []);

  return useMemo(() => {
    if (artifact === "error") return { status: "error" };
    // Wait for injuries too, so a sidelined player never flashes up and then disappears.
    if (!artifact || injuries.loading) return { status: "loading" };
    const availability = readFantasyAvailability(injuries.artifact);
    const available = artifact.rows.filter((row) => !isRosUnavailable(availability, row, artifact.statsThroughWeek));
    return {
      status: "ready",
      artifact,
      rows: rankRosRows(available),
      hiddenCount: artifact.rows.length - available.length,
      outIds: new Set(available
        .filter((row) => availability?.players[row.playerId.slice(5)] === "out")
        .map((row) => row.playerId)),
      outWeek: availability?.week ?? null,
    };
  }, [artifact, injuries]);
}
