import { useEffect, useState } from "react";
import { claudeHandicapResultsPath, isClaudeHandicapResultsArtifact, type ClaudeHandicapResultsArtifact } from "@/lib/nfl/claudeHandicapResults";

/** Loads the Claude handicap grades (NFL preview engine Layer 2). Null until the first graded week, or when unreadable. */
export function useClaudeHandicapResults(season: number): ClaudeHandicapResultsArtifact | null {
  const [artifact, setArtifact] = useState<ClaudeHandicapResultsArtifact | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(claudeHandicapResultsPath(season), { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        const value: unknown = await response.json();
        return isClaudeHandicapResultsArtifact(value) ? value : null;
      })
      .catch(() => null)
      .then((value) => {
        if (!cancelled) setArtifact(value);
      });
    return () => {
      cancelled = true;
    };
  }, [season]);

  return artifact;
}
