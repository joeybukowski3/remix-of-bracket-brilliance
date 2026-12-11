import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./subscribe";

const req = (body: unknown) => new Request("https://www.joeknowsball.com/api/newsletter/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/newsletter/subscribe", () => {
  it("answers 503 and calls nothing until Kit is configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("KIT_API_KEY", "");
    vi.stubEnv("KIT_FORM_ID", "");
    const res = await POST(req({ email: "joe@example.com" }));
    expect(res.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates the subscriber, then adds them to the form, with the key only in a header", async () => {
    vi.stubEnv("KIT_API_KEY", "kit_test_key");
    vi.stubEnv("KIT_FORM_ID", "123456");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(req({ email: "Joe@Example.com", source: "home" }));
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["https://api.kit.com/v4/subscribers", "https://api.kit.com/v4/forms/123456/subscribers"]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ email_address: "joe@example.com" });
    expect(fetchMock.mock.calls[0][1].headers["X-Kit-Api-Key"]).toBe("kit_test_key");
  });

  it("rejects a bad email, ignores honeypot bots and reports Kit failures", async () => {
    vi.stubEnv("KIT_API_KEY", "kit_test_key");
    vi.stubEnv("KIT_FORM_ID", "123456");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 422 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(req({ email: "nope" }))).status).toBe(400);
    expect((await POST(req({ email: "bot@example.com", company: "x" }))).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await POST(req({ email: "joe@example.com" }))).status).toBe(502);
  });
});
