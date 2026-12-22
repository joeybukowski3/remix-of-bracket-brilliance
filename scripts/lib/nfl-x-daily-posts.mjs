/**
 * Daily NFL post drafts for the JoeKnowsBall X account. Pure: callers pass the
 * already-parsed public artifacts and a clock. Nothing here can post.
 *
 * `links: false` is for automatic posting: X charges far more for a post that
 * contains a URL, so those posts say "link in bio". `image` is the picture an automatic post attaches.
 *
 * Non-game day: one free data post. Game day: one pick post plus one data post
 * that invites readers to ask Max Evee about their own pick.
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
/** Defense stats older than this no longer describe "the last 5 games". */
const MAX_STATS_AGE_HOURS = 96;
/** Automatic pick posts go out this close to the first kickoff they can cover. */
const PICK_LEAD_HOURS = 3.5;
const DAILY_START_HOUR_ET = 12;
const DAILY_END_HOUR_ET = 21;
const MAX_WEEKDAYS = { Tue: "assistant", Fri: "assistant", Sat: "fantasy" };
const LINK_IN_BIO = "Link in bio (21+).";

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
  const text = lines.filter((line) => line !== null).join("\n");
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

/** Repo path of the matchup share image (scripts/generate-nfl-matchup-share-images.ts). */
function matchupImage(game, season) {
  return `public/og/nfl/matchups/${season}/week-${game.week}/${game.gameSlug}.png`;
}

function pickPost(pick, { season, nickname, links }) {
  const { game } = pick;
  const matchup = `${nickname(game.away)} at ${nickname(game.home)}, ${kickoffLabel(game.kickoff)}`;
  const body =
    pick.type === "side"
      ? [`Our lean today: ${nickname(pick.team)} ${formatLine(pick.line)}`, matchup, "", `Our AI's fair line: ${nickname(pick.fairSpread.team)} ${formatLine(pick.fairSpread.line)}`]
      : [`Our lean today: ${pick.player} ${pick.side} ${pick.line} passing yards`, matchup, "", `Our model projects ${pick.projection}.`];
  const cta = links ? ["See the full matchup and our other picks (21+):", gameUrl(game, season)] : [`Full matchup and our other picks: ${LINK_IN_BIO.toLowerCase()}`];
  return draft("pick", [...body, "", ...cta], { gameId: game.gameId, image: matchupImage(game, season) });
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

function dataPost(fact, { season, nickname, gameDay, links }) {
  let cta;
  if (gameDay) cta = links ? "Get Max Evee's in-depth AI breakdown of this game, with a pick or lean. First one $1 (21+):" : `Get Max Evee's in-depth AI breakdown of this game, with a pick or lean. First one $1. ${LINK_IN_BIO}`;
  else cta = links ? "Free full matchup breakdown:" : "Free full matchup breakdown: link in bio.";
  return draft("data", [...factLines(fact, nickname), "", cta, links ? gameUrl(fact.game, season) : null], { gameId: fact.game.gameId });
}

/**
 * Posts about Max Evee, the paid AI analyst. The product is the in-depth game
 * breakdown; the pick or lean comes with it. Each line describes something the
 * product does (api/_lib/chat/pick.ts, api/_lib/chat/fantasy.ts). Never add a
 * win rate, a promise of profit, or a claim about who built or trained it that
 * the owner has not backed with specifics.
 */
const ASSISTANT_POSTS = [
  (game) => ["Meet Max Evee, our real-time AI betting assistant.", "", `Order an in-depth breakdown of ${game}. It researches injuries, weather and line moves, then weighs them against our matchup data. You get a pick or lean too.`],
  (game) => ["Don't just get a pick. Get the reasons.", "", `Every Max Evee breakdown covers the matchup edges, the key stats, how the bet could lose, and the line where you should pass. Try it on ${game}.`],
  (game) => [`Inside a Max Evee breakdown of ${game}:`, "", "- Each offense vs. the defense across from it", "- EPA, success rate and line play", "- Last 5 games vs. the full season", "- Today's injuries, weather and line moves", "- A pick or lean to finish"],
  (game) => [`Already like a side in ${game}?`, "", "See the whole game first. Max Evee lays out the matchup edges, key stats and honest risks in one organized breakdown, written fresh when you order."],
  (game) => ["Real-time research, organized so you can use it.", "", `Max Evee starts from scratch on every game breakdown you order, and finishes with a pick or lean. Next up: ${game}.`],
];

function assistantPost(topic, game, dayNumber, nickname) {
  const matchup = `${nickname(game.away)} at ${nickname(game.home)}`;
  const image = "public/og/max-evee.png";
  if (topic === "fantasy") {
    return draft("fantasy", ["Stuck on a sit/start call?", "", `Ask Max Evee, our AI assistant, who to start. It checks our weekly projections, the matchup and injury status, and it's free. ${matchup} is on this week's slate.`, "", "Link in bio."], { gameId: game.gameId, image });
  }
  const copy = ASSISTANT_POSTS[dayNumber % ASSISTANT_POSTS.length];
  return draft("assistant", [...copy(matchup), "", `First breakdown $1. ${LINK_IN_BIO}`], { gameId: game.gameId, image });
}

/** Builds the day's drafts. `notes` says in plain words why anything is missing. */
export function buildDailyNflPosts({ now, season, teams, matchups, handicaps = {}, market, projections, yardageMarket, injuries, yardsVsAverage, splits, links = true }) {
  const names = new Map(teams.map((t) => [t.abbr, t.shortName]));
  const nickname = (abbr) => {
    const name = names.get(abbr);
    if (!name) throw new Error(`Unknown NFL team: ${abbr}`);
    return name;
  };
  const today = etDate(now);
  const dayNumber = Math.floor(Date.parse(today) / (24 * HOUR_MS));
  const upcoming = upcomingGames(matchups, now);
  const todays = upcoming.filter((g) => etDate(g.kickoff) === today);
  const gameDay = todays.length > 0;
  const posts = [];
  const notes = [];

  let pick = null;
  if (gameDay) {
    pick = selectSidePick({ games: todays, handicaps, market, now }) ?? selectPassingPick({ games: todays, projections, yardageMarket, injuries, now });
    if (pick) posts.push(pickPost(pick, { season, nickname, links }));
    else notes.push("No pick today: no published lean or passing-yards edge still holds at the current line.");
  }

  const pool = gameDay ? todays : upcoming;
  const otherGames = pool.filter((g) => g.gameId !== pick?.game.gameId);
  const games = otherGames.length ? otherGames : pool;
  const facts = [...splitFacts(games, splits, now).slice(0, 1), ...(isFresh(yardsVsAverage?.generatedAt, now, MAX_STATS_AGE_HOURS) ? defenseFacts(games, yardsVsAverage) : [])].slice(0, ROTATION_SIZE);
  if (facts.length) {
    posts.push(dataPost(facts[dayNumber % facts.length], { season, nickname, gameDay, links }));
  } else notes.push("No data post: no upcoming game has a strong enough stat.");

  const nextGame = upcoming.find((g) => g.gameId !== pick?.game.gameId) ?? upcoming[0];
  const assistant = (topic) => (nextGame ? assistantPost(topic, nextGame, dayNumber, nickname) : null);
  return { date: today, gameDay, posts, notes, assistant };
}

function etClock(now) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(now));
  const get = (type) => parts.find((p) => p.type === type).value;
  return { weekday: get("weekday"), hour: Number(get("hour")) };
}

/**
 * The one automatic post that is due now, or null. `posted` holds the slots
 * already used today, so a late or repeated run can never post a slot twice.
 *
 * nfl-pick:  game days, within PICK_LEAD_HOURS of the next kickoff.
 * nfl-daily: every day from noon ET. A stat, except Max Evee on MAX_WEEKDAYS. A
 *            game day keeps its stat (which already invites a pick), so there is
 *            never a day with two pure ads unless the stats are missing.
 */
export function selectAutoPost(input, posted = new Set()) {
  const { now } = input;
  const day = buildDailyNflPosts({ ...input, links: false });
  const { weekday, hour } = etClock(now);
  const next = upcomingGames(input.matchups, now)[0];
  const pickDue = day.gameDay && Date.parse(next.kickoff) - now <= PICK_LEAD_HOURS * HOUR_MS;

  if (pickDue && !posted.has("nfl-pick")) {
    // No qualifying lean: the second game-day post invites a paid pick instead.
    const post = day.posts.find((p) => p.kind === "pick") ?? day.assistant("assistant");
    return { slot: "nfl-pick", date: day.date, post };
  }
  if (hour >= DAILY_START_HOUR_ET && hour < DAILY_END_HOUR_ET && !posted.has("nfl-daily")) {
    const topic = day.gameDay && MAX_WEEKDAYS[weekday] === "assistant" ? null : MAX_WEEKDAYS[weekday];
    const post = (topic && day.assistant(topic)) || day.posts.find((p) => p.kind === "data") || day.assistant("assistant");
    if (post) return { slot: "nfl-daily", date: day.date, post };
  }
  return null;
}
