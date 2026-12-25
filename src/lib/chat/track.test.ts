import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackChatOpen, trackCheckoutStart, trackPaidOrder } from "./track";

const gtag = vi.fn();
const names = () => gtag.mock.calls.map((call) => call[1]);

beforeEach(() => {
  vi.stubGlobal("gtag", gtag);
});

afterEach(() => {
  vi.unstubAllGlobals();
  gtag.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("chat sales tracking", () => {
  it("counts a chat open once per tab", () => {
    trackChatOpen();
    trackChatOpen();
    expect(names()).toEqual(["chat_open"]);
  });

  it("counts a paid order once, with its price, however often the breakdown is reopened", () => {
    trackCheckoutStart(100);
    trackPaidOrder("order-1", 100, false);
    trackPaidOrder("order-1", 100, false);
    expect(names()).toEqual(["begin_checkout", "purchase"]);
    expect(gtag.mock.calls[1][2]).toMatchObject({ transaction_id: "order-1", currency: "USD", value: 1 });
  });

  it("marks a repeat order", () => {
    trackCheckoutStart(500);
    trackPaidOrder("order-2", 500, true);
    expect(names()).toEqual(["begin_checkout", "purchase", "repeat_order"]);
  });

  it("ignores promo code orders and breakdowns opened without a checkout here", () => {
    trackCheckoutStart(0);
    trackPaidOrder("free", 0, false);
    trackPaidOrder("bought-on-another-device", 100, false);
    expect(gtag).not.toHaveBeenCalled();
  });

  it("does nothing when analytics is blocked", () => {
    vi.stubGlobal("gtag", undefined);
    expect(() => trackChatOpen()).not.toThrow();
  });
});
