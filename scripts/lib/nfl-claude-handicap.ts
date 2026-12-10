/**
 * NFL preview engine, Layer 2 -- the independent Claude handicap
 * (docs/features/nfl-preview-engine.md, "Layer 2").
 *
 * A weekly Claude scheduled task reads the FROZEN Tuesday preview packets
 * (Layer 1, write-once) and handicaps each game through the existing AI Picks
 * v2 two-stage contract: the same prompts, the same validators and the same
 * record builder that the Grok/ChatGPT runners use. Nothing here calls a model
 * or a paid API; Claude is the session running the CLI
 * (scripts/nfl-claude-handicap.ts).
 *
 * Independence:
 * - `loadFrozenPacketForHandicap` drops `jkbModels` immediately after parsing,
 *   so no JKB model value can reach a prompt, a validator or a record.
 * - Stage A is market blind (the shared prompt builder strips `market`); the
 *   frozen market is shown only in Stage B, after Stage A is locked.
 * - `buildJkbReveal` reads the JKB section only once a frozen Claude record
 *   exists for the game, and refuses otherwise.
 *
 * Storage: one committed, write-once record per game at
 * data/nfl/claude-handicaps/<season>/week-NN/<gameId>.json. The Grok/ChatGPT
 * v2 store (data/nfl/analysis/..., uncommitted) is untouched.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { AiBlindGameContextPacket } from "./nfl-ai-context-sanitizer";
import type { GameContextJkbModels, GameContextMarket, NflGameContextPacket } from "./nfl-full-game-context";
import { buildHandicapV2MarketContext, type HandicapV2MarketContext } from "./nfl-handicap-v2-market";
import type { HandicapV2GameFacts } from "./nfl-handicap-v2-prompts";
import type { HandicapV2Record } from "./nfl-handicap-v2-types";
import { buildHandicapV2PublicCard, isPublishableHandicapV2Record } from "./nfl-handicap-v2-presentation";
import {
  NFL_AI_HANDICAP_SCHEMA_VERSION,
  type AiHandicapCard,
  type AiHandicapV2Card,
  type NflAiHandicapPresentation,
} from "../../src/lib/nfl/aiHandicapPresentation";

export const CLAUDE_HANDICAP_PROVIDER = "claude" as const;
export const CLAUDE_HANDICAP_DISPLAY_NAME = "Claude";
export const PREVIEW_PACKET_SCHEMA_VERSION = "nfl-preview-packet-v1";

/* -------------------------------------------------------------------------- */
/* Frozen packets                                                             */
/* -------------------------------------------------------------------------- */

/** A frozen Tuesday packet as the handicap sees it: `jkbModels` is never present. */
export interface FrozenPacketForHandicap {
  schemaVersion: typeof PREVIEW_PACKET_SCHEMA_VERSION;
  label: string;
  gameId: string;
  season: number;
  week: number;
  kickoffUtc: string;
  frozenAt: string;
  footballContextHash: string;
  independentContext: AiBlindGameContextPacket;
  market: GameContextMarket;
}

export function weekDir(week: number): string {
  return `week-${String(week).padStart(2, "0")}`;
}

export function previewPacketDirectory(root: string, season: number, week: number): string {
  return join(root, "data", "nfl", "preview-packets", String(season), weekDir(week));
}

/** Game ids with a frozen packet for this week and label, sorted. */
export function listFrozenPacketGameIds(root: string, season: number, week: number, label = "tuesday"): string[] {
  const dir = previewPacketDirectory(root, season, week);
  if (!existsSync(dir)) return [];
  const suffix = `.${label}.json`;
  return readdirSync(dir)
    .filter((f) => f.endsWith(suffix))
    .map((f) => f.slice(0, -suffix.length))
    .sort();
}

/** Parses a frozen packet and DROPS its JKB section before anything else sees it. */
export function parseFrozenPacketForHandicap(raw: unknown): FrozenPacketForHandicap {
  if (!raw || typeof raw !== "object") throw new Error("Preview packet is not an object.");
  const { jkbModels: _hiddenUntilPicksFrozen, preview: _preview, provenance: _provenance, ...rest } = raw as Record<string, unknown>;
  const packet = rest as unknown as FrozenPacketForHandicap;
  if (packet.schemaVersion !== PREVIEW_PACKET_SCHEMA_VERSION) throw new Error(`Unsupported preview packet schema "${String(packet.schemaVersion)}".`);
  for (const key of ["gameId", "kickoffUtc", "frozenAt", "footballContextHash"] as const) {
    if (typeof packet[key] !== "string" || packet[key].length === 0) throw new Error(`Preview packet is missing ${key}.`);
  }
  if (!packet.independentContext || !packet.market) throw new Error("Preview packet is missing independentContext or market.");
  return packet;
}

export function loadFrozenPacketForHandicap(root: string, season: number, week: number, gameId: string, label = "tuesday"): FrozenPacketForHandicap {
  const path = join(previewPacketDirectory(root, season, week), `${gameId}.${label}.json`);
  if (!existsSync(path)) throw new Error(`No frozen ${label} preview packet for ${gameId} at ${path}.`);
  const packet = parseFrozenPacketForHandicap(JSON.parse(readFileSync(path, "utf8")));
  if (packet.gameId !== gameId || packet.season !== season || packet.week !== week) throw new Error(`Preview packet ${path} does not match ${season} week ${week} ${gameId}.`);
  return packet;
}

/** Empty JKB section for the rehydrated packet: the shared sanitizer drops it anyway, and real values are never loaded here. */
const WITHHELD_JKB_MODELS: GameContextJkbModels = {
  powerRating: { home: null, away: null, modelVersion: null },
  projectedSpread: { homeLine: null, favoredTeam: null, modelVersion: null },
  projectedTotal: { line: null, modelVersion: null },
  modelMarketEdge: { spread: null, total: null },
  provenance_status: "unavailable",
} as GameContextJkbModels;

/**
 * Rebuilds the NflGameContextPacket shape the shared v2 prompt builders and validators take, from the frozen
 * blind context plus the frozen market. The sanitizer maps `*_coach_context` to `*_coach_record`, so the records
 * are mapped back here; `sanitizeGameContextPacketForBlindStageA(rehydrate(p))` equals `p.independentContext`
 * (tested). Fields the sanitizer never reads are absent.
 */
export function rehydrateFrozenPacket(packet: FrozenPacketForHandicap): NflGameContextPacket {
  const blind = packet.independentContext as AiBlindGameContextPacket & { coaching: Record<string, unknown> };
  const coaching = {
    ...blind.coaching,
    home_coach_context: blind.coaching.home_coach_record ?? null,
    away_coach_context: blind.coaching.away_coach_record ?? null,
  };
  return {
    ...blind,
    coaching,
    market: packet.market,
    jkbModels: WITHHELD_JKB_MODELS,
  } as unknown as NflGameContextPacket;
}

export function gameFactsFromPacket(packet: FrozenPacketForHandicap): HandicapV2GameFacts {
  const identity = packet.independentContext.identity;
  return {
    gameId: packet.gameId,
    homeTeam: identity.homeTeam,
    awayTeam: identity.awayTeam,
    homeTeamFull: identity.homeTeamFull,
    awayTeamFull: identity.awayTeamFull,
    kickoffUtc: packet.kickoffUtc,
  };
}

/** The Stage B market: the line frozen in the Tuesday packet (no live lookup, no cross-book range). Null when it has no usable spread. */
export function frozenMarketContext(packet: FrozenPacketForHandicap): HandicapV2MarketContext | null {
  const identity = packet.independentContext.identity;
  return buildHandicapV2MarketContext({
    market: packet.market,
    teams: { homeTeam: identity.homeTeam, awayTeam: identity.awayTeam, homeTeamFull: identity.homeTeamFull, awayTeamFull: identity.awayTeamFull },
    bookRange: null,
    asOf: packet.frozenAt,
  });
}

/** Handicapping stops at kickoff. */
export function assertPregame(packet: Pick<FrozenPacketForHandicap, "gameId" | "kickoffUtc">, now: Date): void {
  const kickoff = new Date(packet.kickoffUtc).getTime();
  if (!Number.isFinite(kickoff)) throw new Error(`${packet.gameId}: unreadable kickoff "${packet.kickoffUtc}".`);
  if (now.getTime() >= kickoff) throw new Error(`${packet.gameId}: kickoff (${packet.kickoffUtc}) has passed; no handicap is written after kickoff.`);
}

/* -------------------------------------------------------------------------- */
/* Committed record store                                                     */
/* -------------------------------------------------------------------------- */

export function claudeHandicapDirectory(root: string, season: number): string {
  return join(root, "data", "nfl", "claude-handicaps", String(season));
}

export function claudeHandicapPath(root: string, season: number, week: number, gameId: string): string {
  return join(claudeHandicapDirectory(root, season), weekDir(week), `${gameId}.json`);
}

/** Write-once. Throws when a record already exists; the frozen pick is never replaced. */
export function writeClaudeHandicapRecord(root: string, season: number, week: number, record: HandicapV2Record): string {
  if (record.provider !== CLAUDE_HANDICAP_PROVIDER) throw new Error(`Refusing to store a ${record.provider} record as the Claude handicap.`);
  const path = claudeHandicapPath(root, season, week, record.gameId);
  if (existsSync(path)) throw new Error(`Refusing to overwrite the frozen Claude handicap ${path}.`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  return path;
}

/** The stored record when it exists and is publishable, else null. Never repaired. */
export function readClaudeHandicapRecord(root: string, season: number, week: number, gameId: string): HandicapV2Record | null {
  const path = claudeHandicapPath(root, season, week, gameId);
  if (!existsSync(path)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    return isPublishableHandicapV2Record(parsed, gameId, CLAUDE_HANDICAP_PROVIDER) ? parsed : null;
  } catch {
    return null;
  }
}

/** Every stored record for a season, as { week, record }, sorted by week then gameId. Unreadable files are skipped. */
export function listClaudeHandicapRecords(root: string, season: number): { week: number; record: HandicapV2Record }[] {
  const base = claudeHandicapDirectory(root, season);
  if (!existsSync(base)) return [];
  const out: { week: number; record: HandicapV2Record }[] = [];
  for (const dir of readdirSync(base).sort()) {
    const match = /^week-(\d{2})$/.exec(dir);
    if (!match) continue;
    const week = Number(match[1]);
    for (const file of readdirSync(join(base, dir)).filter((f) => f.endsWith(".json")).sort()) {
      const record = readClaudeHandicapRecord(root, season, week, file.slice(0, -".json".length));
      if (record) out.push({ week, record });
    }
  }
  return out;
}

export function claudePublicCard(record: HandicapV2Record): AiHandicapV2Card {
  return buildHandicapV2PublicCard(record, CLAUDE_HANDICAP_DISPLAY_NAME);
}

/* -------------------------------------------------------------------------- */
/* Public presentation artifact                                               */
/* -------------------------------------------------------------------------- */

function unavailableV1Card(provider: "grok" | "chatgpt", displayName: string): AiHandicapCard {
  return { status: "analysis_unavailable", provider, displayName, reason: "no_analysis_yet" };
}

/**
 * Sets ONLY `handicapV2.claude` on the game's public artifact. Everything else on an existing artifact
 * (v1 handicappers, Grok/ChatGPT v2 cards) is carried over unchanged, because the session that runs this
 * has no access to the uncommitted Grok/ChatGPT analysis data and must never regenerate those cards.
 */
export function mergeClaudeCardIntoPresentation(
  existing: NflAiHandicapPresentation | null,
  card: AiHandicapV2Card,
  identity: { gameId: string; season: number; week: number; kickoff: string; homeTeam: string; awayTeam: string },
  now: Date
): NflAiHandicapPresentation {
  if (existing) {
    if (existing.gameId !== identity.gameId) throw new Error(`Presentation artifact is for ${existing.gameId}, not ${identity.gameId}.`);
    return {
      ...existing,
      generatedAt: now.toISOString(),
      handicapV2: {
        grokowski: existing.handicapV2?.grokowski ?? null,
        chattyIce: existing.handicapV2?.chattyIce ?? null,
        claude: card,
      },
    };
  }
  return {
    schemaVersion: NFL_AI_HANDICAP_SCHEMA_VERSION,
    gameId: identity.gameId,
    season: identity.season,
    week: identity.week,
    kickoff: identity.kickoff,
    homeTeam: identity.homeTeam,
    awayTeam: identity.awayTeam,
    generatedAt: now.toISOString(),
    handicappers: { grokowski: unavailableV1Card("grok", "Grokowski"), chattyIce: unavailableV1Card("chatgpt", "Chatty Ice") },
    handicapV2: { grokowski: null, chattyIce: null, claude: card },
  };
}

/* -------------------------------------------------------------------------- */
/* JKB reveal (after the pick is frozen)                                      */
/* -------------------------------------------------------------------------- */

export interface JkbReveal {
  gameId: string;
  claude: { verdict: string; preferredTeam: string; preferredLine: number; fairSpread: { team: string; line: number }; projectedTotal: number };
  jkb: { projectedHomeLine: number | null; favoredTeam: string | null; projectedTotal: number | null; modelVersion: string | null };
  /** Claude's home-oriented fair line minus JKB's projected home line, when both exist. */
  spreadDifference: number | null;
  totalDifference: number | null;
}

/** Home-oriented line from a { team, line <= 0 } fair spread. */
export function homeOrientedFairLine(fairSpread: { team: string; line: number }, homeTeam: string): number {
  return fairSpread.team.toUpperCase() === homeTeam.toUpperCase() ? fairSpread.line : -fairSpread.line;
}

/**
 * The JKB model numbers next to Claude's frozen numbers. Refuses unless the Claude record is already frozen, so
 * the comparison can never feed back into a pick. Reads the raw packet's JKB section only here.
 */
export function buildJkbReveal(root: string, season: number, week: number, gameId: string, label = "tuesday"): JkbReveal {
  const record = readClaudeHandicapRecord(root, season, week, gameId);
  if (!record) throw new Error(`${gameId}: the JKB model stays hidden until the Claude handicap is frozen (no record at ${claudeHandicapPath(root, season, week, gameId)}).`);
  const path = join(previewPacketDirectory(root, season, week), `${gameId}.${label}.json`);
  const raw = JSON.parse(readFileSync(path, "utf8")) as { jkbModels?: Partial<GameContextJkbModels>; independentContext?: { identity?: { homeTeam?: string } } };
  const jkb = raw.jkbModels ?? {};
  const homeTeam = raw.independentContext?.identity?.homeTeam ?? "";
  const round1 = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
  const jkbHome = round1(jkb.projectedSpread?.homeLine);
  const jkbTotal = round1(jkb.projectedTotal?.line);
  const claudeHome = homeOrientedFairLine(record.fairSpread, homeTeam);
  return {
    gameId,
    claude: {
      verdict: record.verdict,
      preferredTeam: record.preferredTeam,
      preferredLine: record.preferredLine,
      fairSpread: record.fairSpread,
      projectedTotal: record.projectedTotal,
    },
    jkb: { projectedHomeLine: jkbHome, favoredTeam: jkb.projectedSpread?.favoredTeam ?? null, projectedTotal: jkbTotal, modelVersion: jkb.projectedSpread?.modelVersion ?? null },
    spreadDifference: jkbHome === null ? null : Math.round((claudeHome - jkbHome) * 10) / 10,
    totalDifference: jkbTotal === null ? null : Math.round((record.projectedTotal - jkbTotal) * 10) / 10,
  };
}

