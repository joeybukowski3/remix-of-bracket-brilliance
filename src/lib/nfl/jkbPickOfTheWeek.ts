/**
 * JKB Pick of the Week (docs/features/nfl-jkb-breakdowns.md, "Pick of the Week").
 *
 * The owner marks one game in the weekly breakdown report with
 * `"pick_of_the_week": "ats" | "total"`. That game's published breakdown carries
 * `pickOfTheWeek`, and this module rebuilds the season file
 * public/data/nfl/<season>/jkb-pick-of-the-week.json from every published
 * breakdown plus the committed final scores. Pure and deterministic: the same
 * inputs always give the same bytes, so the daily grading run commits nothing
 * when no new final is in.
 *
 * Grading uses the line in the report (the line the pick was made at), not a
 * closing line. A spread pick wins when the picked team's margin plus the line
 * is above zero; a total pick wins when the final total is on the picked side
 * of the line. Equal is a push.
 */
import { decisionLabel, formatSpread, type JkbDecision, type NflJkbBreakdownArtifact } from "@/lib/nfl/jkbBreakdown";

export const NFL_JKB_PICK_OF_THE_WEEK_SCHEMA_VERSION = "nfl-jkb-pick-of-the-week-v1" as const;

export type PickOfTheWeekMarket = "ats" | "total";
export type PickResult = "win" | "loss" | "push" | "pending";

export interface PickOfTheWeekEntry {
  week: number;
  gameId: string;
  /** Site matchup page, e.g. /nfl/matchups/2026/week-14/tampa-bay-buccaneers-at-baltimore-ravens */
  matchupPath: string | null;
  kickoffAt: string;
  away: { code: string; name: string };
  home: { code: string; name: string };
  market: PickOfTheWeekMarket;
  /** "TB +2.5" or "Under 43.5" */
  selection: string;
  /** Team code for a spread pick, "Over" / "Under" for a total pick. */
  side: string;
  line: number;
  decision: JkbDecision;
  confidence: number;
  condition: string;
  rationale: string;
  researchDate: string;
  result: PickResult;
  finalScore: { away: number; home: number } | null;
}

export interface NflJkbPickOfTheWeekArtifact {
  schemaVersion: typeof NFL_JKB_PICK_OF_THE_WEEK_SCHEMA_VERSION;
  season: number;
  record: { w: number; l: number; p: number };
  pending: number;
  /** Newest week first. */
  picks: PickOfTheWeekEntry[];
}

export interface FinalScore {
  gameId: string;
  homeScore: number | null;
  awayScore: number | null;
  final: boolean;
}

export function jkbPickOfTheWeekPath(season: number): string {
  return `/data/nfl/${season}/jkb-pick-of-the-week.json`;
}

export function gradePick(entry: Pick<PickOfTheWeekEntry, "market" | "side" | "line" | "home" | "away">, score: { away: number; home: number }): Exclude<PickResult, "pending"> {
  let edge: number;
  if (entry.market === "ats") {
    const pickedHome = entry.side.toUpperCase() === entry.home.code.toUpperCase();
    const margin = pickedHome ? score.home - score.away : score.away - score.home;
    edge = margin + entry.line;
  } else {
    const total = score.home + score.away;
    edge = entry.side === "Over" ? total - entry.line : entry.line - total;
  }
  if (edge > 0) return "win";
  if (edge < 0) return "loss";
  return "push";
}

export function pickEntryFromBreakdown(artifact: NflJkbBreakdownArtifact, matchupPath: string | null): PickOfTheWeekEntry | null {
  const market = artifact.pickOfTheWeek;
  if (!market) return null;
  const { game } = artifact;
  const pick = market === "ats" ? game.ats : game.total;
  const side = market === "ats" ? game.ats.team : game.total.direction;
  return {
    week: artifact.week,
    gameId: artifact.gameId,
    matchupPath,
    kickoffAt: game.kickoff_at,
    away: { code: game.away.code, name: game.away.name },
    home: { code: game.home.code, name: game.home.name },
    market,
    selection: market === "ats" ? `${game.ats.team} ${formatSpread(game.ats.line)}` : `${game.total.direction} ${game.total.line}`,
    side,
    line: pick.line,
    decision: pick.decision,
    confidence: pick.confidence_out_of_10,
    condition: pick.price_and_line_condition,
    rationale: game.analysis.recommendation_rationale,
    researchDate: artifact.researchDate,
    result: "pending",
    finalScore: null,
  };
}

export function buildPickOfTheWeekArtifact(input: {
  season: number;
  breakdowns: readonly NflJkbBreakdownArtifact[];
  matchupPaths: ReadonlyMap<string, string>;
  results: readonly FinalScore[];
}): NflJkbPickOfTheWeekArtifact {
  const finals = new Map(input.results.filter((r) => r.final && Number.isFinite(r.homeScore) && Number.isFinite(r.awayScore)).map((r) => [r.gameId, r] as const));
  const byWeek = new Map<number, PickOfTheWeekEntry>();
  for (const artifact of input.breakdowns) {
    if (artifact.season !== input.season) continue;
    const entry = pickEntryFromBreakdown(artifact, input.matchupPaths.get(artifact.gameId) ?? null);
    if (!entry) continue;
    if (byWeek.has(entry.week)) throw new Error(`Week ${entry.week} has more than one Pick of the Week (${byWeek.get(entry.week)!.gameId}, ${entry.gameId}).`);
    const final = finals.get(entry.gameId);
    if (final) {
      entry.finalScore = { away: final.awayScore as number, home: final.homeScore as number };
      entry.result = gradePick(entry, entry.finalScore);
    }
    byWeek.set(entry.week, entry);
  }
  const picks = [...byWeek.values()].sort((a, b) => b.week - a.week);
  const record = { w: 0, l: 0, p: 0 };
  let pending = 0;
  for (const pick of picks) {
    if (pick.result === "win") record.w += 1;
    else if (pick.result === "loss") record.l += 1;
    else if (pick.result === "push") record.p += 1;
    else pending += 1;
  }
  return { schemaVersion: NFL_JKB_PICK_OF_THE_WEEK_SCHEMA_VERSION, season: input.season, record, pending, picks };
}

export function isNflJkbPickOfTheWeekArtifact(value: unknown): value is NflJkbPickOfTheWeekArtifact {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<NflJkbPickOfTheWeekArtifact>;
  return v.schemaVersion === NFL_JKB_PICK_OF_THE_WEEK_SCHEMA_VERSION && Array.isArray(v.picks) && !!v.record;
}

export function formatPickRecord(record: { w: number; l: number; p: number }): string {
  return record.p > 0 ? `${record.w}-${record.l}-${record.p}` : `${record.w}-${record.l}`;
}

export function resultLabel(result: PickResult): string {
  return { win: "Win", loss: "Loss", push: "Push", pending: "Pending" }[result];
}

export { decisionLabel };
