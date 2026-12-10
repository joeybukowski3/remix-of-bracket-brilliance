import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildPreviewLineMovement,
  buildPreviewTeamForm,
  buildPreviewTeamSplits,
  closingSpreadFromHistory,
  type GameContextMarket,
  type GamesArtifactGame,
  type PreviewResultRow,
} from "./nfl-full-game-context";
import { fetchKickoffWeather, gustAtKickoff, parseWindMph, periodAtKickoff, roofForStadium, type FetchLike } from "./nfl-weather-nws";
import { writeOnce } from "../build-nfl-preview-packets";

const g = (gameId: string, week: number, dateUtc: string, awayAbbr: string, homeAbbr: string, extra: Partial<GamesArtifactGame> = {}): GamesArtifactGame => ({
  gameId, season: 2026, week, seasonType: "REG", dateUtc, awayAbbr, homeAbbr, status: "final", stadium: null, isDome: false, neutralSite: false, ...extra,
});
const r = (gameId: string, awayAbbr: string, homeAbbr: string, awayScore: number, homeScore: number): PreviewResultRow => ({
  gameId, awayAbbr, homeAbbr, awayScore, homeScore, final: true,
});

// buf: W1 home beat mia 27-20 (-3, cover); W2 at nyj lost 17-20 (+2.5, loss); W3 neutral vs ne 24-21 (-3 push);
// W4 home vs kc no line, won 30-10; W5 (the previewed game) is excluded; W6 later game excluded.
const games: GamesArtifactGame[] = [
  g("2026_01_MIA_BUF", 1, "2026-09-13T17:00:00.000Z", "mia", "buf"),
  g("2026_02_BUF_NYJ", 2, "2026-09-20T17:00:00.000Z", "buf", "nyj"),
  g("2026_03_NE_BUF", 3, "2026-09-27T13:30:00.000Z", "ne", "buf", { neutralSite: true }),
  g("2026_04_KC_BUF", 4, "2026-10-04T17:00:00.000Z", "kc", "buf"),
  g("2026_05_BUF_DEN", 5, "2026-10-11T20:25:00.000Z", "buf", "den", { status: "scheduled" }),
  g("2026_06_BUF_MIA", 6, "2026-10-18T17:00:00.000Z", "buf", "mia", { status: "scheduled" }),
  g("2026_01_KC_NYJ", 1, "2026-09-13T17:00:00.000Z", "kc", "nyj"),
];
const results: PreviewResultRow[] = [
  r("2026_01_MIA_BUF", "mia", "buf", 20, 27),
  r("2026_02_BUF_NYJ", "buf", "nyj", 17, 20),
  r("2026_03_NE_BUF", "ne", "buf", 21, 24),
  r("2026_04_KC_BUF", "kc", "buf", 10, 30),
  r("2026_01_KC_NYJ", "kc", "nyj", 13, 10),
];
const closingHomeLines = new Map<string, number | null>([
  ["2026_01_MIA_BUF", -3],
  ["2026_02_BUF_NYJ", -2.5],
  ["2026_03_NE_BUF", -3],
  ["2026_04_KC_BUF", null],
]);
const input = { team: "buf", season: 2026, beforeKickoffUtc: "2026-10-11T20:25:00.000Z", games, results, closingHomeLines };

describe("closingSpreadFromHistory", () => {
  const kickoffUtc = "2026-09-13T17:00:00.000Z";
  it("uses the priority book's last capture before kickoff and ignores later captures", () => {
    const out = closingSpreadFromHistory({
      kickoffUtc,
      series: [
        { sportsbook: "bovada", capturedAt: "2026-09-13T16:00:00.000Z", spread: { homeLine: -4 } },
        { sportsbook: "draftkings", capturedAt: "2026-09-10T12:00:00.000Z", spread: { homeLine: -2.5 } },
        { sportsbook: "draftkings", capturedAt: "2026-09-13T15:00:00.000Z", spread: { homeLine: -3 } },
        { sportsbook: "draftkings", capturedAt: "2026-09-13T18:00:00.000Z", spread: { homeLine: -6 } },
      ],
    });
    expect(out).toEqual({ homeLine: -3, sportsbook: "draftkings", capturedAt: "2026-09-13T15:00:00.000Z" });
  });
  it("falls back to the alphabetically first book and returns null with no usable capture", () => {
    expect(closingSpreadFromHistory({ kickoffUtc, series: [
      { sportsbook: "lowvig", capturedAt: "2026-09-12T00:00:00.000Z", spread: { homeLine: 1 } },
      { sportsbook: "bovada", capturedAt: "2026-09-12T00:00:00.000Z", spread: { homeLine: 1.5 } },
    ] })?.sportsbook).toBe("bovada");
    expect(closingSpreadFromHistory({ kickoffUtc, series: [{ sportsbook: "draftkings", capturedAt: "2026-09-12T00:00:00.000Z", spread: { homeLine: null } }] })).toBeNull();
    expect(closingSpreadFromHistory(null)).toBeNull();
  });
});

describe("buildPreviewTeamSplits", () => {
  it("counts only final regular-season games before kickoff and separates neutral sites", () => {
    const s = buildPreviewTeamSplits(input);
    expect(s.overall.games).toBe(4);
    expect(s.overall.su).toEqual({ w: 3, l: 1, t: 0 });
    expect(s.overall.ats).toEqual({ covers: 1, losses: 1, pushes: 1, noLine: 1 });
    expect(s.home).toMatchObject({ games: 2, su: { w: 2, l: 0, t: 0 }, ats: { covers: 1, losses: 0, pushes: 0, noLine: 1 }, pointsFor: 28.5, pointsAgainst: 15 });
    // away line is the home (NYJ) -2.5, so BUF is +2.5 and a 3-point loss misses the cover
    expect(s.away).toMatchObject({ games: 1, ats: { covers: 0, losses: 1, pushes: 0, noLine: 0 } });
    expect(s.neutral).toMatchObject({ games: 1, ats: { covers: 0, losses: 0, pushes: 1, noLine: 0 } });
  });
  it("returns null averages (never zero) for an empty split", () => {
    const s = buildPreviewTeamSplits({ ...input, beforeKickoffUtc: "2026-09-01T00:00:00.000Z" });
    expect(s.overall).toMatchObject({ games: 0, pointsFor: null, pointsAgainst: null });
  });
});

describe("buildPreviewTeamForm", () => {
  it("lists recent games newest first with team-oriented lines and point-in-time opponent records", () => {
    const f = buildPreviewTeamForm(input);
    expect(f.games.map((x) => x.week)).toEqual([4, 3, 2, 1]);
    expect(f.games[2]).toMatchObject({ opponent: "nyj", venue: "away", result: "L", closingSpread: 2.5, ats: "loss" });
    expect(f.games[0]).toMatchObject({ opponent: "kc", closingSpread: null, ats: null, opponentRecord: { w: 1, l: 1, t: 0 } });
    expect(f.window).toMatchObject({ games: 4, pointsFor: 24.5, pointsAgainst: 17.8 });
    expect(f.season.games).toBe(4);
    expect(f.opponentsWinPct).not.toBeNull();
  });
});

const market = (first: number | null, current: number | null): GameContextMarket => ({
  sportsbook: "draftkings",
  selectionReason: "priority",
  spread: { homeLine: current, awayLine: current == null ? null : -current, homePrice: -110, awayPrice: -110 },
  total: { line: 44.5, overPrice: -110, underPrice: -110 },
  moneyline: { homePrice: null, awayPrice: null },
  firstObserved: { spread: first, total: 43.5, observedAt: "2026-12-08T21:50:27.615Z" },
  lineMovement: { spread: first != null && current != null ? current - first : null, total: 1 },
  freshness: "fresh",
  openingLineCaveat: true,
  provenance_status: "available",
});

describe("buildPreviewLineMovement", () => {
  it("flags key numbers crossed, the current key number and a favorite flip", () => {
    expect(buildPreviewLineMovement(market(-2.5, -3.5))).toMatchObject({ keyNumbersCrossed: [3], currentKeyNumber: null, favoriteFlipped: false });
    expect(buildPreviewLineMovement(market(-6.5, -2.5))).toMatchObject({ keyNumbersCrossed: [3], favoriteFlipped: false });
    expect(buildPreviewLineMovement(market(-8, -3))).toMatchObject({ keyNumbersCrossed: [7], currentKeyNumber: 3 });
    expect(buildPreviewLineMovement(market(1.5, -1))).toMatchObject({ keyNumbersCrossed: [], favoriteFlipped: true });
    expect(buildPreviewLineMovement(market(null, -3))).toMatchObject({ keyNumbersCrossed: [], currentKeyNumber: null });
  });
});

describe("NWS weather", () => {
  it("parses wind text and roof types", () => {
    expect(parseWindMph("5 mph")).toBe(5);
    expect(parseWindMph("10 to 15 mph")).toBe(15);
    expect(parseWindMph("calm")).toBeNull();
    expect(roofForStadium("Ford Field")).toBe("dome");
    expect(roofForStadium("AT&T Stadium")).toBe("retractable");
    expect(roofForStadium("Lambeau Field")).toBe("open");
    expect(roofForStadium("Somewhere New")).toBe("unknown");
  });
  it("picks the hourly period and gust interval containing kickoff", () => {
    const periods = [
      { startTime: "2026-12-13T12:00:00-05:00", endTime: "2026-12-13T13:00:00-05:00", temperature: 30 },
      { startTime: "2026-12-13T13:00:00-05:00", endTime: "2026-12-13T14:00:00-05:00", temperature: 31 },
    ];
    expect(periodAtKickoff(periods, "2026-12-13T18:00:00.000Z")?.temperature).toBe(31);
    expect(periodAtKickoff(periods, "2026-12-14T18:00:00.000Z")).toBeNull();
    const gust = gustAtKickoff({ uom: "wmoUnit:km_h-1", values: [{ validTime: "2026-12-13T16:00:00+00:00/PT3H", value: 40 }] }, "2026-12-13T18:00:00.000Z");
    expect(gust).toBe(25);
  });

  const base = { latitude: 44.5, longitude: -88.06, kickoffUtc: "2026-12-13T18:00:00.000Z", now: new Date("2026-12-08T13:00:00.000Z") };
  const fakeFetch = (periods: unknown[]): FetchLike => async (url) => ({
    ok: true,
    status: 200,
    json: async () =>
      url.includes("/points/")
        ? { properties: { forecastHourly: "https://api.weather.gov/h", forecastGridData: "https://api.weather.gov/g" } }
        : url.endsWith("/h")
          ? { properties: { updateTime: "2026-12-08T12:00:00+00:00", periods } }
          : { properties: { windGust: { uom: "wmoUnit:km_h-1", values: [] } } },
  });

  it("never fetches for a fixed dome or a neutral site", async () => {
    const neverFetch: FetchLike = async () => { throw new Error("should not fetch"); };
    expect((await fetchKickoffWeather({ ...base, stadium: "Ford Field", neutralSite: false, isDomeFlag: true, fetchImpl: neverFetch })).status).toBe("indoor");
    const neutral = await fetchKickoffWeather({ ...base, stadium: "Wembley Stadium", neutralSite: true, isDomeFlag: false, fetchImpl: neverFetch });
    expect(neutral).toMatchObject({ status: "unavailable" });
  });
  it("returns the kickoff forecast, or unavailable beyond the horizon", async () => {
    const periods = [{ startTime: "2026-12-13T13:00:00-05:00", endTime: "2026-12-13T14:00:00-05:00", temperature: 31, windSpeed: "10 mph", windDirection: "W", probabilityOfPrecipitation: { value: 20 }, shortForecast: "Snow Showers" }];
    const wx = await fetchKickoffWeather({ ...base, stadium: "Lambeau Field", neutralSite: false, isDomeFlag: false, fetchImpl: fakeFetch(periods) });
    expect(wx).toMatchObject({ status: "forecast", roof: "open", temperatureF: 31, windMph: 10, precipChancePct: 20, gustMph: null, forecastUpdatedAt: "2026-12-08T12:00:00+00:00" });
    const far = await fetchKickoffWeather({ ...base, stadium: "Lambeau Field", neutralSite: false, isDomeFlag: false, fetchImpl: fakeFetch([]) });
    expect(far).toMatchObject({ status: "unavailable" });
  });
});

describe("writeOnce", () => {
  it("writes a new packet and never overwrites an existing one", () => {
    const dir = mkdtempSync(join(tmpdir(), "preview-packet-"));
    const path = join(dir, "week-15", "2026_15_X_Y.tuesday.json");
    expect(writeOnce(path, { v: 1 })).toBe(true);
    expect(writeOnce(path, { v: 2 })).toBe(false);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ v: 1 });
  });
});
