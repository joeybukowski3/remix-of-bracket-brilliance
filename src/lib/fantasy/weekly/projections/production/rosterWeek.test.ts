import { describe, expect, it } from "vitest";
import { resolveRosterWeek, rosterFallbackNote } from "./rosterWeek";

const row = (week: number, game_type = "REG") => ({ week: String(week), game_type });

describe("weekly roster fallback", () => {
  it("uses the target week's rosters once any are posted", () => {
    expect(resolveRosterWeek([row(15), row(16)], 16)).toBe(16);
  });
  it("falls back exactly one week when none are posted", () => {
    expect(resolveRosterWeek([row(14), row(15), row(16, "POST")], 16)).toBe(15);
  });
  it("does not reach further back, so generation still fails closed", () => {
    expect(resolveRosterWeek([row(14)], 16)).toBe(16);
  });
  it("only writes a note when an earlier week was used", () => {
    expect(rosterFallbackNote({ week: 16 })).toBeNull();
    expect(rosterFallbackNote({ week: 16, rosterWeek: 16 })).toBeNull();
    expect(rosterFallbackNote({ week: 16, rosterWeek: 15 })).toContain("Built from Week 15 rosters");
  });
});
