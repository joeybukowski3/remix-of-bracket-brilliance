/** JKB game breakdown on the JKB Picks tab, rendered from the published week 14 TB @ BAL artifact. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MatchupJkbBreakdown from "@/components/nfl/matchups/MatchupJkbBreakdown";
import { formatReportDate, formatSpread, isNflJkbBreakdownArtifact, type NflJkbBreakdownArtifact } from "@/lib/nfl/jkbBreakdown";

const ARTIFACT = JSON.parse(readFileSync(join(__dirname, "../../../../public/data/nfl/2026/jkb-breakdowns/2026_14_TB_BAL.json"), "utf8")) as NflJkbBreakdownArtifact;

describe("MatchupJkbBreakdown", () => {
  it("shows the projection, both picks with their conditions, and the snapshot caveat", () => {
    render(<MatchupJkbBreakdown artifact={ARTIFACT} />);
    expect(screen.getByRole("heading", { name: /JKB Breakdown: Tampa Bay Buccaneers at Baltimore Ravens/ })).toBeInTheDocument();
    expect(screen.getByTestId("jkb-breakdown-projection")).toHaveTextContent("TB 23 – BAL 20");
    expect(screen.getByTestId("jkb-breakdown-projection")).toHaveTextContent("Fair line BAL +3");
    const ats = screen.getByTestId("jkb-breakdown-ats");
    expect(ats).toHaveTextContent("TB +2.5");
    expect(within(ats).getByText("BET")).toBeInTheDocument();
    expect(ats).toHaveTextContent("Confidence 6.5/10");
    expect(ats).toHaveTextContent("+2.5 or better; -110 or better");
    expect(screen.getByTestId("jkb-breakdown-total")).toHaveTextContent("Under 43.5");
    expect(within(screen.getByTestId("jkb-breakdown-total")).getByText("PASS")).toBeInTheDocument();
    expect(screen.getByTestId("jkb-breakdown-snapshot")).toHaveTextContent("Research snapshot: Thu, Dec 10 (preliminary)");
  });

  it("renders the market, efficiency and form tables and links every source", () => {
    render(<MatchupJkbBreakdown artifact={ARTIFACT} />);
    expect(screen.getByRole("table", { name: "Market snapshot" })).toHaveTextContent("+2.5 (-115)");
    const efficiency = screen.getByRole("table", { name: /Season efficiency/ });
    expect(efficiency).toHaveTextContent("154.6 (#1)");
    expect(efficiency).toHaveTextContent("-0.039");
    expect(screen.getByRole("table", { name: /Home, away and recent form/ })).toHaveTextContent("0-5");
    expect(screen.getByText(/W13 vs Los Angeles Chargers 20-12 \(W\)/)).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(ARTIFACT.game.sources.length);
  });
});

describe("jkbBreakdown helpers", () => {
  it("formats lines and dates, and checks the artifact's game id", () => {
    expect(formatSpread(0)).toBe("PK");
    expect(formatSpread(-9.5)).toBe("-9.5");
    expect(formatSpread(null)).toBe("—");
    expect(formatReportDate("2026-12-10")).toBe("Thu, Dec 10");
    expect(isNflJkbBreakdownArtifact(ARTIFACT, "2026_14_TB_BAL")).toBe(true);
    expect(isNflJkbBreakdownArtifact(ARTIFACT, "2026_14_KC_CIN")).toBe(false);
  });
});

describe("Pick of the Week badge", () => {
  it("marks only the picked market and links to the Pick of the Week page", () => {
    render(<MemoryRouter><MatchupJkbBreakdown artifact={{ ...ARTIFACT, pickOfTheWeek: "ats" }} /></MemoryRouter>);
    expect(within(screen.getByTestId("jkb-breakdown-ats")).getByTestId("jkb-breakdown-potw-badge")).toHaveAttribute("href", "/nfl/pick-of-the-week");
    expect(within(screen.getByTestId("jkb-breakdown-total")).queryByTestId("jkb-breakdown-potw-badge")).toBeNull();
  });
});
