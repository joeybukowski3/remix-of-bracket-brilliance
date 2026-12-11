import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { NflJkbBreakdownArtifact } from "@/lib/nfl/jkbBreakdown";
import { buildPickOfTheWeekArtifact, formatPickRecord, gradePick, isNflJkbPickOfTheWeekArtifact } from "@/lib/nfl/jkbPickOfTheWeek";

const dir = join(__dirname, "../../../public/data/nfl/2026/jkb-breakdowns");
const load = (id: string) => JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as NflJkbBreakdownArtifact;
const teams = { away: { code: "TB", name: "Tampa Bay Buccaneers" }, home: { code: "BAL", name: "Baltimore Ravens" } };

describe("gradePick", () => {
  it("grades spread picks for either side, and totals over and under", () => {
    expect(gradePick({ ...teams, market: "ats", side: "TB", line: 2.5 }, { away: 20, home: 22 })).toBe("win");
    expect(gradePick({ ...teams, market: "ats", side: "TB", line: 2.5 }, { away: 17, home: 20 })).toBe("loss");
    expect(gradePick({ ...teams, market: "ats", side: "BAL", line: -3 }, { away: 17, home: 20 })).toBe("push");
    expect(gradePick({ ...teams, market: "total", side: "Under", line: 43.5 }, { away: 20, home: 23 })).toBe("win");
    expect(gradePick({ ...teams, market: "total", side: "Over", line: 43.5 }, { away: 20, home: 23 })).toBe("loss");
    expect(gradePick({ ...teams, market: "total", side: "Over", line: 43 }, { away: 20, home: 23 })).toBe("push");
  });
});

describe("buildPickOfTheWeekArtifact", () => {
  const tb = { ...load("2026_14_TB_BAL"), pickOfTheWeek: "ats" as const };
  const kc = load("2026_14_KC_CIN");
  const path = "/nfl/matchups/2026/week-14/tampa-bay-buccaneers-at-baltimore-ravens";

  it("builds the pick from the marked game only and leaves it pending without a final", () => {
    const a = buildPickOfTheWeekArtifact({ season: 2026, breakdowns: [kc, tb], matchupPaths: new Map([[tb.gameId, path]]), results: [] });
    expect(isNflJkbPickOfTheWeekArtifact(a)).toBe(true);
    expect(a.picks).toHaveLength(1);
    expect(a.picks[0]).toMatchObject({ week: 14, gameId: "2026_14_TB_BAL", selection: "TB +2.5", side: "TB", line: 2.5, decision: "bet", confidence: 6.5, matchupPath: path, result: "pending" });
    expect(a.pending).toBe(1);
    expect(formatPickRecord(a.record)).toBe("0-0");
  });

  it("grades once the final is in, at the report's line", () => {
    const a = buildPickOfTheWeekArtifact({ season: 2026, breakdowns: [tb], matchupPaths: new Map(), results: [{ gameId: "2026_14_TB_BAL", awayScore: 24, homeScore: 21, final: true }] });
    expect(a.picks[0]).toMatchObject({ result: "win", finalScore: { away: 24, home: 21 }, matchupPath: null });
    expect(a.record).toEqual({ w: 1, l: 0, p: 0 });
    const notFinal = buildPickOfTheWeekArtifact({ season: 2026, breakdowns: [tb], matchupPaths: new Map(), results: [{ gameId: "2026_14_TB_BAL", awayScore: 24, homeScore: 21, final: false }] });
    expect(notFinal.picks[0].result).toBe("pending");
  });

  it("refuses two picks in one week", () => {
    expect(() => buildPickOfTheWeekArtifact({ season: 2026, breakdowns: [tb, { ...kc, pickOfTheWeek: "total" }], matchupPaths: new Map(), results: [] })).toThrow(/more than one Pick of the Week/);
  });
});
