/**
 * Daily NFL post drafts for the JoeKnowsBall X account. Pure: callers pass the
 * already-parsed public artifacts and a clock. Nothing here can post.
 *
 * Non-game day: one free data post. Game day: one pick post plus one data post
 * that invites readers to ask The Sharp about their own pick.
 */
import { weightedLength, X_CHARACTER_LIMIT } from "./mlb-x-caption-budget.mjs";

const SITE = "https://www.joeknowsball.com";
const UTM = "?utm_source=x&utm_medium=social&utm_campaign=nfl_daily";
const HOUR_MS = 3_600_000;
const MAX_MARKET_AGE_HOURS = 36;
/** Betting splits swing through the day, so an old share would be wrong to quote. */
const MAX_SPLIT_AGE_HOURS = 12;
const LOOKAHEAD_DAYS = 8;
/** A bigger move than this in our favor usually means news the write-up never saw. */
const MAX_FAVORABLE_MOVE = 2.5;
const MIN_PASSING_GAP_YARDS = 15;
const MIN_SPLIT_HANDLE_PCT = 75;
const ROTATION_SIZE = 7;

const DEFENSE_METRICS = [
  ["wrRec", "wide receivers", "receiving yards"],
  ["teRec", "tight ends", "receiving yards"],
  ["rbRush", "running backs", "rushing yards"],
  ["pass", "passing games", "passing yards"],
];

export function etDate(value) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(value));
}

function kickoffLabel(value) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" });
  return `${parts.format(new Date(value))} ET`;
}

export function formatLine(line) {
  if (line === 0) return "PK";
  return line > 0 ? `+${line}` : String(line);
}

function isFresh(timestamp, now, maxHours = MAX_MARKET_AGE_HOURS) {
  const age = now - Date.parse(timestamp ?? "");
  return Number.isFinite(age) && age <= maxHours * HOUR_MS;
}

function gameUrl(game, season) {
  return `${SITE}/nfl/matchups/${season}/week-${game.week}/${game.gameSlug}${UTM}`;
}

function draft(kind, lines, details = {}) {
  const text = lines.join("\n");
  const length = weightedLength(text);
  if (length > X_CHARACTER_LIMIT) throw new Error(`${kind} post is ${length} characters, over the X limit.`);
  return { kind, text, length, ...details };
}

/** Games not yet started, soonest first. */
export function upcomingGames(games, now) {
  return games
    .filter((g) => g.gameSlug && Date.parse(g.kickoff) > now && Date.parse(g.kickoff) <= now + LOOKAHEAD_DAYS * 24 * HOUR_MS)
    .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff) || a.gameId.localeCompare(b.gameId));
}

/** The published Claude lean with the best cover number whose line is still as good as when it was written. */
export function selectSidePick({ games, handicaps, market, now }) {
  if (!isFresh(market?._meta?.generatedAt, now)) return null;
  const picks = [];
  for (const game of games) {
    const record = handicaps[game.gameId]?.handicapV2?.claude;
    const line = market.currentMarket?.[game.gameId]?.spread?.[record?.preferredSide];
    if (!record || !["BET", "LEAN"].includes(record.verdict) || !Number.isFinite(line)) continue;
    const move = line - record.preferredLine;
    if (move < 0 || move > MAX_FAVORABLE_MOVE) continue;
    picks.push({ type: "side", game, team: record.preferredTeam, line, fairSpread: record.fairSpread, verdict: record.verdict, score: record.coverProbabilityPreferred });
  }
  return picks.sort((a, b) => Number(b.verdict === "BET") - Number(a.verdict === "BET") || b.score - a.score)[0] ?? null;
}

/** Passing yards only: the one prop market where the model has graded above break-even. */
export function selectPassingPick({ games, projections, yardageMarket, injuries, now }) {
  const byId = new Map(games.map((g) => [g.gameId, g]));
  const picks = [];
  for (const row of projections?.rows ?? []) {
    const game = byId.get(row.gameId);
    const quote = yardageMarket?.canonical?.passingYards?.[row.playerId];
    if (!game || row.market !== "passing" || row.status !== "projected") continue;
    if (!quote || quote.gameId !== row.gameId || !isFresh(quote.lastUpdate, now)) continue;
    const listed = (injuries?.teams?.[row.team]?.entries ?? []).some((e) => `gsis:${e.gsisId}` === row.playerId && e.gameStatus);
    const gap = row.projectedYards - quote.point;
    if (listed || Math.abs(gap) < MIN_PASSING_GAP_YARDS) continue;
    picks.push({ type: "prop", game, player: row.playerName, side: gap > 0 ? "over" : "under", line: quote.point, projection: Math.round(row.projectedYards), score: Math.abs(gap) });
  }
  return picks.sort((a, b) => b.score - a.score)[0] ?? null;
}

function pickPost(pick, { season, nickname }) {
  const { game } = pick;
  const matchup = `${nickname(game.away)} at ${nickname(game.home)}, ${kickoffLabel(game.kickoff)}`;
  const body =
    pick.type === "side"
      ? [`Our lean today: ${nickname(pick.team)} ${formatLine(pick.line)}`, matchup, "", `Our AI's fair line: ${nickname(pick.fairSpread.team)} ${formatLine(pick.fairSpread.line)}`]
      : [`Our lean today: ${pick.player} ${pick.side} ${pick.line} passing yards`, matchup, "", `Our model projects ${pick.projection}.`];
  return draft("pick", [...body, "", "See the full matchup and our other picks (21+):", gameUrl(game, season)], { gameId: game.gameId });
}

/** One strongest fact per game: a defense's last five games vs. what those opponents usually gain. */
export function defenseFacts(games, yardsVsAverage) {
  const rows = new Map((yardsVsAverage?.rows ?? []).map((r) => [r.team, r.samples?.last5]));
  const facts = [];
  for (const game of games) {
    const options = [];
    for (const [defense, offense] of [[game.home, game.away], [game.away, game.home]]) {
      for (const [metric, group, unit] of DEFENSE_METRICS) {
        const value = rows.get(defense)?.[metric];
        if (value?.gamesSampled !== 5 || !Number.isFinite(value.deltaPct)) continue;
        if (value.rankPct > 5 && value.rankPct < 28) continue;
        options.push({ type: "defense", game, defense, offense, group, unit, pct: value.deltaPct, rank: value.rankPct });
      }
    }
    options.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    if (options[0]) facts.push(options[0]);
  }
  return facts.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
}

/** Lopsided spread money from the DraftKings splits feed. */
export function splitFacts(games, splits, now) {
  const byId = new Map(games.map((g) => [g.gameId, g]));
  return (splits?.games ?? [])
    .flatMap((g) => (g.markets?.spread ?? []).map((s) => ({ type: "split", game: byId.get(g.gameId), ...s })))
    .filter((s) => s.game && s.handlePct >= MIN_SPLIT_HANDLE_PCT && isFresh(s.capturedAt, now, MAX_SPLIT_AGE_HOURS))
    .sort((a, b) => b.handlePct - a.handlePct);
}

function factLines(fact, nickname) {
  const matchup = `${nickname(fact.game.away)} at ${nickname(fact.game.home)}, ${kickoffLabel(fact.game.kickoff)}`;
  if (fact.type === "split") {
    return [`${fact.handlePct}% of the spread money at DraftKings is on the ${nickname(fact.team)} ${formatLine(fact.line)}, from ${fact.betsPct}% of the bets.`, "", matchup];
  }
  const pct = Math.round(Math.abs(fact.pct));
  const trend = fact.pct < 0
    ? `have held opposing ${fact.group} to ${pct}% below their usual ${fact.unit}`
    : `have let opposing ${fact.group} go ${pct}% above their usual ${fact.unit}`;
  return [`Over their last 5 games, the ${nickname(fact.defense)} ${trend}.`, "", `Next up: the ${nickname(fact.offense)}, ${kickoffLabel(fact.game.kickoff)}.`];
}

function dataPost(fact, { season, nickname, gameDay }) {
  const cta = gameDay
    ? "Got a pick of your own? Ask The Sharp, our AI analyst, on the game page. First pick $1 (21+):"
    : "Free full matchup breakdown:";
  return draft("data", [...factLines(fact, nickname), "", cta, gameUrl(fact.game, season)], { gameId: fact.game.gameId });
}

/** Builds the day's drafts. `notes` says in plain words why anything is missing. */
export function buildDailyNflPosts({ now, season, teams, matchups, handicaps = {}, market, projections, yardageMarket, injuries, yardsVsAverage, splits }) {
  const names = new Map(teams.map((t) => [t.abbr, t.shortName]));
  const nickname = (abbr) => {
    const name = names.get(abbr);
    if (!name) throw new Error(`Unknown NFL team: ${abbr}`);
    return name;
  };
  const today = etDate(now);
  const upcoming = upcomingGames(matchups, now);
  const todays = upcoming.filter((g) => etDate(g.kickoff) === today);
  const gameDay = todays.length > 0;
  const posts = [];
  const notes = [];

  let pick = null;
  if (gameDay) {
    pick = selectSidePick({ games: todays, handicaps, market, now }) ?? selectPassingPick({ games: todays, projections, yardageMarket, injuries, now });
    if (pick) posts.push(pickPost(pick, { season, nickname }));
    else notes.push("No pick today: no published lean or passing-yards edge still holds at the current line.");
  }

  const pool = gameDay ? todays : upcoming;
  const otherGames = pool.filter((g) => g.gameId !== pick?.game.gameId);
  const games = otherGames.length ? otherGames : pool;
  const facts = [...splitFacts(games, splits, now).slice(0, 1), ...defenseFacts(games, yardsVsAverage)].slice(0, ROTATION_SIZE);
  if (facts.length) {
    const dayNumber = Math.floor(Date.parse(today) / (24 * HOUR_MS));
    posts.push(dataPost(facts[dayNumber % facts.length], { season, nickname, gameDay }));
  } else notes.push("No data post: no upcoming game has a strong enough stat.");

  return { date: today, gameDay, posts, notes };
}
