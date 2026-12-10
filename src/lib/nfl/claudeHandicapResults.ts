/**
 * NFL preview engine, Layer 2 -- postgame grading of the Claude handicap
 * (docs/features/nfl-preview-engine.md). Pure and deterministic: the same
 * records and results always produce the same artifact, byte for byte.
 *
 * Grading basis: against the spread (ATS) at the line frozen in the Tuesday
 * preview packet, which is the line stored on the record (`preferredLine`).
 * It is not graded against a closing line. BET and LEAN are "plays"; PASS
 * picks are graded too (on the side Claude would take if forced) but are kept
 * separate and never counted in the play record.
 */

export const CLAUDE_HANDICAP_RESULTS_SCHEMA_VERSION = "nfl-claude-handicap-results-v1" as const;

export type ClaudeGradeResult = "win" | "loss" | "push" | "pending";

export interface ClaudeRecordLine {
  w: number;
  l: number;
  p: number;
}

export interface ClaudeGradedGame {
  gameId: string;
  week: number;
  verdict: "BET" | "LEAN" | "PASS";
  preferredSide: "home" | "away";
  preferredTeam: string;
  preferredLine: number;
  homeScore: number | null;
  awayScore: number | null;
  result: ClaudeGradeResult;
}

export interface ClaudeHandicapResultsArtifact {
  schemaVersion: typeof CLAUDE_HANDICAP_RESULTS_SCHEMA_VERSION;
  season: number;
  basis: string;
  /** `_meta.generatedAt` of the results file the grades come from (not a wall-clock time, so reruns are byte-identical). */
  resultsAsOf: string | null;
  summary: { plays: ClaudeRecordLine; bet: ClaudeRecordLine; lean: ClaudeRecordLine; pass: ClaudeRecordLine; pending: number };
  games: ClaudeGradedGame[];
}

export const CLAUDE_GRADING_BASIS = "Against the spread at the line frozen in the Tuesday preview packet (not a closing line). Plays = BET + LEAN.";

export function claudeHandicapResultsPath(season: number): string {
  return `/data/nfl/${season}/claude-handicap-results.json`;
}

/** Margin of the preferred side plus its line: > 0 covers, 0 pushes, < 0 loses. */
export function gradeAts(input: { preferredSide: "home" | "away"; preferredLine: number; homeScore: number; awayScore: number }): Exclude<ClaudeGradeResult, "pending"> {
  const margin = input.preferredSide === "home" ? input.homeScore - input.awayScore : input.awayScore - input.homeScore;
  const adjusted = margin + input.preferredLine;
  if (adjusted > 0) return "win";
  if (adjusted < 0) return "loss";
  return "push";
}

export interface GradableRecord {
  week: number;
  gameId: string;
  verdict: "BET" | "LEAN" | "PASS";
  preferredSide: "home" | "away";
  preferredTeam: string;
  preferredLine: number;
}

export interface FinalResult {
  gameId: string;
  homeScore: number | null;
  awayScore: number | null;
  final: boolean;
}

const emptyLine = (): ClaudeRecordLine => ({ w: 0, l: 0, p: 0 });

function add(line: ClaudeRecordLine, result: ClaudeGradeResult): void {
  if (result === "win") line.w += 1;
  else if (result === "loss") line.l += 1;
  else if (result === "push") line.p += 1;
}

export function buildClaudeHandicapResults(input: {
  season: number;
  records: readonly GradableRecord[];
  results: readonly FinalResult[];
  resultsAsOf: string | null;
}): ClaudeHandicapResultsArtifact {
  const byGame = new Map(input.results.map((r) => [r.gameId, r] as const));
  const summary = { plays: emptyLine(), bet: emptyLine(), lean: emptyLine(), pass: emptyLine(), pending: 0 };
  const games: ClaudeGradedGame[] = [...input.records]
    .sort((a, b) => a.week - b.week || a.gameId.localeCompare(b.gameId))
    .map((record) => {
      const final = byGame.get(record.gameId);
      const scored = final && final.final && Number.isFinite(final.homeScore) && Number.isFinite(final.awayScore);
      const result: ClaudeGradeResult = scored
        ? gradeAts({ preferredSide: record.preferredSide, preferredLine: record.preferredLine, homeScore: final.homeScore as number, awayScore: final.awayScore as number })
        : "pending";
      if (result === "pending") summary.pending += 1;
      else if (record.verdict === "PASS") add(summary.pass, result);
      else {
        add(summary.plays, result);
        add(record.verdict === "BET" ? summary.bet : summary.lean, result);
      }
      return {
        gameId: record.gameId,
        week: record.week,
        verdict: record.verdict,
        preferredSide: record.preferredSide,
        preferredTeam: record.preferredTeam,
        preferredLine: record.preferredLine,
        homeScore: scored ? (final.homeScore as number) : null,
        awayScore: scored ? (final.awayScore as number) : null,
        result,
      };
    });
  return { schemaVersion: CLAUDE_HANDICAP_RESULTS_SCHEMA_VERSION, season: input.season, basis: CLAUDE_GRADING_BASIS, resultsAsOf: input.resultsAsOf, summary, games };
}

export function isClaudeHandicapResultsArtifact(value: unknown): value is ClaudeHandicapResultsArtifact {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ClaudeHandicapResultsArtifact>;
  return v.schemaVersion === CLAUDE_HANDICAP_RESULTS_SCHEMA_VERSION && typeof v.season === "number" && !!v.summary && Array.isArray(v.games);
}

export function formatRecordLine(line: ClaudeRecordLine): string {
  return `${line.w}-${line.l}-${line.p}`;
}
