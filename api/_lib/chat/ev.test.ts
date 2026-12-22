import { describe, expect, it } from "vitest";
import { breakeven, combineBooks, evBySide, evPer100, evProblem, evSection, fairChance, minimumPrice, pricesForPrompt, type EvEstimate } from "./ev";
import { formatPickText, parsePick } from "./pick";
import { emailHtml } from "./email";
import { plainBreakdown } from "../../../src/lib/chat/breakdownText";
import type { FrozenRequest } from "./types";

const spread: FrozenRequest = {
  sport: "nfl", hint: { gameId: "g", market: "spread" }, gameId: "2026_16_GB_CHI", kickoffUtc: "2026-12-25T18:00:00Z",
  awayTeam: "Green Bay Packers", homeTeam: "Chicago Bears", market: "spread", lineLabel: "Spread: Bears -3.5",
  line: { homeSpread: -3.5, awaySpread: 3.5 },
  prices: { sides: [{ price: -105, book: "fanduel" }, { price: -110, book: "draftkings" }], fair: 0.497, books: 3 },
};
const prop = (stat: "receivingYards" | "anytimeTd", line: FrozenRequest["line"]): FrozenRequest => ({
  ...spread, prices: undefined, market: "prop", line, player: { id: "p", name: "P", stat },
});
const ev = (chance: number, leanSide: 0 | 1): EvEstimate => ({ chance, leanSide, basis: "Because." });

describe("odds math", () => {
  it("computes breakeven, EV, the fair chance and the lowest acceptable price", () => {
    expect(breakeven(-110)).toBeCloseTo(0.5238, 4);
    expect(breakeven(150)).toBeCloseTo(0.4, 6);
    expect(evPer100(0.55, -110)).toBe(5);
    expect(evPer100(0.4, 150)).toBe(0);
    expect(evPer100(0.5, -110)).toBe(-4.5);
    expect(fairChance(-110, -110)).toBeCloseTo(0.5, 6);
    expect(fairChance(-189, 159)).toBeCloseTo(0.6288, 3);
    for (const chance of [0.2, 0.41, 0.5, 0.501, 0.53, 0.7]) {
      expect(breakeven(minimumPrice(chance))).toBeLessThanOrEqual(chance + 1e-9);
      expect(Math.abs(minimumPrice(chance))).toBeGreaterThanOrEqual(100);
    }
    expect(minimumPrice(0.53)).toBe(-112);
    expect(minimumPrice(0.4)).toBe(150);
  });

  it("takes each side's best price across books and averages their fair chances", () => {
    const prices = combineBooks([
      { book: "draftkings", prices: [-115, -105] },
      { book: "fanduel", prices: [-102, -120] },
      { book: "broken", prices: [0, -110] },
    ]);
    expect(prices).toMatchObject({ sides: [{ price: -102, book: "fanduel" }, { price: -105, book: "draftkings" }], books: 2 });
    expect(prices!.fair).toBeCloseTo((fairChance(-115, -105) + fairChance(-102, -120)) / 2, 6);
    expect(combineBooks([])).toBeNull();
  });
});

describe("EV analysis section", () => {
  it("compares both sides in a table and says when the lean has value", () => {
    const text = evSection(spread, ev(0.53, 0)).join("\n");
    expect(text).toContain("|  | Packers +3.5 | Bears -3.5");
    expect(text).toContain("| Odds | -105 FanDuel | -110 DraftKings");
    expect(text).toContain("| Breakeven | 51.2% | 52.4%");
    expect(text).toContain("| Market's fair chance | 49.7% | 50.3%");
    expect(text).toContain("| My estimate | 53.0% | 47.0%");
    expect(text).toContain("| EV per $100 bet | **+$3.50** | **-$10.30**");
    expect(text).toContain("**Packers +3.5 has positive EV at -105.**");
    expect(text).toContain("average of 3 sportsbooks");
  });

  it("says no bet, and marks the lean, when neither side clears its breakeven", () => {
    const noEdge = ev(0.505, 0);
    expect(evSection(spread, noEdge).join("\n")).toContain("**No bet at these odds.**");
    const pick = parsePick(JSON.stringify({ bet: "Packers +3.5", bestLine: "b", confidence: "low", summary: "s", keyStats: [], risks: [], passIf: "p", winChance: 50.5, leanSide: 1, evBasis: "Because." }))!;
    expect(pick.ev).toEqual(noEdge);
    const text = formatPickText(spread, pick);
    expect(text).toContain("## The lean: Packers +3.5 (no bet at these odds)");
    expect(text).toContain("**EV (expected value):**");
    expect(emailHtml(text)).toMatch(/<table [^>]*><tr><th [^>]*><\/th><th [^>]*>Packers \+3\.5<\/th>/);
    expect(plainBreakdown(text)).toContain("\nBreakeven | 51.2% | 52.4%");
  });

  it("covers props, one-sided touchdown odds, and a missing live price", () => {
    const yards = prop("receivingYards", { point: 45.5, over: "-118", under: "-106", book: "fanduel" });
    expect(pricesForPrompt(yards)[0]).toBe("Side 1: Over 45.5 at -118 FanDuel, breakeven 54.1%, market's fair chance 51.3%");
    const td = prop("anytimeTd", { odds: "150", book: "betmgm" });
    expect(evBySide(td, ev(0.42, 0))).toEqual([5, null]);
    expect(evSection(td, ev(0.38, 1)).join("\n")).toContain("| Odds | +150 BetMGM | not posted");
    expect(evSection({ ...spread, prices: undefined }, ev(0.5, 0)).join("\n")).toContain("this assumes -110 on both sides");
    expect(evBySide({ ...spread, prices: undefined, market: "moneyline", line: { awayMoneyline: 159, homeMoneyline: -189 } }, ev(0.4, 0))[0]).toBe(3.6);
  });

  it("rejects a missing or far-fetched estimate and a lean its own EV contradicts", () => {
    expect(evProblem(spread, undefined, "Packers +3.5")).toBe("the EV analysis");
    expect(evProblem(spread, ev(0.62, 0), "Packers +3.5")).toBe("a realistic win estimate");
    expect(evProblem(spread, ev(0.53, 1), "Bears -3.5")).toBe("a lean that matches its EV");
    expect(evProblem(spread, ev(0.53, 0), "Bears -3.5")).toBe("a lean that matches its EV");
    expect(evProblem(spread, ev(0.53, 0), "Green Bay Packers +3.5 over the Bears")).toBeNull();
    expect(evProblem(prop("anytimeTd", { odds: "150" }), ev(0.38, 1), "No touchdown")).toBeNull();
    expect(evProblem(prop("anytimeTd", { odds: "150" }), ev(0.42, 1), "No touchdown")).toBe("a lean that matches its EV");
  });
});
