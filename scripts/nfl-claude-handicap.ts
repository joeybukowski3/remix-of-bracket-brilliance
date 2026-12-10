/**
 * NFL preview engine, Layer 2 -- the CLI the weekly Claude scheduled task runs
 * (docs/features/nfl-preview-engine.md, "Layer 2"). Free and offline: it makes
 * no model call, no paid API call and no network request. Claude, the session
 * running it, is the handicapper; this script supplies the prompts and runs the
 * existing AI Picks v2 validators on what Claude writes.
 *
 *   npx tsx scripts/nfl-claude-handicap.ts list    --week=15
 *   npx tsx scripts/nfl-claude-handicap.ts stage-a --week=15 --game=2026_15_X_Y
 *        prints the market-blind Stage A prompt (no market, no JKB model)
 *   npx tsx scripts/nfl-claude-handicap.ts lock-a  --week=15 --game=... --file=stage-a.json
 *        validates Stage A, LOCKS it (it can no longer change), prints the Stage B prompt with the frozen market
 *   npx tsx scripts/nfl-claude-handicap.ts freeze  --week=15 --game=... --file=stage-b.json
 *        validates Stage B, writes the write-once record and sets handicapV2.claude on the public artifact
 *   npx tsx scripts/nfl-claude-handicap.ts reveal  --week=15 --game=...
 *        the JKB model next to the frozen pick; refused until the record exists
 *   npx tsx scripts/nfl-claude-handicap.ts summary --week=15
 *        markdown for the weekly PR body (picks, then the JKB reveal for frozen games only)
 *
 * Options: --season (default 2026), --work-dir (default /tmp/jkb-claude-handicap; locked Stage A files),
 * --now (ISO time, tests only), --dry-run (freeze: validate and print, write nothing).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auditStageAPromptForMarketPricing, sanitizeGameContextPacketForBlindStageA } from "./lib/nfl-ai-context-sanitizer";
import { buildEvidenceAliasMap, resolveStageAEvidenceAliases, resolveStageBEvidenceAliases } from "./lib/nfl-handicap-v2-evidence-aliases";
import { buildStageAV2Prompt, buildStageBV2Prompt } from "./lib/nfl-handicap-v2-prompts";
import { buildHandicapV2Record } from "./lib/nfl-handicap-v2-record";
import { buildSitePromptContext } from "./lib/nfl-handicap-v2-site-context";
import type { StageAV2 } from "./lib/nfl-handicap-v2-types";
import { validateStageAV2, validateStageBV2 } from "./lib/nfl-handicap-v2-validator";
import {
  CLAUDE_HANDICAP_PROVIDER,
  assertPregame,
  buildJkbReveal,
  claudeHandicapPath,
  claudePublicCard,
  frozenMarketContext,
  gameFactsFromPacket,
  listFrozenPacketGameIds,
  loadFrozenPacketForHandicap,
  mergeClaudeCardIntoPresentation,
  readClaudeHandicapRecord,
  rehydrateFrozenPacket,
  weekDir,
  writeClaudeHandicapRecord,
  type FrozenPacketForHandicap,
  type JkbReveal,
} from "./lib/nfl-claude-handicap";
import { nflAiHandicapArtifactPath, type NflAiHandicapPresentation } from "../src/lib/nfl/aiHandicapPresentation";
import { formatSignedLine } from "./lib/nfl-handicap-v2-market";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** The Claude handicap cites no external evidence: an empty alias map (the model argument is irrelevant for an empty set). */
const EMPTY_ALIASES = buildEvidenceAliasMap([], "grok");

type Args = { command: string; season: number; week: number; gameId: string | null; file: string | null; workDir: string; now: Date; dryRun: boolean };

function parseArgs(argv: string[]): Args {
  const get = (name: string) => argv.map((a) => new RegExp(`^--${name}=(.+)$`).exec(a)).find(Boolean)?.[1] ?? null;
  const week = Number(get("week"));
  if (!Number.isInteger(week) || week < 1 || week > 22) throw new Error("--week=<1-22> is required.");
  const gameId = get("game");
  if (gameId && !/^\d{4}_\d{2}_[A-Z]{2,3}_[A-Z]{2,3}$/.test(gameId)) throw new Error(`Invalid --game "${gameId}".`);
  return {
    command: argv.find((a) => !a.startsWith("--")) ?? "",
    season: Number(get("season") ?? 2026),
    week,
    gameId,
    file: get("file"),
    workDir: get("work-dir") ?? "/tmp/jkb-claude-handicap",
    now: get("now") ? new Date(get("now")!) : new Date(),
    dryRun: argv.includes("--dry-run"),
  };
}

function requireGame(args: Args): string {
  if (!args.gameId) throw new Error("--game=<gameId> is required.");
  return args.gameId;
}

function lockedStageAPath(args: Args, gameId: string): string {
  return join(args.workDir, String(args.season), weekDir(args.week), `${gameId}.stage-a.locked.json`);
}

function readProposal(file: string | null): unknown {
  if (!file) throw new Error("--file=<path to the JSON you wrote> is required.");
  const text = readFileSync(file, "utf8").trim();
  // Tolerate a markdown code fence around the object; anything else must be plain JSON.
  const unfenced = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(unfenced);
}

function fail(lines: string[]): never {
  for (const line of lines) console.error(line);
  process.exit(1);
}

/** The frozen packet for one game, pregame and not yet handicapped. */
function openGame(args: Args, gameId: string): FrozenPacketForHandicap {
  if (readClaudeHandicapRecord(ROOT, args.season, args.week, gameId) || existsSync(claudeHandicapPath(ROOT, args.season, args.week, gameId))) {
    fail([`${gameId}: already frozen at ${claudeHandicapPath(ROOT, args.season, args.week, gameId)}; a frozen pick is never replaced.`]);
  }
  const packet = loadFrozenPacketForHandicap(ROOT, args.season, args.week, gameId);
  assertPregame(packet, args.now);
  return packet;
}

function stageBPrompt(packet: FrozenPacketForHandicap, lockedStageA: StageAV2, now: Date): string {
  const market = frozenMarketContext(packet);
  if (!market) fail([`${packet.gameId}: the frozen packet has no usable spread; Stage B cannot run. Skip this game.`]);
  const full = rehydrateFrozenPacket(packet);
  return buildStageBV2Prompt({ provider: CLAUDE_HANDICAP_PROVIDER, game: gameFactsFromPacket(packet), packet: full, lockedStageA, market, evidenceLines: [], evidenceAliases: EMPTY_ALIASES, site: buildSitePromptContext(full, now) });
}

function cmdList(args: Args): void {
  const ids = listFrozenPacketGameIds(ROOT, args.season, args.week);
  if (ids.length === 0) {
    console.log(`No frozen Tuesday packets for ${args.season} week ${args.week}.`);
    return;
  }
  for (const id of ids) {
    const packet = loadFrozenPacketForHandicap(ROOT, args.season, args.week, id);
    const frozen = existsSync(claudeHandicapPath(ROOT, args.season, args.week, id));
    const locked = existsSync(lockedStageAPath(args, id));
    const started = args.now.getTime() >= new Date(packet.kickoffUtc).getTime();
    const status = frozen ? "frozen" : started ? "kicked-off (skip)" : !frozenMarketContext(packet) ? "no-spread (skip)" : locked ? "stage-a-locked" : "todo";
    console.log(`${id}\tkickoff ${packet.kickoffUtc}\t${status}`);
  }
}

function cmdStageA(args: Args): void {
  const gameId = requireGame(args);
  const packet = openGame(args, gameId);
  if (existsSync(lockedStageAPath(args, gameId))) fail([`${gameId}: Stage A is already locked; run freeze with your Stage B JSON. Stage A cannot be revised.`]);
  const full = rehydrateFrozenPacket(packet);
  const prompt = buildStageAV2Prompt({ provider: CLAUDE_HANDICAP_PROVIDER, game: gameFactsFromPacket(packet), packet: full, evidenceLines: [], evidenceAliases: EMPTY_ALIASES, site: buildSitePromptContext(full, args.now) });
  const audit = auditStageAPromptForMarketPricing(prompt, sanitizeGameContextPacketForBlindStageA(full), []);
  if (!audit.pass) fail([`${gameId}: Stage A market-blindness audit failed; not showing the prompt.`, ...audit.findings.map((f) => `  - ${f.matched}: ${f.snippet}`)]);
  console.log(prompt);
}

function cmdLockA(args: Args): void {
  const gameId = requireGame(args);
  const packet = openGame(args, gameId);
  const lockPath = lockedStageAPath(args, gameId);
  if (existsSync(lockPath)) fail([`${gameId}: Stage A is already locked at ${lockPath}.`]);
  const full = rehydrateFrozenPacket(packet);
  const game = gameFactsFromPacket(packet);
  const resolved = resolveStageAEvidenceAliases(readProposal(args.file), EMPTY_ALIASES);
  const result = !resolved.ok
    ? resolved
    : validateStageAV2(resolved.raw, { model: CLAUDE_HANDICAP_PROVIDER, gameId, generatedAt: args.now.toISOString(), contextHash: packet.footballContextHash, homeTeam: game.homeTeam, awayTeam: game.awayTeam, contextPacket: full, allEvidenceRecords: [] });
  if (!result.ok) fail([`${gameId}: Stage A rejected by the v2 validator (Stage A is NOT locked; fix and retry):`, ...result.reasons.map((r) => `  - ${r}`)]);
  mkdirSync(dirname(lockPath), { recursive: true });
  writeFileSync(lockPath, `${JSON.stringify(result.analysis, null, 2)}\n`, { flag: "wx" });
  console.log(`# Stage A LOCKED for ${gameId} (${lockPath}). It can no longer change.\n`);
  console.log(stageBPrompt(packet, result.analysis, args.now));
}

function cmdFreeze(args: Args): void {
  const gameId = requireGame(args);
  const packet = openGame(args, gameId);
  const lockPath = lockedStageAPath(args, gameId);
  if (!existsSync(lockPath)) fail([`${gameId}: no locked Stage A at ${lockPath}; run stage-a and lock-a first.`]);
  const lockedStageA = JSON.parse(readFileSync(lockPath, "utf8")) as StageAV2;
  if (lockedStageA.gameId !== gameId || lockedStageA.contextHash !== packet.footballContextHash) fail([`${gameId}: the locked Stage A does not belong to this frozen packet.`]);
  const market = frozenMarketContext(packet);
  if (!market) fail([`${gameId}: the frozen packet has no usable spread.`]);
  const full = rehydrateFrozenPacket(packet);
  const game = gameFactsFromPacket(packet);
  const site = buildSitePromptContext(full, args.now);
  const resolved = resolveStageBEvidenceAliases(readProposal(args.file), EMPTY_ALIASES);
  const result = !resolved.ok
    ? resolved
    : validateStageBV2(resolved.raw, { model: CLAUDE_HANDICAP_PROVIDER, gameId, generatedAt: args.now.toISOString(), contextHash: packet.footballContextHash, game, lockedStageA, market, contextPacket: full, allEvidenceRecords: [], localAvailabilityCurrent: site.availability.status === "current" });
  if (!result.ok) fail([`${gameId}: Stage B rejected by the v2 validator (nothing written; fix and retry -- Stage A stays locked):`, ...result.reasons.map((r) => `  - ${r}`)]);
  const record = buildHandicapV2Record({ stageA: lockedStageA, stageB: result.analysis, market, evidenceRecords: [], researchMode: "site-only" });
  if (args.dryRun) {
    console.log(`[dry run] ${gameId}: valid. ${record.verdict} ${record.preferredTeam.toUpperCase()} ${formatSignedLine(record.preferredLine)} (${record.coverProbabilityPreferred}%). Nothing written.`);
    return;
  }
  const recordPath = writeClaudeHandicapRecord(ROOT, args.season, args.week, record);
  const artifactPath = join(ROOT, "public", nflAiHandicapArtifactPath(args.season, gameId));
  const existing = existsSync(artifactPath) ? (JSON.parse(readFileSync(artifactPath, "utf8")) as NflAiHandicapPresentation) : null;
  const merged = mergeClaudeCardIntoPresentation(
    existing,
    claudePublicCard(record),
    { gameId, season: args.season, week: args.week, kickoff: packet.kickoffUtc, homeTeam: game.homeTeam.toLowerCase(), awayTeam: game.awayTeam.toLowerCase() },
    args.now
  );
  mkdirSync(dirname(artifactPath), { recursive: true });
  writeFileSync(artifactPath, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  console.log(`${gameId}: FROZEN ${record.verdict} ${record.preferredTeam.toUpperCase()} ${formatSignedLine(record.preferredLine)} (${record.coverProbabilityPreferred}% to cover).`);
  console.log(`  record   ${recordPath.replace(`${ROOT}/`, "")}`);
  console.log(`  artifact ${artifactPath.replace(`${ROOT}/`, "")} (handicapV2.claude)`);
  for (const warning of record.warnings) console.log(`  warning: ${warning}`);
}

function formatReveal(r: JkbReveal): string {
  const jkbSpread = r.jkb.projectedHomeLine === null ? "n/a" : `${r.jkb.favoredTeam ?? "home"} line ${formatSignedLine(r.jkb.projectedHomeLine)} (home)`;
  return `${r.gameId}: Claude fair ${r.claude.fairSpread.team.toUpperCase()} ${formatSignedLine(r.claude.fairSpread.line)}, total ${r.claude.projectedTotal} | JKB ${jkbSpread}, total ${r.jkb.projectedTotal ?? "n/a"} | diff spread ${r.spreadDifference ?? "n/a"}, total ${r.totalDifference ?? "n/a"}`;
}

function cmdReveal(args: Args): void {
  console.log(formatReveal(buildJkbReveal(ROOT, args.season, args.week, requireGame(args))));
}

function cmdSummary(args: Args): void {
  const ids = listFrozenPacketGameIds(ROOT, args.season, args.week);
  const rows: string[] = [];
  const reveals: JkbReveal[] = [];
  const skipped: string[] = [];
  for (const id of ids) {
    const record = readClaudeHandicapRecord(ROOT, args.season, args.week, id);
    if (!record) {
      skipped.push(id);
      continue;
    }
    rows.push(`| ${id} | ${record.verdict} | ${record.preferredTeam.toUpperCase()} ${formatSignedLine(record.preferredLine)} | ${record.coverProbabilityPreferred}% | ${record.fairSpread.team.toUpperCase()} ${formatSignedLine(record.fairSpread.line)} | ${record.projectedTotal} | ${record.confidence} |`);
    reveals.push(buildJkbReveal(ROOT, args.season, args.week, id));
  }
  console.log(`### Claude handicap, ${args.season} week ${args.week}\n`);
  console.log("Market: the line frozen in each Tuesday preview packet.\n");
  console.log("| Game | Verdict | Side | Cover % | Fair spread | Proj. total | Confidence |\n|---|---|---|---|---|---|---|");
  console.log(rows.join("\n") || "| (none) | | | | | | |");
  if (skipped.length) console.log(`\nNot handicapped: ${skipped.join(", ")}`);
  console.log("\n### JKB model, revealed after the picks were frozen\n");
  console.log("| Game | Claude fair (home) | JKB projected (home) | Spread diff | Claude total | JKB total | Total diff |\n|---|---|---|---|---|---|---|");
  for (const r of reveals) {
    const claudeHome = r.spreadDifference !== null && r.jkb.projectedHomeLine !== null ? formatSignedLine(r.jkb.projectedHomeLine + r.spreadDifference) : "n/a";
    console.log(`| ${r.gameId} | ${claudeHome} | ${r.jkb.projectedHomeLine === null ? "n/a" : formatSignedLine(r.jkb.projectedHomeLine)} | ${r.spreadDifference ?? "n/a"} | ${r.claude.projectedTotal} | ${r.jkb.projectedTotal ?? "n/a"} | ${r.totalDifference ?? "n/a"} |`);
  }
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const commands: Record<string, (a: Args) => void> = { list: cmdList, "stage-a": cmdStageA, "lock-a": cmdLockA, freeze: cmdFreeze, reveal: cmdReveal, summary: cmdSummary };
  const run = commands[args.command];
  if (!run) fail([`Unknown command "${args.command}". Use one of: ${Object.keys(commands).join(", ")}.`]);
  run(args);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    fail([(error as Error).message]);
  }
}
