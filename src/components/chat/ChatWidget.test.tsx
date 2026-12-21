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

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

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

  it("after confirming, requires 21+ and posts the email to checkout", async () => {
    const confirmed = {
      reply: {
        kind: "confirmed",
        text: "Locked in: Dallas Cowboys @ LA Rams — Spread: Rams -3.5. Enter your email to check out.",
        request: { hint: { gameId: "2026_16_DAL_LA", market: "spread" } },
      },
    };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(confirmReply)))
      .mockResolvedValueOnce(new Response(JSON.stringify(confirmed)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Paid picks aren't open yet." }), { status: 503 }));
    render(
      <MemoryRouter initialEntries={["/nfl"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /open the betting analyst chat/i }));
    fireEvent.change(screen.getByLabelText(/ask about a game/i), { target: { value: "rams spread" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: /Yes, analyze/ }));

    const emailInput = await screen.findByLabelText(/Email \(decides/);
    fireEvent.change(emailInput, { target: { value: "fan@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue to secure checkout/ }));
    expect(screen.getByText(/confirm you are 21 or older/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByLabelText(/I am 21 or older/));
    fireEvent.click(screen.getByRole("button", { name: /Continue to secure checkout/ }));
    await waitFor(() => expect(screen.getByText(/Paid picks aren't open yet/)).toBeInTheDocument());
    expect(fetchMock.mock.calls[2][0]).toBe("/api/chat/checkout");
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toMatchObject({
      email: "fan@example.com",
      ageConfirmed: true,
      emailOptIn: true,
      hint: { gameId: "2026_16_DAL_LA", market: "spread" },
      pagePath: "/nfl",
    });
  });

  it("shows a labeled launcher that can be shrunk to an icon and remembers it", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/nfl"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    expect(screen.getByText("AI Betting Analyst")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /shrink the betting analyst button/i }));
    expect(screen.queryByText("AI Betting Analyst")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /open the betting analyst chat/i })).toBeInTheDocument();
    expect(window.localStorage.getItem("jkb-chat-launcher-hidden")).toBe("1");
    unmount();

    render(
      <MemoryRouter initialEntries={["/nfl"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    expect(screen.queryByText("AI Betting Analyst")).not.toBeInTheDocument();
  });
});
