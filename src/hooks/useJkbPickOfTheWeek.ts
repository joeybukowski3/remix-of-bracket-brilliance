import { useEffect, useState } from "react";
import { isNflJkbPickOfTheWeekArtifact, jkbPickOfTheWeekPath, type NflJkbPickOfTheWeekArtifact } from "@/lib/nfl/jkbPickOfTheWeek";

/** Loads the season's JKB Pick of the Week file. Null until the first pick is published, or when unreadable. */
export function useJkbPickOfTheWeek(season: number): { artifact: NflJkbPickOfTheWeekArtifact | null; loading: boolean } {
  const [state, setState] = useState<{ artifact: NflJkbPickOfTheWeekArtifact | null; loading: boolean }>({ artifact: null, loading: true });

  useEffect(() => {
    let cancelled = false;
    fetch(jkbPickOfTheWeekPath(season), { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        const value: unknown = await response.json();
        return isNflJkbPickOfTheWeekArtifact(value) ? value : null;
      })
      .catch(() => null)
      .then((artifact) => {
        if (!cancelled) setState({ artifact, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [season]);

  return state;
}
