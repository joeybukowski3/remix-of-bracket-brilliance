/**
 * NFL preview engine, Layer 2 -- the Claude handicap over frozen Tuesday packets.
 * Builds a real frozen packet from the LAC @ BUF fixture context in a temp root and
 * runs it through the shared v2 prompts and validators (no provider call, no network).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sanitizeGameContextPacketForBlindStageA } from "./nfl-ai-context-sanitizer";
import { footballContextHash } from "./nfl-full-game-context";
import { buildEvidenceAliasMap } from "./nfl-handicap-v2-evidence-aliases";
import { buildStageAV2Prompt, buildStageBV2Prompt } from "./nfl-handicap-v2-prompts";
import { buildHandicapV2Record } from "./nfl-handicap-v2-record";
import { buildSitePromptContext } from "./nfl-handicap-v2-site-context";
import { validateStageAV2, validateStageBV2 } from "./nfl-handicap-v2-validator";
import type { HandicapV2Record, StageAV2 } from "./nfl-handicap-v2-types";
import {
  buildJkbReveal,
  claudeHandicapPath,
  frozenMarketContext,
  gameFactsFromPacket,
  listClaudeHandicapRecords,
  listFrozenPacketGameIds,
  loadFrozenPacketForHandicap,
  mergeClaudeCardIntoPresentation,
  claudePublicCard,
  readClaudeHandicapRecord,
  rehydrateFrozenPacket,
  writeClaudeHandicapRecord,
  type FrozenPacketForHandicap,
} from "./nfl-claude-handicap";
import { stageARaw, stageBRaw, V2_GAME_ID, V2_PACKET } from "./__fixtures__/nfl-handicap-v2-fixtures";
import type { NflAiHandicapPresentation } from "../../src/lib/nfl/aiHandicapPresentation";

const SEASON = 2026;
const WEEK = 3;
const NOW = new Date("2026-09-25T12:00:00.000Z");
const ALIASES = buildEvidenceAliasMap([], "grok");

let root: string;

function writeFrozenPacket(dir: string): void {
  const path = join(dir, "data/nfl/preview-packets/2026/week-03", `${V2_GAME_ID}.tuesday.json`);
  mkdirSync(dirname(path), { recursive: true });
  const packet = {
    schemaVersion: "nfl-preview-packet-v1",
    label: "tuesday",
    gameId: V2_GAME_ID,
    season: SEASON,
    week: WEEK,
    kickoffUtc: V2_PACKET.schedule.kickoffUtc,
    frozenAt: "2026-09-22T12:00:00.000Z",
    footballContextHash: footballContextHash(V2_PACKET),
    independentContext: sanitizeGameContextPacketForBlindStageA(V2_PACKET),
    preview: { note: "layer 1 sections" },
    market: V2_PACKET.market,
    jkbModels: { revealOnlyAfterPicksFrozen: true, ...V2_PACKET.jkbModels },
    provenance: {},
  };
  writeFileSync(path, JSON.stringify(packet), "utf8");
}

/** Claude has no external evidence: the fixture's evidence-backed driver and injury paragraph are dropped. */
function claudeStageA(): Record<string, unknown> {
  const raw = stageARaw("grok");
  return { ...raw, model: "claude", keyDrivers: (raw.keyDrivers as { evidenceRefs: string[] }[]).filter((d) => d.evidenceRefs.length === 0).concat([
    { summary: "Buffalo's offense is producing a strong EPA per play at home through two games, which supports a comfortable Bills margin.", factRefs: ["teamForm.home.seasonToDate.efficiency.offense.epaPerPlay"], evidenceRefs: [] } as never,
  ]) };
}

function claudeStageB(): Record<string, unknown> {
  return { ...stageBRaw("grok", { injuryParagraph: null, evidenceRefs: [] }), model: "claude" };
}

function lockStageA(packet: FrozenPacketForHandicap): StageAV2 {
  const full = rehydrateFrozenPacket(packet);
  const game = gameFactsFromPacket(packet);
  const result = validateStageAV2(claudeStageA(), { model: "claude", gameId: V2_GAME_ID, generatedAt: NOW.toISOString(), contextHash: packet.footballContextHash, homeTeam: game.homeTeam, awayTeam: game.awayTeam, contextPacket: full, allEvidenceRecords: [] });
  if (!result.ok) throw new Error(result.reasons.join("\n"));
  return result.analysis;
}

function freezeRecord(packet: FrozenPacketForHandicap): HandicapV2Record {
  const lockedStageA = lockStageA(packet);
  const full = rehydrateFrozenPacket(packet);
  const market = frozenMarketContext(packet)!;
  const result = validateStageBV2(claudeStageB(), { model: "claude", gameId: V2_GAME_ID, generatedAt: NOW.toISOString(), contextHash: packet.footballContextHash, game: gameFactsFromPacket(packet), lockedStageA, market, contextPacket: full, allEvidenceRecords: [], localAvailabilityCurrent: buildSitePromptContext(full, NOW).availability.status === "current" });
  if (!result.ok) throw new Error(result.reasons.join("\n"));
  return buildHandicapV2Record({ stageA: lockedStageA, stageB: result.analysis, market, evidenceRecords: [], researchMode: "site-only" });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "claude-handicap-"));
  writeFrozenPacket(root);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("frozen packet loading keeps the JKB model hidden", () => {
  it("lists the week's packets and drops jkbModels on load", () => {
    expect(listFrozenPacketGameIds(root, SEASON, WEEK)).toEqual([V2_GAME_ID]);
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    expect("jkbModels" in packet).toBe(false);
    expect(JSON.stringify(packet)).not.toContain("jkb-power-number");
  });

  it("rehydrating then re-sanitizing reproduces the frozen independent context exactly", () => {
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    expect(sanitizeGameContextPacketForBlindStageA(rehydrateFrozenPacket(packet))).toEqual(packet.independentContext);
    expect(rehydrateFrozenPacket(packet).jkbModels.projectedSpread.homeLine).toBeNull();
  });

  it("neither prompt contains a JKB model number; Stage A has no market either", () => {
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    const full = rehydrateFrozenPacket(packet);
    const game = gameFactsFromPacket(packet);
    const site = buildSitePromptContext(full, NOW);
    const stageA = buildStageAV2Prompt({ provider: "claude", game, packet: full, evidenceLines: [], evidenceAliases: ALIASES, site });
    const stageB = buildStageBV2Prompt({ provider: "claude", game, packet: full, lockedStageA: lockStageA(packet), market: frozenMarketContext(packet)!, evidenceLines: [], evidenceAliases: ALIASES, site });
    for (const prompt of [stageA, stageB]) {
      expect(prompt).not.toMatch(/13\.1|47\.7|jkb-power-number|jkb-nfl-total/);
      expect(prompt).toContain('"model": "claude"');
    }
    expect(stageA).not.toContain("DraftKings");
    expect(stageB).toMatch(/-7/);
  });
});

describe("validation and the write-once store", () => {
  it("the existing v2 validators accept a Claude handicap and the frozen market is the Tuesday line", () => {
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    const record = freezeRecord(packet);
    expect(record.provider).toBe("claude");
    expect(record.researchMode).toBe("site-only");
    expect(record.marketSpread).toMatchObject({ homeLine: -7, asOf: "2026-09-22T12:00:00.000Z" });
    expect(record.preferredLine).toBe(-7);
  });

  it("rejects any evidence reference from Claude", () => {
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    const raw = claudeStageA();
    (raw.keyDrivers as { evidenceRefs: string[] }[])[0].evidenceRefs = ["E1"];
    const full = rehydrateFrozenPacket(packet);
    const result = validateStageAV2(raw, { model: "claude", gameId: V2_GAME_ID, generatedAt: NOW.toISOString(), contextHash: packet.footballContextHash, homeTeam: "buf", awayTeam: "lac", contextPacket: full, allEvidenceRecords: [] });
    expect(result.ok).toBe(false);
  });

  it("writes once, never overwrites, and reads the record back", () => {
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    const record = freezeRecord(packet);
    const path = writeClaudeHandicapRecord(root, SEASON, WEEK, record);
    expect(path).toBe(claudeHandicapPath(root, SEASON, WEEK, V2_GAME_ID));
    expect(() => writeClaudeHandicapRecord(root, SEASON, WEEK, record)).toThrow(/overwrite/);
    expect(readClaudeHandicapRecord(root, SEASON, WEEK, V2_GAME_ID)?.verdict).toBe(record.verdict);
    expect(listClaudeHandicapRecords(root, SEASON)).toHaveLength(1);
    expect(() => writeClaudeHandicapRecord(root, SEASON, WEEK, { ...record, provider: "grok" })).toThrow(/Claude handicap/);
  });
});

describe("JKB reveal", () => {
  it("is refused until the pick is frozen, then compares both projections", () => {
    expect(() => buildJkbReveal(root, SEASON, WEEK, V2_GAME_ID)).toThrow(/hidden until/);
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    writeClaudeHandicapRecord(root, SEASON, WEEK, freezeRecord(packet));
    const reveal = buildJkbReveal(root, SEASON, WEEK, V2_GAME_ID);
    expect(reveal.jkb.projectedHomeLine).toBeCloseTo(-13.1, 1);
    // Claude BUF -7.5 vs JKB BUF -13.1 (home lines): -7.5 - -13.1 = 5.6
    expect(reveal.spreadDifference).toBeCloseTo(5.6, 1);
    expect(reveal.totalDifference).toBeCloseTo(50 - 47.7, 1);
  });
});

describe("public artifact merge", () => {
  it("sets only handicapV2.claude and keeps every other provider card", () => {
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    const card = claudePublicCard(freezeRecord(packet));
    const existing = JSON.parse(readFileSync(join(__dirname, "../../public/data/nfl/2026/ai-handicaps/2026_03_LAC_BUF.json"), "utf8")) as NflAiHandicapPresentation;
    const merged = mergeClaudeCardIntoPresentation(existing, card, { gameId: V2_GAME_ID, season: SEASON, week: WEEK, kickoff: packet.kickoffUtc, homeTeam: "buf", awayTeam: "lac" }, NOW);
    expect(merged.handicapV2?.grokowski).toEqual(existing.handicapV2?.grokowski);
    expect(merged.handicapV2?.chattyIce).toEqual(existing.handicapV2?.chattyIce);
    expect(merged.handicappers).toEqual(existing.handicappers);
    expect(merged.handicapV2?.claude?.displayName).toBe("Claude");
    expect(merged.handicapV2?.claude?.provider).toBe("claude");
  });

  it("builds a fresh artifact with unavailable v1 cards when none exists", () => {
    const packet = loadFrozenPacketForHandicap(root, SEASON, WEEK, V2_GAME_ID);
    const merged = mergeClaudeCardIntoPresentation(null, claudePublicCard(freezeRecord(packet)), { gameId: V2_GAME_ID, season: SEASON, week: WEEK, kickoff: packet.kickoffUtc, homeTeam: "buf", awayTeam: "lac" }, NOW);
    expect(merged.handicappers.grokowski.status).toBe("analysis_unavailable");
    expect(merged.handicapV2).toMatchObject({ grokowski: null, chattyIce: null });
  });
});
