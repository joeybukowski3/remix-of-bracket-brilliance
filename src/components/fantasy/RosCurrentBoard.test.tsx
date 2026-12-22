import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import RosCurrentBoard from "@/components/fantasy/RosCurrentBoard";
import { ROS_CURRENT_PATH, ROS_CURRENT_SCHEMA_VERSION, type RosCurrentRow } from "@/lib/fantasy/rosCurrent";

const player = (id: string, name: string, position: RosCurrentRow["position"], points: number, extra: Partial<RosCurrentRow> = {}): RosCurrentRow => ({
  playerId: `gsis:${id}`, player: name, position, team: "buf", games: 14, lastPlayedWeek: 15, seasonPpg: 12, last5Ppg: 11, preseasonPpg: 13,
  projectedPpg: points / 2, projectedPoints: points,
  weeks: [
    { week: 16, opponent: "den", homeAway: "away", matchupRatio: 1.1, points: points / 2 },
    { week: 17, opponent: null, homeAway: null, matchupRatio: null, points: points / 2 },
  ],
  ...extra,
});

function stubFetch(artifact: unknown) {
  const players: Record<string, string> = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`filler-${i}`, "active"]));
  Object.assign(players, { rb: "active", wr: "out", ir: "reserve" });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === ROS_CURRENT_PATH) return artifact ? { ok: true, json: async () => artifact } : { ok: false, status: 404 };
    return { ok: true, json: async () => ({ teams: {}, isHistorical: false, fantasyAvailability: { week: 16, depthChartAsOf: null, players } }) };
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("RosCurrentBoard", () => {
  it("lists available players with their weeks, tags an absence and hides reserve players", async () => {
    stubFetch({
      schemaVersion: ROS_CURRENT_SCHEMA_VERSION, season: 2026, generatedAt: "2026-12-22T14:00:00Z", statsThroughWeek: 15, remainingWeeks: [16, 17],
      rows: [player("rb", "Run Back", "RB", 40), player("wr", "Wide Out", "WR", 30), player("ir", "Hurt Guy", "WR", 50)],
    });
    render(<RosCurrentBoard />);
    expect(await screen.findByRole("heading", { name: "Weeks 16–17 projected points" })).toBeTruthy();
    expect(screen.getByText(/through Week 15/)).toBeTruthy();
    expect(screen.queryByText("Hurt Guy")).toBeNull();
    expect(screen.getByText("Out Wk 16")).toBeTruthy();
    const rb = screen.getByText("Run Back").closest("tr")!;
    expect(within(rb).getByText("40.0")).toBeTruthy();
    expect(within(rb).getByText("Bye")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "WR" }));
    expect(screen.queryByText("Run Back")).toBeNull();
    expect(screen.getByText("Wide Out")).toBeTruthy();
  });

  it("says so when the file is missing", async () => {
    stubFetch(null);
    render(<RosCurrentBoard />);
    expect(await screen.findByText(/unavailable right now/i)).toBeTruthy();
  });
});
