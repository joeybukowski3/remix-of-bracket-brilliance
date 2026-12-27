import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidPromoCode, marketKey, newPromoSessionId, normalizeEmail, priceForPaidCount, type OrderRow } from "./orders";
import { buildPickPrompt, parsePick } from "./pick";
import { isCheckoutSessionId, toStripeForm, verifyStripeSignature } from "./stripe";
import { safeReturnPath } from "../../chat/[action]";
import type { FrozenRequest } from "./types";

const request: FrozenRequest = {
  sport: "nfl",
  hint: { gameId: "2026_16_DAL_LA", market: "spread" },
  gameId: "2026_16_DAL_LA",
  kickoffUtc: "2026-12-20T21:25:00.000Z",
  awayTeam: "Dallas Cowboys",
  homeTeam: "Los Angeles Rams",
  market: "spread",
  lineLabel: "Spread: Rams -3.5",
  line: { home: -3.5, away: 3.5 },
};

describe("pricing and orders", () => {
  it("charges $1 for a first-time email and $5 after", () => {
    expect(priceForPaidCount(0)).toBe(100);
    expect(priceForPaidCount(1)).toBe(500);
  });

  it("normalizes emails and rejects junk", () => {
    expect(normalizeEmail("  Joe@Example.COM ")).toBe("joe@example.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail(42)).toBeNull();
  });

  it("keys pick memory by market, and by stat + player for props", () => {
    expect(marketKey(request)).toBe("spread");
    expect(marketKey({ ...request, market: "prop", player: { id: "gsis:1", name: "Dak Prescott", stat: "passingYards" } })).toBe(
      "prop:passingYards:gsis:1",
    );
  });
});

describe("stripe helpers", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ type: "checkout.session.completed" });
  const sign = (t: number, payload = body) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;

  it("accepts a valid signature and rejects tampered, stale or missing ones", () => {
    const now = 1_800_000_000;
    expect(verifyStripeSignature(body, sign(now), secret, now)).toBe(true);
    expect(verifyStripeSignature(`${body} `, sign(now), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sign(now - 1000), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sign(now), "", now)).toBe(false);
  });

  it("form-encodes nested line items the way Stripe expects", () => {
    const form = toStripeForm({ line_items: [{ quantity: 1, price_data: { unit_amount: 100 } }], metadata: { a: "b" } });
    expect(form.get("line_items[0][quantity]")).toBe("1");
    expect(form.get("line_items[0][price_data][unit_amount]")).toBe("100");
    expect(form.get("metadata[a]")).toBe("b");
  });

  it("validates checkout session ids", () => {
    expect(isCheckoutSessionId("cs_test_a1B2c3D4e5F6g7")).toBe(true);
    expect(isCheckoutSessionId("cs_../../etc")).toBe(false);
    expect(isCheckoutSessionId(undefined)).toBe(false);
  });

  it("only returns buyers to a same-site path", () => {
    expect(safeReturnPath("/nfl/matchups")).toBe("/nfl/matchups");
    expect(safeReturnPath("//evil.com")).toBe("/");
    expect(safeReturnPath("https://evil.com")).toBe("/");
    expect(safeReturnPath(undefined)).toBe("/");
  });
});

describe("pick prompt and parsing", () => {
  const valid = {
    bet: "Rams -3.5",
    bestLine: "-3.5 (-110)",
    confidence: "Medium",
    summary: "Rams edge in EPA.",
    keyStats: ["Rams +0.08 EPA/play"],
    risks: ["Turnovers"],
    passIf: "Pass if the line moves to -4.5",
  };

  it("parses the trailing JSON object, fenced or bare", () => {
    expect(parsePick(`Analysis...\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``)?.confidence).toBe("medium");
    expect(parsePick(`Some research text {not json}.\n${JSON.stringify(valid)}`)?.bet).toBe("Rams -3.5");
  });

  it("rejects picks missing required fields", () => {
    expect(parsePick(JSON.stringify({ ...valid, passIf: undefined }))).toBeNull();
    expect(parsePick(JSON.stringify({ ...valid, confidence: "lock" }))).toBeNull();
    expect(parsePick("no json here")).toBeNull();
  });

  it("includes the frozen request, and the memory note only when there is memory", () => {
    const now = new Date("2026-12-19T15:00:00Z");
    const plain = buildPickPrompt(request, "DAL OFFENSE vs LAR DEFENSE", [], now);
    expect(plain).toContain("Spread: Rams -3.5");
    expect(plain).toContain("DAL OFFENSE vs LAR DEFENSE");
    expect(plain).not.toContain("INTERNAL CONSISTENCY NOTE");

    const withMemory = buildPickPrompt(
      request,
      "",
      [{ deliveredAt: "2026-12-19T12:00:00Z", lineLabel: "Spread: Rams -3", bet: "Rams -3", confidence: "medium" }],
      now,
    );
    expect(withMemory).toContain("INTERNAL CONSISTENCY NOTE");
    expect(withMemory).toContain("Rams -3 (medium confidence");
  });
});

describe("pick providers", () => {
  it("uses Claude then a cheaper Claude, and skips Grok when no xAI key is set", async () => {
    const { pickProviders } = await import("./pick");
    const saved = { g: process.env.GROK_API_KEY, x: process.env.XAI_API_KEY };
    delete process.env.GROK_API_KEY;
    delete process.env.XAI_API_KEY;
    expect(pickProviders().map((p) => p.name)).toEqual(["claude-opus-5-5", "claude-sonnet-5-5"]);
    process.env.XAI_API_KEY = "test";
    expect(pickProviders().map((p) => p.name)).toEqual(["claude-opus-5-5", "claude-sonnet-5-5", "grok"]);
    if (saved.g === undefined) delete process.env.GROK_API_KEY; else process.env.GROK_API_KEY = saved.g;
    if (saved.x === undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY = saved.x;
  });
});

describe("deeper matchup analysis", () => {
  it("builds unit-vs-unit matchups from site data and never includes the JKB projection", async () => {
    const { buildSiteContext } = await import("./context");
    const text = await buildSiteContext({ ...request, gameId: "2026_15_NE_KC" }, "kc", "ne", null);
    expect(text).toContain("NE OFFENSE vs KC DEFENSE");
    expect(text).toContain("KC OFFENSE vs NE DEFENSE");
    expect(text).toMatch(/EPA\/play \(season\): overall NE offense -?\d\.\d{3} #\d+ vs KC defense -?\d/);
    expect(text).toMatch(/Success rate \(season\)/);
    expect(text).toMatch(/Trenches \(ESPN/);
    expect(text).not.toMatch(/JKB|projection|Power Number/i);
  });

  it("uses every game this season for season numbers, and names the team on each", async () => {
    const { buildSiteContext } = await import("./context");
    const { default: file } = await import("../../../public/data/nfl/matchup-metrics.json");
    const text = await buildSiteContext({ ...request, gameId: "2026_16_TEN_LV" }, "lv", "ten", null);
    const season = file.windows["season-current"].teams;
    const cell = ([value, rank]: Array<number | null>, digits: number) => `${value!.toFixed(digits)} #${rank}`;
    const line = text.split("\n").find((l) => l.startsWith("- Efficiency (season): Yards/play: TEN offense"));
    expect(line).toContain(`Points/game: TEN offense ${cell(season.ten.metrics["off.pointsPerGame"], 1)} vs LV defense ${cell(season.lv.metrics["def.pointsAllowedPerGame"], 1)}`);
    expect(line).toContain(`LV defense ${cell(season.lv.metrics["def.takeawaysPerGame"], 2)}`);
  });

  it("tells the model not to use JKB projections as evidence", () => {
    const prompt = buildPickPrompt(request, "", [], new Date("2026-12-19T15:00:00Z"));
    expect(prompt).not.toMatch(/JKB model spread/);
  });

  it("keeps matchup edges and the breakdown in the parsed and formatted pick", async () => {
    const { formatPickText } = await import("./pick");
    const raw = {
      bet: "Patriots +10.5",
      bestLine: "+10.5 (-110)",
      confidence: "low",
      summary: "Wind and a slow KC offense.",
      matchupEdges: [{ area: "KC pass offense vs NE pass defense", edge: "Patriots", detail: "#4 pass success allowed vs [KC](https://x.co) #18." }, { bad: true }],
      whyThisSide: "The Chiefs win more matchups, but 10.5 is too many.",
      analysis: [{ title: "Wind slows it down", text: "Paragraph one." }, { title: "Trend", text: "Paragraph two." }],
      keyStats: ["a", "b", "c", "d"],
      risks: ["r1", "r2"],
      passIf: "Pass if +9.5",
    };
    const pick = parsePick(JSON.stringify(raw));
    expect(pick?.matchupEdges).toHaveLength(1);
    const text = formatPickText(request, pick!);
    expect(text).toContain("## Matchup edges\n### Edge: Patriots (1)\n• **KC pass offense vs NE pass defense:** #4 pass success allowed vs KC #18.");
    expect(text).toContain("## Why I'm on this side\nThe Chiefs win more matchups");
    expect(text).toContain("## The full breakdown\n### Wind slows it down\nParagraph one.\n\n### Trend");
    expect(text).toContain("**Pass if:** +9.5");
    expect(text).toContain("#1 is always the best");
    expect(text.indexOf("## The lean: Patriots +10.5")).toBeGreaterThan(text.indexOf("## How this loses"));
  });

  it("asks the next provider when a breakdown is incomplete, and fails with the reason when none is complete", async () => {
    const { failureReason, generatePick } = await import("./pick");
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    vi.stubEnv("GROK_API_KEY", "");
    vi.stubEnv("XAI_API_KEY", "");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    try {
      fetchMock.mockResolvedValueOnce(claudeReply(thinPick)).mockResolvedValueOnce(claudeReply(fullPick));
      expect((await generatePick("x", request)).pick.bet).toBe("Rams -3");
      fetchMock.mockResolvedValueOnce(claudeReply(thinPick)).mockRejectedValueOnce(new Error("down"));
      const incomplete = await generatePick("x", request).catch((e: Error) => e.message);
      expect(failureReason(String(incomplete))).toMatch(/came back incomplete \(missing the full written analysis, the matchup edges, the key stats,/);
      fetchMock.mockRejectedValue(new Error("secret detail"));
      const down = await generatePick("x", request).catch((e: Error) => e.message);
      expect(failureReason(String(down))).toMatch(/technical problem/);
      expect(failureReason(String(down))).not.toContain("secret detail");
    } finally {
      fetchMock.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});

const thinPick = { bet: "Rams -3.5", bestLine: "-3.5", confidence: "low", summary: "s", keyStats: ["a"], risks: ["r"], passIf: "p" };
const edge = { area: "a", edge: "LAR", detail: "d" };
const REPORT_URL = "https://www.therams.com/news/injury-update";
const injury = { team: "LAR", player: "A Player, CB", status: "Questionable", impact: "i", source: "Rams", url: REPORT_URL, reported: new Date().toISOString().slice(0, 10) };
const fullPick = {
  ...thinPick, bet: "Rams -3", keyStats: ["a", "b", "c"], matchupEdges: [edge, edge, edge], analysis: "Because. ".repeat(60),
  whyThisSide: "w", winChance: 49, leanSide: 2, evBasis: "b", injurySummary: "s", injuries: [injury], weather: "Indoors.",
};
const claudeReply = (pick: object) =>
  new Response(JSON.stringify({ content: [{ type: "web_search_tool_result", content: [{ type: "web_search_result", url: REPORT_URL }] }, { type: "text", text: JSON.stringify(pick) }], stop_reason: "end_turn", model: "m" }));

describe("charging only for complete breakdowns", () => {
  const orderId = "11111111-1111-4111-8111-111111111111";
  const sessionId = "cs_test_a1B2c3D4e5F6g7";

  /** Runs GET pick for a buyer back from checkout, against an in-memory order and Stripe payment. */
  async function openPick(aiPick: object | null, opts: { payment?: string; cancelFails?: boolean; free?: boolean } = {}) {
    vi.resetModules();
    vi.doMock("./data", () => ({ loadChatData: async () => ({ games: [] }) }));
    for (const key of ["STRIPE_SECRET_KEY", "ANTHROPIC_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) vi.stubEnv(key, "test");
    for (const key of ["SUPABASE_URL", "VITE_SUPABASE_URL"]) vi.stubEnv(key, "https://db.example.com");
    for (const key of ["GROK_API_KEY", "XAI_API_KEY", "RESEND_API_KEY"]) vi.stubEnv(key, "");
    const order: Record<string, unknown> = { id: orderId, status: "pending", price_cents: 500, request, game_id: request.gameId, market_key: "spread", error: null };
    if (opts.free) Object.assign(order, { status: "paid", price_cents: 0 });
    const stripe = { payment: opts.payment ?? "requires_capture", calls: [] as string[] };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("api.anthropic.com")) return aiPick ? claudeReply(aiPick) : new Response("overloaded", { status: 529 });
      if (url.includes("/checkout/sessions/")) {
        return Response.json({ id: sessionId, status: "complete", payment_status: "unpaid", client_reference_id: orderId, payment_intent: "pi_1" });
      }
      if (url.includes("/payment_intents/")) {
        const action = url.split("pi_1")[1];
        if (action) stripe.calls.push(action);
        if (action === "/cancel" && opts.cancelFails) return Response.json({}, { status: 500 });
        if (action === "/capture") stripe.payment = "succeeded";
        if (action === "/cancel") stripe.payment = "canceled";
        return Response.json({ id: "pi_1", status: stripe.payment });
      }
      if (url.includes("market_key=eq.")) return Response.json([]);
      if (init?.method === "PATCH") {
        const wanted = url.match(/&status=eq\.(\w+)/)?.[1] ?? "paid";
        if (order.status !== wanted) return Response.json([]);
        Object.assign(order, JSON.parse(String(init.body)));
      }
      return Response.json([order]);
    });
    const { GET } = await import("../../chat/[action]");
    const response = await GET(new Request(`https://example.com/api/chat/pick?session_id=${sessionId}`));
    return { status: response.status, body: await response.json(), stripe };
  }

  afterEach(() => {
    vi.doUnmock("./data");
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("takes the held money once a complete breakdown is delivered", async () => {
    const { body, stripe } = await openPick(fullPick);
    expect(body).toMatchObject({ status: "delivered", failedText: null, orderId, priceCents: 500, repeatOrder: true });
    expect(stripe.calls).toEqual(["/capture"]);
  });

  it("cancels the hold and says why when the breakdown is incomplete", async () => {
    const { body, stripe } = await openPick(thinPick);
    expect(body).toMatchObject({ status: "failed", pickText: null });
    expect(body.failedText).toMatch(/you have not been charged\. Why: the breakdown came back incomplete/);
    expect(body.failedText).toContain("$5 hold");
    expect(stripe.calls).toEqual(["/cancel"]);
  });

  it("cancels the hold when the AI is down", async () => {
    const { body, stripe } = await openPick(null);
    expect(body.failedText).toMatch(/you have not been charged\. Why: a technical problem/);
    expect(stripe.calls).toEqual(["/cancel"]);
  });

  it("never says not charged when the money was already taken or the hold is still there", async () => {
    const taken = await openPick(thinPick, { payment: "succeeded" });
    expect(taken.body.failedText).not.toMatch(/not been charged/);
    expect(taken.stripe.calls).toEqual([]);
    vi.restoreAllMocks();
    const stuck = await openPick(thinPick, { cancelFails: true });
    expect(stuck.status).toBe(503); // the chat keeps checking, which retries the cancel
  });

  it("delivers a promo code order, or explains a failed one, without touching Stripe", async () => {
    const delivered = await openPick(fullPick, { free: true });
    expect(delivered.body).toMatchObject({ status: "delivered", failedText: null });
    expect(delivered.stripe.calls).toEqual([]);
    vi.restoreAllMocks();
    const failed = await openPick(thinPick, { free: true });
    expect(failed.body.failedText).toMatch(/free with your promo code/);
    expect(failed.body.failedText).not.toMatch(/hold on your card/);
    expect(failed.stripe.calls).toEqual([]);
  });

  it("does not start a breakdown when no money is held", async () => {
    const { body, stripe } = await openPick(fullPick, { payment: "requires_payment_method" });
    expect(body.status).toBe("pending");
    expect(stripe.calls).toEqual([]);
  });
});

describe("promo codes", () => {
  const visitorId = "22222222-2222-4222-8222-222222222222";
  const future = { ...request, kickoffUtc: new Date(Date.now() + 86_400_000).toISOString() };

  async function checkout(promoCode: string, freeOrdersToday = 0) {
    vi.resetModules();
    vi.doMock("./data", () => ({ loadChatData: async () => ({ games: [] }) }));
    vi.doMock("./resolve", async (original) => ({ ...(await original<object>()), resolveSelection: () => ({ kind: "confirm", text: "", request: future }) }));
    vi.doMock("./liveLines", async (original) => ({ ...(await original<object>()), withLiveLines: async () => null }));
    vi.stubEnv("CHAT_PROMO_CODE", "Joey-Test-Code");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
    for (const key of ["SUPABASE_URL", "VITE_SUPABASE_URL"]) vi.stubEnv(key, "https://db.example.com");
    const calls: { url: string; body: Record<string, unknown> | null }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      return Response.json(url.includes("price_cents=eq.0") ? Array.from({ length: freeOrdersToday }, () => ({ id: "x" })) : []);
    });
    const { POST } = await import("../../chat/[action]");
    const body = { visitorId, conversationId: visitorId, ageConfirmed: true, email: "fan@example.com", hint: request.hint, pagePath: "/nfl", promoCode };
    const response = await POST(new Request("https://example.com/api/chat/checkout", { method: "POST", body: JSON.stringify(body) }));
    const inserted = calls.find((c) => c.url.endsWith("/chat_orders") && c.body)?.body;
    return { status: response.status, body: await response.json(), inserted, stripe: calls.some((c) => c.url.includes("api.stripe.com")) };
  }

  afterEach(() => {
    for (const path of ["./data", "./resolve", "./liveLines"]) vi.doUnmock(path);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("accepts only the configured code, and none when it is unset or too short", () => {
    vi.stubEnv("CHAT_PROMO_CODE", "Joey-Test-Code");
    expect(isValidPromoCode(" joey-test-code ")).toBe(true);
    expect(isValidPromoCode("joey-test")).toBe(false);
    for (const unusable of ["", "free"]) {
      vi.stubEnv("CHAT_PROMO_CODE", unusable);
      expect(isValidPromoCode(unusable)).toBe(false);
    }
    expect(isCheckoutSessionId(newPromoSessionId())).toBe(true);
  });

  it("starts a free order and goes straight to the pick, skipping Stripe", async () => {
    const { status, body, inserted, stripe } = await checkout("joey-test-code");
    expect(status).toBe(200);
    expect(body.url).toMatch(/^https:\/\/example\.com\/nfl\?jkb_pick=cs_promo[a-f0-9]{32}$/);
    expect(inserted).toMatchObject({ price_cents: 0, status: "paid", stripe_session_id: body.url.split("=")[1] });
    expect(stripe).toBe(false);
  });

  it("stops on a wrong code or once the daily limit is used, without opening a payment page", async () => {
    const wrong = await checkout("nope");
    expect(wrong).toMatchObject({ status: 400, inserted: undefined, stripe: false });
    vi.restoreAllMocks();
    const capped = await checkout("joey-test-code", 10);
    expect(capped).toMatchObject({ status: 429, inserted: undefined, stripe: false });
  });
});

describe("injuries are backed by recent reports", () => {
  const now = Date.parse("2026-12-22T15:00:00Z");
  const url = "https://www.chicagobears.com/news/week-16-practice-report";
  const base = { team: "CHI", player: "Kyler Gordon, CB", status: "Questionable", impact: "Slot corner.", source: "Bears", url, reported: "2026-12-21", confirmed: true };

  it("confirms only a recent report on a page the search really returned", async () => {
    const { checkInjuries } = await import("./pick");
    const check = (change: object, pageAge: string | null = null, page = url) =>
      checkInjuries([{ ...base, ...change }], new Map([[page.replace("https://www.", ""), pageAge]]), now)[0].confirmed;
    expect(check({})).toBe(true);
    expect(check({ url: `${url}/?utm=x` }, "December 21, 2026")).toBe(true);
    expect(check({ url: "https://made-up.com/report" })).toBe(false);
    expect(check({ reported: "2026-12-10" })).toBe(false);
    expect(check({ reported: "yesterday" })).toBe(false);
    expect(check({}, "December 1, 2026")).toBe(false);
    const standing = "https://www.nfl.com/injuries";
    expect(check({ url: standing }, "September 1, 2026", standing)).toBe(true);
    expect(checkInjuries([base], null, now)[0].confirmed).toBe(false);
  });

  it("links the source, and warns when a status is not confirmed", async () => {
    const { formatPickText } = await import("./pick");
    const pick = parsePick(JSON.stringify(fullPick))!;
    const text = formatPickText(request, { ...pick, injuries: [base, { ...base, player: "B, S", confirmed: false }] }, now);
    expect(text).toContain("**Written:** Tue, Dec 22, 10:00 AM ET");
    expect(text).toContain(`• **Kyler Gordon, CB (CHI): Questionable.** Slot corner. Source: [Bears (chicagobears.com), Dec 21](${url})`);
    expect(text).toMatch(/\*\*B, S \(CHI\): Questionable\.\*\* Slot corner\. I couldn't confirm this/);
  });

  it("does not deliver a breakdown whose injuries have no recent report behind them", async () => {
    const { generatePick } = await import("./pick");
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    vi.stubEnv("GROK_API_KEY", "");
    vi.stubEnv("XAI_API_KEY", "");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => claudeReply({ ...fullPick, injuries: [{ ...injury, url: "https://made-up.com/x" }] }));
    await expect(generatePick("x", request)).rejects.toThrow(/missing: injury news from recent reports/);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("never presents last week's report as this week's status", async () => {
    const { buildSiteContext } = await import("./context");
    const { default: file } = await import("../../../public/data/nfl/matchup-injuries.json");
    const inWeek = (week: number) => buildSiteContext({ ...request, gameId: `2026_${week}_GB_CHI` }, "chi", "gb", null);
    const { week } = file._meta;
    expect(await inWeek(week + 1)).toMatch(/LAST WEEK'S INJURY REPORT/);
    expect(await inWeek(week + 1)).not.toMatch(/^- (GB|CHI) .*: OUT/m);
    expect(await inWeek(week)).toContain(`INJURY REPORT (week ${week}, this game`);
  });

  it("gives the kickoff forecast for an outdoor game and skips the lookup for a dome", async () => {
    const { weatherLine } = await import("./context");
    const game = { gameId: "g", week: 16, dateUtc: "2026-12-25T18:00:00Z", homeTeam: "Bears", awayTeam: "Packers", homeAbbr: "chi", awayAbbr: "gb", status: "scheduled", neutralSite: false };
    const teams = [{ abbr: "chi", nflverseAbbr: "CHI", slug: "", name: "", shortName: "", latitude: 41.86, longitude: -87.62 }];
    const period = { startTime: "2026-12-25T18:00:00Z", endTime: "2026-12-25T19:00:00Z", temperature: 21, windSpeed: "18 mph", windDirection: "NW" };
    const fetchMock = vi.fn(async (url: unknown) =>
      Response.json({ properties: String(url).includes("/points/") ? { forecastHourly: "https://api.weather.gov/hourly" } : { periods: [period] } }));
    const line = await weatherLine({ games: [{ ...game, stadium: "Soldier Field" }], teams }, "g", now, fetchMock as typeof fetch);
    expect(line).toMatch(/Soldier Field, roof: open\. Kickoff forecast: 21°F, wind NW 18 mph/);
    fetchMock.mockClear();
    expect(await weatherLine({ games: [{ ...game, stadium: "Ford Field" }], teams }, "g", now, fetchMock as typeof fetch)).toContain("fixed roof");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("breakdown email", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("never names the AI model in the owner's notices", async () => {
    vi.stubEnv("RESEND_API_KEY", "k");
    vi.stubEnv("ADMIN_EMAIL", "owner@example.com");
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const { emailAdminResult } = await import("./email");
    const order = { id: "o1", email: "a@b.com", email_opt_in: true, price_cents: 100, request, page_path: "/", stripe_session_id: "cs_1", stripe_payment_intent: "pi_1" } as unknown as OrderRow;
    await emailAdminResult(order, { pickText: "The lean", payment: "charged" });
    await emailAdminResult(order, { error: "Incomplete breakdown: missing weather\nclaude-opus-5-5: missing weather", payment: "not charged" });
    const bodies = fetchMock.mock.calls.map(([, init]) => String(init.body));
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toContain("The lean");
    expect(bodies[1]).toContain("missing weather");
    for (const body of bodies) expect(body).not.toMatch(/model|claude|grok/i);
  });

  it("styles titles, bold text and source links, and escapes everything else", async () => {
    const { emailHtml } = await import("./email");
    const html = emailHtml("## Injuries\n• **A (CHI): Out.** <b>x</b> Source: [Bears, Dec 21](https://a.com/?b=1&c=2)\n\nPlain [bad](javascript:alert)");
    expect(html).toMatch(/<h2 [^>]*>Injuries<\/h2><ul/);
    expect(html).toContain("<strong>A (CHI): Out.</strong> &lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain('href="https://a.com/?b=1&amp;c=2"');
    expect(html).not.toContain('href="javascript');
  });
});
