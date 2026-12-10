import { useEffect, useState } from "react";
import {
  isNflPreviewContextArtifact,
  nflPreviewContextPath,
  type NflPreviewContextArtifact,
} from "@/lib/nfl/previewContext";

type State = {
  loading: boolean;
  error: string | null;
  artifact: NflPreviewContextArtifact | null;
};

/** Loads the generated, pick-free preview context (Layer 1). Absent until the first Tuesday run. */
export function useNflPreviewContext(season: number): State {
  const [state, setState] = useState<State>({ loading: true, error: null, artifact: null });

  useEffect(() => {
    let cancelled = false;
    fetch(nflPreviewContextPath(season), { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Preview context unavailable (${response.status}).`);
        const value: unknown = await response.json();
        if (!isNflPreviewContextArtifact(value)) throw new Error("Preview context artifact is malformed.");
        if (!cancelled) setState({ loading: false, error: null, artifact: value });
      })
      .catch((error: Error) => {
        if (!cancelled) setState({ loading: false, error: error.message, artifact: null });
      });
    return () => {
      cancelled = true;
    };
  }, [season]);

  return state;
}
