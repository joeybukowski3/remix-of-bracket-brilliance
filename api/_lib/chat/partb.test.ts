import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { marketKey, normalizeEmail, priceForPaidCount } from "./orders";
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
    expect(text).toMatch(/EPA\/play \(season\): overall -?\d\.\d{3} #\d+ vs allowed/);
    expect(text).toMatch(/Success rate \(season\)/);
    expect(text).toMatch(/Trenches \(ESPN/);
    expect(text).not.toMatch(/JKB|projection|Power Number/i);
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
      matchupEdges: [{ area: "KC pass offense vs NE pass defense", edge: "NE", detail: "NE #4 pass success allowed vs KC #18." }, { bad: true }],
      analysis: "Paragraph one.\n\nParagraph two.",
      keyStats: ["a", "b", "c", "d"],
      risks: ["r1", "r2"],
      passIf: "Pass if +9.5",
    };
    const pick = parsePick(JSON.stringify(raw));
    expect(pick?.matchupEdges).toHaveLength(1);
    const text = formatPickText(request, pick!);
    expect(text).toContain("Matchup edges:");
    expect(text).toContain("KC pass offense vs NE pass defense — edge: NE.");
    expect(text).toContain("The breakdown:\nParagraph one.");
    expect(text.indexOf("THE LEAN: Patriots +10.5")).toBeGreaterThan(text.indexOf("Risks:"));
  });

  it("asks the next provider when a pick has no breakdown, and keeps it only as a last resort", async () => {
    const { generatePick } = await import("./pick");
    const thin = { bet: "Rams -3.5", bestLine: "-3.5", confidence: "low", summary: "s", keyStats: ["a"], risks: ["r"], passIf: "p" };
    const full = { ...thin, bet: "Rams -3", matchupEdges: [{ area: "a", edge: "LAR", detail: "d" }], analysis: "Because." };
    const reply = (pick: object) =>
      new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(pick) }], stop_reason: "end_turn", model: "m" }));
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    vi.stubEnv("GROK_API_KEY", "");
    vi.stubEnv("XAI_API_KEY", "");
    const fetchMock = vi.spyOn(globalThis, "fetch");
    try {
      fetchMock.mockResolvedValueOnce(reply(thin)).mockResolvedValueOnce(reply(full));
      expect((await generatePick("x")).pick.bet).toBe("Rams -3");
      fetchMock.mockResolvedValueOnce(reply(thin)).mockRejectedValueOnce(new Error("down"));
      expect((await generatePick("x")).pick.bet).toBe("Rams -3.5");
    } finally {
      fetchMock.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
