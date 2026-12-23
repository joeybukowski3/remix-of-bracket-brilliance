import { openAnalystChat } from "@/lib/chat/analystChat";

// Matches how far ahead the chat takes orders (HORIZON_MS in api/_lib/chat/resolve.ts).
const ORDER_WINDOW_MS = 10 * 24 * 60 * 60 * 1000;

// Each claim matches what the paid breakdown does today (api/_lib/chat/pick.ts).
const ADDS = [
  "The latest injuries, news and weather, searched when you order",
  "Where each team has the edge, and how the bet could lose",
  "Whether the odds are worth it, on both sides of the bet",
];

/** Paid-breakdown callout. Hidden once the game starts, because the chat refuses started games. */
export default function MatchupFreshPickCallout({ gameId, kickoffUtc }: { gameId: string; kickoffUtc: string | null }) {
  const untilKickoff = kickoffUtc ? Date.parse(kickoffUtc) - Date.now() : NaN;
  if (!(untilKickoff > 0 && untilKickoff <= ORDER_WINDOW_MS)) return null;

  return (
    <aside
      aria-label="Order a game breakdown"
      className="flex flex-col gap-3 rounded-lg border border-[#22c55e]/60 bg-[#0b1220] px-4 py-3 text-white sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <p className="text-sm font-bold">The numbers on this page are free. Max Evee explains the bet.</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-5 text-[#e2e8f0]">
          {ADDS.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <p className="mt-1 text-xs leading-5 text-[#e2e8f0]">
          You also get a betting lean. It's researched separately, so it can differ from the free JKB numbers, or say "no bet at these odds".
        </p>
        {/* Spread, total and moneyline only (api/_lib/chat/liveLines.ts): props use saved lines. */}
        <p className="mt-1 text-xs font-semibold leading-5 text-[#86efac]">
          Spread, total or moneyline: we check the live line before you pay. If a line isn't live, Max Evee tells you.
        </p>
        <p className="mt-1 text-[11px] text-[#cbd5e1]">21+. No guaranteed results. Gambling problem? Call 1-800-GAMBLER.</p>
      </div>
      <button
        type="button"
        onClick={() => openAnalystChat(gameId)}
        className="min-h-11 shrink-0 rounded-lg bg-[#4ade80] px-4 py-2 text-sm font-bold text-[#0b1220] hover:bg-[#86efac] focus:outline-none focus-visible:ring-4"
      >
        Get the breakdown: first one $1, then $5
      </button>
    </aside>
  );
}
