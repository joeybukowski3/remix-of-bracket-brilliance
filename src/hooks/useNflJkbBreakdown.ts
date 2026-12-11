import { useEffect, useState } from "react";
import { isNflJkbBreakdownArtifact, nflJkbBreakdownPath, type NflJkbBreakdownArtifact } from "@/lib/nfl/jkbBreakdown";

/** Loads the JKB breakdown for one game. Null when this game has none (most games) or it is unreadable. */
export function useNflJkbBreakdown(season: number, gameId: string | null | undefined): NflJkbBreakdownArtifact | null {
  const [artifact, setArtifact] = useState<NflJkbBreakdownArtifact | null>(null);

  useEffect(() => {
    setArtifact(null);
    if (!gameId) return;
    let cancelled = false;
    fetch(nflJkbBreakdownPath(season, gameId), { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        const value: unknown = await response.json();
        return isNflJkbBreakdownArtifact(value, gameId) ? value : null;
      })
      .catch(() => null)
      .then((value) => {
        if (!cancelled) setArtifact(value);
      });
    return () => {
      cancelled = true;
    };
  }, [season, gameId]);

  return artifact;
}
