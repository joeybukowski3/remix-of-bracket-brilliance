/**
 * nfl-x-daily-posts.test.mjs
 * Run via: node --test scripts/lib/nfl-x-daily-posts.test.mjs
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDailyNflPosts } from "./nfl-x-daily-posts.mjs";

const NOW = Date.parse("2026-12-27T15:00:00Z");
const FRESH = "2026-12-27T13:00:00Z";
const teams = [["hou", "Texans"], ["jax", "Jaguars"], ["kc", "Chiefs"], ["ne", "Patriots"]].map(([abbr, shortName]) => ({ abbr, shortName }));
const jaxHou = { gameId: "G1", week: 16, away: "jax", home: "hou", gameSlug: "jacksonville-jaguars-at-houston-texans", kickoff: "2026-12-27T18:00:00Z" };
// 8:15 PM ET, already the next day in UTC.
const neKc = { gameId: "G2", week: 16, away: "ne", home: "kc", gameSlug: "new-england-patriots-at-kansas-city-chiefs", kickoff: "2026-12-28T01:15:00Z" };
const handicaps = {
  G1: { handicapV2: { claude: { verdict: "LEAN", preferredSide: "away", preferredTeam: "jax", preferredLine: 3.5, coverProbabilityPreferred: 60, fairSpread: { team: "jax", line: -3.5 } } } },
};
const market = (away) => ({ _meta: { generatedAt: FRESH }, currentMarket: { G1: { spread: { home: -away, away } } } });
const last5 = (deltaPct, rankPct) => ({ last5: { wrRec: { gamesSampled: 5, deltaPct, rankPct } } });
const yardsVsAverage = { generatedAt: "2026-12-26T13:00:00Z", rows: [{ team: "kc", samples: last5(-33.6, 1) }, { team: "hou", samples: last5(32.3, 30) }] };
const passing = (point, lastUpdate = FRESH) => ({
  projections: { rows: [{ gameId: "G2", playerId: "gsis:1", playerName: "Patrick Mahomes", team: "kc", market: "passing", status: "projected", projectedYards: 250.4 }] },
  yardageMarket: { canonical: { passingYards: { "gsis:1": { gameId: "G2", point, lastUpdate } } } },
});
const build = (overrides = {}) => buildDailyNflPosts({ now: NOW, season: 2026, teams, matchups: [jaxHou, neKc], handicaps, market: market(3.5), yardsVsAverage, ...overrides });

describe("buildDailyNflPosts", () => {
  it("posts one pick and one data invite, from different games, on a game day", () => {
    const { gameDay, posts } = build();
    assert.equal(gameDay, true);
    assert.deepEqual(posts.map((p) => [p.kind, p.gameId]), [["pick", "G1"], ["data", "G2"]]);
    assert.match(posts[0].text, /Jaguars \+3\.5/);
    assert.match(posts[0].text, /https:\/\/www\.joeknowsball\.com\/nfl\/matchups\/2026\/week-16\/jacksonville-jaguars-at-houston-texans\?utm_source=x/);
    assert.match(posts[1].text, /Wide receivers have gone quiet against the Chiefs\.\n\nLast 5 games: 34% below their usual receiving yards/);
    assert.match(posts[1].text, /expert-level AI breakdown uses advanced analytics and live lines\. First one \$1/);
    for (const post of posts) assert.ok(post.length <= 280);
  });

  it("posts only free data, with no sales line, when nobody plays today", () => {
    const { gameDay, posts } = build({ now: Date.parse("2026-12-26T15:00:00Z") });
    assert.equal(gameDay, false);
    assert.deepEqual(posts.map((p) => p.kind), ["data"]);
    assert.doesNotMatch(posts[0].text, /\$1/);
  });

  it("drops a side whose line got worse, moved too far, passed, or is stale", () => {
    const passed = { G1: { handicapV2: { claude: { ...handicaps.G1.handicapV2.claude, verdict: "PASS" } } } };
    const stale = { ...market(3.5), _meta: { generatedAt: "2026-12-25T13:00:00Z" } };
    for (const overrides of [{ market: market(3) }, { market: market(7) }, { handicaps: passed }, { market: stale }]) {
      const { posts, notes } = build(overrides);
      assert.deepEqual(posts.map((p) => p.kind), ["data"]);
      assert.match(notes[0], /No pick today/);
    }
  });

  it("falls back to a passing prop only with a real gap, a fresh line and a healthy player", () => {
    const pickText = (overrides) => build({ handicaps: {}, ...overrides }).posts.find((p) => p.kind === "pick")?.text;
    assert.match(pickText(passing(228.5)), /Patrick Mahomes over 228\.5 passing yards/);
    assert.equal(pickText(passing(245.5)), undefined);
    assert.equal(pickText(passing(228.5, "2026-12-24T13:00:00Z")), undefined);
    const injuries = { teams: { kc: { entries: [{ gsisId: "1", gameStatus: "QUESTIONABLE" }] } } };
    assert.equal(pickText({ ...passing(228.5), injuries }), undefined);
  });

  it("quotes lopsided spread money only from a recent capture", () => {
    const text = (capturedAt) => {
      const splits = { games: [{ gameId: "G2", markets: { spread: [{ team: "ne", line: 10.5, handlePct: 87, betsPct: 82, capturedAt }] } }] };
      return build({ splits, yardsVsAverage: null }).posts.find((p) => p.kind === "data")?.text;
    };
    assert.match(text(FRESH), /87% of the spread money at DraftKings is on the Patriots \+10\.5/);
    assert.equal(text("2026-12-26T13:00:00Z"), undefined);
  });

  it("never uses a game that has already started", () => {
    const { posts } = build({ now: Date.parse("2026-12-27T20:00:00Z") });
    assert.deepEqual(posts.map((p) => p.gameId), ["G2"]);
  });

  it("writes nothing when there are no upcoming games", () => {
    assert.deepEqual(build({ now: Date.parse("2027-03-01T15:00:00Z") }).posts, []);
  });
});
