import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MatchupPreviewSituation, MatchupPreviewSplitsAndForm } from "./MatchupPreviewPanels";
import type { PreviewGameContext, PreviewSplit } from "@/lib/nfl/previewContext";

const split = (games: number, pf: number | null): PreviewSplit => ({
  games,
  su: { w: games, l: 0, t: 0 },
  ats: { covers: games, losses: 0, pushes: 0, noLine: 0 },
  pointsFor: pf,
  pointsAgainst: pf == null ? null : pf - 7,
});
const teamSplits = (team: string) => ({ team, overall: split(2, 24), home: split(1, 24), away: split(1, 24), neutral: split(0, null) });
const emptyForm = (team: string) => ({
  team,
  games: [],
  window: { games: 0, pointsFor: null, pointsAgainst: null, su: { w: 0, l: 0, t: 0 }, ats: { covers: 0, losses: 0, pushes: 0, noLine: 0 } },
  season: { games: 0, pointsFor: null, pointsAgainst: null },
  opponentsWinPct: null,
});

const context: PreviewGameContext = {
  gameId: "2026_14_BUF_GB",
  season: 2026,
  week: 14,
  homeTeam: "gb",
  awayTeam: "buf",
  kickoffUtc: "2026-12-13T18:00:00.000Z",
  builtAt: "2026-12-08T13:00:00.000Z",
  packetFrozenAt: "2026-12-08T13:00:00.000Z",
  splits: { home: teamSplits("gb"), away: teamSplits("buf") },
  form: {
    home: emptyForm("gb"),
    away: {
      ...emptyForm("buf"),
      games: [{ gameId: "2026_13_BUF_NE", week: 13, kickoffUtc: "2026-12-06T21:25:00.000Z", opponent: "ne", venue: "away", pointsFor: 24, pointsAgainst: 26, result: "L", closingSpread: -8.5, ats: "loss", opponentRecord: { w: 7, l: 5, t: 0 } }],
      window: { games: 1, pointsFor: 24, pointsAgainst: 26, su: { w: 0, l: 1, t: 0 }, ats: { covers: 0, losses: 1, pushes: 0, noLine: 0 } },
      season: { games: 12, pointsFor: 25, pointsAgainst: 19 },
      opponentsWinPct: 0.583,
    },
  },
  rest: { home: { restDays: 7, shortWeek: false, offBye: false }, away: { restDays: 14, shortWeek: false, offBye: true }, restDifferential: -7, divisionalGame: false },
  lineMovement: {
    status: "available",
    sportsbook: "draftkings",
    firstObserved: { homeSpread: -2.5, total: 47.5, observedAt: "2026-12-08T21:50:27.615Z" },
    current: { homeSpread: -3.5, total: 46.5 },
    spreadMove: -1,
    totalMove: -1,
    keyNumbersCrossed: [3],
    currentKeyNumber: null,
    favoriteFlipped: false,
  },
  weather: { status: "unavailable", roof: "open", reason: "Kickoff is beyond the NWS hourly forecast horizon (about 6.5 days).", retrievedAt: "2026-12-08T13:00:00.000Z" },
  sources: [],
};

const away = { abbr: "buf", teamName: "Buffalo Bills" };
const home = { abbr: "gb", teamName: "Green Bay Packers" };

describe("MatchupPreviewPanels", () => {
  it("renders rest, an explicit weather gap and code-written line movement", () => {
    render(<MatchupPreviewSituation context={context} away={away} home={home} />);
    expect(screen.getByText(/Buffalo Bills: 14 days of rest \(off a bye\)/)).toBeInTheDocument();
    expect(screen.getByText(/Buffalo Bills has 7 more days of rest/)).toBeInTheDocument();
    expect(screen.getByTestId("preview-weather")).toHaveTextContent("Weather unavailable: Kickoff is beyond the NWS hourly forecast horizon");
    expect(screen.getByTestId("preview-line-movement")).toHaveTextContent("The spread moved from GB -2.5 (earliest observed) to GB -3.5. It crossed the key number 3.");
  });

  it("renders venue splits and last-5 form, including a team with no games", () => {
    render(<MatchupPreviewSplitsAndForm context={context} away={away} home={home} />);
    expect(screen.getByText("Home/Away Splits")).toBeInTheDocument();
    expect(screen.getByText(/0-1 straight up, 0-1 ATS over the last 1/)).toBeInTheDocument();
    expect(screen.getByText("at NE")).toBeInTheDocument();
    expect(screen.getByText("-8.5")).toBeInTheDocument();
    expect(screen.getByText("Green Bay Packers: no completed games yet.")).toBeInTheDocument();
  });
});
