import { describe, expect, it } from "vitest";
import { buildPickPrompt } from "./pick";
import { dataAge, playerSection, type PlayerFiles } from "./playerContext";
import type { ChatData, FrozenRequest, GameRow, PropStat } from "./types";

const NOW = Date.parse("2026-12-22T14:00:00Z");
const ID = "gsis:00-1";

const game = (week: number, dateUtc: string, homeAbbr: string, awayAbbr: string): GameRow => ({
  gameId: `2026_${week}_${awayAbbr}_${homeAbbr}`, week, dateUtc, homeAbbr, awayAbbr,
  homeTeam: homeAbbr, awayTeam: awayAbbr, status: "final", neutralSite: false,
});
const wk13 = game(13, "2026-12-06T18:00:00Z", "lv", "lac");
const wk14 = game(14, "2026-12-13T18:00:00Z", "sea", "lv");
const wk15 = game(15, "2026-12-20T18:00:00Z", "lv", "kc");
const wk16 = game(16, "2026-12-27T18:00:00Z", "den", "lv");

const row = (g: GameRow, actualYards: number, targets: number, vegasLine: number | null) => ({
  gameId: g.gameId, season: 2026, week: g.week, opponentAbbr: "opp", homeAway: "home",
  stat: { targets, receptions: 4, recTds: 0 }, actualYards, vegasLine, oppYdsAllowAvg: 120,
});
const usageRow = (g: GameRow, touchdowns: number) => ({
  gameId: g.gameId, season: 2026, week: g.week, opponent: "opp", homeAway: "home", carries: 0, targets: 6, touchdowns,
  scorerOpportunities: 6, teamScorerOpportunities: 60, rzOpportunities: 2, goalLineOpportunities: 1,
});

const files = (week = 15): PlayerFiles => ({
  history: {
    week, _meta: { generatedAt: "2026-12-21T14:00:00Z" },
    players: { [`${ID}:receiving`]: { market: "receiving", position: "WR", games: [row(wk14, 60, 8, 40.5), row(wk13, 30, 4, 35.5)] } },
    teamDefense: { "den:receiving:WR": { games: [{ season: 2026, week: 14, opponentPlayerName: "Lead Receiver", yardsAllowed: 46, oppPlayerYpg: 68.7 }] } },
  },
  usage: { week, generatedAt: "2026-12-17T14:00:00Z", players: [{ playerId: ID, position: "WR", team: "lv", playerHistory: [usageRow(wk14, 1), usageRow(wk13, 0)] }] },
  yards: {
    generatedAt: "2026-12-21T14:00:00Z",
    games: [{ season: 2026, week: 14, defense: "den", actual: { wrRec: 100 } }, { season: 2026, week: 13, defense: "den", actual: { wrRec: 140 } }],
    rows: [{ team: "den", samples: { 2026: { wrRec: { gamesSampled: 2, deltaYds: -15, gamesAbove: 1, rankYds: 7 } } } }],
  },
  tds: { generatedAt: "2026-12-21T14:00:00Z", rows: [{ team: "den", samples: { 2026: { wrRec: { rank: 6, gamesSampled: 2, touchdownsAllowedTotal: 1 } } } }] },
});

const request = (stat: PropStat = "receivingYards"): FrozenRequest => ({
  sport: "nfl", hint: { gameId: wk16.gameId, market: "prop", playerId: ID, propStat: stat }, gameId: wk16.gameId,
  kickoffUtc: wk16.dateUtc!, awayTeam: "Raiders", homeTeam: "Broncos", market: "prop", lineLabel: "Test Receiver",
  line: stat === "anytimeTd" ? { odds: "+150" } : { point: 45.5 }, player: { id: ID, name: "Test Receiver", stat },
});
const data: Pick<ChatData, "games" | "yardageProps" | "tdProps"> = { games: [wk13, wk14, wk15, wk16], yardageProps: {}, tdProps: {} };
const text = (r: FrozenRequest, f: PlayerFiles) => playerSection(r, f, data, "den", "lv", NOW).join("\n");

describe("player section of a prop breakdown", () => {
  it("gives recent games, usage, hit rates and the defense against his position", () => {
    const out = text(request(), files());
    expect(out).toContain("PLAYER: Test Receiver, WR, LV");
    expect(out).toContain("Last 2 games of 2026: 45.0 yards on 6.0 targets per game");
    expect(out).toContain("today's line of 45.5 in 1 of those 2 games");
    expect(out).toContain("his own closing line in 1 of 2 2026 games");
    expect(out).toContain("60 yards (4 catches on 8 targets, 0 TD, 10% of team carries+targets, 2 red-zone chances), line was 40.5");
    expect(out).toContain("DEN DEFENSE vs WR");
    expect(out).toContain("WR receiving yards allowed (season): 120.0 per game, -15.0 vs what those offenses usually gain, #7");
    expect(out).toContain("WR receiving TDs allowed: 1 in 2 games (season) #6");
    expect(out).toContain("Lead Receiver 46 yards");
  });

  it("says when the log is missing a played game, and when he sat out", () => {
    expect(text(request(), files(15))).toContain("MISSING: week 15 has been played but is not in this log yet");
    const updated = text(request(), files(16));
    expect(updated).toContain("No recorded stat in week 15");
    expect(updated).not.toContain("MISSING");
  });

  it("uses touchdowns and red-zone work for a touchdown prop", () => {
    const out = text(request("anytimeTd"), files());
    expect(out).toContain("scored a rushing or receiving TD in 1");
    expect(out).toContain("WR receiving TDs allowed");
    expect(out).not.toContain("receiving yards allowed");
  });

  it("falls back to usage without a yardage log, and admits when it has nothing", () => {
    const noLog = { ...files(), history: null };
    expect(text(request(), noLog)).toContain("No yardage log on file for this market");
    const nothing = text(request(), { history: null, usage: null, yards: null, tds: null });
    expect(nothing).toContain("No game log on file for this player");
  });

  it("adds nothing to game bets", () => {
    expect(playerSection({ ...request(), market: "spread", player: undefined }, files(), data, "den", "lv", NOW)).toEqual([]);
  });

  it("states data age, and labels the prompt's player data", () => {
    expect(dataAge("2026-12-21T14:00:00Z", NOW)).toBe("Dec 21, 2026 (1 day old)");
    expect(dataAge(undefined, NOW)).toBe("date unknown");
    expect(buildPickPrompt(request(), "", [], new Date(NOW))).toContain("SITE DATA (player log and usage, unit-vs-unit");
  });
});

describe("published player files", () => {
  it("still have the fields the player section reads", async () => {
    const { buildSiteContext } = await import("./context");
    const { loadChatData } = await import("./data");
    const real = await loadChatData(null);
    const rows = Object.values(real.yardageProps.receivingYards ?? {});
    const outputs: string[] = [];
    for (const r of rows.slice(0, 12)) {
      const g = real.games.find((x) => x.gameId === r.gameId);
      if (!g) continue;
      const req: FrozenRequest = { ...request(), gameId: g.gameId, line: { point: r.point }, player: { id: r.playerId, name: r.playerName, stat: "receivingYards" } };
      outputs.push(await buildSiteContext(req, g.homeAbbr, g.awayAbbr, null, real, NOW));
    }
    if (!outputs.length) return; // no props posted right now
    expect(outputs.some((o) => /per game/.test(o) && /DEFENSE vs (WR|TE|RB)/.test(o))).toBe(true);
    for (const o of outputs) expect(o).not.toMatch(/undefined|NaN|JKB|projection/);
  });
});
