import { describe, expect, it } from "vitest";
import { isNewsletterEnabled, newsletterSubscribeRequest } from "@/lib/newsletter";

describe("newsletterSubscribeRequest", () => {
  it("accepts and normalizes a valid email, and keeps a safe source", () => {
    expect(newsletterSubscribeRequest({ email: "  Joe@Example.COM ", source: "home" })).toEqual({ ok: true, email: "joe@example.com", source: "home", bot: false });
  });
  it("rejects missing or malformed email and drops an unsafe source", () => {
    expect(newsletterSubscribeRequest({}).ok).toBe(false);
    expect(newsletterSubscribeRequest({ email: "not-an-email" }).ok).toBe(false);
    expect(newsletterSubscribeRequest(null).ok).toBe(false);
    expect(newsletterSubscribeRequest({ email: "a@b.co", source: "<script>" })).toMatchObject({ ok: true, source: null });
  });
  it("flags the honeypot", () => {
    expect(newsletterSubscribeRequest({ email: "a@b.co", company: "Acme" })).toMatchObject({ ok: true, bot: true });
  });
  it("is enabled only by the explicit flag", () => {
    expect(isNewsletterEnabled({})).toBe(false);
    expect(isNewsletterEnabled({ VITE_NEWSLETTER_ENABLED: "true" })).toBe(true);
  });
});
