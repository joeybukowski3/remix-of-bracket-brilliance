import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import App from "@/App";
import FantasyPointsAllowed from "@/pages/FantasyPointsAllowed";
import { POINTS_ALLOWED_TEAM_COUNT } from "@/lib/fantasy/pointsAllowed2025";

vi.mock("@/components/layout/SiteShell", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/hooks/usePageSeo", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/usePageSeo")>("@/hooks/usePageSeo")),
  usePageSeo: vi.fn(),
}));

const artifact = JSON.parse(readFileSync("public/data/nfl/fantasy-points-allowed.json", "utf8"));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => artifact })));
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/fantasy-football/points-allowed"]}>
      <Routes>
        <Route path="/fantasy-football/points-allowed" element={<FantasyPointsAllowed />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

function renderPage2025() {
  renderPage();
  fireEvent.click(screen.getByRole("button", { name: "2025" }));
}

describe("/fantasy-football/points-allowed", () => {
  it("defaults to the 2026 season and ranks the most generous defense first", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    expect(screen.getByRole("button", { name: "2026" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: /2026 fantasy points allowed/i })).toBeTruthy();
    expect(within(table).getAllByRole("row")).toHaveLength(POINTS_ALLOWED_TEAM_COUNT + 2);
    expect(within(table).queryByText("DST")).toBeNull();

    const perGame = artifact.rows.map((row: { samples: Record<string, { qb: { fantasyPointsAllowedPerGame: number } }> }) =>
      row.samples["2026"].qb.fantasyPointsAllowedPerGame);
    const top = within(table).getAllByRole("row")[2].querySelectorAll("td");
    expect(top[1].textContent).toBe("1");
    expect(top[2].textContent).toBe(Math.max(...perGame).toFixed(1));
  });

  it("says so when the 2026 feed cannot be read, instead of showing 2025", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500 })));
    renderPage();
    expect(await screen.findByText(/2026 points allowed could not be loaded/i)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("drops a kicker or defense sort when returning to 2026", async () => {
    renderPage2025();
    fireEvent.click(screen.getByRole("button", { name: "DST" }));
    fireEvent.click(screen.getByRole("button", { name: "2026" }));
    await screen.findByRole("table");
    expect(screen.getByRole("button", { name: "QB" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows every 2025 position's rank and points-allowed column", () => {
    renderPage2025();
    const table = screen.getByRole("table");
    for (const position of ["QB", "RB", "WR", "TE", "K", "DST"]) {
      expect(within(table).getByText(position)).toBeTruthy();
    }
    expect(within(table).getAllByText("Rk")).toHaveLength(6);
    expect(within(table).getAllByText("PA/G")).toHaveLength(6);
  });

  it("labels the data as 2025, never as a 2026 projection", () => {
    renderPage2025();
    expect(screen.getByRole("heading", { name: /2025 fantasy points allowed/i })).toBeTruthy();
    expect(screen.getByText(/2025 actual season/i)).toBeTruthy();
    expect(screen.getByText(/not a\s+2026 projection/i)).toBeTruthy();
  });

  it("sorts by a position's rank, and by name when sorting by team", () => {
    renderPage2025();
    const firstTeam = () => screen.getAllByRole("row")[2].textContent ?? "";

    fireEvent.click(screen.getByRole("button", { name: "QB" }));
    expect(firstTeam()).toContain("Dallas Cowboys"); // QB rank 1

    fireEvent.click(screen.getByRole("button", { name: "TE" }));
    expect(firstTeam()).toContain("Cincinnati Bengals"); // TE rank 1

    fireEvent.click(screen.getByRole("button", { name: "Team" }));
    expect(firstTeam()).toContain("Arizona Cardinals");
  });

  it("is reachable through the app route", async () => {
    window.history.pushState({}, "", "/fantasy-football/points-allowed");
    render(<App />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Points Allowed by Position" }),
    ).toBeTruthy();
  }, 30000);
});
