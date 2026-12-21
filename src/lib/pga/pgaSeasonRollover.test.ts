import { describe, expect, it } from "vitest";
import srcSchedule from "@/data/pga/schedule.json";
import publicSchedule from "../../../public/data/pga/schedule.json";
import { checkFieldSync } from "../../../scripts/check-pga-field-sync.mjs";
import { buildPendingField, canFieldBePending, roundHistoryReferenceDate, selectLocalTarget } from "../../../scripts/lib/pga-field-selection.mjs";
import {
  findLocalEventForSheetRow,
  selectEventsBeyondSheet,
  shouldKeepExistingStats,
} from "../../../scripts/lib/pga-sheet-carryover.mjs";
import { resolveStatsSeason, validateStatsRefresh } from "../../../scripts/fetch-pga-player-stats.mjs";
import { getPgaFieldPending } from "@/lib/pga/pgaFieldPending";

const lower = (value: string) => value.toLowerCase();

describe("2027 schedule", () => {
  it("gives the field sync a target after the 2026 season ends", () => {
    expect(selectLocalTarget(publicSchedule, "2026-12-21").id).toBe("the-american-express-2027");
    expect(selectLocalTarget(publicSchedule, "2027-01-25").id).toBe("the-sentry-2027");
    expect(selectLocalTarget(publicSchedule, "2027-07-12").id).toBe("the-open-championship-2027");
  });

  it("keeps both schedule files on the same 2027 events", () => {
    const pick = (events: { id: string; startDate: string; endDate: string }[]) =>
      events.filter((event) => event.startDate >= "2027").map(({ id, startDate, endDate }) => ({ id, startDate, endDate }));
    expect(pick(publicSchedule)).toEqual(pick(srcSchedule));
    expect(pick(publicSchedule)).toHaveLength(35);
  });
});

describe("round history staleness across the winter break", () => {
  it("judges round history against the last settled event, not today's date", () => {
    expect(roundHistoryReferenceDate(publicSchedule, "2026-12-21")).toBe("2026-12-06");
    expect(roundHistoryReferenceDate(publicSchedule, "2027-01-18")).toBe("2026-12-06");
    expect(roundHistoryReferenceDate(publicSchedule, "2027-01-25")).toBe("2026-12-06");
    expect(roundHistoryReferenceDate(publicSchedule, "2027-02-01")).toBe("2027-01-24");
    expect(roundHistoryReferenceDate([], "2027-02-01")).toBe("2027-02-01");
  });
});

describe("Google Sheet carryover", () => {
  const local = [
    { name: "RBC Heritage", startDate: "2026-04-16", endDate: "2026-04-19" },
    { name: "RBC Heritage", startDate: "2027-04-15", endDate: "2027-04-18" },
  ];

  it("matches a sheet row only to the event in the same year", () => {
    expect(findLocalEventForSheetRow(local, { eventName: "RBC Heritage", startDate: "2026-04-16" }, lower)?.endDate).toBe("2026-04-19");
    expect(findLocalEventForSheetRow(local.slice(1), { eventName: "RBC Heritage", startDate: "2026-04-16" }, lower)).toBeNull();
  });

  it("keeps events after the sheet's last row and drops them once the sheet lists them", () => {
    expect(selectEventsBeyondSheet(local, [{ startDate: "2026-12-03" }])).toEqual([local[1]]);
    expect(selectEventsBeyondSheet(local, [{ startDate: "2027-08-26" }])).toEqual([]);
  });

  it("does not let an older sheet export replace newer API stats", () => {
    const api = { source: "pga-tour-api-fallback", exportDate: "2027-01-18" };
    expect(shouldKeepExistingStats(api, "2026-04-14")).toBe(true);
    expect(shouldKeepExistingStats(api, "2027-02-01")).toBe(false);
    expect(shouldKeepExistingStats({ source: "google-sheet", exportDate: "2026-04-14" }, "2026-04-14")).toBe(false);
    expect(shouldKeepExistingStats(null, "2026-04-14")).toBe(false);
  });
});

describe("PGA Tour stats fallback", () => {
  const metrics = {
    sgTotal: 1, sgOTT: 1, sgApp: 1, sgAtG: 1, sgPutt: 1, drivingDistance: 300, drivingAccuracy: 60,
    bogeyAvoidance: 0.1, birdieBogeyRatio: 2, par4ScoringAverage: 4, birdie125150: 20, birdieUnder125: 25,
  };
  const nextRows = Array.from({ length: 120 }, (_, index) => ({ player: `Player ${index}`, ...metrics }));
  const nextMeta = () => ({
    source: "pga-tour-api-fallback", syncedAt: new Date().toISOString(), playerCount: 120, requestCount: 12,
  });

  it("replaces a stale sheet export", () => {
    expect(() => validateStatsRefresh({
      previousMeta: { source: "google-sheet", exportDate: "2026-04-14" }, nextRows, nextMeta: nextMeta(),
    })).not.toThrow();
  });

  it("still refuses to replace a fresh sheet export", () => {
    expect(() => validateStatsRefresh({
      previousMeta: { source: "google-sheet", exportDate: new Date().toISOString().slice(0, 10) }, nextRows, nextMeta: nextMeta(),
    })).toThrow(/source changed/);
  });

  it("uses last season's numbers until March", () => {
    expect(resolveStatsSeason(new Date("2027-01-18T12:00:00Z"))).toBe(2026);
    expect(resolveStatsSeason(new Date("2027-03-01T12:00:00Z"))).toBe(2027);
    expect(resolveStatsSeason(new Date("2026-12-21T12:00:00Z"))).toBe(2026);
  });
});

describe("field not set yet", () => {
  const next = { id: "the-american-express-2027", slug: "x", name: "The American Express", startDate: "2027-01-21", endDate: "2027-01-24" };

  it("tells visitors about the next event until the field is ready or play starts", () => {
    expect(getPgaFieldPending(next, false, "2026-12-21")).toEqual({ nextEvent: "The American Express", startLabel: "January 21, 2027", showWarnings: false });
    expect(getPgaFieldPending(next, false, "2027-01-20")?.showWarnings).toBe(true);
    expect(getPgaFieldPending(next, true, "2027-01-18")).toBeNull();
    expect(getPgaFieldPending(next, false, "2027-01-21")).toBeNull();
    expect(getPgaFieldPending(null, false, "2026-12-21")).toBeNull();
  });

  it("lets the sync wait for a field but fails close to the start", () => {
    expect(canFieldBePending("2027-01-21", "2026-12-21")).toBe(true);
    expect(canFieldBePending("2027-01-21", "2027-01-18")).toBe(true);
    expect(canFieldBePending("2027-01-21", "2027-01-19")).toBe(false);
    expect(canFieldBePending("2027-01-21", "2026-12-21", { lookupFailed: true })).toBe(true);
    expect(canFieldBePending("2027-01-21", "2027-01-18", { lookupFailed: true })).toBe(false);
  });

  it("publishes a placeholder the sync guard accepts for the scheduled event", () => {
    const pending = buildPendingField(next);
    expect(pending).toMatchObject({ fieldPending: true, validated: false, players: [], tournament: "The American Express" });
    expect(checkFieldSync(publicSchedule, pending, "2026-12-21").idMatch).toBe(true);
  });
});
