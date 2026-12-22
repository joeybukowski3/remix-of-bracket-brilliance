// Deterministic resolution of a chat intent against real schedule and odds data.
// The model only extracts words; this module decides which game/market/prop they mean.
// Rule: never guess. One clear match -> confirm; several -> offer choices; none -> refuse or clarify.

import type {
  ChatChoice,
  ChatData,
  ChatIntent,
  ChatMarket,
  FrozenRequest,
  GameRow,
  PropStat,
  RequestHint,
  ResolveResult,
  TeamRow,
} from "./types.js";

/** A game that kicked off longer ago than this is ignored when looking for "the" game. */
const RECENT_KICKOFF_MS = 5 * 60 * 60 * 1000;
/** Only games inside this horizon count as "upcoming". */
const HORIZON_MS = 10 * 24 * 60 * 60 * 1000;

const STAT_LABEL: Record<PropStat, string> = {
  passingYards: "passing yards",
  rushingYards: "rushing yards",
  receivingYards: "receiving yards",
  anytimeTd: "anytime TD",
};

const MARKET_LABEL: Record<Exclude<ChatMarket, "prop">, string> = {
  spread: "Spread",
  total: "Total",
  moneyline: "Moneyline",
};

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function teamCity(fullName: string, team: TeamRow): string {
  const full = normalize(fullName);
  const nick = normalize(team.shortName);
  return full.endsWith(` ${nick}`) ? full.slice(0, -nick.length - 1) : full;
}

/** Lowercase aliases a team can be called by (full name, nickname, city). Abbreviations are handled separately. */
export function teamAliases(team: TeamRow): string[] {
  const names = [team.name, team.fullName].filter((n): n is string => Boolean(n));
  const aliases = new Set([normalize(team.shortName), ...names.flatMap((n) => [normalize(n), teamCity(n, team)])]);
  if (team.abbr === "lar" || team.abbr === "lac") aliases.add("la");
  if (team.abbr === "nyg" || team.abbr === "nyj") aliases.add("ny");
  if (team.abbr === "wsh" || team.abbr === "was") aliases.add("washington");
  return [...aliases].filter(Boolean);
}

/** Map one team mention ("Dallas", "Cowboys", "LA", "DAL") to every team it could mean. */
export function matchTeamMention(mention: string, teams: TeamRow[]): TeamRow[] {
  const m = normalize(mention);
  if (!m) return [];
  const exact = teams.filter(
    (t) => teamAliases(t).includes(m) || t.abbr === m || normalize(t.nflverseAbbr) === m,
  );
  return exact;
}

function kickoffMs(game: GameRow): number {
  const t = game.dateUtc ? Date.parse(game.dateUtc) : Number.NaN;
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

export function hasStarted(game: GameRow, now: number): boolean {
  return game.status !== "scheduled" || kickoffMs(game) <= now;
}

function upcomingGames(data: ChatData, now: number): GameRow[] {
  return data.games
    .filter((g) => {
      const k = kickoffMs(g);
      return Number.isFinite(k) && k > now - RECENT_KICKOFF_MS && k < now + HORIZON_MS;
    })
    .sort((a, b) => kickoffMs(a) - kickoffMs(b));
}

export function formatKickoffEt(dateUtc: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(dateUtc));
  return `${parts} ET`;
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`;
}

function oddsText(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === "") return "n/a";
  const n = Number(v);
  return Number.isFinite(n) ? signed(n) : String(v);
}

function bookName(book: string | null | undefined): string {
  const map: Record<string, string> = {
    draftkings: "DraftKings",
    fanduel: "FanDuel",
    betmgm: "BetMGM",
    caesars: "Caesars",
    williamhill_us: "Caesars",
    espnbet: "ESPN BET",
    betrivers: "BetRivers",
    fanatics: "Fanatics",
  };
  return book ? map[book] ?? book : "book n/a";
}

function shortName(abbr: string, data: ChatData): string {
  return data.teams.find((t) => t.abbr === abbr)?.shortName ?? abbr.toUpperCase();
}

function gameLabel(game: GameRow): string {
  return `${game.awayTeam} ${game.neutralSite ? "vs" : "@"} ${game.homeTeam}`;
}

/** Game for a `/nfl/matchups/:season/week-:week/:slug` page, if the path is one. */
export function gameFromPagePath(pagePath: string | null | undefined, data: ChatData): GameRow | null {
  if (!pagePath) return null;
  const m = pagePath.match(/^\/nfl\/matchups\/(\d{4})\/week-(\d{1,2})\/([a-z0-9-]+)\/?$/);
  if (!m) return null;
  const week = Number(m[2]);
  const slug = m[3];
  return (
    data.games.find((g) => {
      if (g.week !== week || !g.gameId.startsWith(`${m[1]}_`)) return false;
      const away = data.teams.find((t) => t.abbr === g.awayAbbr)?.slug;
      const home = data.teams.find((t) => t.abbr === g.homeAbbr)?.slug;
      return `${away}${g.neutralSite ? "-vs-" : "-at-"}${home}` === slug;
    }) ?? null
  );
}

type PropCandidate = { playerId: string; playerName: string; gameId: string; stat: PropStat };

function allPropCandidates(data: ChatData): PropCandidate[] {
  const out: PropCandidate[] = [];
  for (const [stat, rows] of Object.entries(data.yardageProps)) {
    for (const row of Object.values(rows ?? {})) {
      out.push({ playerId: row.playerId, playerName: row.playerName, gameId: row.gameId, stat: stat as PropStat });
    }
  }
  for (const row of Object.values(data.tdProps)) {
    if (row.anytimeTdOdds === null || row.anytimeTdOdds === undefined) continue;
    out.push({ playerId: row.playerId, playerName: row.playerName, gameId: row.gameId, stat: "anytimeTd" });
  }
  return out;
}

function playerMatches(mention: string, playerName: string): boolean {
  const m = normalize(mention);
  const full = normalize(playerName).replace(/ (jr|sr|ii|iii|iv)$/, "");
  if (!m) return false;
  if (full === m || normalize(playerName) === m) return true;
  const last = full.split(" ").slice(-1)[0];
  return m === last || full.endsWith(` ${m}`);
}

/** Build the confirmable request for one hint, re-checking kickoff and line availability. */
export function resolveHint(hint: RequestHint, data: ChatData, now: number): ResolveResult {
  const game = data.games.find((g) => g.gameId === hint.gameId);
  if (!game || !game.dateUtc) {
    return { kind: "refuse", reason: "no_upcoming_game", text: "I can't find that game on the schedule." };
  }
  if (hasStarted(game, now)) {
    return {
      kind: "refuse",
      reason: "started",
      text: `${gameLabel(game)} has already kicked off, so I can't analyze a pregame bet on it.`,
    };
  }

  const market = data.market[game.gameId];
  const away = shortName(game.awayAbbr, data);
  const home = shortName(game.homeAbbr, data);
  let lineLabel = "";
  let line: FrozenRequest["line"] = {};
  let player: FrozenRequest["player"];

  if (hint.market === "spread") {
    const h = market?.spread?.home;
    const a = market?.spread?.away;
    if (h === null || h === undefined || a === null || a === undefined) return noLine(game, "spread");
    lineLabel = h === 0 ? "Spread: Pick'em" : h < 0 ? `Spread: ${home} ${signed(h)}` : `Spread: ${away} ${signed(a)}`;
    line = { homeSpread: h, awaySpread: a };
  } else if (hint.market === "total") {
    const t = market?.total;
    if (t === null || t === undefined) return noLine(game, "total");
    lineLabel = `Total: ${t}`;
    line = { total: t };
  } else if (hint.market === "moneyline") {
    const h = market?.moneyline?.home;
    const a = market?.moneyline?.away;
    if (h === null || h === undefined || a === null || a === undefined) return noLine(game, "moneyline");
    lineLabel = `Moneyline: ${away} ${signed(a)} / ${home} ${signed(h)}`;
    line = { homeMoneyline: h, awayMoneyline: a };
  } else {
    const stat = hint.propStat;
    if (!stat || !hint.playerId) {
      return { kind: "clarify", text: "Which player and which prop (passing, rushing, receiving yards or anytime TD)?" };
    }
    if (stat === "anytimeTd") {
      const row = data.tdProps[hint.playerId];
      if (!row || row.gameId !== game.gameId || row.anytimeTdOdds === null || row.anytimeTdOdds === undefined) {
        return propNotOffered(stat);
      }
      lineLabel = `${row.playerName} anytime TD ${oddsText(row.anytimeTdOdds)} (${bookName(row.anytimeTdBook)})`;
      line = { odds: String(row.anytimeTdOdds), book: row.anytimeTdBook, savedAt: row.oddsUpdatedAt ?? null };
      player = { id: row.playerId, name: row.playerName, stat };
    } else {
      const row = data.yardageProps[stat]?.[hint.playerId];
      if (!row || row.gameId !== game.gameId) return propNotOffered(stat);
      lineLabel = `${row.playerName} ${STAT_LABEL[stat]} ${row.point} (O ${oddsText(row.over)} / U ${oddsText(row.under)}, ${bookName(row.bookmaker)})`;
      line = { point: row.point, over: row.over, under: row.under, book: row.bookmaker, savedAt: row.lastUpdate ?? null };
      player = { id: row.playerId, name: row.playerName, stat };
    }
  }

  const live = hint.market === "prop" ? undefined : market?.live?.[hint.market];
  if (live) {
    lineLabel = `${lineLabel} (${bookName(live.book)})`;
    line = { ...line, book: live.book, checkedAt: live.checkedAt };
  }
  const savedAt =
    hint.market !== "prop" ? data.marketAsOf
    : hint.propStat === "anytimeTd" ? data.tdProps[hint.playerId ?? ""]?.oddsUpdatedAt
    : hint.propStat ? data.yardageProps[hint.propStat]?.[hint.playerId ?? ""]?.lastUpdate
    : null;

  const request: FrozenRequest = {
    sport: "nfl",
    hint,
    gameId: game.gameId,
    kickoffUtc: game.dateUtc,
    awayTeam: game.awayTeam,
    homeTeam: game.homeTeam,
    market: hint.market,
    lineLabel,
    line,
    ...(live?.prices ? { prices: live.prices } : {}),
    ...(player ? { player } : {}),
  };
  return {
    kind: "confirm",
    text: `${gameLabel(game)}, ${formatKickoffEt(game.dateUtc)} — ${lineLabel}. ${lineAge(live?.checkedAt, savedAt)}Is this right?`,
    request,
  };
}

/** Tells the buyer how current the line is. Empty when the time is unknown. */
function lineAge(checkedAt: string | undefined, savedAt: string | null | undefined): string {
  if (checkedAt) return `Live line, checked ${formatKickoffEt(checkedAt)}. `;
  if (savedAt && !Number.isNaN(Date.parse(savedAt))) return `Not a live line: last updated ${formatKickoffEt(savedAt)}, so check your book. `;
  return "";
}

function noLine(game: GameRow, market: string): ResolveResult {
  return {
    kind: "refuse",
    reason: "no_line",
    text: `There's no ${market} line posted for ${gameLabel(game)} yet, so I can't price an analysis. Check back once it's up.`,
  };
}

function propNotOffered(stat: PropStat): ResolveResult {
  return {
    kind: "refuse",
    reason: "prop_not_offered",
    text: `I don't have a ${STAT_LABEL[stat]} line for that player right now, so I can't analyze it.`,
  };
}

export function marketChoices(game: GameRow, data: ChatData): ChatChoice[] {
  const m = data.market[game.gameId];
  const choices: ChatChoice[] = [];
  if (m?.spread?.home !== null && m?.spread?.home !== undefined) choices.push({ label: "Spread", hint: { gameId: game.gameId, market: "spread" } });
  if (m?.total !== null && m?.total !== undefined) choices.push({ label: "Total (over/under)", hint: { gameId: game.gameId, market: "total" } });
  if (m?.moneyline?.home !== null && m?.moneyline?.home !== undefined) choices.push({ label: "Moneyline", hint: { gameId: game.gameId, market: "moneyline" } });
  return choices;
}

const COMING_SOON: Partial<Record<string, string>> = {
  mlb: "MLB analysis is coming soon. Right now I can break down any NFL game, side, total or player prop.",
  pga: "PGA analysis is coming soon. Right now I can break down any NFL game, side, total or player prop.",
};

export type ResolveContext = { pagePath?: string | null; now: number };

export function resolveIntent(intent: ChatIntent, data: ChatData, ctx: ResolveContext): ResolveResult {
  const { now } = ctx;

  if (intent.sport && intent.sport !== "nfl") {
    return {
      kind: "refuse",
      reason: "unsupported_sport",
      text: COMING_SOON[intent.sport] ?? "I only cover the NFL right now. Ask me about any NFL game, side, total or player prop.",
    };
  }

  const pageGame = gameFromPagePath(ctx.pagePath, data);
  const upcoming = upcomingGames(data, now);

  // 1) Player prop path.
  if (intent.player) {
    const props = allPropCandidates(data).filter((p) => playerMatches(intent.player as string, p.playerName));
    if (props.length === 0) {
      return {
        kind: "refuse",
        reason: "prop_not_offered",
        text: `I don't have any posted props for "${intent.player}" right now, so I can't analyze one.`,
      };
    }
    const players = new Map(props.map((p) => [p.playerId, p.playerName]));
    if (players.size > 1) {
      return {
        kind: "choose",
        text: "Which player do you mean?",
        choices: [...players.entries()].map(([id, name]) => {
          const p = props.find((x) => x.playerId === id) as PropCandidate;
          const stat = intent.propStat && props.some((x) => x.playerId === id && x.stat === intent.propStat) ? intent.propStat : p.stat;
          return { label: `${name} — ${STAT_LABEL[stat]}`, hint: { gameId: p.gameId, market: "prop", playerId: id, propStat: stat } };
        }),
      };
    }
    const [playerId] = [...players.keys()];
    const forStat = intent.propStat ? props.filter((p) => p.stat === intent.propStat) : props;
    if (forStat.length === 1) {
      const p = forStat[0];
      return resolveHint({ gameId: p.gameId, market: "prop", playerId, propStat: p.stat }, data, now);
    }
    const offered = intent.propStat ? props : forStat;
    return {
      kind: "choose",
      text: intent.propStat
        ? `I don't see a ${STAT_LABEL[intent.propStat]} line for ${players.get(playerId)}. These are posted:`
        : `Which ${players.get(playerId)} prop?`,
      choices: offered.map((p) => ({
        label: `${p.playerName} — ${STAT_LABEL[p.stat]}`,
        hint: { gameId: p.gameId, market: "prop", playerId, propStat: p.stat },
      })),
    };
  }

  if (intent.market === "prop") {
    return { kind: "clarify", text: "Which player's prop should I look at?" };
  }

  // 2) Game path.
  const rawSets = intent.teams.map((t) => matchTeamMention(t, data.teams)).filter((s) => s.length > 0);
  // "LA Rams" yields {Rams} and {Rams, Chargers}: keep only the narrower mention.
  const mentionSets = rawSets.filter(
    (set, i) => !rawSets.some((other, j) => j !== i && other.length < set.length && other.every((t) => set.includes(t))),
  );
  const isSingleTeam = mentionSets.length > 0 && new Set(mentionSets.flat().map((t) => t.abbr)).size === 1;
  let candidates: GameRow[] = [];

  if (mentionSets.length === 0) {
    if (pageGame && (intent.refersToCurrentGame || intent.market)) candidates = [pageGame];
    else if (pageGame && intent.teams.length === 0) candidates = [pageGame];
  } else {
    candidates = upcoming.filter((g) =>
      mentionSets.every((set) => set.some((t) => t.abbr === g.homeAbbr || t.abbr === g.awayAbbr)),
    );
    // One team named: only its next game counts.
    if (isSingleTeam) candidates = candidates.slice(0, 1);
    // One ambiguous mention ("New York"): each possible team's next game only.
    else if (mentionSets.length === 1) {
      const nextIds = new Set(
        mentionSets[0]
          .map((t) => candidates.find((g) => g.homeAbbr === t.abbr || g.awayAbbr === t.abbr)?.gameId)
          .filter(Boolean),
      );
      candidates = candidates.filter((g) => nextIds.has(g.gameId));
    }
    // Page game wins a tie when it matches.
    if (candidates.length > 1 && pageGame && candidates.some((g) => g.gameId === pageGame.gameId)) candidates = [pageGame];
  }

  if (candidates.length === 0) {
    if (mentionSets.length > 0) {
      return {
        kind: "refuse",
        reason: "no_upcoming_game",
        text: "I don't see an upcoming game for that team in the next week or so.",
      };
    }
    return {
      kind: "clarify",
      text: 'Which game or player? For example: "Cowboys spread", "Bills vs Broncos total" or "Sam Darnold passing yards".',
    };
  }

  if (candidates.length > 1) {
    return {
      kind: "choose",
      text: "Which game do you mean?",
      choices: candidates.slice(0, 6).map((g) => ({
        label: `${gameLabel(g)} · ${g.dateUtc ? formatKickoffEt(g.dateUtc) : "TBD"}`,
        hint:
          intent.market && intent.market !== "prop"
            ? { gameId: g.gameId, market: intent.market }
            : { gameId: g.gameId, market: "spread", pickMarket: true },
      })),
    };
  }

  const game = candidates[0];
  if (hasStarted(game, now)) {
    return resolveHint({ gameId: game.gameId, market: "spread" }, data, now);
  }
  if (!intent.market) {
    const choices = marketChoices(game, data);
    if (choices.length === 0) return noLine(game, "betting");
    return { kind: "choose", text: `${gameLabel(game)} — which market?`, choices };
  }
  return resolveHint({ gameId: game.gameId, market: intent.market }, data, now);
}

/** A choice button or confirm click: deterministic, no model involved. */
export function resolveSelection(hint: RequestHint, data: ChatData, now: number): ResolveResult {
  if (hint.pickMarket) {
    const game = data.games.find((g) => g.gameId === hint.gameId);
    if (!game) return { kind: "refuse", reason: "no_upcoming_game", text: "I can't find that game on the schedule." };
    if (hasStarted(game, now)) return resolveHint({ gameId: game.gameId, market: "spread" }, data, now);
    const choices = marketChoices(game, data);
    if (choices.length === 0) return noLine(game, "betting");
    return { kind: "choose", text: `${gameLabel(game)} — which market?`, choices };
  }
  return resolveHint(hint, data, now);
}

export { MARKET_LABEL, STAT_LABEL };
