import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import HomeHeroOnly from "@/pages/HomeHeroOnly";

vi.mock("@/components/layout/SiteShell", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/hooks/usePageSeo", () => ({
  usePageSeo: vi.fn(),
  CANONICAL_BASE: "https://example.com",
}));

function renderHome() {
  return render(
    <MemoryRouter>
      <HomeHeroOnly />
    </MemoryRouter>,
  );
}

describe("HomeHeroOnly league grid", () => {
  it("does not render a World Cup tile", () => {
    renderHome();
    expect(screen.queryByText("World Cup")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /world cup/i })).not.toBeInTheDocument();
  });

  it("shows NFL, MLB, and PGA tiles in that order", () => {
    renderHome();
    const heading = screen.getByRole("heading", { name: "Select a League" });
    const grid = heading.nextElementSibling as HTMLElement;
    const cardNames = Array.from(grid.children).map((card) => card.children[1]?.textContent);
    expect(cardNames).toEqual(["NFL", "MLB", "PGA"]);
  });

  it("hides the College Football and NBA tiles", () => {
    renderHome();
    expect(screen.queryByRole("img", { name: "NCAA logo" })).not.toBeInTheDocument();
    const hrefs = screen.getAllByRole("link").map((node) => node.getAttribute("href"));
    expect(hrefs).not.toContain("/college-football");
    expect(hrefs).not.toContain("/nba");
  });

  it("still links the NFL tile to its route", () => {
    renderHome();
    const link = screen.getAllByRole("link").find((node) => node.getAttribute("href") === "/nfl");
    expect(link).toBeTruthy();
  });

  it("renders the 16-0 promo exactly once, linking to /16-0", () => {
    renderHome();
    const links = screen.getAllByRole("link", { name: /play 16-0 fantasy draft/i });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("/16-0");
  });
});
