// Loads the NFL schedule, market and prop snapshots the chat resolves against.
// Reads the deployed public/data files from disk; falls back to fetching them from the
// site's own origin if the function bundle does not include them.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ChatData, GameRow, MarketRow, TdPropRow, TeamRow, YardagePropRow } from "./types.js";

const SEASON = 2026;
const CACHE_TTL_MS = 5 * 60 * 1000;

// Each disk path is a top-level constant written out in full so Vercel's file tracer
// bundles only these five files. A computed path makes it bundle all of public/ (366 MB),
// and a path built inside a function is not traced at all (checked with @vercel/nft).
const TEAMS_PATH = path.join(process.cwd(), "public/data/nfl/teams.json");
const GAMES_PATH = path.join(process.cwd(), "public/data/nfl/2026/games.json");
const MARKET_PATH = path.join(process.cwd(), "public/data/nfl/matchup-market.json");
const YARDAGE_PATH = path.join(process.cwd(), "public/data/nfl/nfl-yardage-market.json");
const TD_PATH = path.join(process.cwd(), "public/data/nfl/nfl-anytime-td-market.json");

const FILES = {
  teams: { url: "data/nfl/teams.json", disk: TEAMS_PATH },
  games: { url: `data/nfl/${SEASON}/games.json`, disk: GAMES_PATH },
  market: { url: "data/nfl/matchup-market.json", disk: MARKET_PATH },
  yardage: { url: "data/nfl/nfl-yardage-market.json", disk: YARDAGE_PATH },
  td: { url: "data/nfl/nfl-anytime-td-market.json", disk: TD_PATH },
} as const;

let cache: { data: ChatData; at: number } | null = null;

async function loadJson(file: { url: string; disk: string }, origin: string | null): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file.disk, "utf8"));
  } catch (diskError) {
    if (!origin) throw diskError;
    const response = await fetch(`${origin}/${file.url}`, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`${file.url} HTTP ${response.status}`);
    return response.json();
  }
}

type Raw = Record<string, unknown>;

export function buildChatData(raw: { teams: unknown; games: unknown; market: unknown; yardage: unknown; td: unknown }): ChatData {
  const teamsRaw = (raw.teams as Raw)?.teams;
  const gamesRaw = (raw.games as Raw)?.games;
  const marketRaw = (raw.market as Raw)?.currentMarket;
  const marketAsOf = ((raw.market as Raw)?.provenance as Raw | undefined)?.retrievedAt;
  const yardageRaw = (raw.yardage as Raw)?.canonical;
  const tdRaw = (raw.td as Raw)?.canonical;
  return {
    teams: Array.isArray(teamsRaw) ? (teamsRaw as TeamRow[]) : [],
    games: Array.isArray(gamesRaw) ? (gamesRaw as GameRow[]) : [],
    market: marketRaw && typeof marketRaw === "object" ? (marketRaw as Record<string, MarketRow>) : {},
    yardageProps:
      yardageRaw && typeof yardageRaw === "object"
        ? (yardageRaw as ChatData["yardageProps"])
        : {},
    tdProps: tdRaw && typeof tdRaw === "object" && !Array.isArray(tdRaw) ? (tdRaw as Record<string, TdPropRow>) : {},
    marketAsOf: typeof marketAsOf === "string" ? marketAsOf : null,
  };
}

export async function loadChatData(origin: string | null, now = Date.now()): Promise<ChatData> {
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.data;
  const [teams, games, market, yardage, td] = await Promise.all([
    loadJson(FILES.teams, origin),
    loadJson(FILES.games, origin),
    loadJson(FILES.market, origin),
    loadJson(FILES.yardage, origin).catch(() => null),
    loadJson(FILES.td, origin).catch(() => null),
  ]);
  const data = buildChatData({ teams, games, market, yardage, td });
  cache = { data, at: now };
  return data;
}

export type { YardagePropRow };
