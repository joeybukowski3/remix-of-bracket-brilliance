import { describe, expect, it } from "vitest";
import { PROVIDER_ACCOUNTS } from "../../api-quota/accounts";
import { QuotaManager } from "../../api-quota/manager";
import { MemoryUsageStore } from "../../api-quota/store";
import { nbaAllowance } from "./pipeline/allowance";
import { quotaRequestGate } from "./pipeline/budget";
import { DAILY_CAPTURE_WORKFLOW, DAILY_DISCOVERY_WORKFLOW, derivedApproval, easternDate, KS015, reachableBySchedule, selectDailyCaptures } from "./pipeline/dailyCapture";
import { accountWithOddsApproval, ODDS_ACCOUNT_ID } from "./pipeline/oddsActivation";
import { parseNbaUsageHeaders } from "./pipeline/theOddsApiNba";

const event = (id: string, commenceTimeUtc: string) => ({ id, commenceTimeUtc, homeTeam: "Home", awayTeam: "Away" });

describe("daily selection", () => {
  // 2026-12-10 is a Thursday; EST, so 7:00 PM ET = 00:00 UTC on the 11th.
  const run1 = new Date("2026-12-10T20:10:00Z");
  const run2 = new Date("2026-12-10T22:50:00Z");
  const slate = [
    event("e1", "2026-12-11T00:00:00Z"), event("e2", "2026-12-11T00:00:00Z"), event("e3", "2026-12-11T00:30:00Z"),
    event("e4", "2026-12-11T00:30:00Z"), event("e5", "2026-12-11T01:00:00Z"), event("e6", "2026-12-11T01:00:00Z"),
    event("e7", "2026-12-11T02:00:00Z"), event("e8", "2026-12-11T03:00:00Z"),
    event("tomorrow", "2026-12-12T00:00:00Z"),
  ];

  it("selects the six earliest of today's games and captures the ones in window now", () => {
    const first = selectDailyCaptures(slate, new Set(), run1);
    expect(first.gameDate).toBe("2026-12-10");
    expect(first.selected.map((e) => e.id)).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]);
    expect(first.captureNow.map((e) => e.id)).toEqual(["e1", "e2"]); // 230 min; 7:30 PM games are 260 min out
    expect(first.skipped.map((s) => [s.eventId, s.reason])).toEqual([["e7", "over-daily-game-cap"], ["e8", "no-scheduled-run-reaches-window"]]); // 3:00 UTC is 250 min after run 2
  });

  it("keeps attempted games in their slots and picks the rest up in the second run", () => {
    const second = selectDailyCaptures(slate, new Set(["e1", "e2"]), run2);
    expect(second.selected.map((e) => e.id)).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]);
    expect(second.captureNow.map((e) => e.id)).toEqual(["e3", "e4", "e5", "e6"]);
  });

  it("gives a closed window's slot to the next game", () => {
    const late = selectDailyCaptures(slate, new Set(), run2); // run 1 never happened: 7:00 PM games are 70 min out, still open
    expect(late.captureNow.map((e) => e.id)).toContain("e1");
    const later = selectDailyCaptures(slate, new Set(), new Date("2026-12-10T23:30:00Z")); // 30 min before 7:00 PM
    expect(later.skipped.filter((s) => s.reason === "window-closed").map((s) => s.eventId)).toEqual(["e1", "e2"]);
    expect(later.selected.map((e) => e.id)).toEqual(["e3", "e4", "e5", "e6", "e7", "e8"]);
  });

  it("skips matinees no scheduled run can reach", () => {
    const saturday = [event("noon", "2026-12-12T17:00:00Z"), event("night", "2026-12-13T00:00:00Z")];
    const plan = selectDailyCaptures(saturday, new Set(), new Date("2026-12-12T20:10:00Z"));
    expect(plan.skipped).toEqual([{ eventId: "noon", tipoffUtc: "2026-12-12T17:00:00Z", reason: "no-scheduled-run-reaches-window" }]);
    expect(plan.selected.map((e) => e.id)).toEqual(["night"]);
    expect(reachableBySchedule(Date.parse("2026-12-12T17:00:00Z"), "2026-12-12")).toBe(false);
  });

  it("reaches 7:00 to 8:00 PM ET games in both EST and EDT", () => {
    for (const [date, tips] of [["2026-12-10", ["2026-12-11T00:00:00Z", "2026-12-11T01:00:00Z"]], ["2027-03-20", ["2027-03-20T23:00:00Z", "2027-03-21T00:00:00Z"]]] as const) {
      for (const tip of tips) expect(reachableBySchedule(Date.parse(tip), date)).toBe(true);
    }
    expect(easternDate(new Date("2027-03-21T00:00:00Z"))).toBe("2027-03-20");
  });
});

describe("KS-015 derived approvals", () => {
  const now = new Date("2026-12-10T20:10:00Z");
  it("derives one fixed single-credit approval per game date and event", () => {
    const a = derivedApproval("capture", now, "abc123", "2026-12-10");
    expect(a).toMatchObject({ id: "nba-odds-ks015-c-20261210-abc123", maxUnits: 1, approvedOn: KS015.approvedOn });
    expect(derivedApproval("capture", new Date("2026-12-10T22:50:00Z"), "abc123", "2026-12-10").id).toBe(a.id);
    expect(Date.parse(a.expiresAt!) - now.getTime()).toBe(24 * 3_600_000);
    expect(derivedApproval("discovery", now).maxUnits).toBe(0);
  });
  it("refuses outside the standing approval", () => {
    expect(() => derivedApproval("discovery", new Date("2027-07-01T00:00:00Z"))).toThrow(/not active/);
    expect(derivedApproval("discovery", new Date("2027-06-30T12:00:00Z")).expiresAt).toBe("2027-06-30T23:59:59.000Z");
  });
});

describe("KS-015 quota path", () => {
  const now = new Date("2026-12-10T20:10:00Z");
  const headers = (used: number, last: number) => parseNbaUsageHeaders(new Headers({ "x-requests-used": String(used), "x-requests-remaining": String(500 - used), "x-requests-last": String(last) }), now.toISOString(), 1).snapshots;
  const managerWith = (store: MemoryUsageStore, approval: ReturnType<typeof derivedApproval>) => new QuotaManager({ accounts: accountWithOddsApproval(PROVIDER_ACCOUNTS, approval), store, now: () => now });
  const caps = () => { const { peerReserveCredits: _p, maxEvidenceAgeMs: _a, ...rest } = nbaAllowance(now); return rest; };

  it("lets the free discovery read the counter, then one capture per game past the ordinary 50% cap", async () => {
    const store = new MemoryUsageStore();
    const discovery = derivedApproval("discovery", now);
    const discoveryGate = quotaRequestGate(managerWith(store, discovery), ODDS_ACCOUNT_ID, DAILY_DISCOVERY_WORKFLOW, caps(), () => now);
    const reserved = await discoveryGate.reserve(0, "/events");
    expect(reserved).toMatchObject({ ok: true });
    if (!reserved.ok) return;
    await reserved.settle(0, "ok", null, headers(260, 0)); // past the 250 ordinary cap, above the peer reserve
    expect(await discoveryGate.reserve(0, "/events")).toMatchObject({ ok: false, code: "NBA_APPROVAL_USED" });

    const capture = derivedApproval("capture", now, "e1", "2026-12-10");
    const captureGate = quotaRequestGate(managerWith(store, capture), ODDS_ACCOUNT_ID, DAILY_CAPTURE_WORKFLOW, nbaAllowance(now), () => now);
    const paid = await captureGate.reserve(1, "/events/{id}/odds");
    expect(paid).toEqual(expect.objectContaining({ ok: true }));
    if (!paid.ok) return;
    await paid.settle(1, "ok", null, headers(261, 1));
    expect(await captureGate.reserve(1, "/events/{id}/odds")).toMatchObject({ ok: false, code: "NBA_APPROVAL_USED" });
  });

  it("refuses a capture that would eat into the peer reserve", async () => {
    const store = new MemoryUsageStore();
    const gate = quotaRequestGate(managerWith(store, derivedApproval("discovery", now)), ODDS_ACCOUNT_ID, DAILY_DISCOVERY_WORKFLOW, caps(), () => now);
    const reserved = await gate.reserve(0, "/events");
    if (!reserved.ok) throw new Error("discovery refused");
    await reserved.settle(0, "ok", null, headers(300, 0));
    const capture = derivedApproval("capture", now, "e1", "2026-12-10");
    expect(await quotaRequestGate(managerWith(store, capture), ODDS_ACCOUNT_ID, DAILY_CAPTURE_WORKFLOW, nbaAllowance(now), () => now).reserve(1, "/events/{id}/odds")).toMatchObject({ ok: false, code: "NBA_PEER_RESERVE" });
  });

  it("keeps the scope, evidence and breach checks", async () => {
    const store = new MemoryUsageStore();
    const capture = derivedApproval("capture", now, "e1", "2026-12-10");
    expect(await quotaRequestGate(managerWith(store, capture), ODDS_ACCOUNT_ID, "one-credit-probe", nbaAllowance(now), () => now).reserve(1, "/events/{id}/odds")).toMatchObject({ ok: false, code: "NBA_APPROVAL_SCOPE" });
    expect(await quotaRequestGate(managerWith(store, capture), ODDS_ACCOUNT_ID, DAILY_CAPTURE_WORKFLOW, nbaAllowance(now), () => now).reserve(2, "/events/{id}/odds")).toMatchObject({ ok: false, code: "NBA_APPROVAL_SCOPE" });
    expect(await quotaRequestGate(managerWith(store, capture), ODDS_ACCOUNT_ID, DAILY_CAPTURE_WORKFLOW, nbaAllowance(now), () => now).reserve(1, "/events/{id}/odds")).toMatchObject({ ok: false, code: "NBA_STALE_EVIDENCE" });

    const discovery = derivedApproval("discovery", now);
    const gate = quotaRequestGate(managerWith(store, discovery), ODDS_ACCOUNT_ID, DAILY_DISCOVERY_WORKFLOW, caps(), () => now);
    const reserved = await gate.reserve(0, "/events");
    if (!reserved.ok) throw new Error("discovery refused");
    await reserved.settle(1, "ok", null, headers(300, 1)); // the provider charged for a free route
    expect(await quotaRequestGate(managerWith(store, capture), ODDS_ACCOUNT_ID, DAILY_CAPTURE_WORKFLOW, nbaAllowance(now), () => now).reserve(1, "/events/{id}/odds")).toMatchObject({ ok: false, code: "NBA_ACCOUNTING_VIOLATION" });
  });
});
