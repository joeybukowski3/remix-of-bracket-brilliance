import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lineChanged, resetLiveLinesCache, withLiveLines } from "./liveLines";
import { resolveHint } from "./resolve";
import type { ChatData, FrozenRequest } from "./types";

const NOW = Date.parse("2026-12-24T15:00:00Z");
const GAME = "2026_16_DAL_LA";

const data: ChatData = {
  teams: [
    { abbr: "dal", nflverseAbbr: "DAL", slug: "dallas-cowboys", name: "Dallas Cowboys", shortName: "Cowboys" },
    { abbr: "lar", nflverseAbbr: "LA", slug: "la-rams", name: "LA Rams", fullName: "Los Angeles Rams", shortName: "Rams" },
  ],
  games: [
    { gameId: GAME, week: 16, dateUtc: "2026-12-26T21:25:00.000Z", awayTeam: "Dallas Cowboys", homeTeam: "LA Rams", awayAbbr: "dal", homeAbbr: "lar", status: "scheduled", neutralSite: false },
  ],
  market: { [GAME]: { gameId: GAME, spread: { home: -3.5, away: 3.5 }, moneyline: { home: -180, away: 150 }, total: 48.5 } },
  yardageProps: {},
  tdProps: {},
  marketAsOf: "2026-12-23T22:10:00.000Z",
};

const event = {
  commence_time: "2026-12-26T21:25:00Z",
  home_team: "Los Angeles Rams",
  away_team: "Dallas Cowboys",
  bookmakers: [
    {
      key: "fanduel",
      markets: [
        { key: "spreads", outcomes: [{ name: "Los Angeles Rams", price: -110, point: -5 }, { name: "Dallas Cowboys", price: -110, point: 5 }] },
        { key: "totals", outcomes: [{ name: "Over", price: -110, point: 47 }, { name: "Under", price: -110, point: 47 }] },
      ],
    },
    {
      key: "draftkings",
      markets: [
        { key: "spreads", outcomes: [{ name: "Dallas Cowboys", price: -110, point: 4.5 }, { name: "Los Angeles Rams", price: -110, point: -4.5 }] },
      ],
    },
  ],
};

const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const hint = (market: "spread" | "total" | "moneyline") => ({ gameId: GAME, market });

beforeEach(() => {
  resetLiveLinesCache();
  vi.stubEnv("ODDS_API_KEY", "test-key");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("withLiveLines", () => {
  it("replaces the saved line with the first preferred book's, and says when it was checked", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond([event]));
    const live = await withLiveLines(data, GAME, NOW, 60_000);
    const spread = resolveHint(hint("spread"), live as ChatData, NOW);
    expect(spread).toMatchObject({ kind: "confirm", request: { lineLabel: "Spread: Rams -4.5 (DraftKings)", line: { homeSpread: -4.5, awaySpread: 4.5 } } });
    expect(spread.text).toContain("Live line, checked Thu 10:00 AM ET");
    // Only DraftKings has 4.5, so FanDuel's price at 5 must not be mixed in. Away side first.
    expect(spread).toMatchObject({ request: { prices: { sides: [{ price: -110, book: "draftkings" }, { price: -110, book: "draftkings" }], fair: 0.5, books: 1 } } });
    expect(resolveHint(hint("total"), live as ChatData, NOW)).toMatchObject({ request: { lineLabel: "Total: 47 (FanDuel)" } });
  });

  it("keeps and labels the saved line for a market no book has priced", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond([event]));
    const live = await withLiveLines(data, GAME, NOW, 60_000);
    const moneyline = resolveHint(hint("moneyline"), live as ChatData, NOW);
    expect(moneyline.text).toContain("Not a live line: last updated Wed 5:10 PM ET");
  });

  it("labels a touchdown price with the time it was saved", () => {
    const td = { playerId: "gsis:9", playerName: "Test Back", team: "lar", gameId: GAME, anytimeTdOdds: 150, anytimeTdBook: "fanduel", oddsUpdatedAt: "2026-12-23T22:10:00Z" };
    const result = resolveHint({ gameId: GAME, market: "prop", playerId: "gsis:9", propStat: "anytimeTd" }, { ...data, tdProps: { "gsis:9": td } }, NOW);
    expect(result).toMatchObject({ kind: "confirm", request: { lineLabel: "Test Back anytime TD +150 (FanDuel)" } });
    expect(result.text).toContain("Not a live line: last updated Wed 5:10 PM ET");
  });

  it("reuses a recent answer and refetches an old one", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => respond([event]));
    await withLiveLines(data, GAME, NOW, 60_000);
    await withLiveLines(data, GAME, NOW + 30_000, 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await withLiveLines(data, GAME, NOW + 61_000, 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null and backs off when the feed fails, without logging the key", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => respond({ message: "quota" }, 401));
    expect(await withLiveLines(data, GAME, NOW, 60_000)).toBeNull();
    expect(await withLiveLines(data, GAME, NOW + 1000, 60_000)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("test-key");
  });

  it("returns null without a key, for an unlisted game, or once the game is under way", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(respond([{ ...event, commence_time: "2026-12-24T14:00:00Z" }]));
    vi.stubEnv("ODDS_API_KEY", "");
    expect(await withLiveLines(data, GAME, NOW, 60_000)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("ODDS_API_KEY", "test-key");
    const sameDay = { ...data, games: [{ ...data.games[0], dateUtc: "2026-12-24T18:00:00.000Z" }] };
    expect(await withLiveLines(sameDay, GAME, NOW, 60_000)).toBeNull();
    expect(await withLiveLines(data, GAME, NOW, 60_000)).toBeNull();
  });
});

describe("lineChanged", () => {
  const request = (market: FrozenRequest["market"], line: FrozenRequest["line"]) => ({ market, line }) as FrozenRequest;

  it("flags any spread or total move", () => {
    expect(lineChanged({ homeSpread: -3.5 }, request("spread", { homeSpread: -3.5, book: "fanduel" }))).toBe(false);
    expect(lineChanged({ homeSpread: -3.5 }, request("spread", { homeSpread: -4 }))).toBe(true);
    expect(lineChanged({ total: 48.5 }, request("total", { total: 47.5 }))).toBe(true);
  });

  it("ignores small moneyline drift, including across even money", () => {
    const now = request("moneyline", { homeMoneyline: -105, awayMoneyline: -115 });
    expect(lineChanged({ homeMoneyline: 105, awayMoneyline: -120 }, now)).toBe(false);
    expect(lineChanged({ homeMoneyline: 120, awayMoneyline: -140 }, now)).toBe(true);
    expect(lineChanged({ homeMoneyline: "x" }, now)).toBe(true);
  });

  it("flags a changed prop, and accepts a request from an older page that sends no line", () => {
    const prop = request("prop", { point: 78.5, over: "-110", under: "-110", book: "fanduel" });
    expect(lineChanged({ point: 78.5, over: "-110", under: "-110" }, prop)).toBe(false);
    expect(lineChanged({ point: 80.5, over: "-110", under: "-110" }, prop)).toBe(true);
    expect(lineChanged(undefined, prop)).toBe(false);
  });
});

describe("checkout", () => {
  const post = async (seenLine: unknown) => {
    vi.resetModules();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.doMock("./data", () => ({ loadChatData: async () => data }));
    const countPaidOrders = vi.fn(async () => {
      throw new Error("reached orders");
    });
    vi.doMock("./orders", async () => ({ ...(await vi.importActual<object>("./orders")), countPaidOrders }));
    const { POST } = await import("../../chat/[action]");
    const response = await POST(
      new Request("https://example.com/api/chat/checkout", {
        method: "POST",
        body: JSON.stringify({
          visitorId: "11111111-1111-4111-8111-111111111111",
          conversationId: "22222222-2222-4222-8222-222222222222",
          ageConfirmed: true,
          email: "fan@example.com",
          hint: hint("spread"),
          seenLine,
        }),
      }),
    );
    return { status: response.status, body: await response.json(), countPaidOrders };
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock("./data");
    vi.doUnmock("./orders");
  });

  it("stops before payment and asks again when the live line moved", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond([event]));
    const { status, body, countPaidOrders } = await post({ homeSpread: -3.5, checkedAt: "2026-12-24T14:58:00.000Z" });
    expect(status).toBe(409);
    expect(body.reply).toMatchObject({ kind: "confirm", request: { line: { homeSpread: -4.5 } } });
    expect(body.reply.text).toMatch(/line moved before you checked out\. You have not been charged/);
    expect(countPaidOrders).not.toHaveBeenCalled();
  });

  it("goes on to payment when the line is unchanged", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond([event]));
    const { status, countPaidOrders } = await post({ homeSpread: -4.5, checkedAt: "2026-12-24T14:58:00.000Z" });
    expect(countPaidOrders).toHaveBeenCalled();
    expect(status).toBe(503); // the stubbed order store, i.e. past the line check
  });

  it("says the live check failed instead of claiming the line moved", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
    const { status, body } = await post({ homeSpread: -4.5, checkedAt: "2026-12-24T14:58:00.000Z" });
    expect(status).toBe(409);
    expect(body.reply.text).toMatch(/couldn't re-check the live line/);
    expect(body.reply.text).toMatch(/Not a live line/);
  });
});
