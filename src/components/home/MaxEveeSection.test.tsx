import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatWidget from "@/components/chat/ChatWidget";
import { buildStarters } from "@/lib/chat/starters";
import MaxEveeSection from "./MaxEveeSection";

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse("2026-12-22T15:00:00Z");
const game = (hours: number, awayTeam: string, homeTeam: string) => ({ dateUtc: new Date(NOW + hours * HOUR).toISOString(), awayTeam, homeTeam });

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("buildStarters", () => {
  it("uses the next games in kickoff order and skips started ones", () => {
    const starters = buildStarters(
      [
        game(72, "San Francisco 49ers", "Kansas City Chiefs"),
        game(-2, "New England Patriots", "New York Jets"),
        game(24, "Houston Texans", "Philadelphia Eagles"),
        game(48, "Buffalo Bills", "Denver Broncos"),
      ],
      NOW,
    );
    expect(starters.slice(0, 3)).toEqual([
      "Break down Texans at Eagles",
      "What side do you like in the Broncos game?",
      "Is the over a good bet in the Chiefs game?",
    ]);
  });

  it("names no game when none can be ordered yet", () => {
    expect(buildStarters([game(24 * 30, "Houston Texans", "Philadelphia Eagles")], NOW).join(" ")).not.toMatch(/Texans|Eagles/);
  });
});

describe("MaxEveeSection", () => {
  it("shows the working chat on the page itself, with no popup or floating button", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) => new Response(JSON.stringify(String(url).includes("games.json") ? { games: [] } : { reply: { kind: "info", text: "Got it." } })));
    const chatBodies = () => fetchMock.mock.calls.filter(([url]) => url === "/api/chat/message").map(([, init]) => JSON.parse(String(init?.body)));
    const { container } = render(
      <MemoryRouter>
        <MaxEveeSection />
        <ChatWidget />
      </MemoryRouter>,
    );
    const chat = await screen.findByRole("region", { name: "Betting analyst chat" });
    expect(container.querySelector("#max-evee")).toContainElement(chat);
    expect(screen.queryByRole("button", { name: /open the betting analyst chat/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Start CeeDee Lamb/ }));
    expect(await screen.findByText("Got it.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start CeeDee Lamb/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/ask about a game/i), { target: { value: " Bills spread " } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(chatBodies()).toHaveLength(2));
    expect(chatBodies()).toMatchObject([{ message: "Start CeeDee Lamb or Justin Jefferson?" }, { action: "message", message: "Bills spread" }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
