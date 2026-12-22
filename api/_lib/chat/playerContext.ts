// Player section of the paid prop prompt: recent games, usage, matchup by position and data dates.
// Pure functions over the site's published files; context.ts does the loading.
// Averages and hit rates are computed here so the model never has to do the arithmetic.
// JKB's own yardage projections and touchdown scores are deliberately NOT included (unproven).

import type { ChatData, FrozenRequest, GameRow, PropStat } from "./types.js";

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** history: yardage game logs. usage: carries, targets and red-zone work. yards/tds: allowed by position. */
export type PlayerFiles = { history: Raw | null; usage: Raw | null; yards: Raw | null; tds: Raw | null };

const LOG_GAMES = 10;
const RECENT_GAMES = 5;
/** Below this many current-season games an average says little about the player's role. */
const SMALL_SAMPLE = 4;

const HISTORY_MARKET: Record<Exclude<PropStat, "anytimeTd">, string> = {
  passingYards: "passing",
  rushingYards: "rushing",
  receivingYards: "receiving",
};

const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const one = (n: unknown) => (num(n) ? n.toFixed(1) : "n/a");
const signed = (n: unknown) => (num(n) ? `${n > 0 ? "+" : ""}${n.toFixed(1)}` : "n/a");
const pct = (part: unknown, whole: unknown) => (num(part) && num(whole) && whole > 0 ? Math.round((100 * part) / whole) : null);

/** "Dec 21, 2026 (1 day old)". */
export function dataAge(iso: unknown, now: number): string {
  const at = typeof iso === "string" ? Date.parse(iso) : Number.NaN;
  if (Number.isNaN(at)) return "date unknown";
  const hours = Math.max(0, (now - at) / 3_600_000);
  const days = Math.round(hours / 24);
  const age = hours < 24 ? `${Math.round(hours)} hours old` : `${days} day${days === 1 ? "" : "s"} old`;
  const date = new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  return `${date} (${age})`;
}

// ---------- recent games ----------

function statText(market: string, stat: Raw): string {
  if (market === "passing") return `${stat.completions}/${stat.attempts}, ${stat.passingTds} TD, ${stat.interceptions} INT`;
  if (market === "rushing") return `${stat.rushAttempts} carries, ${stat.rushTds} TD`;
  return `${stat.receptions} catches on ${stat.targets} targets, ${stat.recTds} TD`;
}

const VOLUME: Record<string, [key: string, label: string]> = {
  passing: ["attempts", "attempts"],
  rushing: ["rushAttempts", "carries"],
  receiving: ["targets", "targets"],
};

function usageText(use: Raw | undefined): string {
  if (!use) return "";
  const share = pct(use.scorerOpportunities, use.teamScorerOpportunities);
  return (
    (share === null ? "" : `, ${share}% of team carries+targets`) +
    (num(use.rzOpportunities) ? `, ${use.rzOpportunities} red-zone chances` : "")
  );
}

const versus = (g: Raw, opponent: unknown) => `${g.homeAway === "away" ? "at" : "vs"} ${String(opponent ?? "?").toUpperCase()}`;

/** Yardage log for the prop's market, with averages and how often he cleared today's number. */
function yardageLog(entry: Raw, usageByGame: Map<string, Raw>, season: number, point: number | null): string[] {
  const games = ((entry.games ?? []) as Raw[]).filter((g) => num(g.actualYards)).slice(0, LOG_GAMES);
  if (!games.length) return [];
  const [volumeKey, volumeLabel] = VOLUME[entry.market];
  const current = games.filter((g) => g.season === season);
  const summary = (rows: Raw[], label: string) => {
    const volume = rows.map((g) => g.stat?.[volumeKey]).filter(num);
    return `${label}: ${one(avg(rows.map((g) => g.actualYards)))} yards${volume.length ? ` on ${one(avg(volume))} ${volumeLabel}` : ""} per game`;
  };
  const lines: string[] = [];
  if (current.length > RECENT_GAMES) lines.push(summary(current.slice(0, RECENT_GAMES), `Last ${RECENT_GAMES} games`));
  if (current.length) lines.push(summary(current, `Last ${current.length} games of ${season}`));
  if (current.length < SMALL_SAMPLE) {
    lines.push(`Small sample: only ${current.length} logged ${season} game${current.length === 1 ? "" : "s"}; older games may reflect a different role or team`);
  }
  if (point !== null && current.length) {
    const over = current.filter((g) => g.actualYards > point).length;
    lines.push(`Went over today's line of ${point} in ${over} of those ${current.length} games`);
  }
  const lined = current.filter((g) => num(g.vegasLine));
  if (lined.length) {
    const beat = lined.filter((g) => g.actualYards > g.vegasLine).length;
    lines.push(`Went over his own closing line in ${beat} of ${lined.length} ${season} games with a saved line`);
  }
  for (const g of games) {
    lines.push(
      `${g.season} wk ${g.week} ${versus(g, g.opponentAbbr)}: ${g.actualYards} yards (${statText(entry.market, g.stat ?? {})}` +
        `${entry.market === "passing" ? "" : usageText(usageByGame.get(g.gameId))})` +
        `${num(g.vegasLine) ? `, line was ${g.vegasLine}` : ""}` +
        `${num(g.oppYdsAllowAvg) ? `; that defense was allowing ${one(g.oppYdsAllowAvg)} to the position` : ""}`,
    );
  }
  return lines;
}

/** Carries, targets, red-zone work and touchdowns: the main evidence for a TD prop, or the backup log. */
function usageLog(games: Raw[], season: number): string[] {
  const rows = games.slice(0, LOG_GAMES);
  if (!rows.length) return [];
  const lines: string[] = [];
  const current = rows.filter((g) => g.season === season);
  const mean = (key: string) => {
    const values = current.map((g) => g[key]).filter(num);
    return values.length ? one(avg(values)) : "n/a";
  };
  if (current.length) {
    const scored = current.filter((g) => num(g.touchdowns) && g.touchdowns > 0).length;
    lines.push(
      `Last ${current.length} games of ${season}: scored a rushing or receiving TD in ${scored}; per game ${mean("carries")} carries, ` +
        `${mean("targets")} targets, ${mean("rzOpportunities")} red-zone chances, ${mean("goalLineOpportunities")} goal-line chances`,
    );
  }
  if (current.length < SMALL_SAMPLE) lines.push(`Small sample: only ${current.length} logged ${season} game${current.length === 1 ? "" : "s"}`);
  for (const g of rows) {
    lines.push(
      `${g.season} wk ${g.week} ${versus(g, g.opponent)}: ${g.touchdowns ?? "n/a"} TD (${g.carries} carries, ${g.targets} targets${usageText(g)}, ` +
        `${g.goalLineOpportunities ?? "n/a"} goal-line)`,
    );
  }
  return lines;
}

/** Team games played since the newest logged one, and whether the log should already include them. */
function missingGames(games: GameRow[], team: string, latestGameId: string | undefined, logWeek: unknown, request: FrozenRequest, now: number): string[] {
  const latest = games.find((g) => g.gameId === latestGameId);
  const after = latest?.dateUtc ? Date.parse(latest.dateUtc) : null;
  if (after === null) return [];
  const missed = games.filter((g) => {
    const at = g.dateUtc ? Date.parse(g.dateUtc) : Number.NaN;
    return (g.homeAbbr === team || g.awayAbbr === team) && g.gameId !== request.gameId && at > after && at < now;
  });
  const covered = (g: GameRow) => num(logWeek) && g.week < logWeek;
  const list = (rows: GameRow[]) => rows.map((g) => `week ${g.week}`).join(", ");
  const sat = missed.filter(covered);
  const notYet = missed.filter((g) => !covered(g));
  return [
    ...(sat.length ? [`No recorded stat in ${list(sat)}: he likely sat out or was not used. Find out why.`] : []),
    ...(notYet.length ? [`MISSING: ${list(notYet)} has been played but is not in this log yet. Look up his box score.`] : []),
  ];
}

// ---------- matchup by position ----------

type AllowedKeys = { yards: string | null; yardsLabel: string; tds: string[] };

function allowedKeys(stat: PropStat, position: string): AllowedKeys {
  const receiving: Record<string, string> = { WR: "wrRec", TE: "teRec", RB: "rbRec" };
  const rushing: Record<string, string> = { RB: "rbRush", QB: "qbRush" };
  if (stat === "passingYards") return { yards: "pass", yardsLabel: "team passing yards", tds: ["qbPass"] };
  if (stat === "rushingYards") {
    const key = rushing[position];
    return { yards: key ?? "rush", yardsLabel: key ? `${position} rushing yards` : "team rushing yards", tds: key ? [key] : [] };
  }
  if (stat === "receivingYards") {
    const key = receiving[position] ?? null;
    return { yards: key, yardsLabel: `${position} receiving yards`, tds: key ? [key] : [] };
  }
  return { yards: null, yardsLabel: "", tds: [rushing[position], receiving[position]].filter(Boolean) };
}

const TD_LABEL: Record<string, string> = {
  qbPass: "passing TDs",
  qbRush: "QB rushing TDs",
  rbRush: "RB rushing TDs",
  rbRec: "RB receiving TDs",
  wrRec: "WR receiving TDs",
  teRec: "TE receiving TDs",
};

function positionMatchup(files: PlayerFiles, stat: PropStat, position: string, defense: string, season: number): string[] {
  const keys = allowedKeys(stat, position);
  const samples = [[String(season), "season"], ["last5", "last 5"]] as const;
  const lines: string[] = [];
  const yardRow = (files.yards?.rows as Raw[] | undefined)?.find((r) => r.team === defense);
  const actual = ((files.yards?.games ?? []) as Raw[])
    .filter((g) => g.defense === defense && g.season === season)
    .sort((a, b) => b.week - a.week)
    .map((g) => (keys.yards ? g.actual?.[keys.yards] : null))
    .filter(num);
  for (const [sample, label] of samples) {
    const s = keys.yards ? yardRow?.samples?.[sample]?.[keys.yards] : null;
    if (!s) continue;
    const used = sample === "last5" ? actual.slice(0, 5) : actual;
    lines.push(
      `${keys.yardsLabel} allowed (${label}): ${used.length ? `${one(avg(used))} per game, ` : ""}` +
        `${signed(s.deltaYds)} vs what those offenses usually gain, #${s.rankYds ?? "?"}; over their usual in ${s.gamesAbove} of ${s.gamesSampled}`,
    );
  }
  const tdRow = (files.tds?.rows as Raw[] | undefined)?.find((r) => r.team === defense);
  for (const key of keys.tds) {
    const parts = samples
      .map(([sample, label]) => [tdRow?.samples?.[sample]?.[key], label] as const)
      .filter(([s]) => s)
      .map(([s, label]) => `${s.touchdownsAllowedTotal} in ${s.gamesSampled} games (${label}) #${s.rank}`);
    if (parts.length) lines.push(`${TD_LABEL[key]} allowed: ${parts.join("; ")}`);
  }
  if (stat !== "anytimeTd") {
    const faced = (files.history?.teamDefense?.[`${defense}:${HISTORY_MARKET[stat]}:${position}`]?.games ?? []) as Raw[];
    const rows = faced.filter((g) => g.season === season && num(g.yardsAllowed)).slice(0, RECENT_GAMES);
    if (rows.length) {
      lines.push(
        `Busiest opposing ${position} in recent games: ` +
          rows.map((g) => `${g.opponentPlayerName} ${g.yardsAllowed} yards (wk ${g.week}${num(g.oppPlayerYpg) ? `, was averaging ${one(g.oppPlayerYpg)}` : ""})`).join("; "),
      );
    }
  }
  return lines;
}

// ---------- section ----------

/** Player lines for a prop request, or [] for any other market. Missing data is stated, never guessed. */
export function playerSection(
  request: FrozenRequest,
  files: PlayerFiles,
  data: Pick<ChatData, "games" | "yardageProps" | "tdProps">,
  homeAbbr: string,
  awayAbbr: string,
  now: number,
): string[] {
  const player = request.player;
  if (request.market !== "prop" || !player) return [];
  const { id, name, stat } = player;
  const season = Number(request.gameId.slice(0, 4));

  const usage = (files.usage?.players as Raw[] | undefined)?.find((p) => p.playerId === id);
  const usageGames = ((usage?.playerHistory ?? []) as Raw[]).filter((g) => g.gameId !== request.gameId);
  const entry: Raw | undefined = stat === "anytimeTd" ? undefined : files.history?.players?.[`${id}:${HISTORY_MARKET[stat]}`];
  const otherEntry = Object.values(HISTORY_MARKET).map((m) => files.history?.players?.[`${id}:${m}`]).find(Boolean);
  const position: string | undefined = entry?.position ?? usage?.position ?? otherEntry?.position;
  const propRow = stat === "anytimeTd" ? data.tdProps[id] : data.yardageProps[stat]?.[id];
  const team = [propRow?.team, usage?.team].find((t) => t === homeAbbr || t === awayAbbr);

  const point = request.line.point == null ? null : Number(request.line.point);
  let log = entry ? yardageLog(entry, new Map(usageGames.map((g) => [g.gameId, g])), season, num(point) ? point : null) : [];
  let latest: string | undefined = entry?.games?.[0]?.gameId;
  let source = files.history;
  let built = files.history?._meta?.generatedAt;
  if (!log.length) {
    log = usageLog(usageGames, season);
    latest = usageGames[0]?.gameId;
    source = files.usage;
    built = files.usage?.generatedAt;
  }

  const title = `PLAYER: ${name}${position ? `, ${position}` : ""}${team ? `, ${team.toUpperCase()}` : ""}`;
  const lines = [title];
  if (log.length) {
    lines.push(`Game log, newest first (updated ${dataAge(built, now)}). Only games he played are listed.`);
    if (team) lines.push(...missingGames(data.games, team, latest, source?.week, request, now).map((l) => `- ${l}`));
    if (!entry && stat !== "anytimeTd") lines.push("- No yardage log on file for this market; this is his usage only. Look up his yardage.");
    lines.push(...log.map((l) => `- ${l}`));
  } else {
    lines.push("- No game log on file for this player. Look up his recent games and usage before you take a position.");
  }

  if (team && position) {
    const defense = team === homeAbbr ? awayAbbr : homeAbbr;
    const matchup = positionMatchup(files, stat, position, defense, season);
    if (matchup.length) {
      lines.push(
        "",
        `${defense.toUpperCase()} DEFENSE vs ${position} (${stat === "anytimeTd" ? "" : `yards updated ${dataAge(files.yards?.generatedAt, now)}, `}TDs updated ${dataAge(files.tds?.generatedAt, now)}; #1 allows the least)`,
        ...matchup.map((l) => `- ${l}`),
      );
    }
  }
  return lines;
}
