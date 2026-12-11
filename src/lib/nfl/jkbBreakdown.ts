/**
 * JKB game breakdowns -- the weekly independent handicapping report shown on the
 * "JKB Picks" matchup tab (docs/features/nfl-jkb-breakdowns.md).
 *
 * The owner supplies one report JSON per slate (schema_version "1.0"). The import
 * script (scripts/import-nfl-jkb-breakdowns.ts) validates it, maps each game to the
 * site's game id and writes one artifact per game at
 * public/data/nfl/<season>/jkb-breakdowns/<gameId>.json. The report's own field
 * names are kept as-is (snake_case) so the page shows exactly what was supplied;
 * only the per-team 12-game logs are dropped (the page shows the last five).
 *
 * The report states that it uses no JoeKnowsBall model projection
 * (`jkb_projections_used: false`); the page says so.
 */

export const NFL_JKB_BREAKDOWN_SCHEMA_VERSION = "nfl-jkb-breakdown-v1" as const;
export const JKB_REPORT_SCHEMA_VERSION = "1.0";

export type JkbDecision = "bet" | "conditional_bet" | "lean" | "pass";
export const JKB_DECISIONS: readonly JkbDecision[] = ["bet", "conditional_bet", "lean", "pass"];

export interface JkbRecordLine {
  games: number;
  wins: number;
  losses: number;
  ties: number;
  ats_wins: number;
  ats_losses: number;
  ats_pushes: number;
  points_for_per_game: number | null;
  points_against_per_game: number | null;
}

export interface JkbRecentGame {
  week: number;
  opponent: string;
  result: "W" | "L" | "T";
  pf: number;
  pa: number;
  spread: number | null;
  ats: string | null;
  venue: "home" | "away" | "neutral";
}

export interface JkbTraditionalStat {
  offense?: number | null;
  offense_rank?: number | null;
  defense?: number | null;
  defense_rank?: number | null;
  value?: number | null;
  rank?: number | null;
}

export interface JkbTeam {
  code: string;
  name: string;
  season_record: JkbRecordLine;
  home_away_splits: { home: JkbRecordLine; away: JkbRecordLine; neutral: JkbRecordLine };
  recent_form: JkbRecordLine;
  recent_games: JkbRecentGame[];
  traditional: Record<string, JkbTraditionalStat>;
  advanced: Record<string, number | null>;
  strength_of_schedule_rank: number | null;
}

export interface JkbMarket {
  reference: { home_spread: number | null; away_spread: number | null; total: number | null; as_of?: string | null };
  opening: { home_spread: number | null; away_spread: number | null; total: number | null; book?: string | null };
  sportsbook_quote: {
    book: string | null;
    home_spread: number | null;
    away_spread: number | null;
    away_spread_price: number | null;
    home_spread_price: number | null;
    away_moneyline: number | null;
    home_moneyline: number | null;
    total: number | null;
    over_price: number | null;
    under_price: number | null;
  };
  betting_splits: { selection: string; tickets_percent: number | null; handle_percent: number | null; as_of?: string | null }[];
}

export interface JkbBreakdownGame {
  /** The report's own id, e.g. 2026_REG_14_TB_BAL. */
  game_id: string;
  season: number;
  week: number;
  kickoff_at: string;
  venue: string;
  away: JkbTeam;
  home: JkbTeam;
  market: JkbMarket;
  prediction: { away_score: number; home_score: number; winner: string; fair_home_spread: number; fair_total: number; method: string };
  ats: { team: string; line: number; confidence_out_of_10: number; decision: JkbDecision; price_and_line_condition: string; projected_cover_margin_points: number | null };
  total: { direction: "Over" | "Under"; line: number; confidence_out_of_10: number; decision: JkbDecision; price_and_line_condition: string; projected_difference_points: number | null };
  analysis: {
    quarterbacks: string;
    injuries: string;
    rest_and_travel: string;
    weather: string;
    away_offense_vs_home_defense: string;
    home_offense_vs_away_defense: string;
    keys: string[];
    case_favorite: string;
    case_underdog: string;
    case_over: string;
    case_under: string;
    unit_edge_matrix: string;
    line_sensitivity: string;
    recommendation_rationale: string;
  };
  sources: { id: string; label: string; url: string; retrieved_date: string | null }[];
  quality: { status: string; missing_or_unsettled: string[] };
}

export interface NflJkbBreakdownArtifact {
  schemaVersion: typeof NFL_JKB_BREAKDOWN_SCHEMA_VERSION;
  /** The site's game id, e.g. 2026_14_TB_BAL. */
  gameId: string;
  season: number;
  week: number;
  edition: string;
  /** Date the report's research was taken (YYYY-MM-DD). */
  researchDate: string;
  slateDate: string;
  jkbProjectionsUsed: boolean;
  /**
   * Set when the owner marked this game as the JKB Pick of the Week in the report
   * (`"pick_of_the_week": "ats" | "total"`; `true` means "ats"). Null otherwise; absent on
   * artifacts imported before the field existed.
   */
  pickOfTheWeek?: "ats" | "total" | null;
  methodology: Record<string, string>;
  game: JkbBreakdownGame;
}

export function nflJkbBreakdownPath(season: number, gameId: string): string {
  return `/data/nfl/${season}/jkb-breakdowns/${gameId}.json`;
}

export function isNflJkbBreakdownArtifact(value: unknown, gameId?: string): value is NflJkbBreakdownArtifact {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<NflJkbBreakdownArtifact>;
  if (v.schemaVersion !== NFL_JKB_BREAKDOWN_SCHEMA_VERSION || typeof v.gameId !== "string") return false;
  if (gameId && v.gameId !== gameId) return false;
  const g = v.game as Partial<JkbBreakdownGame> | undefined;
  return !!g && !!g.away && !!g.home && !!g.prediction && !!g.ats && !!g.total && !!g.analysis && !!g.market;
}

export function decisionLabel(decision: JkbDecision): string {
  return { bet: "BET", conditional_bet: "CONDITIONAL BET", lean: "LEAN", pass: "PASS" }[decision];
}

/** "+2.5", "-3", "PK". */
export function formatSpread(line: number | null | undefined): string {
  if (line === null || line === undefined || !Number.isFinite(line)) return "—";
  if (line === 0) return "PK";
  return line > 0 ? `+${line}` : `${line}`;
}

/** "+114", "-134". */
export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return "—";
  return price > 0 ? `+${price}` : `${price}`;
}

/** "4-8", "3-1-1" (ties only when present). */
export function formatRecord(wins: number, losses: number, ties: number): string {
  return ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
}

/** "Thu, Dec 10" from YYYY-MM-DD, without time-zone drift. */
export function formatReportDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
