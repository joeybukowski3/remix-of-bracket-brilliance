import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../chat/[action]";
import { answerFantasy, buildFantasyData, lineupWeek, matchFantasyPlayer, scanFantasyMentions, takeIsGrounded } from "./fantasy";
import { coerceIntent, isFantasyText } from "./intent";
import { normalize } from "./resolve";
import type { ChatData, ChatIntent } from "./types";

const NOW = Date.parse("2026-12-19T15:00:00Z");

const game = (gameId: string, away: string, home: string, dateUtc: string) => ({
  gameId, week: 15, dateUtc, awayTeam: away.toUpperCase(), homeTeam: home.toUpperCase(), awayAbbr: away, homeAbbr: home, status: "scheduled", neutralSite: false,
});
const data: ChatData = {
  teams: [],
  games: [
    game("2026_15_DAL_LA", "dal", "lar", "2026-12-20T21:25:00Z"),
    game("2026_15_BUF_CHI", "buf", "chi", "2026-12-18T01:15:00Z"),
    { ...game("2026_16_DAL_NYG", "dal", "nyg", "2026-12-27T18:00:00Z"), week: 16 },
  ],
  market: { "2026_15_DAL_LA": { gameId: "2026_15_DAL_LA", spread: { home: -3.5, away: 3.5 }, moneyline: null, total: 48.5 } },
  yardageProps: {},
  tdProps: {},
};

const row = (id: string, playerName: string, position: string, team: string, opponent: string, positionRank: number, pts: number) => ({
  playerId: `gsis:${id}`, playerName, position, team, opponent, homeAway: "home", positionRank, projectedFantasyPoints: pts,
});
const projection = {
  season: 2026,
  week: 15,
  rows: {
    QB: [row("1", "Josh Allen", "QB", "buf", "chi", 1, 25.5)],
    RB: [row("2", "Braelon Allen", "RB", "dal", "lar", 20, 12)],
    WR: [
      row("3", "Puka Nacua", "WR", "lar", "dal", 1, 20),
      row("4", "Davante Adams", "WR", "lar", "dal", 2, 16),
      row("5", "CeeDee Lamb", "WR", "dal", "lar", 3, 15.2),
      row("6", "A.J. Brown", "WR", "dal", "lar", 4, 10),
    ],
    TE: [],
  },
};
const research = {
  rows: [{
    playerId: "gsis:5",
    matchupGrade: "very-tough",
    context: { seasonPpg: { value: 22.58 }, last5Ppg: { value: 25.04 }, opponentFpaSeason: { rank: 29 } },
  }],
};
const statuses: Record<string, string> = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`x${i}`, "active"]));
for (const id of ["1", "2", "3", "5", "6"]) statuses[id] = "active";
statuses["4"] = "out";
const injuries = {
  isHistorical: false,
  dataWeek: 15,
  fantasyAvailability: { week: 15, depthChartAsOf: null, players: statuses },
  teams: { dal: { entries: [{ gsisId: "5", gameStatus: "QUESTIONABLE", injuryDescription: "Knee" }] } },
};
const fantasy = buildFantasyData(projection, research, injuries);

const intent = (o: Partial<ChatIntent>): ChatIntent => ({
  sport: null, teams: [], market: null, player: null, propStat: null, refersToCurrentGame: false, fantasy: true, ...o,
});
const ask = (o: Partial<ChatIntent>, message = "q", take: string | null = null) =>
  answerFantasy(message, intent(o), data, fantasy, NOW, async () => take);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("fantasy wording", () => {
  it("separates lineup questions from bets", () => {
    for (const q of ["Start Lamb or Nacua?", "should I start Lamb over Nacua", "who do I flex", "should i play lamb or nacua"]) {
      expect(isFantasyText(normalize(q)), q).toBe(true);
    }
    for (const q of ["when does the game start", "should I play the over in the Bills game", "Dallas spread"]) {
      expect(isFantasyText(normalize(q)), q).toBe(false);
    }
  });

  it("reads the model's fantasy fields and defaults bad counts to 1", () => {
    expect(coerceIntent({ teams: [], fantasy: true, players: ["Lamb", 3, " "], startCount: 0 })).toMatchObject({
      fantasy: true, players: ["Lamb"], startCount: 1,
    });
  });
});

describe("player matching", () => {
  it("handles initials, surnames and shared surnames", () => {
    expect(matchFantasyPlayer("AJ Brown", fantasy.players).map((p) => p.playerName)).toEqual(["A.J. Brown"]);
    expect(matchFantasyPlayer("Lamb", fantasy.players)).toHaveLength(1);
    expect(matchFantasyPlayer("Allen", fantasy.players)).toHaveLength(2);
    expect(matchFantasyPlayer("Nobody", fantasy.players)).toEqual([]);
    // Nobody means a deep backup when a starter has the same surname.
    const deep = fantasy.players.map((p) => (p.playerName === "Braelon Allen" ? { ...p, positionRank: 60 } : p));
    expect(matchFantasyPlayer("Allen", deep).map((p) => p.playerName)).toEqual(["Josh Allen"]);
  });

  it("scans a message in the order written", () => {
    const stBrown = { ...fantasy.players[0], playerName: "Amon-Ra St. Brown" };
    expect(scanFantasyMentions("st. brown or nacua", [...fantasy.players, stBrown])).toEqual(["st brown", "nacua"]);
    expect(scanFantasyMentions("start nacua or CeeDee Lamb?", fantasy.players)).toEqual(["nacua", "CeeDee Lamb"]);
  });
});

describe("answerFantasy", () => {
  it("starts the higher projection and offers a bet on that game", async () => {
    const r = await ask({ players: ["Lamb", "Nacua"] }, "q", "Nacua has the better projection.");
    expect(r.text).toContain("Start Puka Nacua over CeeDee Lamb.");
    expect(r.text).toContain("Nacua has the better projection.");
    expect(r.text).toContain("listed questionable (knee)");
    expect(r.text).toContain("very tough matchup (LAR allows the 29th-most points to WRs)");
    // Adams is out, so Lamb moves from WR3 to WR2 as on the rankings page.
    expect(r.text).toContain("15.2 projected (WR2)");
    expect(r.upsell?.hint).toEqual({ gameId: "2026_15_DAL_LA", market: "spread", pickMarket: true });
  });

  it("says when the previous week's rosters were used", async () => {
    const intent = { players: ["Lamb", "Nacua"] } as Parameters<typeof answerFantasy>[1];
    const stale = buildFantasyData({ ...projection, rosterWeek: 14 }, research, injuries);
    const r = await answerFantasy("q", intent, data, stale, NOW, async () => null);
    expect(r.text).toContain("Built from Week 14 rosters because Week 15 rosters weren't posted yet.");
    expect((await ask(intent)).text).not.toContain("Built from Week");
  });

  it("never recommends a player who is out or already playing", async () => {
    const r = await ask({ players: ["Davante Adams", "Josh Allen", "AJ Brown"] });
    expect(r.text).toMatch(/^Start A\.J\. Brown\. WR3/);
    expect(r.text).toContain("Davante Adams (WR, LAR vs DAL): ruled out this week. Don't start.");
    expect(r.text).toContain("Josh Allen (QB, BUF vs CHI): Week 15 game has already kicked off.");
  });

  it("honours how many can start", async () => {
    const r = await ask({ players: ["Lamb", "Nacua", "AJ Brown"], startCount: 2 });
    expect(r.text).toContain("Start Puka Nacua and CeeDee Lamb over A.J. Brown.");
  });

  it("asks which player when a name is shared, keeping the others", async () => {
    const r = await ask({ players: ["Allen", "Lamb"] });
    expect(r.choices?.[0]).toEqual({ label: "Josh Allen (QB, BUF)", message: "Fantasy: start Josh Allen or CeeDee Lamb?" });
  });

  it("asks for names, and says when projections are missing", async () => {
    expect((await ask({ players: [] })).text).toMatch(/Give me the players/);
    expect((await answerFantasy("q", intent({}), data, null, NOW)).text).toMatch(/aren't posted yet/);
  });
});

it("uses the earliest week that still has a game to play", () => {
  expect(lineupWeek(data, NOW)).toBe(15);
  expect(lineupWeek(data, Date.parse("2026-12-22T09:00:00Z"))).toBe(16);
});

it("rejects a take with a number that is not in the facts", () => {
  expect(takeIsGrounded("He averages 22.6.", "averaging 22.6")).toBe(true);
  expect(takeIsGrounded("He saw 14 targets.", "averaging 22.6")).toBe(false);
});

it("answers a fantasy message through the chat endpoint", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  const { readFile } = await import("node:fs/promises");
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-20T15:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = new URL(String(url)).pathname;
    if (!path.startsWith("/data/")) return new Response("", { status: 503 });
    if (path.includes("/fantasy/projections/")) return Response.json({ ...projection, week: Number(path.match(/week-(\d+)/)?.[1]) });
    if (path.includes("/fantasy/")) return new Response("", { status: 404 });
    return new Response(await readFile(`public${path}`, "utf8"));
  });
  const id = "00000000-0000-4000-8000-000000000001";
  const response = await POST(
    new Request("https://example.com/api/chat/message", {
      method: "POST",
      body: JSON.stringify({ visitorId: id, conversationId: id, action: "message", message: "Should I start Lamb or Nacua?" }),
    }),
  );
  const { reply } = await response.json();
  expect(reply.kind).toBe("fantasy");
  // Live schedule and injury files decide the verdict, so only the routing is asserted.
  expect(reply.text).toContain("CeeDee Lamb (WR");
});
