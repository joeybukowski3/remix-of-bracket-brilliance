import { describe, expect, it } from "vitest";
import { coerceIntent, parseIntentKeywords } from "./intent";
import { formatKickoffEt, gameFromPagePath, resolveIntent, resolveSelection } from "./resolve";
import { isRateLimited, FREE_MESSAGES_PER_HOUR } from "./store";
import { parseHint } from "../../chat/[action]";
import type { ChatData, ChatIntent } from "./types";

const NOW = Date.parse("2026-12-19T15:00:00Z");

const team = (abbr: string, nflverseAbbr: string, name: string, shortName: string) => ({
  abbr,
  nflverseAbbr,
  name,
  shortName,
  slug: name.toLowerCase().replace(/ /g, "-"),
});

const data: ChatData = {
  teams: [
    team("dal", "DAL", "Dallas Cowboys", "Cowboys"),
    team("lar", "LA", "Los Angeles Rams", "Rams"),
    team("lac", "LAC", "Los Angeles Chargers", "Chargers"),
    team("buf", "BUF", "Buffalo Bills", "Bills"),
    team("den", "DEN", "Denver Broncos", "Broncos"),
    team("sea", "SEA", "Seattle Seahawks", "Seahawks"),
    team("phi", "PHI", "Philadelphia Eagles", "Eagles"),
    team("no", "NO", "New Orleans Saints", "Saints"),
  ],
  games: [
    { gameId: "2026_16_DAL_LA", week: 16, dateUtc: "2026-12-20T21:25:00.000Z", awayTeam: "Dallas Cowboys", homeTeam: "Los Angeles Rams", awayAbbr: "dal", homeAbbr: "lar", status: "scheduled", neutralSite: false },
    { gameId: "2026_16_BUF_DEN", week: 16, dateUtc: "2026-12-20T18:00:00.000Z", awayTeam: "Buffalo Bills", homeTeam: "Denver Broncos", awayAbbr: "buf", homeAbbr: "den", status: "scheduled", neutralSite: false },
    { gameId: "2026_16_LAC_NO", week: 16, dateUtc: "2026-12-21T01:20:00.000Z", awayTeam: "Los Angeles Chargers", homeTeam: "New Orleans Saints", awayAbbr: "lac", homeAbbr: "no", status: "scheduled", neutralSite: false },
    { gameId: "2026_16_SEA_PHI", week: 16, dateUtc: "2026-12-19T13:00:00.000Z", awayTeam: "Seattle Seahawks", homeTeam: "Philadelphia Eagles", awayAbbr: "sea", homeAbbr: "phi", status: "scheduled", neutralSite: false },
  ],
  market: {
    "2026_16_DAL_LA": { gameId: "2026_16_DAL_LA", spread: { home: -3.5, away: 3.5 }, moneyline: { home: -180, away: 150 }, total: 48.5 },
    "2026_16_BUF_DEN": { gameId: "2026_16_BUF_DEN", spread: { home: 2.5, away: -2.5 }, moneyline: { home: 120, away: -140 }, total: null },
    "2026_16_LAC_NO": { gameId: "2026_16_LAC_NO", spread: { home: 1, away: -1 }, moneyline: { home: 100, away: -120 }, total: 44 },
    "2026_16_SEA_PHI": { gameId: "2026_16_SEA_PHI", spread: { home: -2, away: 2 }, moneyline: null, total: 45 },
  },
  yardageProps: {
    passingYards: {
      "gsis:1": { playerId: "gsis:1", playerName: "Dak Prescott", team: "dal", gameId: "2026_16_DAL_LA", bookmaker: "draftkings", point: 255.5, over: "-115", under: "-105" },
    },
    receivingYards: {
      "gsis:2": { playerId: "gsis:2", playerName: "CeeDee Lamb", team: "dal", gameId: "2026_16_DAL_LA", bookmaker: "fanduel", point: 78.5, over: "-110", under: "-110" },
    },
  },
  tdProps: {},
};

const intent = (overrides: Partial<ChatIntent>): ChatIntent => ({
  sport: null,
  teams: [],
  market: null,
  player: null,
  propStat: null,
  refersToCurrentGame: false,
  ...overrides,
});

describe("keyword intent parser", () => {
  it("reads 'side' as the spread and the city as the team", () => {
    const i = parseIntentKeywords("what side do you like in the Dallas game?", data);
    expect(i.teams).toEqual(["dallas"]);
    expect(i.market).toBe("spread");
  });

  it("finds a player prop by full name", () => {
    const i = parseIntentKeywords("Dak Prescott passing yards over?", data);
    expect(i).toMatchObject({ player: "Dak Prescott", market: "prop", propStat: "passingYards" });
  });

  it("does not treat the lowercase word 'no' as the Saints", () => {
    expect(parseIntentKeywords("no idea, any good total?", data).teams).toEqual([]);
    expect(parseIntentKeywords("NO total", data).teams).toEqual(["no"]);
  });

  it("flags non-NFL sports and greetings", () => {
    expect(parseIntentKeywords("best golf bet this week", data).sport).toBe("pga");
    expect(parseIntentKeywords("hello", data).offTopic).toBe(true);
  });
});

describe("coerceIntent", () => {
  it("drops invalid enum values from model output", () => {
    expect(coerceIntent({ sport: "curling", teams: ["Rams"], market: "parlay", player: null, propStat: "x", refersToCurrentGame: true })).toMatchObject({
      sport: null,
      teams: ["Rams"],
      market: null,
      propStat: null,
      refersToCurrentGame: true,
    });
    expect(coerceIntent({ teams: "Rams" })).toBeNull();
  });
});

describe("resolveIntent", () => {
  it("confirms the Dallas spread with kickoff in ET and the favourite's line", () => {
    const r = resolveIntent(intent({ teams: ["Dallas"], market: "spread" }), data, { now: NOW });
    expect(r.kind).toBe("confirm");
    if (r.kind !== "confirm") return;
    expect(r.text).toBe("Dallas Cowboys @ Los Angeles Rams, Sun 4:25 PM ET — Spread: Rams -3.5. Is this right?");
    expect(r.request).toMatchObject({ gameId: "2026_16_DAL_LA", market: "spread", line: { homeSpread: -3.5, awaySpread: 3.5 } });
  });

  it("offers market choices when the market is missing", () => {
    const r = resolveIntent(intent({ teams: ["Cowboys"] }), data, { now: NOW });
    expect(r.kind).toBe("choose");
    if (r.kind === "choose") expect(r.choices.map((c) => c.label)).toEqual(["Spread", "Total (over/under)", "Moneyline"]);
  });

  it("asks which game for an ambiguous city instead of guessing", () => {
    const r = resolveIntent(intent({ teams: ["LA"], market: "total" }), data, { now: NOW });
    expect(r.kind).toBe("choose");
    if (r.kind === "choose") expect(r.choices.map((c) => c.hint.gameId).sort()).toEqual(["2026_16_DAL_LA", "2026_16_LAC_NO"]);
  });

  it("narrows 'LA Rams' to the Rams", () => {
    const r = resolveIntent(intent({ teams: ["LA", "Rams"], market: "total" }), data, { now: NOW });
    expect(r.kind).toBe("confirm");
  });

  it("refuses a game that has kicked off", () => {
    const r = resolveIntent(intent({ teams: ["Eagles"], market: "spread" }), data, { now: NOW });
    expect(r).toMatchObject({ kind: "refuse", reason: "started" });
  });

  it("refuses when no line is posted", () => {
    const r = resolveIntent(intent({ teams: ["Bills"], market: "total" }), data, { now: NOW });
    expect(r).toMatchObject({ kind: "refuse", reason: "no_line" });
  });

  it("refuses unsupported sports and unknown props", () => {
    expect(resolveIntent(intent({ sport: "mlb" }), data, { now: NOW })).toMatchObject({ kind: "refuse", reason: "unsupported_sport" });
    expect(resolveIntent(intent({ player: "Nobody Atall", market: "prop" }), data, { now: NOW })).toMatchObject({ kind: "refuse", reason: "prop_not_offered" });
  });

  it("offers the posted props when the asked stat is not offered", () => {
    const r = resolveIntent(intent({ player: "Lamb", market: "prop", propStat: "rushingYards" }), data, { now: NOW });
    expect(r.kind).toBe("choose");
    if (r.kind === "choose") expect(r.choices[0].hint).toMatchObject({ playerId: "gsis:2", propStat: "receivingYards" });
  });

  it("confirms a player prop with line and book", () => {
    const r = resolveIntent(intent({ player: "Prescott", market: "prop", propStat: "passingYards" }), data, { now: NOW });
    expect(r.kind).toBe("confirm");
    if (r.kind === "confirm") expect(r.request.lineLabel).toBe("Dak Prescott passing yards 255.5 (O -115 / U -105, DraftKings)");
  });

  it("uses the matchup page as 'this game'", () => {
    const pagePath = "/nfl/matchups/2026/week-16/dallas-cowboys-at-los-angeles-rams";
    expect(gameFromPagePath(pagePath, data)?.gameId).toBe("2026_16_DAL_LA");
    const r = resolveIntent(intent({ refersToCurrentGame: true, market: "moneyline" }), data, { pagePath, now: NOW });
    expect(r.kind).toBe("confirm");
    if (r.kind === "confirm") expect(r.request.lineLabel).toBe("Moneyline: Cowboys +150 / Rams -180");
  });

  it("asks for clarification with nothing to go on", () => {
    expect(resolveIntent(intent({ market: "spread" }), data, { now: NOW }).kind).toBe("clarify");
  });
});

describe("resolveSelection", () => {
  it("re-checks kickoff on confirm", () => {
    const later = Date.parse("2026-12-20T22:00:00Z");
    expect(resolveSelection({ gameId: "2026_16_DAL_LA", market: "spread" }, data, later)).toMatchObject({ kind: "refuse", reason: "started" });
  });

  it("turns a game pick into market choices", () => {
    expect(resolveSelection({ gameId: "2026_16_DAL_LA", market: "spread", pickMarket: true }, data, NOW).kind).toBe("choose");
  });
});

describe("parseHint", () => {
  it("rejects malformed hints", () => {
    expect(parseHint({ gameId: "x; drop", market: "spread" })).toBeNull();
    expect(parseHint({ gameId: "2026_16_DAL_LA", market: "parlay" })).toBeNull();
    expect(parseHint({ gameId: "2026_16_DAL_LA", market: "total" })).toEqual({ gameId: "2026_16_DAL_LA", market: "total" });
  });
});

describe("rate limit", () => {
  it("blocks after the free hourly allowance (memory fallback without Supabase)", async () => {
    const id = "11111111-2222-4333-8444-555555555555";
    let limited = false;
    for (let i = 0; i < FREE_MESSAGES_PER_HOUR; i += 1) limited = await isRateLimited(id, NOW + i);
    expect(limited).toBe(false);
    expect(await isRateLimited(id, NOW + 100)).toBe(true);
    expect(await isRateLimited(id, NOW + 61 * 60 * 1000)).toBe(false);
  });
});

it("formats kickoff in Eastern time", () => {
  expect(formatKickoffEt("2026-12-25T01:15:00.000Z")).toBe("Thu 8:15 PM ET");
});
