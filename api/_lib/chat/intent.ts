// Intent extraction: a cheap model pulls out words (teams, market, player, stat);
// a deterministic keyword parser is the fallback when the model is unavailable.
// Neither decides which game is meant -- resolve.ts does that against real data.

import { normalize, teamAliases } from "./resolve.js";
import type { ChatData, ChatIntent, ChatMarket, ChatSport, PropStat } from "./types.js";

export const DEFAULT_INTENT_MODEL = "claude-haiku-5-5";
const INTENT_TIMEOUT_MS = 6000;

const SPORT_PATTERNS: Array<[ChatSport, RegExp]> = [
  ["mlb", /\b(mlb|baseball|pitcher|innings?|home runs?)\b/],
  ["pga", /\b(pga|golf|golfer|masters|birdies?|top 10 finish)\b/],
  ["nba", /\b(nba|basketball|rebounds?|three pointers?)\b/],
  ["cfb", /\b(college football|cfb|ncaa)\b/],
  ["other", /\b(nhl|hockey|soccer|premier league|ufc|mma|tennis)\b/],
  ["nfl", /\b(nfl|football)\b/],
];

function detectSport(text: string): ChatSport | null {
  for (const [sport, re] of SPORT_PATTERNS) if (re.test(text)) return sport;
  return null;
}

function detectPropStat(text: string): PropStat | null {
  if (/\b(pass|passing|throw|throwing)\b/.test(text)) return "passingYards";
  if (/\b(rush|rushing|carries)\b/.test(text)) return "rushingYards";
  if (/\b(rec|receiving|catch|catches|receptions)\b/.test(text)) return "receivingYards";
  if (/\b(td|tds|touchdown|touchdowns|anytime|score a)\b/.test(text)) return "anytimeTd";
  return null;
}

export function detectMarket(text: string, hasPlayer: boolean): ChatMarket | null {
  if (hasPlayer) return "prop";
  if (/\b(prop|props)\b/.test(text)) return "prop";
  if (/\b(moneyline|money line|ml|straight up|outright)\b/.test(text)) return "moneyline";
  if (/\b(total|totals|over|under|o u|ou|points scored)\b/.test(text)) return "total";
  if (/\b(spread|side|sides|ats|cover|covers|line)\b/.test(text) || /[+-]\d+(\.5)?\b/.test(text)) return "spread";
  return null;
}

/** Team mentions found in the text, longest alias first, without double-counting overlaps. */
function detectTeams(raw: string, text: string, data: ChatData): string[] {
  const aliases = data.teams
    .flatMap((t) => teamAliases(t))
    .filter((a, i, arr) => arr.indexOf(a) === i)
    .sort((a, b) => b.length - a.length);
  let remaining = ` ${text} `;
  const found: string[] = [];
  for (const alias of aliases) {
    const needle = ` ${alias} `;
    if (remaining.includes(needle)) {
      found.push(alias);
      remaining = remaining.split(needle).join("   ");
    }
  }
  // Abbreviations only when typed in capitals ("DAL", "LAR"), so "no"/"ne" never match.
  for (const token of raw.match(/\b[A-Z]{2,3}\b/g) ?? []) {
    const t = token.toLowerCase();
    if (data.teams.some((team) => team.abbr === t || team.nflverseAbbr.toLowerCase() === t) && !found.includes(t)) {
      found.push(t);
    }
  }
  return found;
}

function detectPlayer(text: string, data: ChatData, propHint: boolean): string | null {
  const names = new Set<string>();
  for (const rows of Object.values(data.yardageProps)) for (const r of Object.values(rows ?? {})) names.add(r.playerName);
  for (const r of Object.values(data.tdProps)) names.add(r.playerName);
  const padded = ` ${text} `;
  const sorted = [...names].sort((a, b) => b.length - a.length);
  for (const name of sorted) {
    if (padded.includes(` ${normalize(name)} `)) return name;
  }
  if (!propHint) return null;
  for (const name of sorted) {
    const last = normalize(name).replace(/ (jr|sr|ii|iii|iv)$/, "").split(" ").slice(-1)[0];
    if (last.length >= 3 && padded.includes(` ${last} `)) return last;
  }
  return null;
}

/** Lineup wording only: "when does the game start" is not a fantasy question. */
export function isFantasyText(text: string): boolean {
  return (
    /\b(fantasy|ppr|flex|bench|lineup|sit|start sit|waivers?)\b/.test(text) ||
    /\b(should i|do i|would you|who to|to) start\b/.test(text) ||
    /^start .+ (or|over) .+/.test(text) ||
    // "Should I play the over" is a bet; "should I play Lamb or Nacua" is a lineup.
    (/\b(should i|do i|would you|who to) play\b/.test(text) && !detectMarket(text, false))
  );
}

export function parseIntentKeywords(message: string, data: ChatData): ChatIntent {
  const text = normalize(message);
  const sport = detectSport(text);
  const propStat = detectPropStat(text);
  const player = detectPlayer(text, data, propStat !== null || /\bprops?\b/.test(text));
  const teams = detectTeams(message, text, data);
  const market = detectMarket(text, player !== null);
  const refersToCurrentGame = /\b(this|that|the) game\b|\bhere\b|\bthis one\b/.test(text);
  const fantasy = isFantasyText(text);
  const offTopic =
    !fantasy &&
    !player && teams.length === 0 && !market && !refersToCurrentGame && !sport && !propStat;
  return { sport, teams, market, player, propStat: market === "prop" ? propStat : null, refersToCurrentGame, offTopic, fantasy };
}

const INTENT_TOOL = {
  name: "record_intent",
  description: "Record what the user is asking about. Extract only; never pick a game or a side.",
  input_schema: {
    type: "object",
    properties: {
      sport: { type: ["string", "null"], enum: ["nfl", "mlb", "pga", "nba", "cfb", "other", null] },
      teams: { type: "array", items: { type: "string" }, description: "Team names, nicknames or cities exactly as the user referred to them." },
      market: { type: ["string", "null"], enum: ["spread", "total", "moneyline", "prop", null], description: "'side' means spread; over/under on a game means total." },
      player: { type: ["string", "null"], description: "Player name as written, if a player prop." },
      propStat: { type: ["string", "null"], enum: ["passingYards", "rushingYards", "receivingYards", "anytimeTd", null] },
      refersToCurrentGame: { type: "boolean", description: "True for 'this game', 'here', etc." },
      offTopic: { type: "boolean", description: "True if not asking about a bet or a fantasy lineup (greeting, unrelated)." },
      fantasy: { type: "boolean", description: "True if asking who to start, sit, flex or bench in a fantasy football lineup, or which player scores more fantasy points. False for bets and props." },
      players: { type: "array", items: { type: "string" }, description: "If fantasy: every player named. Expand well-known nicknames (CMC = Christian McCaffrey) and fix obvious typos, but keep a bare surname as is if several players share it. Otherwise empty." },
      startCount: { type: "integer", description: "If fantasy: how many of the players the user can start. 1 unless stated." },
    },
    required: ["sport", "teams", "market", "player", "propStat", "refersToCurrentGame", "offTopic", "fantasy", "players", "startCount"],
  },
} as const;

const ENUMS = {
  sport: ["nfl", "mlb", "pga", "nba", "cfb", "other"],
  market: ["spread", "total", "moneyline", "prop"],
  propStat: ["passingYards", "rushingYards", "receivingYards", "anytimeTd"],
};

function pickEnum<T extends string>(value: unknown, allowed: readonly string[]): T | null {
  return typeof value === "string" && allowed.includes(value) ? (value as T) : null;
}

/** Validate untrusted model output into a ChatIntent, or null if unusable. */
export function coerceIntent(input: unknown): ChatIntent | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (!Array.isArray(o.teams)) return null;
  return {
    sport: pickEnum<ChatSport>(o.sport, ENUMS.sport),
    teams: o.teams.filter((t): t is string => typeof t === "string" && t.trim().length > 0).slice(0, 4),
    market: pickEnum<ChatMarket>(o.market, ENUMS.market),
    player: typeof o.player === "string" && o.player.trim() ? o.player.trim().slice(0, 60) : null,
    propStat: pickEnum<PropStat>(o.propStat, ENUMS.propStat),
    refersToCurrentGame: o.refersToCurrentGame === true,
    offTopic: o.offTopic === true,
    fantasy: o.fantasy === true,
    players: Array.isArray(o.players)
      ? o.players.filter((p): p is string => typeof p === "string" && p.trim().length > 0).map((p) => p.trim().slice(0, 60)).slice(0, 6)
      : undefined,
    startCount: Number.isInteger(o.startCount) && (o.startCount as number) > 0 ? (o.startCount as number) : 1,
  };
}

async function extractWithModel(message: string): Promise<ChatIntent | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), INTENT_TIMEOUT_MS);
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.CHAT_INTENT_MODEL || DEFAULT_INTENT_MODEL,
        max_tokens: 300,
        system:
          "You extract structured intent from a sports-betting or fantasy-football question. Do not answer it. " +
          "Copy team and player names as the user wrote them. Leave fields null when not stated.",
        tools: [INTENT_TOOL],
        tool_choice: { type: "tool", name: INTENT_TOOL.name },
        messages: [{ role: "user", content: message }],
      }),
    });
    if (!response.ok) {
      console.error(`[chat/intent] model HTTP ${response.status}`);
      return null;
    }
    const payload = (await response.json()) as { content?: Array<{ type: string; input?: unknown }> };
    const block = payload.content?.find((c) => c.type === "tool_use");
    return coerceIntent(block?.input);
  } catch (error) {
    console.error("[chat/intent] model call failed:", error instanceof Error ? error.message : error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type IntentSource = "model" | "keywords";

export async function extractIntent(message: string, data: ChatData): Promise<{ intent: ChatIntent; source: IntentSource }> {
  const modelIntent = await extractWithModel(message);
  if (modelIntent) return { intent: modelIntent, source: "model" };
  return { intent: parseIntentKeywords(message, data), source: "keywords" };
}
