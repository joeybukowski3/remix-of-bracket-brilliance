// Shared types for the on-site betting-analyst chat (Part A: intent + confirmation).

export type ChatSport = "nfl" | "mlb" | "pga" | "nba" | "cfb" | "other";
export type ChatMarket = "spread" | "total" | "moneyline" | "prop";
export type PropStat = "passingYards" | "rushingYards" | "receivingYards" | "anytimeTd";

/** What the cheap model (or the keyword fallback) extracted. Never a resolved game. */
export type ChatIntent = {
  sport: ChatSport | null;
  teams: string[];
  market: ChatMarket | null;
  player: string | null;
  propStat: PropStat | null;
  /** "this game", "here", etc. -- defer to page context. */
  refersToCurrentGame: boolean;
  /** Not about a bet at all (greeting, off-topic). */
  offTopic?: boolean;
  /** Fantasy football sit/start question, answered free from the weekly projections. */
  fantasy?: boolean;
  /** Every player named in a fantasy question. Undefined: scan the message instead. */
  players?: string[];
  /** How many of those players the user can start. */
  startCount?: number;
};

export type TeamRow = {
  abbr: string;
  nflverseAbbr: string;
  slug: string;
  name: string;
  /** e.g. "New York Jets" where name is "NY Jets". */
  fullName?: string;
  shortName: string;
  /** Home stadium, for the kickoff forecast. */
  latitude?: number | null;
  longitude?: number | null;
};

export type GameRow = {
  gameId: string;
  week: number;
  dateUtc: string | null;
  homeTeam: string;
  awayTeam: string;
  homeAbbr: string;
  awayAbbr: string;
  status: string;
  neutralSite: boolean;
  stadium?: string | null;
  isDome?: boolean | null;
};

export type SidePrice = { price: number; book: string | null };

/** American prices for the two sides of one number (away then home, or over then under). */
export type MarketPrices = {
  sides: [SidePrice | null, SidePrice | null];
  /** First side's chance to win with the book's cut removed, averaged over `books` sportsbooks. */
  fair: number | null;
  books: number;
};

export type MarketRow = {
  gameId: string;
  spread: { home: number | null; away: number | null } | null;
  moneyline: { home: number | null; away: number | null } | null;
  total: number | null;
  /** Set for each market whose line was just fetched from a sportsbook feed. */
  live?: Partial<Record<Exclude<ChatMarket, "prop">, { book: string; checkedAt: string; prices?: MarketPrices }>>;
};

export type YardagePropRow = {
  playerId: string;
  playerName: string;
  team: string;
  gameId: string;
  bookmaker: string;
  point: number;
  over: string;
  under: string;
  lastUpdate?: string;
};

export type TdPropRow = {
  playerId: string;
  playerName: string;
  team: string;
  gameId: string;
  anytimeTdOdds: string | number | null;
  anytimeTdBook: string | null;
  oddsUpdatedAt?: string | null;
};

export type ChatData = {
  teams: TeamRow[];
  games: GameRow[];
  market: Record<string, MarketRow>;
  yardageProps: Partial<Record<Exclude<PropStat, "anytimeTd">, Record<string, YardagePropRow>>>;
  tdProps: Record<string, TdPropRow>;
  /** When the saved game lines were retrieved. */
  marketAsOf?: string | null;
};

/** Deterministic handle a choice button or the confirm button sends back. */
export type RequestHint = {
  gameId: string;
  market: ChatMarket;
  playerId?: string;
  propStat?: PropStat;
  /** Game chosen but market not yet: answer with market choices. */
  pickMarket?: boolean;
};

/** The exact request the paid analysis must answer (frozen into checkout in Part B). */
export type FrozenRequest = {
  sport: "nfl";
  hint: RequestHint;
  gameId: string;
  kickoffUtc: string;
  awayTeam: string;
  homeTeam: string;
  market: ChatMarket;
  /** Human-readable market line, e.g. "Spread: Rams -3.5". */
  lineLabel: string;
  line: Record<string, string | number | null>;
  /** Both sides' live prices, when the feed had them. Missing on saved lines and older orders. */
  prices?: MarketPrices;
  player?: { id: string; name: string; stat: PropStat };
};

export type RefuseReason = "started" | "no_line" | "prop_not_offered" | "unsupported_sport" | "no_upcoming_game";

export type ChatChoice = { label: string; hint: RequestHint };

/** Free sit/start answer. A choice re-sends `message`; `upsell` opens the normal paid-pick flow. */
export type FantasyReply = {
  kind: "fantasy";
  text: string;
  choices?: Array<{ label: string; message: string }>;
  link?: { label: string; href: string };
  upsell?: ChatChoice;
};

export type ResolveResult =
  | { kind: "confirm"; text: string; request: FrozenRequest }
  | { kind: "choose"; text: string; choices: ChatChoice[] }
  | { kind: "refuse"; reason: RefuseReason; text: string }
  | { kind: "clarify"; text: string };
