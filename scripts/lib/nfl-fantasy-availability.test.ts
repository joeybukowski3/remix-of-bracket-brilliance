import { describe, expect, it } from "vitest";
import { buildFantasyAvailability } from "./nfl-fantasy-availability.mjs";

const roster = (gsisId: string, position: string, rosterStatus: string, week = 15, team = "NE") => ({
  gsisId, position, rosterStatus, week, team, pfrId: null, reserveStatus: rosterStatus === "RES" ? "RESERVE" : null,
});
const depth = (gsis_id: string, pos_rank: number, team = "NE") => ({ gsis_id, pos_rank: String(pos_rank), pos_abb: "QB", team, dt: "2026-12-20T17:01:17Z" });
const build = (rosterRows: unknown[], over: Record<string, unknown> = {}) =>
  buildFantasyAvailability({ rosterRows, injuryRows: [], depthRows: [], week: 15, ...over } as never);
const statuses = (result: ReturnType<typeof build>) => result.players;

describe("buildFantasyAvailability", () => {
  it("separates active, inactive, reserve and off-roster players and skips other positions", () => {
    const result = build([
      roster("wr1", "WR", "ACT"), roster("wr2", "WR", "INA"), roster("rb1", "RB", "RES"),
      roster("te1", "TE", "DEV"), roster("rb2", "RB", "RET"), roster("lb1", "LB", "ACT"),
    ]);
    expect(statuses(result)).toEqual({ wr1: "active", wr2: "out", rb1: "reserve", te1: "off-roster", rb2: "off-roster" });
  });

  it("uses the newest roster row, treats a vanished player as off-roster and follows a trade", () => {
    expect(statuses(build([
      roster("wr1", "WR", "RES", 10), roster("wr1", "WR", "ACT", 15),
      roster("rb1", "RB", "ACT", 12),
      roster("te1", "TE", "TRD", 15), roster("te1", "TE", "ACT", 15, "BUF"),
    ]))).toEqual({ wr1: "active", rb1: "off-roster", te1: "active" });
  });

  it("keeps one QB per club, promoting the next man when the starter is out", () => {
    const rows = [roster("qb1", "QB", "ACT"), roster("qb2", "QB", "ACT"), roster("qb3", "QB", "ACT")];
    const depthRows = [depth("qb1", 1), depth("qb2", 2), depth("qb3", 3)];
    expect(statuses(build(rows, { depthRows }))).toEqual({ qb1: "active", qb2: "backup-qb", qb3: "backup-qb" });
    const injuryRows = [{ week: 15, gsisId: "qb1", gameStatus: "OUT" }];
    expect(statuses(build(rows, { depthRows, injuryRows }))).toEqual({ qb1: "out", qb2: "active", qb3: "backup-qb" });
  });

  it("never labels a backup without a depth chart and ignores last week's designations", () => {
    const rows = [roster("qb1", "QB", "ACT"), roster("qb2", "QB", "ACT")];
    expect(statuses(build(rows, { depthRows: null, injuryRows: [{ week: 14, gsisId: "qb1", gameStatus: "OUT" }] })))
      .toEqual({ qb1: "active", qb2: "active" });
  });
});
