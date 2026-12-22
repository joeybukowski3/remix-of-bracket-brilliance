// Current NFL spreads, totals and moneylines for the paid-pick confirmation, from The Odds API.
// One call covers every game and costs 3 credits from the allowance other jobs share, so results
// are reused for a short time and callers only ask once a buyer is looking at a specific line.
// Any failure returns null: the caller keeps the saved line and labels it with its age.

import { combineBooks } from "./ev.js";
import { normalize } from "./resolve.js";
import type { ChatData, FrozenRequest, GameRow, MarketPrices, MarketRow } from "./types.js";

const ODDS_URL = "https://api.the-odds-api.com/v4/sports/americanfootball_nfl/odds/";
const BOOKS = ["draftkings", "fanduel", "betmgm", "williamhill_us"];
const TIMEOUT_MS = 4000;
/** After a failed call, wait this long before trying again. */
const RETRY_AFTER_MS = 60_000;
/** Kickoffs can shift by a few hours; a rematch is weeks away. */
const SAME_GAME_MS = 36 * 60 * 60 * 1000;
/** Moneyline prices drift constantly; only a move bigger than this needs a new confirmation. */
const MONEYLINE_TOLERANCE = 10;

/** While chatting, a line this old is close enough. */
export const CHAT_LINE_MAX_AGE_MS = 5 * 60 * 1000;
/** At checkout the line must be this fresh. */
export const CHECKOUT_LINE_MAX_AGE_MS = 60 * 1000;

type Outcome = { name: string; price?: number; point?: number };
type OddsEvent = {
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: Array<{ key: string; markets?: Array<{ key: string; outcomes?: Outcome[] }> }>;
};

let cache: { events: OddsEvent[]; at: number } | null = null;
let failedAt = Number.NEGATIVE_INFINITY;

export function resetLiveLinesCache(): void {
  cache = null;
  failedAt = Number.NEGATIVE_INFINITY;
}

async function loadEvents(now: number, maxAgeMs: number): Promise<{ events: OddsEvent[]; at: number } | null> {
  if (cache && now - cache.at <= maxAgeMs) return cache;
  const apiKey = process.env.ODDS_API_KEY;
  if (!apiKey || now - failedAt < RETRY_AFTER_MS) return null;
  try {
    const params = new URLSearchParams({
      apiKey,
      bookmakers: BOOKS.join(","),
      markets: "h2h,spreads,totals",
      oddsFormat: "american",
    });
    const response = await fetch(`${ODDS_URL}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const events = (await response.json()) as unknown;
    if (!Array.isArray(events)) throw new Error("unexpected response");
    console.info(`[chat/live-lines] ${events.length} games, credits left: ${response.headers.get("x-requests-remaining") ?? "unknown"}`);
    cache = { events: events as OddsEvent[], at: now };
    return cache;
  } catch (error) {
    failedAt = now;
    // Never log the URL: it carries the key.
    console.error("[chat/live-lines]", error instanceof Error ? error.message : "failed");
    return null;
  }
}

/** First book, in our order, that prices both sides of the market. */
function firstBook<T>(event: OddsEvent, marketKey: string, read: (outcomes: Outcome[]) => T | null): { value: T; book: string } | null {
  for (const key of BOOKS) {
    const outcomes = event.bookmakers?.find((b) => b.key === key)?.markets?.find((m) => m.key === marketKey)?.outcomes;
    const value = outcomes ? read(outcomes) : null;
    if (value !== null) return { value, book: key };
  }
  return null;
}

/** Prices at every book offering the same number: `first` and `second` pick out each side. */
function pricesAt(event: OddsEvent, marketKey: string, first: (o: Outcome) => boolean, second: (o: Outcome) => boolean): { prices?: MarketPrices } {
  const quotes = BOOKS.flatMap((book) => {
    const outcomes = event.bookmakers?.find((b) => b.key === book)?.markets?.find((m) => m.key === marketKey)?.outcomes ?? [];
    const a = outcomes.find(first)?.price;
    const b = outcomes.find(second)?.price;
    return typeof a === "number" && typeof b === "number" ? [{ book, prices: [a, b] as [number, number] }] : [];
  });
  const prices = combineBooks(quotes);
  return prices ? { prices } : {};
}

function liveRow(event: OddsEvent, home: string, away: string, saved: MarketRow | undefined, game: GameRow, checkedAt: string): MarketRow {
  const sides = (field: "price" | "point") => (outcomes: Outcome[]) => {
    const h = outcomes.find((o) => normalize(o.name) === home)?.[field];
    const a = outcomes.find((o) => normalize(o.name) === away)?.[field];
    return typeof h === "number" && typeof a === "number" ? { home: h, away: a } : null;
  };
  const spread = firstBook(event, "spreads", sides("point"));
  const moneyline = firstBook(event, "h2h", sides("price"));
  const total = firstBook(event, "totals", (outcomes) => {
    const point = outcomes.find((o) => o.name === "Over")?.point;
    return typeof point === "number" ? point : null;
  });
  const is = (team: string, point?: number) => (o: Outcome) => normalize(o.name) === team && (point === undefined || o.point === point);
  const isTotal = (name: string) => (o: Outcome) => o.name === name && o.point === total?.value;
  return {
    gameId: game.gameId,
    spread: spread?.value ?? saved?.spread ?? null,
    moneyline: moneyline?.value ?? saved?.moneyline ?? null,
    total: total?.value ?? saved?.total ?? null,
    live: {
      ...(spread ? { spread: { book: spread.book, checkedAt, ...pricesAt(event, "spreads", is(away, spread.value.away), is(home, spread.value.home)) } } : {}),
      ...(moneyline ? { moneyline: { book: moneyline.book, checkedAt, ...pricesAt(event, "h2h", is(away), is(home)) } } : {}),
      ...(total ? { total: { book: total.book, checkedAt, ...pricesAt(event, "totals", isTotal("Over"), isTotal("Under")) } } : {}),
    },
  };
}

/** `data` with one game's lines replaced by current ones, or null when no live line is available. */
export async function withLiveLines(data: ChatData, gameId: string, now: number, maxAgeMs: number): Promise<ChatData | null> {
  const game = data.games.find((g) => g.gameId === gameId);
  if (!game?.dateUtc) return null;
  const loaded = await loadEvents(now, maxAgeMs);
  if (!loaded) return null;
  const fullName = (abbr: string, fallback: string) => {
    const team = data.teams.find((t) => t.abbr === abbr);
    return normalize(team?.fullName ?? team?.name ?? fallback);
  };
  const home = fullName(game.homeAbbr, game.homeTeam);
  const away = fullName(game.awayAbbr, game.awayTeam);
  const kickoff = Date.parse(game.dateUtc);
  const event = loaded.events.find((e) => {
    // Neutral-site games can list the teams the other way round.
    const teams = [normalize(e.home_team), normalize(e.away_team)];
    return teams.includes(home) && teams.includes(away) && Math.abs(Date.parse(e.commence_time) - kickoff) < SAME_GAME_MS;
  });
  if (!event || Date.parse(event.commence_time) <= now) return null;
  const row = liveRow(event, home, away, data.market[gameId], game, new Date(loaded.at).toISOString());
  return { ...data, market: { ...data.market, [gameId]: row } };
}

/** Distance between two American prices, so -105 and +105 are 10 apart. */
function priceGap(a: number, b: number): number {
  const scale = (n: number) => (n < 0 ? n + 100 : n - 100);
  return Math.abs(scale(a) - scale(b));
}

/** Whether the line now differs from the one the buyer confirmed. `seen` comes from the browser and is only compared. */
export function lineChanged(seen: unknown, current: FrozenRequest): boolean {
  if (!seen || typeof seen !== "object") return false;
  const before = seen as Record<string, unknown>;
  const { line } = current;
  if (current.market === "moneyline") {
    return (["homeMoneyline", "awayMoneyline"] as const).some(
      (key) => priceGap(Number(before[key]), Number(line[key])) > MONEYLINE_TOLERANCE || !Number.isFinite(Number(before[key])),
    );
  }
  const keys = { spread: ["homeSpread"], total: ["total"], prop: ["point", "over", "under", "odds"] }[current.market];
  return keys.some((key) => String(before[key] ?? "") !== String(line[key] ?? ""));
}
