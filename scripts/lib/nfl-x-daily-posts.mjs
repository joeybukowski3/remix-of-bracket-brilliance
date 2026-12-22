/**
 * Daily NFL post drafts for the JoeKnowsBall X account. Pure: callers pass the
 * already-parsed public artifacts and a clock. Nothing here can post.
 *
 * `links: false` is for automatic posting: X charges far more for a post that
 * contains a URL, so those posts say "link in bio". `card` describes the picture an
 * automatic post attaches (nfl-x-card.mjs); `image` is the fallback if it cannot be drawn.
 *
 * Non-game day: one free data post. Game day: one pick post plus one data post
 * that invites readers to ask Max Evee about their own pick.
 */
import { ordinal } from "./nfl-x-card.mjs";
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
/** A rank gap this wide is a real mismatch worth leading with. */
const MIN_RANK_GAP = 10;
const MAX_WEEKDAYS = { Tue: "assistant", Fri: "assistant", Sat: "fantasy" };
const LINK_IN_BIO = "Link in bio (21+).";

const DEFENSE_METRICS = [
  ["wrRec", "wide receivers", "receiving yards"],
  ["teRec", "tight ends", "receiving yards"],
  ["rbRush", "running backs", "rushing yards"],
  ["pass", "passing games", "passing yards"],
];
const UNITS = [
  { yards: "pass", off: "off.passYardsPerGame", def: "def.opponentPassYardsPerGame" },
  { yards: "rush", off: "off.rushYardsPerGame", def: "def.opponentRushYardsPerGame" },
];
/** The comparison picture, top to bottom. Per-game numbers, because every fan reads them. */
const COMPARE_STATS = [
  ["Points scored", "off.pointsPerGame"],
  ["Points allowed", "def.pointsAllowedPerGame"],
  ["Passing yards", "off.passYardsPerGame"],
  ["Passing allowed", "def.opponentPassYardsPerGame"],
  ["Rushing yards", "off.rushYardsPerGame"],
  ["Rushing allowed", "def.opponentRushYardsPerGame"],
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

/** Fields every card shares. Every NFL nickname ends in "s", so possessives only need an apostrophe. */
function cardFor(game, info, details) {
  const side = (abbr) => ({ name: info.nickname(abbr), ...info.brand(abbr) });
  return { away: side(game.away), home: side(game.home), label: `NFL Week ${game.week}`, when: kickoffLabel(game.kickoff), ...details };
}

function pickPost(pick, info) {
  const { season, nickname, links } = info;
  const { game } = pick;
  const matchup = `${nickname(game.away)} at ${nickname(game.home)}, ${kickoffLabel(game.kickoff)}`;
  const isSide = pick.type === "side";
  const call = isSide ? `${nickname(pick.team)} ${formatLine(pick.line)}` : `${pick.player} ${pick.side} ${pick.line} passing yards`;
  const fair = isSide ? `${nickname(pick.fairSpread.team)} ${formatLine(pick.fairSpread.line)}` : String(pick.projection);
  const reason = isSide ? `Our AI's fair line: ${fair}` : `Our model projects ${fair}.`;
  const cta = links ? ["See the full matchup and our other picks (21+):", gameUrl(game, season)] : [`Full matchup and our other picks: ${LINK_IN_BIO.toLowerCase()}`];
  // Both spreads are shown from the side we lean to, so the two numbers compare directly.
  const fairForPick = isSide ? formatLine(pick.fairSpread.team === pick.team ? pick.fairSpread.line : -pick.fairSpread.line) : fair;
  const card = cardFor(game, info, {
    layout: "pick",
    headline: `Our lean: ${isSide ? nickname(pick.team) : `${pick.player} ${pick.side}`}`,
    numbers: isSide
      ? [{ label: "Line right now", value: formatLine(pick.line) }, { label: "Our AI's fair line", value: fairForPick }]
      : [{ label: "Passing yards line", value: String(pick.line) }, { label: "Our projection", value: fair }],
    source: "A lean, not a sure thing. 21+",
  });
  return draft("pick", [`Our lean today: ${call}`, matchup, "", reason, "", ...cta], { gameId: game.gameId, image: matchupImage(game, season), card });
}

/** Offense-vs-defense rank gaps for one game, widest first. Empty when the stats are missing. */
export function rankGaps(game, teamStats) {
  const teams = teamStats?.windows?.["season-current"]?.teams ?? {};
  const rows = [];
  for (const [offense, defense] of [[game.away, game.home], [game.home, game.away]]) {
    for (const unit of UNITS) {
      const [gained, offRank] = teams[offense]?.metrics?.[unit.off] ?? [];
      const [allowed, defRank] = teams[defense]?.metrics?.[unit.def] ?? [];
      if ([gained, offRank, allowed, defRank].every(Number.isFinite)) rows.push({ offense, defense, unit, gained, allowed, offRank, defRank, gap: defRank - offRank });
    }
  }
  return rows.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
}

/** The upcoming games with a real mismatch, widest first. */
function mismatches(games, teamStats, now) {
  if (!isFresh(teamStats?._meta?.generatedAt, now, MAX_STATS_AGE_HOURS)) return [];
  return games
    .map((game) => ({ game, gaps: rankGaps(game, teamStats), stats: compareStats(game, teamStats) }))
    .filter(({ gaps, stats }) => stats && gaps.length === 4 && Math.abs(gaps[0].gap) >= MIN_RANK_GAP)
    .sort((a, b) => Math.abs(b.gaps[0].gap) - Math.abs(a.gaps[0].gap));
}

/** Both teams' numbers for the comparison picture, or null if any is missing. */
function compareStats(game, teamStats) {
  const teams = teamStats.windows?.["season-current"]?.teams ?? {};
  const rows = COMPARE_STATS.map(([label, key]) => {
    const [away, home] = [game.away, game.home].map((abbr) => {
      const [value, rank] = teams[abbr]?.metrics?.[key] ?? [];
      return { value, rank };
    });
    return { label, away, home };
  });
  return rows.every((r) => [r.away, r.home].every((s) => Number.isFinite(s.value) && Number.isFinite(s.rank))) ? rows : null;
}

function mismatchLines(gap, nickname) {
  return [
    `${nickname(gap.offense)} offense: ${Math.round(gap.gained)} ${gap.unit.yards} yards a game (${ordinal(gap.offRank)})`,
    `${nickname(gap.defense)} defense: ${Math.round(gap.allowed)} allowed (${ordinal(gap.defRank)})`,
  ];
}

function compareCard({ game, stats }, info) {
  const { nickname, season } = info;
  const wins = { away: 0, home: 0 };
  const rows = stats.map(({ label, away, home }) => {
    if (away.rank < home.rank) wins.away += 1;
    if (home.rank < away.rank) wins.home += 1;
    const side = (s, other) => ({ value: s.value.toFixed(1), rank: s.rank, better: s.rank <= other.rank });
    return { label, away: side(away, home), home: side(home, away) };
  });
  const ahead = wins.away === wins.home ? null : wins.away > wins.home ? "away" : "home";
  return cardFor(game, info, {
    layout: "compare",
    headline: ahead ? `${nickname(game[ahead])} rank higher in ${wins[ahead]} of ${rows.length}` : "Dead even on paper",
    stats: rows,
    source: `Per game, ${season}. Longer bar = better NFL rank.`,
  });
}

/** One strongest fact per game: a defense's last five games vs. what those opponents usually gain. */
export function defenseFacts(games, yardsVsAverage) {
  const lastFive = (team, metric) =>
    (yardsVsAverage?.games ?? [])
      .filter((g) => g.defense === team && g.season === yardsVsAverage.season)
      .sort((a, b) => a.week - b.week)
      .slice(-5)
      .map((g) => ({ opponent: g.offense, actual: g.actual[metric], usual: g.baseline[metric] }));
  const rows = new Map((yardsVsAverage?.rows ?? []).map((r) => [r.team, r.samples?.last5]));
  const facts = [];
  for (const game of games) {
    const options = [];
    for (const [defense, offense] of [[game.home, game.away], [game.away, game.home]]) {
      for (const [metric, group, unit] of DEFENSE_METRICS) {
        const value = rows.get(defense)?.[metric];
        if (value?.gamesSampled !== 5 || !Number.isFinite(value.deltaPct)) continue;
        if (value.rankPct > 5 && value.rankPct < 28) continue;
        options.push({ type: "defense", game, defense, offense, group, unit, pct: value.deltaPct, rank: value.rankPct, lastFive: lastFive(defense, metric) });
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
  const group = fact.group === "passing games" ? "Quarterbacks" : fact.group[0].toUpperCase() + fact.group.slice(1);
  const hook = fact.pct < 0 ? `${group} have gone quiet against the ${nickname(fact.defense)}.` : `${group} have been feasting on the ${nickname(fact.defense)}.`;
  return [hook, "", `Last 5 games: ${pct}% ${fact.pct < 0 ? "below" : "above"} their usual ${fact.unit}.`, `Next up: the ${nickname(fact.offense)}, ${kickoffLabel(fact.game.kickoff)}.`];
}

function factCard(fact, info) {
  const { nickname, brand, season } = info;
  if (fact.type === "split") {
    return cardFor(fact.game, info, {
      layout: "money", handlePct: fact.handlePct, betsPct: fact.betsPct, color: brand(fact.team).color,
      headline: `of the spread money is on the ${nickname(fact.team)} ${formatLine(fact.line)}`,
      source: "DraftKings betting splits. Splits move until kickoff.",
    });
  }
  if (fact.lastFive.length !== 5) return null;
  return cardFor(fact.game, info, {
    layout: "trend", pct: Math.round(fact.pct), games: fact.lastFive, color: brand(fact.defense).color,
    unit: fact.unit[0].toUpperCase() + fact.unit.slice(1),
    headline: `${fact.group === "passing games" ? "" : `${fact.group.replace("wide ", "")}: `}${fact.unit} vs. the ${nickname(fact.defense)}, last 5 games`.replace(/^./, (c) => c.toUpperCase()),
    source: `Compared with each offense's own average, ${season}`,
  });
}

function dataPost(fact, info) {
  const { season, nickname, gameDay, links } = info;
  let cta;
  if (gameDay) cta = links ? "Want the pick? Max Evee's expert-level AI breakdown uses advanced analytics and live lines. First one $1 (21+):" : `Want the pick? Max Evee's expert-level AI breakdown uses advanced analytics and live lines. First one $1. ${LINK_IN_BIO}`;
  else cta = links ? "Free full matchup breakdown:" : "Free full matchup breakdown: link in bio.";
  return draft("data", [...factLines(fact, nickname), "", cta, links ? gameUrl(fact.game, season) : null], { gameId: fact.game.gameId, image: matchupImage(fact.game, season), card: factCard(fact, info) });
}

/**
 * Posts about Max Evee, the paid AI analyst. Each opens with a real mismatch
 * from the game, so the post is worth reading even for someone who never buys.
 * The product is the in-depth game breakdown; the pick or lean comes with it.
 * "Expert-level" describes the read; the copy always says Max is an AI, so it never
 * passes for a human expert's pick. "Live" is only for lines and news: the stats
 * update on a schedule. Each line describes something the product does (api/_lib/chat/pick.ts,
 * api/_lib/chat/fantasy.ts). Never add a win rate, a promise of profit, or a
 * claim about who built or trained it that the owner has not backed with specifics.
 */
const ASSISTANT_POSTS = [
  (game, stat) => [`Biggest mismatch in ${game}:`, "", ...stat, "", "Max Evee, our AI, makes an expert-level call on it using advanced analytics, live lines and injury news."],
  (game, stat) => [`Betting ${game}? Start here.`, "", ...stat, "", "Get an expert-level pick or lean from Max Evee, our AI: advanced analytics, live lines and injury news."],
  (game, stat) => [`Does this decide ${game}?`, "", ...stat, "", "Max Evee, our AI, turns advanced analytics, live lines and injury news into an expert-level pick or lean."],
  (game, stat) => [`${game}, in two numbers:`, "", ...stat, "", "Want the pick? Max Evee, our AI, makes an expert-level call from advanced analytics, live lines and injury news."],
];

function assistantPost(mismatch, dayNumber, info) {
  const { nickname, season } = info;
  const { game, gaps } = mismatch;
  const copy = ASSISTANT_POSTS[dayNumber % ASSISTANT_POSTS.length];
  return draft("assistant", [...copy(`${nickname(game.away)} at ${nickname(game.home)}`, mismatchLines(gaps[0], nickname)), "", `First one $1. ${LINK_IN_BIO}`], { gameId: game.gameId, image: matchupImage(game, season), card: compareCard(mismatch, info) });
}

const FANTASY_GROUPS = { "wide receivers": "receiver", "tight ends": "tight end", "running backs": "running back" };

/** Free sit/start help, led by the friendliest matchup of the week. */
function fantasyPost(facts, info) {
  const fact = facts.find((f) => f.type === "defense" && f.pct > 0 && FANTASY_GROUPS[f.group]);
  if (!fact) return null;
  const { nickname, season } = info;
  const lines = [
    `Thinking about starting a ${nickname(fact.offense)} ${FANTASY_GROUPS[fact.group]}?`, "",
    `The ${nickname(fact.defense)} have let ${fact.group} go ${Math.round(fact.pct)}% above their usual ${fact.unit} over the last 5 games.`, "",
    "Stuck on another sit/start call? Ask Max Evee, our AI analyst. It's free. Link in bio.",
  ];
  return draft("fantasy", lines, { gameId: fact.game.gameId, image: matchupImage(fact.game, season), card: factCard(fact, info) });
}

/** Builds the day's drafts. `notes` says in plain words why anything is missing. */
export function buildDailyNflPosts({ now, season, teams, matchups, handicaps = {}, market, projections, yardageMarket, injuries, yardsVsAverage, splits, teamStats, links = true }) {
  const names = new Map(teams.map((t) => [t.abbr, t.shortName]));
  const nickname = (abbr) => {
    const name = names.get(abbr);
    if (!name) throw new Error(`Unknown NFL team: ${abbr}`);
    return name;
  };
  const brands = new Map(teams.map((t) => [t.abbr, { color: t.primaryColor, logo: t.logoUrl }]));
  const today = etDate(now);
  const dayNumber = Math.floor(Date.parse(today) / (24 * HOUR_MS));
  const upcoming = upcomingGames(matchups, now);
  const todays = upcoming.filter((g) => etDate(g.kickoff) === today);
  const gameDay = todays.length > 0;
  const info = { season, nickname, brand: (abbr) => brands.get(abbr), gameDay, links };
  const posts = [];
  const notes = [];

  let pick = null;
  if (gameDay) {
    pick = selectSidePick({ games: todays, handicaps, market, now }) ?? selectPassingPick({ games: todays, projections, yardageMarket, injuries, now });
    if (pick) posts.push(pickPost(pick, info));
    else notes.push("No pick today: no published lean or passing-yards edge still holds at the current line.");
  }

  const pool = gameDay ? todays : upcoming;
  const otherGames = pool.filter((g) => g.gameId !== pick?.game.gameId);
  const games = otherGames.length ? otherGames : pool;
  const facts = [...splitFacts(games, splits, now).slice(0, 1), ...(isFresh(yardsVsAverage?.generatedAt, now, MAX_STATS_AGE_HOURS) ? defenseFacts(games, yardsVsAverage) : [])].slice(0, ROTATION_SIZE);
  if (facts.length) {
    posts.push(dataPost(facts[dayNumber % facts.length], info));
  } else notes.push("No data post: no upcoming game has a strong enough stat.");

  const assistant = (topic) => {
    if (topic === "fantasy") return fantasyPost(facts, info);
    const options = mismatches(games, teamStats, now).slice(0, ROTATION_SIZE);
    return options.length ? assistantPost(options[dayNumber % options.length], dayNumber, info) : null;
  };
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
