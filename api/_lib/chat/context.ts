// Site data for one game, organized as unit-vs-unit matchups for the paid pick prompt.
// The JKB projection/model spread is deliberately NOT included: its accuracy is unproven, so it
// is not evidence for a paid pick.
// Each disk path is a top-level literal constant so Vercel's file tracer bundles only these
// files (a computed path bundles all of public/). Missing files are skipped, never fatal.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fetchKickoffWeather } from "../../../scripts/lib/nfl-weather-nws.js";
import { describeWeather } from "../../../src/lib/nfl/previewContext.js";
import { dataAge, playerSection } from "./playerContext.js";
import type { ChatData, FrozenRequest } from "./types.js";

const EPA_PATH = path.join(process.cwd(), "public/data/nfl/matchup-epa.json");
const SUCCESS_PATH = path.join(process.cwd(), "public/data/nfl/matchup-success-rates.json");
const METRICS_PATH = path.join(process.cwd(), "public/data/nfl/matchup-metrics.json");
const TRENCH_PATH = path.join(process.cwd(), "public/data/nfl/matchup-trench-metrics.json");
const INJURIES_PATH = path.join(process.cwd(), "public/data/nfl/matchup-injuries.json");
const SPLITS_PATH = path.join(process.cwd(), "public/data/nfl/betting-splits/current.json");
// Player props only.
const HISTORY_PATH = path.join(process.cwd(), "public/data/nfl/2026/yardage-history.json");
const USAGE_PATH = path.join(process.cwd(), "public/data/nfl/2026/touchdown-preview.json");
const YARDS_ALLOWED_PATH = path.join(process.cwd(), "public/data/nfl/yards-vs-average-by-position.json");
const TDS_ALLOWED_PATH = path.join(process.cwd(), "public/data/nfl/tds-allowed-by-position.json");

const FILES = {
  epa: { url: "data/nfl/matchup-epa.json", disk: EPA_PATH },
  success: { url: "data/nfl/matchup-success-rates.json", disk: SUCCESS_PATH },
  metrics: { url: "data/nfl/matchup-metrics.json", disk: METRICS_PATH },
  trench: { url: "data/nfl/matchup-trench-metrics.json", disk: TRENCH_PATH },
  injuries: { url: "data/nfl/matchup-injuries.json", disk: INJURIES_PATH },
  splits: { url: "data/nfl/betting-splits/current.json", disk: SPLITS_PATH },
  history: { url: "data/nfl/2026/yardage-history.json", disk: HISTORY_PATH },
  usage: { url: "data/nfl/2026/touchdown-preview.json", disk: USAGE_PATH },
  yardsAllowed: { url: "data/nfl/yards-vs-average-by-position.json", disk: YARDS_ALLOWED_PATH },
  tdsAllowed: { url: "data/nfl/tds-allowed-by-position.json", disk: TDS_ALLOWED_PATH },
} as const;

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function load(file: { url: string; disk: string }, origin: string | null): Promise<Raw | null> {
  try {
    return JSON.parse(await readFile(file.disk, "utf8")) as Raw;
  } catch {
    if (!origin) return null;
    try {
      const response = await fetch(`${origin}/${file.url}`, { headers: { Accept: "application/json" } });
      return response.ok ? ((await response.json()) as Raw) : null;
    } catch {
      return null;
    }
  }
}

/** The injury report, which also carries this week's fantasy availability. */
export function loadInjuries(origin: string | null): Promise<Raw | null> {
  return load(FILES.injuries, origin);
}

const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const fmt = (n: unknown, d = 2) => (num(n) ? n.toFixed(d) : "n/a");
const rk = (r: unknown) => (num(r) ? `#${r}` : "#?");

/** "season-blend" is not the season: it is each team's last 8 games. */
const GAME_WINDOWS = [["season-current", "season"], ["last5-current", "last 5"]] as const;

/** Names the team on every value, so a number can't be credited to the wrong side. */
function versus(offense: string, o: string, defense: string, d: string): string {
  return `${offense.toUpperCase()} offense ${o} vs ${defense.toUpperCase()} defense ${d}`;
}

// ---------- EPA (ranks computed across all teams; offense higher is better, defense lower is better) ----------

type EpaRow = { off: number | null; pass: number | null; rush: number | null; dOff: number | null; dPass: number | null; dRush: number | null };

function epaRows(epa: Raw | null, window: string): Record<string, EpaRow> {
  const teams: Raw = epa?.windows?.[window]?.teams ?? {};
  const per = (e: unknown, p: unknown) => (num(e) && num(p) && p > 0 ? e / p : null);
  const out: Record<string, EpaRow> = {};
  for (const [abbr, t] of Object.entries(teams)) {
    const o = t?.totals?.offense ?? {};
    const d = t?.totals?.defense ?? {};
    out[abbr] = {
      off: per(o.offEpa, o.offPlays), pass: per(o.passEpa, o.passPlays), rush: per(o.rushEpa, o.rushPlays),
      dOff: per(d.offEpa, d.offPlays), dPass: per(d.passEpa, d.passPlays), dRush: per(d.rushEpa, d.rushPlays),
    };
  }
  return out;
}

function rankOf(rows: Record<string, EpaRow>, abbr: string, key: keyof EpaRow, higherBetter: boolean): number | null {
  const mine = rows[abbr]?.[key];
  if (!num(mine)) return null;
  const values = Object.values(rows).map((r) => r[key]).filter(num);
  return 1 + values.filter((v) => (higherBetter ? v > mine : v < mine)).length;
}

function epaMatchup(epa: Raw | null, offense: string, defense: string): string[] {
  const lines: string[] = [];
  for (const [window, label] of GAME_WINDOWS) {
    const rows = epaRows(epa, window);
    if (!rows[offense] || !rows[defense]) continue;
    const o = rows[offense];
    const d = rows[defense];
    const pair = (ok: keyof EpaRow, dk: keyof EpaRow) =>
      versus(offense, `${fmt(o[ok], 3)} ${rk(rankOf(rows, offense, ok, true))}`, defense, `${fmt(d[dk], 3)} ${rk(rankOf(rows, defense, dk, false))}`);
    lines.push(
      `EPA/play (${label}): overall ${pair("off", "dOff")}; pass ${pair("pass", "dPass")}; rush ${pair("rush", "dRush")}`,
    );
  }
  return lines;
}

// ---------- success rate (RBSDM, ranks provided) ----------

function successMatchup(success: Raw | null, offense: string, defense: string): string[] {
  const lines: string[] = [];
  const season = success?._meta?.currentSeason ?? 2026;
  for (const [period, label] of [[`${season}-season`, "season"], [`${season}-last5`, "last 5"]] as const) {
    const o = success?.periods?.[period]?.[offense]?.metrics;
    const d = success?.periods?.[period]?.[defense]?.metrics;
    if (!o || !d) continue;
    const pair = (ok: string, dk: string) =>
      versus(offense, `${fmt(o[ok]?.pct, 1)}% ${rk(o[ok]?.rank)}`, defense, `${fmt(d[dk]?.pct, 1)}% ${rk(d[dk]?.rank)}`);
    lines.push(
      `Success rate (${label}): overall ${pair("off.successRate", "def.successRateAllowed")}; ` +
        `pass ${pair("off.passSuccessRate", "def.passSuccessRateAllowed")}; rush ${pair("off.rushSuccessRate", "def.rushSuccessRateAllowed")}`,
    );
  }
  return lines;
}

// ---------- box-score efficiency (value, rank) ----------

const METRIC_PAIRS: Array<[string, string, string, number]> = [
  ["Yards/play", "off.yardsPerPlay", "def.yardsPerPlayAllowed", 2],
  ["Yards/pass att", "off.yardsPerPassAttempt", "def.opponentYardsPerPassAttempt", 2],
  ["Yards/rush att", "off.yardsPerRushAttempt", "def.opponentYardsPerRushAttempt", 2],
  ["3rd-down conv %", "off.thirdDownConversion", "def.thirdDownConversionAllowed", 1],
  ["First downs/play %", "off.firstDownsPerPlay", "def.firstDownsPerPlayAllowed", 1],
  ["Points/game", "off.pointsPerGame", "def.pointsAllowedPerGame", 1],
  ["Sacks/game (offense allows, defense makes)", "off.sacksAllowedPerGame", "def.sacksPerGame", 2],
  ["Turnovers/game (offense loses, defense takes away)", "off.turnoversPerGame", "def.takeawaysPerGame", 2],
];

function metricsMatchup(metrics: Raw | null, offense: string, defense: string): string[] {
  const lines: string[] = [];
  for (const [window, label] of GAME_WINDOWS) {
    const o = metrics?.windows?.[window]?.teams?.[offense]?.metrics;
    const d = metrics?.windows?.[window]?.teams?.[defense]?.metrics;
    if (!o || !d) continue;
    const parts = METRIC_PAIRS.filter(([, ok, dk]) => Array.isArray(o[ok]) && Array.isArray(d[dk])).map(
      ([name, ok, dk, digits]) =>
        `${name}: ${versus(offense, `${fmt(o[ok][0], digits)} ${rk(o[ok][1])}`, defense, `${fmt(d[dk][0], digits)} ${rk(d[dk][1])}`)}`,
    );
    const pace = Array.isArray(o["off.passPlayRate"]) ? `; ${offense.toUpperCase()} pass rate ${fmt(o["off.passPlayRate"][0], 1)}%` : "";
    if (parts.length) lines.push(`Efficiency (${label}): ${parts.join("; ")}${pace}`);
  }
  return lines;
}

// ---------- trenches (ESPN win rates) ----------

function trenchMatchup(trench: Raw | null, offense: string, defense: string): string[] {
  const seasons = trench?.seasons ?? {};
  const latest = Object.keys(seasons).sort().pop();
  const s = latest ? seasons[latest] : null;
  const o = s?.teams?.[offense]?.metrics;
  const d = s?.teams?.[defense]?.metrics;
  if (!o || !d) return [];
  const pair = (ok: string, dk: string) =>
    versus(offense, `${fmt(o[ok]?.valuePct, 0)}% ${rk(o[ok]?.espnRank)}`, defense, `${fmt(d[dk]?.valuePct, 0)}% ${rk(d[dk]?.espnRank)}`);
  return [
    `Trenches (ESPN ${latest}, through week ${s.throughWeek ?? "?"}): pass block win rate ${pair("off.passBlockWinRate", "def.passRushWinRate")} pass rush win rate; ` +
      `run block win rate ${pair("off.runBlockWinRate", "def.runStopWinRate")} run stop win rate`,
  ];
}

// ---------- injuries and splits ----------

/** Until this week's report is out, the file still holds last week's, whose statuses were for a game already played. */
function injuryLines(injuries: Raw | null, abbr: string, isThisWeek: boolean): string[] {
  const entries: Raw[] = injuries?.teams?.[abbr]?.entries ?? [];
  const status = (e: Raw) =>
    [
      e.gameStatus && (isThisWeek ? e.gameStatus : `was ${e.gameStatus} for LAST week's game`),
      e.reserveStatus && "on a reserve list (such as IR)",
    ].filter(Boolean).join(", ") || "no game status yet";
  return entries
    .filter((e) => e.gameStatus || e.reserveStatus || (isThisWeek && e.practiceStatus && e.practiceStatus !== "FULL"))
    .slice(0, 16)
    .map(
      (e) =>
        `${abbr.toUpperCase()} ${e.position ?? ""} ${e.playerName}: ${status(e)}` +
        `${e.practiceStatus ? `, practice ${e.practiceStatus}` : ""}${e.injuryDescription ? ` (${e.injuryDescription})` : ""}` +
        `${num(e.snaps?.season?.offensePct) ? `, season off snaps ${fmt(e.snaps.season.offensePct, 0)}%` : ""}` +
        `${num(e.snaps?.season?.defensePct) && e.snaps.season.defensePct > 0 ? `, def snaps ${fmt(e.snaps.season.defensePct, 0)}%` : ""}`,
    );
}

function splitLines(splits: Raw | null, gameId: string, market: FrozenRequest["market"]): string[] {
  const game = (splits?.games as Raw[] | undefined)?.find((g) => g.gameId === gameId);
  if (!game) return [];
  const key = market === "prop" ? null : market;
  const markets = key ? { [key]: game.markets?.[key] } : game.markets ?? {};
  const out: string[] = [];
  for (const [name, sides] of Object.entries(markets)) {
    for (const s of (sides as Raw[] | undefined) ?? []) {
      out.push(`${name} ${s.team ?? s.side}${s.line != null ? ` ${s.line}` : ""} (${s.odds}): ${s.betsPct}% of bets, ${s.handlePct}% of handle`);
    }
  }
  return out;
}

const WEATHER_TIMEOUT_MS = 6000;

/** National Weather Service forecast for kickoff, or why there is none. Never throws. */
export async function weatherLine(data: Pick<ChatData, "games" | "teams">, gameId: string, now: number, fetchImpl: typeof fetch = fetch): Promise<string> {
  const game = data.games.find((g) => g.gameId === gameId);
  if (!game?.dateUtc) return "Weather unavailable from site data; look it up.";
  const home = data.teams.find((t) => t.abbr === game.homeAbbr);
  const signal = AbortSignal.timeout(WEATHER_TIMEOUT_MS);
  const weather = await fetchKickoffWeather({
    stadium: game.stadium ?? null,
    neutralSite: game.neutralSite,
    isDomeFlag: game.isDome ?? null,
    latitude: home?.latitude ?? null,
    longitude: home?.longitude ?? null,
    kickoffUtc: game.dateUtc,
    now: new Date(now),
    fetchImpl: (url, init) => fetchImpl(url, { ...init, signal }),
  });
  const where = `${game.stadium ?? "stadium unknown"}, roof: ${weather.roof}`;
  return `${where}. ${describeWeather(weather)}${weather.status === "forecast" ? ` ${weather.note} Source: National Weather Service.` : ""}`;
}

function unitSection(title: string, lines: string[]): string[] {
  return lines.length ? [title, ...lines.map((l) => `- ${l}`)] : [];
}

/**
 * Plain-text site context for the request's game, organized as unit-vs-unit matchups:
 * "<offense> offense vs <defense> defense", each line "offense value #rank vs defense value #rank"
 * (rank 1 = best in the league for that side of the ball).
 */
export async function buildSiteContext(
  request: FrozenRequest,
  homeAbbr: string,
  awayAbbr: string,
  origin: string | null,
  data: Pick<ChatData, "games" | "teams" | "yardageProps" | "tdProps"> = { games: [], teams: [], yardageProps: {}, tdProps: {} },
  now = Date.now(),
): Promise<string> {
  const [epa, success, metrics, trench, injuries, splits, weather] = await Promise.all([
    load(FILES.epa, origin),
    load(FILES.success, origin),
    load(FILES.metrics, origin),
    load(FILES.trench, origin),
    load(FILES.injuries, origin),
    load(FILES.splits, origin),
    weatherLine(data, request.gameId, now),
  ]);
  const isProp = request.market === "prop";
  const [history, usage, yards, tds] = isProp
    ? await Promise.all([load(FILES.history, origin), load(FILES.usage, origin), load(FILES.yardsAllowed, origin), load(FILES.tdsAllowed, origin)])
    : [null, null, null, null];
  const player = playerSection(request, { history, usage, yards, tds }, data, homeAbbr, awayAbbr, now);
  const lines: string[] = [
    "Format: TEAM offense value #rank vs TEAM defense value #rank. \"Season\" is every game this season. Rank 1 = best in the league for that side of the ball (for defenses, #1 allows the least).",
  ];
  const ages = [
    ["EPA", epa?._meta?.generatedAt],
    ["success rate", success?._meta?.generatedAt],
    ["efficiency", metrics?._meta?.generatedAt],
    ["trenches", trench?.generatedAt],
    ["betting splits", splits?._meta?.generatedAt],
    ["injuries", injuries?._meta?.generatedAt],
  ].filter(([, at]) => at);
  if (ages.length) lines.push(`Updated: ${ages.map(([name, at]) => `${name} ${dataAge(at, now)}`).join("; ")}.`);
  if (player.length) lines.push("", ...player);
  for (const [offense, defense] of [[awayAbbr, homeAbbr], [homeAbbr, awayAbbr]] as const) {
    lines.push(
      "",
      ...unitSection(`${offense.toUpperCase()} OFFENSE vs ${defense.toUpperCase()} DEFENSE`, [
        ...epaMatchup(epa, offense, defense),
        ...successMatchup(success, offense, defense),
        ...metricsMatchup(metrics, offense, defense),
        ...trenchMatchup(trench, offense, defense),
      ]),
    );
  }
  const splitRows = splitLines(splits, request.gameId, request.market);
  if (splitRows.length) lines.push("", ...unitSection("BETTING SPLITS (public money)", splitRows));
  const reportWeek = injuries?._meta?.week;
  const isThisWeek = num(reportWeek) && reportWeek === Number(request.gameId.split("_")[1]);
  const injuryRows = [...injuryLines(injuries, awayAbbr, isThisWeek), ...injuryLines(injuries, homeAbbr, isThisWeek)];
  const injuryTitle = isThisWeek
    ? `INJURY REPORT (week ${reportWeek}, this game; may have changed since, verify with search)`
    : `LAST WEEK'S INJURY REPORT (week ${reportWeek ?? "?"}, a game already played; only a list of names to look up, never a status for this game)`;
  if (injuryRows.length) lines.push("", ...unitSection(injuryTitle, injuryRows));
  const hasStats = lines.length > 2;
  lines.push("", "WEATHER AT KICKOFF", `- ${weather}`);
  return hasStats ? lines.join("\n") : "No additional site data available for this game.";
}
