import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import MatchupFreshPickCallout from "@/components/nfl/matchups/MatchupFreshPickCallout";
import MaxEvee from "@/pages/MaxEvee";
import ChatWidget from "./ChatWidget";

vi.mock("@/lib/chat/sampleBreakdown", () => ({
  SAMPLE_BREAKDOWN: { kickoffUtc: "2026-12-27T21:05:00Z", text: "# Max Evee's breakdown: Away @ Home\n\n## The short version\nSmall lean on Away." },
}));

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
    expect(screen.getByText(/in-depth breakdowns of any NFL game/i)).toBeInTheDocument();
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
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).not.toHaveProperty("promoCode");

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "That promo code isn't valid." }), { status: 400 }));
    fireEvent.click(screen.getByRole("button", { name: "Have a promo code?" }));
    fireEvent.change(screen.getByLabelText("Promo code"), { target: { value: " my-code " } });
    fireEvent.click(screen.getByRole("button", { name: "Use promo code" }));
    expect(await screen.findByText(/promo code isn't valid/)).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[3][1]?.body)).promoCode).toBe("my-code");
    expect(fetchMock.mock.calls[2][0]).toBe("/api/chat/checkout");
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toMatchObject({
      email: "fan@example.com",
      ageConfirmed: true,
      emailOptIn: true,
      hint: { gameId: "2026_16_DAL_LA", market: "spread" },
      // Ordering moves the chat to its full page, so checkout returns there.
      pagePath: "/max-evee",
    });
  });

  it("carries an order from the popup to the full page, and stays closed after leaving it", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(confirmReply)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ reply: { kind: "confirmed", text: "Locked in.", request: confirmReply.reply.request } })));
    render(
      <MemoryRouter initialEntries={["/nfl"]}>
        <Routes>
          <Route path="/nfl" element={<p>NFL page</p>} />
          <Route path="/max-evee" element={<><MaxEvee /><Link to="/nfl">Leave</Link></>} />
        </Routes>
        <ChatWidget />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /open the betting analyst chat/i }));
    fireEvent.change(screen.getByLabelText(/ask about a game/i), { target: { value: "rams spread" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: /Yes, analyze/ }));

    const chat = await screen.findByRole("region", { name: "Betting analyst chat" });
    expect(chat).toHaveTextContent("rams spread");
    expect(chat).toContainElement(screen.getByLabelText(/^Email \(/));

    fireEvent.click(screen.getByRole("link", { name: "Leave" }));
    expect(await screen.findByText("NFL page")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /open the betting analyst chat/i })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("tells a returning buyer why there is no breakdown and that they were not charged", async () => {
    const failedText = "I couldn't finish a complete breakdown, so you have not been charged. Why: it came back incomplete.";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ status: "failed", failedText })));
    render(
      <MemoryRouter initialEntries={["/nfl?jkb_pick=cs_test_a1B2c3D4e5F6g7"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    expect(await screen.findByText(failedText)).toBeInTheDocument();
  });

  it("shows a delivered breakdown with subtitles, bold text and source links", async () => {
    const pickText = "# Max Evee's breakdown: Packers @ Bears\n\n## Injuries\n• **Kyler Gordon, CB (CHI): Questionable.** Slot corner. Source: [Bears, Dec 21](https://www.chicagobears.com/news/x)";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ status: "delivered", pickText })));
    render(
      <MemoryRouter initialEntries={["/nfl?jkb_pick=cs_test_a1B2c3D4e5F6g7"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Injuries" })).toBeInTheDocument();
    expect(screen.getByText("Kyler Gordon, CB (CHI): Questionable.").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "Bears, Dec 21" })).toHaveAttribute("href", "https://www.chicagobears.com/news/x");
  });

  it("reports the chat open and the paid order to analytics", async () => {
    const gtag = vi.fn();
    vi.stubGlobal("gtag", gtag);
    window.sessionStorage.clear();
    window.localStorage.setItem("jkb-chat-awaiting-order", "1");
    const paid = { status: "delivered", pickText: "## Injuries\nNone.", orderId: "order-1", priceCents: 100, repeatOrder: false };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(paid)));
    render(
      <MemoryRouter initialEntries={["/max-evee?jkb_pick=cs_test_a1B2c3D4e5F6g7"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Injuries" })).toBeInTheDocument();
    expect(gtag.mock.calls.map((call) => call[1])).toEqual(["chat_open", "purchase"]);
    vi.unstubAllGlobals();
  });

  it("asks for a new confirmation when the line moved before checkout", async () => {
    const line = { homeSpread: -3.5, awaySpread: 3.5, book: "draftkings", checkedAt: "2026-12-20T15:00:00.000Z" };
    const hint = { gameId: "2026_16_DAL_LA", market: "spread" };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(confirmReply)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ reply: { kind: "confirmed", text: "Locked in.", request: { hint, line } } })))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "moved", reply: { kind: "confirm", text: "The line moved before you checked out. Rams -4.5.", request: { hint } } }),
          { status: 409 },
        ),
      );
    render(
      <MemoryRouter initialEntries={["/nfl"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /open the betting analyst chat/i }));
    fireEvent.change(screen.getByLabelText(/ask about a game/i), { target: { value: "rams spread" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: /Yes, analyze/ }));
    fireEvent.change(await screen.findByLabelText(/^Email \(/), { target: { value: "fan@example.com" } });
    fireEvent.click(screen.getByLabelText(/I am 21 or older/));
    fireEvent.click(screen.getByRole("button", { name: /Continue to secure checkout/ }));

    expect(await screen.findByText(/The line moved before you checked out/)).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body)).seenLine).toEqual(line);
    expect(screen.queryByRole("button", { name: /Continue to secure checkout/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Yes, analyze/ }).slice(-1)[0]).toBeEnabled();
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

  it("opens on the game's markets from the game page callout, which hides after kickoff", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(confirmReply)));
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();
    const page = (kickoffUtc: string) => (
      <MemoryRouter initialEntries={["/nfl"]}>
        <MatchupFreshPickCallout gameId="2026_16_DAL_LA" kickoffUtc={kickoffUtc} />
        <ChatWidget />
      </MemoryRouter>
    );
    const { rerender } = render(page(at(3_600_000)));
    fireEvent.click(screen.getByRole("button", { name: /Get the breakdown: first one/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      action: "select",
      hint: { gameId: "2026_16_DAL_LA", market: "spread", pickMarket: true },
    });
    expect(await screen.findByRole("button", { name: /Yes, analyze/ })).toBeInTheDocument();

    rerender(page(at(-60_000)));
    expect(screen.queryByRole("button", { name: /Get the breakdown: first one/ })).not.toBeInTheDocument();
  });

  it("shows a free fantasy answer with its link and opens the paid flow from the nudge", async () => {
    const hint = { gameId: "2026_16_DAL_LA", market: "spread", pickMarket: true };
    const fantasy = {
      reply: {
        kind: "fantasy",
        text: "Start CeeDee Lamb over Puka Nacua.",
        link: { label: "Compare players side by side", href: "/fantasy-football/start-sit" },
        upsell: { label: "Get Max Evee's breakdown of Dallas Cowboys @ LA Rams", hint },
      },
    };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify(fantasy)))
      .mockResolvedValueOnce(new Response(JSON.stringify(confirmReply)));
    render(
      <MemoryRouter initialEntries={["/nfl"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /open the betting analyst chat/i }));
    fireEvent.change(screen.getByLabelText(/ask about a game/i), { target: { value: "Lamb or Nacua?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(screen.getByText(/Start CeeDee Lamb over/)).toBeInTheDocument());
    expect(screen.getByRole("link", { name: /side by side/i })).toHaveAttribute("href", "/fantasy-football/start-sit");
    fireEvent.click(screen.getByRole("button", { name: /Get Max Evee's breakdown/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ action: "select", hint, afterFantasy: true });
  });

  it("shows the free game preview without calling the server, once, and as an example after kickoff", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-27T21:04:00Z"));
    render(
      <MemoryRouter initialEntries={["/nfl"]}>
        <ChatWidget />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /open the betting analyst chat/i }));
    fireEvent.click(screen.getByRole("button", { name: /Free Game Preview/ }));
    expect(await screen.findByRole("heading", { name: "The short version" })).toBeInTheDocument();
    expect(screen.getByText(/real breakdown, free to read/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Flag this response" })).not.toBeInTheDocument();

    now.mockReturnValue(Date.parse("2026-12-27T21:06:00Z"));
    fireEvent.click(screen.getByRole("button", { name: /Free Game Preview/ }));
    expect(await screen.findByText(/example only, not a current lean/)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "The short version" })).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
