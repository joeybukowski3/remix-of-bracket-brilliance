/**
 * NFL preview engine, Layer 1 -- the weekly deterministic preview packets.
 *
 * For every not-yet-kicked-off game of the target week this script:
 *   1. builds the existing game context packet (loadFreshGameContextPacket) and
 *      runs the existing packet validators -- a game that fails is held, the
 *      rest of the slate continues;
 *   2. adds the Layer 1 preview sections: home/away + straight-up/ATS splits,
 *      last-5 form with opponents' records, rest, line movement with key
 *      numbers, and NWS kickoff weather;
 *   3. writes a WRITE-ONCE packet to
 *      data/nfl/preview-packets/<season>/week-<NN>/<gameId>.<label>.json
 *      (an existing file is never overwritten -- that is the frozen Tuesday
 *      snapshot the Layer 2 handicap reads);
 *   4. merges the pick-free public view into
 *      public/data/nfl/<season>/preview-context.json for the matchup pages.
 *
 * The packet keeps the JKB model section apart (`jkbModels`, flagged
 * revealOnlyAfterPicksFrozen) from the independent inputs, and the preview
 * sections are NOT part of NflGameContextPacket, so footballContextHash and the
 * AI Picks v2 planner are unaffected. No paid API is called.
 *
 * Usage:
 *   npx tsx scripts/build-nfl-preview-packets.ts [--season=2026] [--week=15] [--game=<id>]
 *       [--label=tuesday] [--dry-run] [--no-weather] [--now=<ISO>]
 *   --dry-run builds and validates everything and writes nothing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildPreviewLineMovement,
  buildPreviewRest,
  buildPreviewTeamForm,
  buildPreviewTeamSplits,
  closingSpreadFromHistory,
  footballContextHash,
  type GamesArtifact,
  type PreviewLineHistory,
  type PreviewResultRow,
  type TeamsArtifact,
} from "./lib/nfl-full-game-context";
import { loadFreshGameContextPacket } from "./lib/nfl-full-game-context-loader";
import { validateGameContextPacket } from "./lib/nfl-game-context-validators";
import { sanitizeGameContextPacketForBlindStageA } from "./lib/nfl-ai-context-sanitizer";
import { fetchKickoffWeather, type FetchLike } from "./lib/nfl-weather-nws";
import { resolveCurrentWeekDetailed } from "./lib/nfl-current-week.mjs";
import { toBettingLinesGameToken } from "../src/lib/nfl/bettingLinesView";
import {
  NFL_PREVIEW_CONTEXT_SCHEMA_VERSION,
  isNflPreviewContextArtifact,
  type NflPreviewContextArtifact,
  type PreviewGameContext,
  type PreviewWeather,
} from "../src/lib/nfl/previewContext";

export const NFL_PREVIEW_PACKET_SCHEMA_VERSION = "nfl-preview-packet-v1" as const;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

type Args = { season: number; week: number | null; gameId: string | null; label: string; dryRun: boolean; weather: boolean; now: Date };

function parseArgs(argv: string[]): Args {
  const get = (name: string) => argv.map((a) => new RegExp(`^--${name}=(.+)$`).exec(a)).find(Boolean)?.[1] ?? null;
  const label = get("label") ?? "tuesday";
  if (!/^[a-z0-9-]+$/.test(label)) throw new Error(`Invalid --label "${label}" (lowercase letters, digits, dashes).`);
  return {
    season: Number(get("season") ?? 2026),
    week: get("week") ? Number(get("week")) : null,
    gameId: get("game"),
    label,
    dryRun: argv.includes("--dry-run"),
    weather: !argv.includes("--no-weather"),
    now: get("now") ? new Date(get("now")!) : new Date(),
  };
}

function readJson<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : null;
}

export function previewPacketPath(root: string, season: number, week: number, gameId: string, label: string): string {
  return join(root, "data/nfl/preview-packets", String(season), `week-${String(week).padStart(2, "0")}`, `${gameId}.${label}.json`);
}

/** Write-once: returns false (and writes nothing) when the file already exists. */
export function writeOnce(path: string, value: unknown): boolean {
  if (existsSync(path)) return false;
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const gamesPath = join(ROOT, `public/data/nfl/${args.season}/games.json`);
  const games = readJson<GamesArtifact>(gamesPath);
  const teams = readJson<TeamsArtifact>(join(ROOT, "public/data/nfl/teams.json"));
  const resultsFile = readJson<{ results: PreviewResultRow[]; _meta?: { generatedAt?: string } }>(join(ROOT, `public/data/nfl/${args.season}/results.json`));
  if (!games || !teams || !resultsFile) throw new Error("games.json, teams.json and results.json are required.");

  const week = args.week ?? resolveCurrentWeekDetailed(games.games, { now: args.now }).week;
  if (week == null) {
    console.log("No current NFL week (season over or schedule stale); nothing to build.");
    return;
  }

  const nowMs = args.now.getTime();
  const targets = games.games.filter(
    (g) =>
      g.season === args.season &&
      g.week === week &&
      (args.gameId == null || g.gameId === args.gameId) &&
      Date.parse(g.dateUtc) > nowMs,
  );
  console.log(`Season ${args.season} week ${week}: ${targets.length} upcoming game(s)${args.dryRun ? " [dry run]" : ""}.`);

  // Closing (last observed pre-kickoff) spreads for every completed game, read once.
  const closingHomeLines = new Map<string, number | null>();
  for (const g of games.games) {
    if (g.season !== args.season) continue;
    const history = readJson<PreviewLineHistory>(
      join(ROOT, `public/data/market/betting-lines-history/nfl/${toBettingLinesGameToken(g.gameId)}.json`),
    );
    closingHomeLines.set(g.gameId, closingSpreadFromHistory(history)?.homeLine ?? null);
  }

  const fetchImpl = globalThis.fetch as unknown as FetchLike;
  const publicPath = join(ROOT, `public/data/nfl/${args.season}/preview-context.json`);
  const existingPublic = readJson<unknown>(publicPath);
  const publicArtifact: NflPreviewContextArtifact = isNflPreviewContextArtifact(existingPublic)
    ? existingPublic
    : { schemaVersion: NFL_PREVIEW_CONTEXT_SCHEMA_VERSION, season: args.season, generatedAt: args.now.toISOString(), games: {} };

  const failures: { gameId: string; reason: string }[] = [];
  let written = 0;
  let frozenAlready = 0;

  for (const game of targets) {
    try {
      const loaded = loadFreshGameContextPacket({ root: ROOT, gameId: game.gameId, season: args.season, week, now: () => args.now });
      if (loaded.result.status !== "ok") {
        failures.push({ gameId: game.gameId, reason: `context: ${loaded.result.reason}` });
        continue;
      }
      const packet = loaded.result.packet;
      const errors = validateGameContextPacket(packet, teams).filter((i) => i.severity === "error");
      if (errors.length) {
        failures.push({ gameId: game.gameId, reason: errors.map((e) => `${e.code}: ${e.message}`).join("; ") });
        continue;
      }

      const teamInput = { season: args.season, beforeKickoffUtc: game.dateUtc, games: games.games, results: resultsFile.results, closingHomeLines };
      const home = packet.identity.homeTeam;
      const away = packet.identity.awayTeam;
      const homeTeamRow = teams.teams.find((t) => t.abbr === home) as (TeamsArtifact["teams"][number] & { latitude?: number; longitude?: number }) | undefined;
      const weather: PreviewWeather = args.weather
        ? await fetchKickoffWeather({
            stadium: game.stadium,
            neutralSite: Boolean(game.neutralSite),
            isDomeFlag: game.isDome,
            latitude: homeTeamRow?.latitude ?? null,
            longitude: homeTeamRow?.longitude ?? null,
            kickoffUtc: game.dateUtc,
            now: args.now,
            fetchImpl,
          })
        : { status: "unavailable", roof: "unknown", reason: "Weather lookup skipped (--no-weather).", retrievedAt: null };

      const preview = {
        splits: { home: buildPreviewTeamSplits({ ...teamInput, team: home }), away: buildPreviewTeamSplits({ ...teamInput, team: away }) },
        form: { home: buildPreviewTeamForm({ ...teamInput, team: home }), away: buildPreviewTeamForm({ ...teamInput, team: away }) },
        rest: buildPreviewRest(packet.schedule, packet.situational),
        lineMovement: buildPreviewLineMovement(packet.market),
        weather,
      };

      const packetPath = previewPacketPath(ROOT, args.season, week, game.gameId, args.label);
      const frozenAt = args.now.toISOString();
      const previewPacket = {
        schemaVersion: NFL_PREVIEW_PACKET_SCHEMA_VERSION,
        label: args.label,
        gameId: game.gameId,
        season: args.season,
        week,
        kickoffUtc: game.dateUtc,
        frozenAt,
        footballContextHash: footballContextHash(packet),
        /** Inputs for the independent handicap: no market, no JKB model opinion. */
        independentContext: sanitizeGameContextPacketForBlindStageA(packet),
        preview,
        /** Shown to the handicapper only for the bet decision, after the independent projection is written. */
        market: packet.market,
        /** Revealed only after the independent picks are frozen (handoff rule 18). */
        jkbModels: { revealOnlyAfterPicksFrozen: true, ...packet.jkbModels },
        provenance: {
          ...packet.provenance,
          previewSources: [
            { label: "results", path: `public/data/nfl/${args.season}/results.json`, generatedAt: resultsFile._meta?.generatedAt ?? null },
            { label: "betting-lines-history", path: "public/data/market/betting-lines-history/nfl/", generatedAt: null },
            ...(weather.status === "forecast" ? [{ label: "nws-hourly-forecast", path: weather.sourceUrl, generatedAt: weather.forecastUpdatedAt }] : []),
          ],
        },
      };

      let packetFrozenAt: string | null = null;
      if (args.dryRun) {
        console.log(`  [dry run] ${game.gameId}: built; would write ${packetPath.replace(`${ROOT}/`, "")}`);
      } else if (writeOnce(packetPath, previewPacket)) {
        written += 1;
        packetFrozenAt = frozenAt;
        console.log(`  ${game.gameId}: frozen -> ${packetPath.replace(`${ROOT}/`, "")}`);
      } else {
        frozenAlready += 1;
        packetFrozenAt = readJson<{ frozenAt?: string }>(packetPath)?.frozenAt ?? null;
        console.log(`  ${game.gameId}: already frozen (${packetFrozenAt}); packet left unchanged.`);
      }

      const entry: PreviewGameContext = {
        gameId: game.gameId,
        season: args.season,
        week,
        homeTeam: home,
        awayTeam: away,
        kickoffUtc: game.dateUtc,
        builtAt: frozenAt,
        packetFrozenAt,
        ...preview,
        sources: previewPacket.provenance.previewSources,
      };
      publicArtifact.games[game.gameId] = entry;
    } catch (error) {
      failures.push({ gameId: game.gameId, reason: (error as Error).message });
    }
  }

  publicArtifact.generatedAt = args.now.toISOString();
  if (!args.dryRun && targets.length - failures.length > 0) {
    writeFileSync(publicPath, `${JSON.stringify(publicArtifact, null, 2)}\n`);
    console.log(`Updated public/data/nfl/${args.season}/preview-context.json`);
  }

  console.log(`Done: ${written} frozen, ${frozenAlready} already frozen, ${failures.length} held.`);
  for (const f of failures) console.log(`::warning::Preview packet held for ${f.gameId}: ${f.reason}`);
  if (targets.length > 0 && failures.length === targets.length) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
