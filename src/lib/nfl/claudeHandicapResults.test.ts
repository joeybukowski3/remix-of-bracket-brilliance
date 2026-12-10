import { describe, expect, it } from "vitest";
import { buildClaudeHandicapResults, formatRecordLine, gradeAts, isClaudeHandicapResultsArtifact } from "@/lib/nfl/claudeHandicapResults";

describe("gradeAts", () => {
  it("grades the preferred side's margin plus its line", () => {
    expect(gradeAts({ preferredSide: "home", preferredLine: -7, homeScore: 28, awayScore: 20 })).toBe("win");
    expect(gradeAts({ preferredSide: "home", preferredLine: -7, homeScore: 27, awayScore: 20 })).toBe("push");
    expect(gradeAts({ preferredSide: "home", preferredLine: -7, homeScore: 24, awayScore: 20 })).toBe("loss");
    expect(gradeAts({ preferredSide: "away", preferredLine: 3.5, homeScore: 24, awayScore: 21 })).toBe("win");
    expect(gradeAts({ preferredSide: "away", preferredLine: -2.5, homeScore: 24, awayScore: 21 })).toBe("loss");
  });
});

describe("buildClaudeHandicapResults", () => {
  const records = [
    { week: 15, gameId: "2026_15_B_A", verdict: "BET" as const, preferredSide: "home" as const, preferredTeam: "a", preferredLine: -3 },
    { week: 15, gameId: "2026_15_D_C", verdict: "LEAN" as const, preferredSide: "away" as const, preferredTeam: "d", preferredLine: 6.5 },
    { week: 15, gameId: "2026_15_F_E", verdict: "PASS" as const, preferredSide: "home" as const, preferredTeam: "e", preferredLine: -1 },
    { week: 14, gameId: "2026_14_H_G", verdict: "LEAN" as const, preferredSide: "home" as const, preferredTeam: "g", preferredLine: -7 },
    { week: 15, gameId: "2026_15_J_I", verdict: "BET" as const, preferredSide: "home" as const, preferredTeam: "i", preferredLine: -2 },
  ];
  const results = [
    { gameId: "2026_15_B_A", homeScore: 24, awayScore: 17, final: true },
    { gameId: "2026_15_D_C", homeScore: 31, awayScore: 20, final: true },
    { gameId: "2026_15_F_E", homeScore: 20, awayScore: 10, final: true },
    { gameId: "2026_14_H_G", homeScore: 27, awayScore: 20, final: true },
    { gameId: "2026_15_J_I", homeScore: 10, awayScore: 0, final: false },
  ];
  const artifact = buildClaudeHandicapResults({ season: 2026, records, results, resultsAsOf: "2026-12-15T11:10:00Z" });

  it("counts BET + LEAN as plays, keeps PASS separate and leaves unfinished games pending", () => {
    expect(formatRecordLine(artifact.summary.plays)).toBe("1-1-1");
    expect(formatRecordLine(artifact.summary.bet)).toBe("1-0-0");
    expect(formatRecordLine(artifact.summary.lean)).toBe("0-1-1");
    expect(formatRecordLine(artifact.summary.pass)).toBe("1-0-0");
    expect(artifact.summary.pending).toBe(1);
    expect(artifact.games.find((g) => g.gameId === "2026_15_J_I")).toMatchObject({ result: "pending", homeScore: null });
  });

  it("is deterministic and sorted by week then game", () => {
    expect(artifact.games.map((g) => g.gameId)).toEqual(["2026_14_H_G", "2026_15_B_A", "2026_15_D_C", "2026_15_F_E", "2026_15_J_I"]);
    expect(JSON.stringify(buildClaudeHandicapResults({ season: 2026, records: [...records].reverse(), results, resultsAsOf: "2026-12-15T11:10:00Z" }))).toBe(JSON.stringify(artifact));
    expect(isClaudeHandicapResultsArtifact(artifact)).toBe(true);
    expect(isClaudeHandicapResultsArtifact({ schemaVersion: "other" })).toBe(false);
  });
});
