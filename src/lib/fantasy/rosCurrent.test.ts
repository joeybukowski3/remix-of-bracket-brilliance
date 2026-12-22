import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  blendProjectedPpg,
  isRosUnavailable,
  rankRosRows,
  resolveRemainingWeeks,
  ROS_CURRENT_SCHEMA_VERSION,
  type RosCurrentArtifact,
  type RosCurrentRow,
} from "@/lib/fantasy/rosCurrent";
import type { FantasyAvailabilityStatus } from "@/lib/fantasy/playerAvailability";
import type { FantasyPosition } from "@/lib/fantasy/rankings";

const game = (week: number, dateUtc: string) => ({ week, seasonType: "REG", dateUtc });
const SCHEDULE = [
  game(16, "2026-12-25T01:15:00.000Z"),
  game(16, "2026-12-29T01:15:00.000Z"),
  game(17, "2027-01-03T18:00:00.000Z"),
  game(18, "2027-01-10T18:00:00.000Z"),
];

function row(position: FantasyPosition, index: number, projectedPoints: number): RosCurrentRow {
  return {
    playerId: `gsis:${position}-${String(index).padStart(3, "0")}`, player: `${position} ${index}`, position, team: "buf",
    games: 14, lastPlayedWeek: 15, seasonPpg: 10, last5Ppg: 10, preseasonPpg: 10, projectedPpg: 10, projectedPoints, weeks: [],
  };
}

describe("rest-of-season projections", () => {
  it("counts the August projection as four games", () => {
    expect(blendProjectedPpg(6, 12, 14)).toBe(8);
    expect(blendProjectedPpg(20, 1, 10)).toBe(12);
  });

  it("keeps a week until its last game kicks off and stops at the fantasy final", () => {
    expect(resolveRemainingWeeks(SCHEDULE, new Date("2026-12-22T14:00:00Z"))).toEqual([16, 17]);
    expect(resolveRemainingWeeks(SCHEDULE, new Date("2026-12-26T14:00:00Z"))).toEqual([16, 17]);
    expect(resolveRemainingWeeks(SCHEDULE, new Date("2026-12-29T14:00:00Z"))).toEqual([17]);
    expect(resolveRemainingWeeks(SCHEDULE, new Date("2027-01-05T14:00:00Z"))).toEqual([18]);
    expect(resolveRemainingWeeks(SCHEDULE, new Date("2027-01-12T14:00:00Z"))).toEqual([]);
  });

  it("ranks positions by points and the overall list by points above replacement", () => {
    const qbs = Array.from({ length: 13 }, (_, i) => row("QB", i, 45 - i * 0.5)); // replacement 39
    const rbs = Array.from({ length: 25 }, (_, i) => row("RB", i, 40 - i)); // replacement 16
    const ranked = rankRosRows([...qbs, ...rbs]);
    expect(ranked[0]).toMatchObject({ player: "RB 0", overallRank: 1, positionRank: 1, valueOverReplacement: 24 });
    expect(ranked.find((r) => r.player === "QB 0")).toMatchObject({ positionRank: 1, valueOverReplacement: 6 });
    expect(ranked.map((r) => r.overallRank)).toEqual(ranked.map((_, i) => i + 1));
  });

  it("hides sidelined players and long absences, but keeps a one-week absence", () => {
    const check = (status: FantasyAvailabilityStatus, lastPlayedWeek: number) =>
      isRosUnavailable({ week: 15, depthChartAsOf: null, players: { a: status } }, { playerId: "gsis:a", lastPlayedWeek }, 15);
    expect(check("reserve", 15)).toBe(true);
    expect(check("backup-qb", 15)).toBe(true);
    expect(check("out", 10)).toBe(true);
    expect(check("out", 14)).toBe(false);
    expect(check("active", 9)).toBe(false);
    expect(isRosUnavailable(null, { playerId: "gsis:a", lastPlayedWeek: 1 }, 15)).toBe(false);
  });

  it("has a well-formed committed artifact whose totals match its weeks", () => {
    const artifact = JSON.parse(readFileSync("public/data/fantasy/rest-of-season.json", "utf8")) as RosCurrentArtifact;
    expect(artifact.schemaVersion).toBe(ROS_CURRENT_SCHEMA_VERSION);
    expect(new Set(artifact.rows.map((r) => r.playerId)).size).toBe(artifact.rows.length);
    for (const item of artifact.rows) {
      expect(item.weeks.map((w) => w.week)).toEqual(artifact.remainingWeeks);
      expect(item.projectedPoints).toBeCloseTo(item.weeks.reduce((sum, w) => sum + w.points, 0), 1);
    }
  });
});
