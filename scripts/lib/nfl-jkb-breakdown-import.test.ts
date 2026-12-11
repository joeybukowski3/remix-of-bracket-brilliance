/** JKB game breakdowns: importing the owner's weekly report (the real week 14 report, archived in the repo). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildJkbBreakdownArtifacts, pickOfTheWeekMarket, siteGameId, type ScheduledGame } from "./nfl-jkb-breakdown-import";
import { isNflJkbBreakdownArtifact } from "../../src/lib/nfl/jkbBreakdown";

const ROOT = join(__dirname, "../..");
const REPORT = JSON.parse(readFileSync(join(ROOT, "data/nfl/jkb-breakdowns/2026/week-14.2026-12-10.json"), "utf8"));
const SCHEDULE = (JSON.parse(readFileSync(join(ROOT, "public/data/nfl/2026/games.json"), "utf8")) as { games: ScheduledGame[] }).games;
const clone = () => JSON.parse(JSON.stringify(REPORT));

describe("buildJkbBreakdownArtifacts", () => {
  it("maps all nine week 14 games to their site game ids and keeps the report's values", () => {
    const result = buildJkbBreakdownArtifacts(REPORT, SCHEDULE);
    expect(result.errors).toEqual([]);
    expect(result.artifacts.map((a) => a.gameId)).toEqual([
      "2026_14_TB_BAL", "2026_14_KC_CIN", "2026_14_HOU_WAS", "2026_14_ATL_CLE", "2026_14_DEN_NYJ",
      "2026_14_CHI_MIA", "2026_14_IND_PHI", "2026_14_NO_CAR", "2026_14_TEN_DET",
    ]);
    const tb = result.artifacts[0];
    expect(isNflJkbBreakdownArtifact(tb, "2026_14_TB_BAL")).toBe(true);
    expect(tb).toMatchObject({ researchDate: "2026-12-10", jkbProjectionsUsed: false });
    expect(tb.game.ats).toMatchObject({ team: "TB", line: 2.5, decision: "bet", confidence_out_of_10: 6.5 });
    expect(tb.game.prediction).toMatchObject({ away_score: 23, home_score: 20, fair_home_spread: 3, fair_total: 43 });
    expect("completed_game_logs" in tb.game.away).toBe(false);
    expect(tb.game.away.recent_games).toHaveLength(5);
  });

  it("builds the site id from season, week and team codes", () => {
    expect(siteGameId(2026, 4, "lac", "sea")).toBe("2026_04_LAC_SEA");
  });

  it("rejects the whole report when any game is wrong, so nothing partial is published", () => {
    const wrongTeam = clone();
    wrongTeam.games[3].away.code = "MIN";
    const r1 = buildJkbBreakdownArtifacts(wrongTeam, SCHEDULE);
    expect(r1.ok).toBe(false);
    expect(r1.artifacts).toEqual([]);
    expect(r1.errors.join("\n")).toMatch(/no scheduled site game 2026_14_MIN_CLE/);

    const wrongKickoff = clone();
    wrongKickoff.games[0].kickoff_at = "2026-12-13T16:25:00-05:00";
    expect(buildJkbBreakdownArtifacts(wrongKickoff, SCHEDULE).errors.join("\n")).toMatch(/does not match the schedule/);

    const badDecision = clone();
    badDecision.games[0].ats.decision = "hammer";
    expect(buildJkbBreakdownArtifacts(badDecision, SCHEDULE).errors.join("\n")).toMatch(/ats.decision "hammer"/);

    const badSide = clone();
    badSide.games[0].ats.team = "KC";
    expect(buildJkbBreakdownArtifacts(badSide, SCHEDULE).errors.join("\n")).toMatch(/ats.team "KC"/);

    const insecure = clone();
    insecure.games[0].sources[0].url = "http://example.com";
    expect(buildJkbBreakdownArtifacts(insecure, SCHEDULE).errors.join("\n")).toMatch(/https url/);

    const wrongSchema = clone();
    wrongSchema.schema_version = "2.0";
    expect(buildJkbBreakdownArtifacts(wrongSchema, SCHEDULE).ok).toBe(false);
  });
});

describe("pick_of_the_week", () => {
  it("publishes the marked game's market and nothing for the others; the flag itself is not copied into the game", () => {
    const report = clone();
    report.games[0].pick_of_the_week = "ats";
    const result = buildJkbBreakdownArtifacts(report, SCHEDULE);
    expect(result.errors).toEqual([]);
    expect(result.artifacts[0].pickOfTheWeek).toBe("ats");
    expect(result.artifacts.slice(1).every((a) => a.pickOfTheWeek === null)).toBe(true);
    expect("pick_of_the_week" in result.artifacts[0].game).toBe(false);
  });

  it("accepts true as the spread pick and \"total\" for the total", () => {
    expect(pickOfTheWeekMarket(true)).toBe("ats");
    expect(pickOfTheWeekMarket("total")).toBe("total");
    expect(pickOfTheWeekMarket(false)).toBeNull();
    expect(pickOfTheWeekMarket(undefined)).toBeNull();
  });

  it("rejects two marked games or an unknown value", () => {
    const two = clone();
    two.games[0].pick_of_the_week = "ats";
    two.games[1].pick_of_the_week = "total";
    expect(buildJkbBreakdownArtifacts(two, SCHEDULE).errors.join("\n")).toMatch(/Only one game can be the Pick of the Week/);
    const bad = clone();
    bad.games[0].pick_of_the_week = "moneyline";
    expect(buildJkbBreakdownArtifacts(bad, SCHEDULE).errors.join("\n")).toMatch(/pick_of_the_week must be/);
  });
});
