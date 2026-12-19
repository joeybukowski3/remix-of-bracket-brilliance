// Loads the NFL schedule, market and prop snapshots the chat resolves against.
// Reads the deployed public/data files from disk; falls back to fetching them from the
// site's own origin if the function bundle does not include them.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ChatData, GameRow, MarketRow, TdPropRow, TeamRow, YardagePropRow } from "./types.js";

const SEASON = 2026;
const CACHE_TTL_MS = 5 * 60 * 1000;

const FILES = {
  teams: "data/nfl/teams.json",
  games: `data/nfl/${SEASON}/games.json`,
  market: "data/nfl/matchup-market.json",
  yardage: "data/nfl/nfl-yardage-market.json",
  td: "data/nfl/nfl-anytime-td-market.json",
} as const;

let cache: { data: ChatData; at: number } | null = null;

async function loadJson(relPath: string, origin: string | null): Promise<unknown> {
  try {
    const text = await readFile(path.join(process.cwd(), "public", relPath), "utf8");
    return JSON.parse(text);
  } catch (diskError) {
    if (!origin) throw diskError;
    const response = await fetch(`${origin}/${relPath}`, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`${relPath} HTTP ${response.status}`);
    return response.json();
  }
}

type Raw = Record<string, unknown>;

export function buildChatData(raw: { teams: unknown; games: unknown; market: unknown; yardage: unknown; td: unknown }): ChatData {
  const teamsRaw = (raw.teams as Raw)?.teams;
  const gamesRaw = (raw.games as Raw)?.games;
  const marketRaw = (raw.market as Raw)?.currentMarket;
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
