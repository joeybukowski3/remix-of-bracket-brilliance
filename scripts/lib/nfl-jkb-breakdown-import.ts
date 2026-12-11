/**
 * JKB game breakdowns -- validates the owner's weekly report JSON and turns it
 * into one public artifact per game (docs/features/nfl-jkb-breakdowns.md).
 * Pure: no file or network access. The CLI is scripts/import-nfl-jkb-breakdowns.ts.
 *
 * Every report game must match a scheduled site game by season, week, team codes
 * and kickoff, so a breakdown can never land on the wrong matchup page.
 */
import {
  JKB_DECISIONS,
  JKB_REPORT_SCHEMA_VERSION,
  NFL_JKB_BREAKDOWN_SCHEMA_VERSION,
  type JkbBreakdownGame,
  type NflJkbBreakdownArtifact,
} from "../../src/lib/nfl/jkbBreakdown";

export interface ScheduledGame {
  gameId: string;
  season: number;
  week: number;
  dateUtc: string;
  homeAbbr: string;
  awayAbbr: string;
}

export interface ImportResult {
  ok: boolean;
  errors: string[];
  artifacts: NflJkbBreakdownArtifact[];
}

const ANALYSIS_TEXT_FIELDS = [
  "quarterbacks",
  "injuries",
  "rest_and_travel",
  "weather",
  "away_offense_vs_home_defense",
  "home_offense_vs_away_defense",
  "case_favorite",
  "case_underdog",
  "case_over",
  "case_under",
  "unit_edge_matrix",
  "line_sensitivity",
  "recommendation_rationale",
] as const;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** `"ats"`, `"total"`, or `true` (meaning the spread pick) mark the Pick of the Week; anything else is no mark. */
export function pickOfTheWeekMarket(value: unknown): "ats" | "total" | null {
  if (value === true || value === "ats") return "ats";
  if (value === "total") return "total";
  return null;
}

export function siteGameId(season: number, week: number, awayCode: string, homeCode: string): string {
  return `${season}_${String(week).padStart(2, "0")}_${awayCode.toUpperCase()}_${homeCode.toUpperCase()}`;
}

function checkGame(game: Record<string, unknown>, label: string): string[] {
  const errors: string[] = [];
  const away = game.away as Record<string, unknown> | undefined;
  const home = game.home as Record<string, unknown> | undefined;
  for (const [side, team] of [["away", away], ["home", home]] as const) {
    if (!isObj(team) || !isText(team.code) || !isText(team.name)) errors.push(`${label}: ${side} team needs code and name`);
    else {
      if (!isObj(team.season_record) || !isObj(team.home_away_splits) || !isObj(team.recent_form)) errors.push(`${label}: ${side} records are incomplete`);
      if (!Array.isArray(team.recent_games)) errors.push(`${label}: ${side}.recent_games must be a list`);
      if (!isObj(team.traditional) || !isObj(team.advanced)) errors.push(`${label}: ${side} stats are incomplete`);
    }
  }
  const codes = [away?.code, home?.code].map((c) => String(c ?? "").toUpperCase());

  const prediction = game.prediction as Record<string, unknown> | undefined;
  if (!isObj(prediction) || !isNum(prediction.away_score) || !isNum(prediction.home_score) || !isNum(prediction.fair_home_spread) || !isNum(prediction.fair_total)) {
    errors.push(`${label}: prediction needs away_score, home_score, fair_home_spread and fair_total`);
  }

  const ats = game.ats as Record<string, unknown> | undefined;
  if (!isObj(ats)) errors.push(`${label}: ats is missing`);
  else {
    if (!codes.includes(String(ats.team ?? "").toUpperCase())) errors.push(`${label}: ats.team "${String(ats.team)}" is not ${codes.join(" or ")}`);
    if (!isNum(ats.line)) errors.push(`${label}: ats.line must be a number`);
    if (!JKB_DECISIONS.includes(ats.decision as never)) errors.push(`${label}: ats.decision "${String(ats.decision)}" is not one of ${JKB_DECISIONS.join(", ")}`);
    if (!isNum(ats.confidence_out_of_10) || ats.confidence_out_of_10 < 0 || ats.confidence_out_of_10 > 10) errors.push(`${label}: ats.confidence_out_of_10 must be 0-10`);
    if (!isText(ats.price_and_line_condition)) errors.push(`${label}: ats.price_and_line_condition is empty`);
  }

  const total = game.total as Record<string, unknown> | undefined;
  if (!isObj(total)) errors.push(`${label}: total is missing`);
  else {
    if (total.direction !== "Over" && total.direction !== "Under") errors.push(`${label}: total.direction must be Over or Under`);
    if (!isNum(total.line)) errors.push(`${label}: total.line must be a number`);
    if (!JKB_DECISIONS.includes(total.decision as never)) errors.push(`${label}: total.decision "${String(total.decision)}" is not one of ${JKB_DECISIONS.join(", ")}`);
    if (!isNum(total.confidence_out_of_10) || total.confidence_out_of_10 < 0 || total.confidence_out_of_10 > 10) errors.push(`${label}: total.confidence_out_of_10 must be 0-10`);
    if (!isText(total.price_and_line_condition)) errors.push(`${label}: total.price_and_line_condition is empty`);
  }

  const analysis = game.analysis as Record<string, unknown> | undefined;
  if (!isObj(analysis)) errors.push(`${label}: analysis is missing`);
  else {
    for (const field of ANALYSIS_TEXT_FIELDS) if (!isText(analysis[field])) errors.push(`${label}: analysis.${field} is empty`);
    if (!Array.isArray(analysis.keys) || !analysis.keys.every(isText)) errors.push(`${label}: analysis.keys must be a list of text`);
  }

  if (!isObj(game.market) || !isObj((game.market as Record<string, unknown>).reference)) errors.push(`${label}: market.reference is missing`);

  const potw = game.pick_of_the_week;
  if (potw !== undefined && potw !== null && potw !== false && potw !== true && potw !== "ats" && potw !== "total") {
    errors.push(`${label}: pick_of_the_week must be "ats", "total" or true (got ${JSON.stringify(potw)})`);
  }

  if (!Array.isArray(game.sources)) errors.push(`${label}: sources must be a list`);
  else {
    for (const s of game.sources as Record<string, unknown>[]) {
      if (!isText(s?.label) || typeof s?.url !== "string" || !/^https:\/\//.test(s.url)) errors.push(`${label}: every source needs a label and an https url (${String(s?.label ?? s?.id)})`);
    }
  }
  return errors;
}

/** Drops the 12-game logs (the page shows the last five) and the internal stat-source mapping. */
function publishableGame(game: Record<string, unknown>): JkbBreakdownGame {
  const strip = (team: Record<string, unknown>) => {
    const { completed_game_logs: _logs, ...rest } = team;
    return rest;
  };
  const quality = (game.quality ?? {}) as Record<string, unknown>;
  const { pick_of_the_week: _potw, ...gameFields } = game;
  return {
    ...gameFields,
    away: strip(game.away as Record<string, unknown>),
    home: strip(game.home as Record<string, unknown>),
    quality: {
      status: String(quality.status ?? "unknown"),
      missing_or_unsettled: Array.isArray(quality.missing_or_unsettled) ? quality.missing_or_unsettled.map(String) : [],
    },
  } as unknown as JkbBreakdownGame;
}

export function buildJkbBreakdownArtifacts(report: unknown, schedule: readonly ScheduledGame[]): ImportResult {
  const errors: string[] = [];
  if (!isObj(report)) return { ok: false, errors: ["The report is not a JSON object."], artifacts: [] };
  if (report.schema_version !== JKB_REPORT_SCHEMA_VERSION) errors.push(`Unsupported report schema_version "${String(report.schema_version)}" (expected "${JKB_REPORT_SCHEMA_VERSION}").`);
  const season = report.season;
  const week = report.week;
  if (!isNum(season) || !isNum(week)) errors.push("The report needs a numeric season and week.");
  if (!isText(report.generated_date) || !/^\d{4}-\d{2}-\d{2}$/.test(report.generated_date)) errors.push("generated_date must be YYYY-MM-DD.");
  if (!Array.isArray(report.games) || report.games.length === 0) errors.push("The report has no games.");
  if (typeof report.game_count === "number" && Array.isArray(report.games) && report.game_count !== report.games.length) {
    errors.push(`game_count says ${report.game_count} but the report lists ${report.games.length} games.`);
  }
  if (errors.length) return { ok: false, errors, artifacts: [] };

  if (Array.isArray(report.games)) {
    const marked = (report.games as Record<string, unknown>[]).filter((g) => isObj(g) && pickOfTheWeekMarket(g.pick_of_the_week) !== null);
    if (marked.length > 1) errors.push(`Only one game can be the Pick of the Week; ${marked.length} are marked (${marked.map((g) => String(g.game_id)).join(", ")}).`);
  }
  if (errors.length) return { ok: false, errors, artifacts: [] };

  const bySiteId = new Map(schedule.map((g) => [g.gameId, g] as const));
  const seen = new Set<string>();
  const artifacts: NflJkbBreakdownArtifact[] = [];

  for (const [index, raw] of (report.games as unknown[]).entries()) {
    if (!isObj(raw)) {
      errors.push(`games[${index}] is not an object.`);
      continue;
    }
    const label = String(raw.game_id ?? `games[${index}]`);
    const gameErrors = checkGame(raw, label);
    if (gameErrors.length) {
      errors.push(...gameErrors);
      continue;
    }
    const away = raw.away as { code: string };
    const home = raw.home as { code: string };
    const gameId = siteGameId(season as number, week as number, away.code, home.code);
    const scheduled = bySiteId.get(gameId);
    if (!scheduled) {
      errors.push(`${label}: no scheduled site game ${gameId} (check the team codes and week).`);
      continue;
    }
    if (raw.season !== season || raw.week !== week) errors.push(`${label}: season/week differ from the report header.`);
    if (typeof raw.kickoff_at !== "string" || new Date(raw.kickoff_at).getTime() !== new Date(scheduled.dateUtc).getTime()) {
      errors.push(`${label}: kickoff ${String(raw.kickoff_at)} does not match the schedule (${scheduled.dateUtc}).`);
      continue;
    }
    if (seen.has(gameId)) {
      errors.push(`${label}: ${gameId} appears twice in the report.`);
      continue;
    }
    seen.add(gameId);
    artifacts.push({
      schemaVersion: NFL_JKB_BREAKDOWN_SCHEMA_VERSION,
      gameId,
      season: season as number,
      week: week as number,
      edition: String(report.edition ?? ""),
      researchDate: report.generated_date as string,
      slateDate: String(report.slate_date ?? ""),
      jkbProjectionsUsed: report.jkb_projections_used === true,
      pickOfTheWeek: pickOfTheWeekMarket(raw.pick_of_the_week),
      methodology: isObj(report.methodology) ? Object.fromEntries(Object.entries(report.methodology).map(([k, v]) => [k, String(v)])) : {},
      game: publishableGame(raw),
    });
  }

  return { ok: errors.length === 0, errors, artifacts: errors.length === 0 ? artifacts : [] };
}
