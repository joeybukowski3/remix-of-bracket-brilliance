// Example questions for the home page chat box.

// Matches how far ahead the chat takes orders (HORIZON_MS in api/_lib/chat/resolve.ts).
const ORDER_WINDOW_MS = 10 * 24 * 60 * 60 * 1000;

export const FANTASY_STARTER = "Start CeeDee Lamb or Justin Jefferson?";
/** Used until the schedule loads, and when no game is close enough to order. */
export const FALLBACK_STARTERS = ["What can you help me with?", FANTASY_STARTER];

export type ScheduledGame = { dateUtc: string | null; awayTeam: string; homeTeam: string };

const nickname = (team: string) => team.split(" ").slice(-1)[0];

/** Example questions built from the next games on the schedule, so every one can be answered. */
export function buildStarters(games: ScheduledGame[], now: number): string[] {
  const next = games
    .filter((g) => {
      const untilKickoff = g.dateUtc ? Date.parse(g.dateUtc) - now : NaN;
      return untilKickoff > 0 && untilKickoff < ORDER_WINDOW_MS;
    })
    .sort((a, b) => Date.parse(a.dateUtc as string) - Date.parse(b.dateUtc as string));
  if (next.length === 0) return FALLBACK_STARTERS;
  const [first, second = first, third = second] = next;
  return [
    `Break down ${nickname(first.awayTeam)} at ${nickname(first.homeTeam)}`,
    `What side do you like in the ${nickname(second.homeTeam)} game?`,
    `Is the over a good bet in the ${nickname(third.homeTeam)} game?`,
    FANTASY_STARTER,
  ];
}
