import { describe, expect, it } from "vitest";
import {
  isFantasyUnavailable,
  readFantasyAvailability,
  withAvailableRows,
  type FantasyAvailability,
  type FantasyAvailabilityStatus,
} from "@/lib/fantasy/playerAvailability";

const filler = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`filler-${i}`, "active" as const]));
const availability = (players: Record<string, FantasyAvailabilityStatus>): FantasyAvailability =>
  ({ week: 15, depthChartAsOf: null, players: { ...filler, ...players } });
const data = availability({ a: "active", o: "out", r: "reserve", b: "backup-qb" });
const row = (id: string, positionRank: number) => ({ playerId: `gsis:${id}`, positionRank, projectedFantasyPoints: 20 - positionRank });

describe("fantasy player availability", () => {
  it("hides one-week absences only for that week, and everyone else who cannot play always", () => {
    expect(isFantasyUnavailable(data, "gsis:o", 15)).toBe(true);
    expect(isFantasyUnavailable(data, "gsis:o", 16)).toBe(false);
    expect(isFantasyUnavailable(data, "gsis:o", null)).toBe(false);
    for (const id of ["r", "b", "not-on-any-roster"]) expect(isFantasyUnavailable(data, `gsis:${id}`, null)).toBe(true);
    expect(isFantasyUnavailable(data, "gsis:a", 15)).toBe(false);
  });

  it("hides nobody without trustworthy data or a resolved id", () => {
    expect(isFantasyUnavailable(null, "gsis:r", 15)).toBe(false);
    expect(isFantasyUnavailable(data, undefined, 15)).toBe(false);
    expect(readFantasyAvailability(null)).toBeNull();
    expect(readFantasyAvailability({ isHistorical: false })).toBeNull();
    expect(readFantasyAvailability({ isHistorical: true, fantasyAvailability: data })).toBeNull();
    expect(readFantasyAvailability({ isHistorical: false, fantasyAvailability: { ...data, players: { a: "active" } } })).toBeNull();
    expect(readFantasyAvailability({ isHistorical: false, fantasyAvailability: data })).toBe(data);
  });

  it("closes rank gaps, keeps order and projections, and leaves past weeks as published", () => {
    const rows = { QB: [row("b", 1), row("a", 2)], RB: [row("r", 1), row("o", 2), row("a", 3)], WR: [], TE: [] };
    const current = withAvailableRows(rows, data, 15);
    expect(current.QB).toEqual([{ ...row("a", 2), positionRank: 1 }]);
    expect(current.RB).toEqual([{ ...row("a", 3), positionRank: 1 }]);
    expect(withAvailableRows(rows, data, 14)).toBe(rows);
    expect(withAvailableRows(rows, null, 15)).toBe(rows);
  });
});
