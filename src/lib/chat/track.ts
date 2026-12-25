// The chat's sales steps, sent to the site's Google Analytics tag (index.html), which already knows
// each visitor's source. Never send emails or order links here.

type Gtag = (command: "event", name: string, params?: Record<string, unknown>) => void;

const OPENED_KEY = "jkb-chat-opened";
/** Set when card checkout starts, so an order is counted once, on the device that bought it. */
const AWAITING_ORDER_KEY = "jkb-chat-awaiting-order";

function send(name: string, params?: Record<string, unknown>): void {
  (window as Window & { gtag?: Gtag }).gtag?.("event", name, params);
}

/** Returns false when storage is unavailable, so a step is skipped rather than counted twice. */
function store(storage: () => Storage, key: string, value: string | null): boolean {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function has(storage: () => Storage, key: string): boolean {
  try {
    return storage().getItem(key) !== null;
  } catch {
    return false;
  }
}

/** Counted once per browser tab. */
export function trackChatOpen(): void {
  const session = () => window.sessionStorage;
  if (has(session, OPENED_KEY) || !store(session, OPENED_KEY, "1")) return;
  send("chat_open", { page_path: window.location.pathname });
}

const orderParams = (priceCents: number) => ({
  currency: "USD",
  value: priceCents / 100,
  items: [{ item_id: "max-evee-breakdown", item_name: "Max Evee breakdown", price: priceCents / 100, quantity: 1 }],
});

/** Card checkouts only: promo code orders cost nothing. */
export function trackCheckoutStart(priceCents: number | undefined): void {
  if (!priceCents) return;
  store(() => window.localStorage, AWAITING_ORDER_KEY, "1");
  send("begin_checkout", orderParams(priceCents));
}

/** Call once the breakdown is delivered, because that is when the card is charged. */
export function trackPaidOrder(orderId: string | undefined, priceCents: number | undefined, repeat: boolean): void {
  const local = () => window.localStorage;
  if (!orderId || !priceCents || !has(local, AWAITING_ORDER_KEY) || !store(local, AWAITING_ORDER_KEY, null)) return;
  send("purchase", { transaction_id: orderId, ...orderParams(priceCents) });
  // Its own event, so repeat orders show in standard reports without extra setup.
  if (repeat) send("repeat_order");
}
