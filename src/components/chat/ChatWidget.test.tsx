import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatWidget from "./ChatWidget";

const confirmReply = {
  reply: {
    kind: "confirm",
    text: "Dallas Cowboys @ LA Rams, Sun 4:25 PM ET — Spread: Rams -3.5. Is this right?",
    request: { hint: { gameId: "2026_16_DAL_LA", market: "spread" } },
  },
};

afterEach(() => vi.restoreAllMocks());

describe("ChatWidget", () => {
  it("opens, sends page context, and shows the confirmation buttons", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(confirmReply)));
    render(
      <MemoryRouter initialEntries={["/nfl/matchups/2026/week-16/dallas-cowboys-at-los-angeles-rams"]}>
        <ChatWidget />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /open the betting analyst chat/i }));
    expect(screen.getByText(/expert betting analysis/i)).toBeInTheDocument();
    expect(screen.getByText(/1-800-GAMBLER/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/ask about a game/i), { target: { value: "what side do you like here?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(screen.getByText(/Spread: Rams -3.5/)).toBeInTheDocument());
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ action: "message", pagePath: "/nfl/matchups/2026/week-16/dallas-cowboys-at-los-angeles-rams" });
    expect(screen.getByRole("button", { name: /Yes, analyze — \$1/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Not quite" }));
    expect(screen.getByText(/Tell me the game, market or player/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Yes, analyze/ })).toBeDisabled();
  });
});
