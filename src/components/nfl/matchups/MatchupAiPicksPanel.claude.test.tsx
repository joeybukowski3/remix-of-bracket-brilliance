/** NFL preview engine Layer 2 -- the Claude tab on AI Picks: shown only when handicapV2.claude exists, with its graded record line. */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MatchupAiPicksPanel from "@/components/nfl/matchups/MatchupAiPicksPanel";
import type { NflAiHandicapPresentation } from "@/lib/nfl/aiHandicapPresentation";
import { buildClaudeHandicapResults } from "@/lib/nfl/claudeHandicapResults";
import { GROK_V2_LAC_BUF, LAC_BUF_AWAY, LAC_BUF_HOME } from "@/lib/nfl/__fixtures__/aiHandicapV2LacBuf";

const UNAVAILABLE = (provider: "grok" | "chatgpt", displayName: string) => ({ status: "analysis_unavailable" as const, provider, displayName, reason: "no_analysis_yet" as const });
const CLAUDE = { ...GROK_V2_LAC_BUF, provider: "claude" as const, displayName: "Claude", preferredTeam: "lac", preferredSide: "away" as const, preferredLine: 7 };

function presentation(v2: NflAiHandicapPresentation["handicapV2"]): NflAiHandicapPresentation {
  return {
    schemaVersion: "nfl-ai-handicap-presentation-v1",
    gameId: "2026_03_LAC_BUF",
    season: 2026,
    week: 3,
    kickoff: "2026-09-27T17:00:00.000Z",
    homeTeam: LAC_BUF_HOME,
    awayTeam: LAC_BUF_AWAY,
    generatedAt: "2026-09-25T21:30:00.000Z",
    handicappers: { grokowski: UNAVAILABLE("grok", "Grokowski"), chattyIce: UNAVAILABLE("chatgpt", "Chatty Ice") },
    handicapV2: v2,
  };
}

const RESULTS = buildClaudeHandicapResults({
  season: 2026,
  records: [{ week: 3, gameId: "2026_03_LAC_BUF", verdict: "LEAN", preferredSide: "away", preferredTeam: "lac", preferredLine: 7 }],
  results: [{ gameId: "2026_03_LAC_BUF", homeScore: 30, awayScore: 24, final: true }],
  resultsAsOf: null,
});

describe("Claude tab", () => {
  it("is absent when there is no Claude handicap", () => {
    render(<MatchupAiPicksPanel presentation={presentation({ grokowski: GROK_V2_LAC_BUF, chattyIce: null })} loading={false} error={null} />);
    expect(screen.queryByRole("tab", { name: "Claude" })).toBeNull();
    expect(screen.queryByTestId("ai-handicap-summary-claude")).toBeNull();
  });

  it("renders the Claude card and tab, and the graded record line on its tab", () => {
    render(<MatchupAiPicksPanel presentation={presentation({ grokowski: GROK_V2_LAC_BUF, chattyIce: null, claude: CLAUDE })} loading={false} error={null} claudeResults={RESULTS} />);
    expect(screen.getByTestId("ai-handicap-summary-claude")).toHaveTextContent("LAC +7");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Grokowski", "Chatty Ice", "Claude"]);
    expect(screen.queryByTestId("claude-handicap-record")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Claude" }));
    expect(screen.getByTestId("claude-handicap-record")).toHaveTextContent("1-0-0");
    expect(screen.getByTestId("claude-handicap-record")).toHaveTextContent("This game: Covered");
  });
});
