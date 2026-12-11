import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import NflPickOfTheWeek from "@/pages/NflPickOfTheWeek";
import type { NflJkbBreakdownArtifact } from "@/lib/nfl/jkbBreakdown";
import { buildPickOfTheWeekArtifact } from "@/lib/nfl/jkbPickOfTheWeek";

const TB = JSON.parse(readFileSync(join(__dirname, "../../public/data/nfl/2026/jkb-breakdowns/2026_14_TB_BAL.json"), "utf8")) as NflJkbBreakdownArtifact;
const PATH = "/nfl/matchups/2026/week-14/tampa-bay-buccaneers-at-baltimore-ravens";

function mockFetch(body: unknown, ok = true) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok, json: async () => body }));
}

afterEach(() => vi.unstubAllGlobals());

describe("/nfl/pick-of-the-week", () => {
  it("shows a coming-soon note before the first pick", async () => {
    mockFetch({}, false);
    render(<MemoryRouter><NflPickOfTheWeek /></MemoryRouter>);
    expect(await screen.findByText(/first Pick of the Week is coming soon/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "JKB Pick of the Week" })).toBeInTheDocument();
    expect(screen.getByText(/No pick is a guarantee/)).toHaveTextContent("1-800-GAMBLER");
  });

  it("shows the current pick, links the breakdown and lists the graded history", async () => {
    const artifact = buildPickOfTheWeekArtifact({
      season: 2026,
      breakdowns: [{ ...TB, pickOfTheWeek: "ats" }],
      matchupPaths: new Map([[TB.gameId, PATH]]),
      results: [{ gameId: TB.gameId, awayScore: 24, homeScore: 21, final: true }],
    });
    mockFetch(artifact);
    render(<MemoryRouter><NflPickOfTheWeek /></MemoryRouter>);
    const card = await screen.findByTestId("pick-of-the-week");
    expect(card).toHaveTextContent("TB +2.5");
    expect(card).toHaveTextContent("BET · Confidence 6.5/10");
    expect(within(card).getByRole("link", { name: "Full game breakdown" })).toHaveAttribute("href", `${PATH}#aiPicks`);
    const history = screen.getByRole("table", { name: /Every JKB Pick of the Week/ });
    expect(history).toHaveTextContent("24-21");
    expect(within(history).getByText("Win")).toBeInTheDocument();
    expect(screen.getByText(/1-0 so far/)).toBeInTheDocument();
  });
});
