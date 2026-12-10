/**
 * WU5 -- provider-neutral, presentation-safe contract for showing the
 * latest independent Grok ("Grokowski") and ChatGPT ("Chatty Ice") NFL
 * handicaps side by side.
 *
 * This is a PRESENTATION contract only. It is produced by
 * scripts/generate-nfl-ai-handicap-presentation.ts, which sanitizes the
 * internal AnalysisSnapshot chain (scripts/lib/nfl-snapshot-types.ts) --
 * never a new handicap, never a comparison, never a merged/averaged
 * opinion. Grokowski and Chatty Ice remain two fully independent
 * handicappers; nothing here computes or stores a consensus, a winner, or
 * a third opinion.
 *
 * Deliberately excluded, even though the internal snapshot may carry
 * richer detail: provider request/response IDs, raw provider responses,
 * hidden reasoning/chain-of-thought, internal research prompts,
 * filesystem paths, rejected findings, internal diagnostics, token/cost
 * telemetry, and evidence IDs (kept internal -- the UI never needs them).
 */

/** "claude" appears only on AI Picks v2 cards (handicapV2.claude); it has no v1 handicapper card. */
export type AiHandicapProvider = "grok" | "chatgpt" | "claude";

/** "pass"/"undecided" are first-class resting states, never treated as a missing opinion. */
export type AiHandicapSideLean = "home" | "away" | "pass" | "undecided";
export type AiHandicapTotalLean = "over" | "under" | "pass" | "undecided";

export interface AiHandicapSideOpinion {
  lean: AiHandicapSideLean;
  /** Resolved team abbreviation (e.g. "ind"), present only when lean is "home"/"away". */
  team: string | null;
  /** The exact market spread line in effect when this opinion was formed. Null when lean has no directional line (pass/undecided). */
  line: number | null;
  /** 1-10. Null when lean is "pass"/"undecided" -- no directional confidence to report once no play is being made. */
  confidence: number | null;
  /** Concise, public-safe rationale prose. Null only for snapshots written before WU5 added this field. */
  rationale: string | null;
}

export interface AiHandicapTotalOpinion {
  lean: AiHandicapTotalLean;
  line: number | null;
  confidence: number | null;
  rationale: string | null;
}

/**
 * WU4.5 -- the handicapper's OWN independent fair-line projection, formed
 * BEFORE it ever looked at the market. Never JKB's projectedSpread/
 * projectedTotal -- those are withheld from analysis input entirely. Null
 * only for a snapshot written before WU4.5 added this field (immutable
 * historical snapshots are never backfilled).
 */
export interface AiHandicapFairSpread {
  team: string;
  line: number;
}

export interface AiHandicapPrediction {
  fairSpread: AiHandicapFairSpread;
  projectedTotal: number;
}

/** The deterministic current sportsbook market for this game, shown alongside the fair line regardless of whether the handicapper is playing or passing. */
export interface AiHandicapMarket {
  spread: { homeLine: number | null; awayLine: number | null };
  total: number | null;
}

/** Mechanically computed (never model-reported) from `prediction` vs `market` -- see scripts/lib/nfl-market-edge.ts. Null when the required market value is unavailable, or when `prediction` itself is null. */
export interface AiHandicapEdges {
  /** Home-oriented: positive means value on the home team, negative means value on the away team. */
  sidePoints: number | null;
  /** Over-oriented: positive means value on the over, negative means value on the under. */
  totalPoints: number | null;
}

export const AI_HANDICAP_FACTOR_SUPPORTS = ["home", "away", "over", "under", "mixed", "neutral"] as const;
export type AiHandicapFactorSupports = (typeof AI_HANDICAP_FACTOR_SUPPORTS)[number];

export const AI_HANDICAP_FACTOR_IMPORTANCE = ["major", "moderate", "minor"] as const;
export type AiHandicapFactorImportance = (typeof AI_HANDICAP_FACTOR_IMPORTANCE)[number];

/** Public-safe projection of MatchupFactor -- evidenceIds/jkbContextRefs (internal) are dropped. */
export interface AiHandicapKeyFactor {
  area: string;
  finding: string;
  supports: AiHandicapFactorSupports;
  importance: AiHandicapFactorImportance;
}

export interface AiHandicapFailureMode {
  scenario: string;
  whyItMatters: string;
}

export interface AiHandicapEvidenceQualitySummary {
  strengths: string[];
  limitations: string[];
}

/** WU7.9 -- one named section of a long-form article: a heading plus one or more prose paragraphs. */
export interface AiHandicapArticleSection {
  heading: string;
  paragraphs: string[];
}

/** One "Matchup Keys" callout. `supportingStats` are prose-formatted (e.g. "41% pressure rate"), never a raw metric key/value pair. */
export interface AiHandicapMatchupKey {
  title: string;
  analysis: string;
  supportingStats?: string[];
}

/** One "What Could Flip the Handicap" swing factor. */
export interface AiHandicapSwingFactor {
  title: string;
  analysis: string;
}

/**
 * WU7.9 -- the finished long-form public handicap article. Produced by the
 * SAME Stage B provider call that already writes side/total/marketAssessment
 * (see scripts/lib/nfl-snapshot-types.ts's EditorialArticle) -- never a
 * separate paid call, and structurally incapable of carrying a "revised"
 * fair spread/projected total (this shape has no numeric field at all).
 *
 * Nullable sections are the analyst's own "not enough validated evidence to
 * write this section" signal -- the presentation layer never fabricates
 * prose to fill one in. `isLegacyPreview` is true only when this article was
 * assembled by the deterministic legacy adapter
 * (scripts/lib/nfl-legacy-editorial-adapter.ts) from a snapshot written
 * before this schema existed, rather than authored by the provider in one
 * pass -- the UI must disclose this, never present it as the provider's own
 * finished long-form work.
 */
export interface AiHandicapEditorialArticle {
  isLegacyPreview: boolean;
  headline: string;
  dek: string;
  openingRead: string[];
  awayOffenseVsHomeDefense: AiHandicapArticleSection | null;
  homeOffenseVsAwayDefense: AiHandicapArticleSection | null;
  trenchesAndGameControl: string[] | null;
  personnelAndAvailability: string[] | null;
  gameScript: string[] | null;
  matchupKeys: AiHandicapMatchupKey[];
  swingFactors: AiHandicapSwingFactor[];
  sideAnalysis: string[] | null;
  totalAnalysis: string[] | null;
  finalWord: string[];
}

/** A handicapper with a resolved, analysis-bearing opinion. */
export interface AiHandicapReady {
  status: "ok";
  provider: AiHandicapProvider;
  displayName: string;
  /** Internal snapshotId -- kept for support/debugging traceability, never a provider request/response id. */
  analysisSnapshotId: string;
  /** The resolved snapshot's own createdAt -- when this opinion was actually generated. */
  analyzedAt: string;
  /** Null only for a snapshot written before WU4.5 added independent predictions. */
  prediction: AiHandicapPrediction | null;
  market: AiHandicapMarket;
  edges: AiHandicapEdges;
  side: AiHandicapSideOpinion;
  total: AiHandicapTotalOpinion;
  centralThesis: string | null;
  keyFactors: AiHandicapKeyFactor[];
  failureModes: AiHandicapFailureMode[];
  evidenceQualitySummary: AiHandicapEvidenceQualitySummary | null;
  /** WU7.9 -- always present (the legacy adapter guarantees a fallback for pre-WU7.9 snapshots), so the UI never needs a third "no article" branch. */
  editorial: AiHandicapEditorialArticle;
}

/**
 * A handicapper with no publicly-eligible handicap opinion yet -- never
 * faked. Covers both "no analysis pass has run at all" and, since WU4.6.1,
 * "the latest analysis-bearing snapshot predates the market-blind
 * architecture (no blindPrediction/marketDecision)" -- a legacy snapshot's
 * thesis/side/total/factors must never be surfaced as the current opinion.
 */
export interface AiHandicapUnavailable {
  status: "analysis_unavailable";
  provider: AiHandicapProvider;
  displayName: string;
  reason: "no_analysis_yet" | "independent_handicap_not_generated";
}

export type AiHandicapCard = AiHandicapReady | AiHandicapUnavailable;

export const NFL_AI_HANDICAP_SCHEMA_VERSION = "nfl-ai-handicap-presentation-v1" as const;

/* -------------------------------------------------------------------------- */
/* AI Picks v2 -- concise handicap (additive; the v1 shapes above are unchanged) */
/* -------------------------------------------------------------------------- */

export const NFL_AI_HANDICAP_V2_SCHEMA_VERSION = "nfl-handicap-v2" as const;

export const AI_HANDICAP_V2_VERDICTS = ["BET", "LEAN", "PASS"] as const;
export type AiHandicapV2Verdict = (typeof AI_HANDICAP_V2_VERDICTS)[number];

export type AiHandicapV2Confidence = "LOW" | "MEDIUM" | "MEDIUM_HIGH" | "HIGH";
export type AiHandicapV2Uncertainty = "LOW" | "MEDIUM" | "HIGH";

/** One attached source. `url` is null for JKB-internal deterministic sources (market artifact, team-game data) -- never a fabricated link. evidenceId is internal and not published. */
export interface AiHandicapV2Source {
  label: string;
  url: string | null;
  type: "market" | "injury" | "news" | "weather" | "other";
}

export interface AiHandicapV2KeyDriver {
  summary: string;
}

/**
 * Public projection of a validated write-once handicap-v2 record
 * (scripts/lib/nfl-handicap-v2-types.ts HandicapV2Record). Internal
 * provenance (contextHash, promptVersion, factRefs/evidenceRefs, evidence
 * ids, warnings, stage timestamps) stays in the internal record only.
 */
export interface AiHandicapV2Card {
  schemaVersion: typeof NFL_AI_HANDICAP_V2_SCHEMA_VERSION;
  provider: AiHandicapProvider;
  displayName: string;
  generatedAt: string;
  verdict: AiHandicapV2Verdict;
  preferredSide: "home" | "away";
  /** Lowercase team abbreviation, e.g. "buf". */
  preferredTeam: string;
  /** The preferred side's line at the displayed book, e.g. -7. */
  preferredLine: number;
  marketSpread: { sportsbook: string | null; homeLine: number; awayLine: number; homePrice: number | null; awayPrice: number | null; asOf: string | null };
  marketTotal: number | null;
  /** Percent, 0-100. */
  coverProbabilityPreferred: number;
  coverProbabilityOther: number;
  impliedPushProbability: number;
  fairSpread: AiHandicapFairSpread;
  fairScoreAway: number;
  fairScoreHome: number;
  projectedTotal: number;
  confidence: AiHandicapV2Confidence;
  uncertainty: AiHandicapV2Uncertainty;
  keyNumberSensitivity: string | null;
  analysisMarkdown: string;
  keyDrivers: AiHandicapV2KeyDriver[];
  mainRisk: string;
  sources: AiHandicapV2Source[];
}

export interface NflAiHandicapPresentation {
  schemaVersion: typeof NFL_AI_HANDICAP_SCHEMA_VERSION;
  gameId: string;
  season: number;
  week: number;
  kickoff: string;
  homeTeam: string;
  awayTeam: string;
  /** When this public artifact was generated -- never the analysis's own analyzedAt. */
  generatedAt: string;
  handicappers: {
    grokowski: AiHandicapCard;
    chattyIce: AiHandicapCard;
  };
  /**
   * AI Picks v2 -- present only when at least one provider has a valid v2
   * handicap. A provider entry is null when it has no valid v2 record; the
   * UI then falls back to that provider's v1 card above. v1 `handicappers`
   * is always present and never rewritten to look like v2.
   */
  handicapV2?: {
    grokowski: AiHandicapV2Card | null;
    chattyIce: AiHandicapV2Card | null;
    /**
     * NFL preview engine Layer 2: the weekly Claude handicap from the frozen Tuesday packet
     * (docs/features/nfl-preview-engine.md). Absent on artifacts written before it existed and on
     * games Claude has not handicapped; there is no v1 fallback for it.
     */
    claude?: AiHandicapV2Card | null;
  };
}

export function nflAiHandicapArtifactPath(season: number, gameId: string): string {
  return `/data/nfl/${season}/ai-handicaps/${gameId}.json`;
}
