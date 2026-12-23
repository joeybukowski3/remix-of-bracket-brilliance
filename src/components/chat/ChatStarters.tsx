import { useEffect, useState } from "react";
import { FALLBACK_STARTERS, FANTASY_STARTER, buildStarters, type ScheduledGame } from "@/lib/chat/starters";

const SEASON = 2026;

/** Tappable example questions, shown in the full-size chat until the first message. */
export default function ChatStarters({ disabled, onAsk }: { disabled: boolean; onAsk: (question: string) => void }) {
  const [starters, setStarters] = useState(FALLBACK_STARTERS);

  useEffect(() => {
    let cancelled = false;
    fetch(`/data/nfl/${SEASON}/games.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { games?: ScheduledGame[] } | null) => {
        if (!cancelled && Array.isArray(body?.games)) setStarters(buildStarters(body.games, Date.now()));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {starters.map((starter) => (
        <button
          key={starter}
          type="button"
          disabled={disabled}
          onClick={() => onAsk(starter)}
          className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-[#d4d4d4] bg-white px-4 py-2 text-left text-sm font-medium hover:border-[#111] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803d] disabled:opacity-50"
        >
          {starter}
          {starter === FANTASY_STARTER && <span className="shrink-0 text-xs font-semibold text-[#15803d]">Free answer</span>}
        </button>
      ))}
    </div>
  );
}
