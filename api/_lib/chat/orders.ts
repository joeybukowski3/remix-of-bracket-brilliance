// Paid-pick orders (Chat Part B). Table: supabase/migrations/20261221_chat_orders.sql
// (service role only, RLS deny-all). Unlike chat logging, orders are required: without the
// table, checkout refuses rather than taking money it cannot deliver against.

import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { supabaseAdminFetch } from "../supabase.js";
import type { EvEstimate } from "./ev.js";
import type { FrozenRequest } from "./types.js";

export const FIRST_PICK_CENTS = 100;
export const REPEAT_PICK_CENTS = 500;
/** A "generating" claim older than this is treated as dead and can be re-claimed. Longer than the 300 s function limit. */
export const STALE_GENERATION_MS = 5.5 * 60 * 1000;
/** How far back the AI's short-term pick memory looks. */
export const MEMORY_WINDOW_MS = 72 * 60 * 60 * 1000;

/** "paid" means the money is held; it is only taken after "delivered". "failed" orders are not charged. */
export type OrderStatus = "pending" | "paid" | "generating" | "delivered" | "failed";

export type PickResult = {
  bet: string;
  bestLine: string;
  confidence: "low" | "medium" | "high";
  summary: string;
  keyStats: string[];
  risks: string[];
  passIf: string;
  /** Unit-vs-unit matchup edges (added after launch; older delivered picks may not have it). */
  matchupEdges?: MatchupEdge[];
  /** Full written breakdown: "### subtitle" lines, each followed by its paragraph. */
  analysis?: string;
  /** Why the lean holds up against the edges on the other side. */
  whyThisSide?: string;
  ev?: EvEstimate;
  injurySummary?: string;
  injuries?: Injury[];
  weather?: string;
};

/** `confirmed`: the cited page came up in this run's web search and its report is recent. */
export type Injury = { team: string; player: string; status: string; impact: string; source: string; url: string; reported: string; confirmed: boolean };

export type MatchupEdge = { area: string; edge: string; detail: string };

export type OrderRow = {
  id: string;
  created_at: string;
  visitor_id: string;
  conversation_id: string;
  email: string;
  email_opt_in: boolean;
  price_cents: number;
  status: OrderStatus;
  stripe_session_id: string | null;
  stripe_payment_intent: string | null;
  game_id: string;
  market_key: string;
  request: FrozenRequest;
  page_path: string | null;
  paid_at: string | null;
  generation_started_at: string | null;
  delivered_at: string | null;
  pick: PickResult | null;
  pick_text: string | null;
  model: string | null;
  error: string | null;
  flagged_at: string | null;
  flag_reason: string | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export function priceForPaidCount(paidCount: number): number {
  return paidCount > 0 ? REPEAT_PICK_CENTS : FIRST_PICK_CENTS;
}

/** Shorter codes are treated as not set: a guessed code would spend real AI credit. */
const MIN_PROMO_CODE_CHARS = 10;
/** Free breakdowns allowed in any 24 hours, across everyone, so a leaked code cannot run up the AI bill. */
export const FREE_ORDERS_PER_DAY = 10;

/** The code lives only in the CHAT_PROMO_CODE setting in Vercel, never in the repo or the page. */
export function isValidPromoCode(input: string): boolean {
  const expected = (process.env.CHAT_PROMO_CODE ?? "").trim().toLowerCase();
  if (expected.length < MIN_PROMO_CODE_CHARS) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(input.trim().toLowerCase()), digest(expected));
}

/** Stands in for the Stripe session id on a free order, so the pick page and flags work the same way. */
export function newPromoSessionId(): string {
  return `cs_promo${randomUUID().replace(/-/g, "")}`;
}

export function isFreeOrder(order: Pick<OrderRow, "price_cents">): boolean {
  return order.price_cents === 0;
}

/** Stable key for "same bet" in pick memory: market, plus stat and player for props. */
export function marketKey(request: FrozenRequest): string {
  return request.market === "prop" && request.player
    ? `prop:${request.player.stat}:${request.player.id}`
    : request.market;
}

const enc = encodeURIComponent;

async function rows<T>(path: string, init?: RequestInit): Promise<T[]> {
  const response = await supabaseAdminFetch(path, init);
  if (!response.ok) throw new Error(`chat_orders HTTP ${response.status}`);
  const text = await response.text();
  return text ? (JSON.parse(text) as T[]) : [];
}

/** Paid orders already on record for this email. Failed and promo code orders were never charged, so they do not use up the $1 price. */
export async function countPaidOrders(email: string): Promise<number> {
  const found = await rows<{ id: string }>(
    `/rest/v1/chat_orders?select=id&email=eq.${enc(email)}&status=in.(paid,generating,delivered)&price_cents=gt.0&limit=1`,
  );
  return found.length;
}

export async function freeOrderLimitReached(now: number): Promise<boolean> {
  const since = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const found = await rows<{ id: string }>(
    `/rest/v1/chat_orders?select=id&price_cents=eq.0&created_at=gte.${enc(since)}&limit=${FREE_ORDERS_PER_DAY}`,
  );
  return found.length >= FREE_ORDERS_PER_DAY;
}

export async function insertOrder(order: {
  id: string;
  visitorId: string;
  conversationId: string;
  email: string;
  emailOptIn: boolean;
  priceCents: number;
  request: FrozenRequest;
  pagePath: string | null;
  /** Set for a promo code order: there is nothing to pay, so it is ready to generate right away. */
  promoSessionId?: string;
}): Promise<void> {
  await rows("/rest/v1/chat_orders", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      id: order.id,
      visitor_id: order.visitorId,
      conversation_id: order.conversationId,
      email: order.email,
      email_opt_in: order.emailOptIn,
      price_cents: order.priceCents,
      game_id: order.request.gameId,
      market_key: marketKey(order.request),
      request: order.request,
      page_path: order.pagePath,
      ...(order.promoSessionId ? { status: "paid", paid_at: new Date().toISOString(), stripe_session_id: order.promoSessionId } : {}),
    }),
  });
}

async function patch(filter: string, values: Record<string, unknown>): Promise<OrderRow[]> {
  return rows<OrderRow>(`/rest/v1/chat_orders?${filter}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ ...values, updated_at: new Date().toISOString() }),
  });
}

export async function attachStripeSession(orderId: string, sessionId: string): Promise<void> {
  await patch(`id=eq.${enc(orderId)}`, { stripe_session_id: sessionId });
}

export async function getOrderBySession(sessionId: string): Promise<OrderRow | null> {
  const found = await rows<OrderRow>(`/rest/v1/chat_orders?select=*&stripe_session_id=eq.${enc(sessionId)}&limit=1`);
  return found[0] ?? null;
}

/** pending -> paid. Returns the row whether or not this call changed it. */
export async function markPaid(
  orderId: string,
  payment: { sessionId: string; paymentIntent: string | null },
): Promise<OrderRow | null> {
  const updated = await patch(`id=eq.${enc(orderId)}&status=eq.pending`, {
    status: "paid",
    paid_at: new Date().toISOString(),
    stripe_session_id: payment.sessionId,
    stripe_payment_intent: payment.paymentIntent,
  });
  if (updated[0]) return updated[0];
  return getOrderBySession(payment.sessionId);
}

/** Atomically take the right to generate: paid, or a generating claim that went stale. */
export async function claimGeneration(orderId: string, now: number): Promise<OrderRow | null> {
  const staleBefore = new Date(now - STALE_GENERATION_MS).toISOString();
  const updated = await patch(
    `id=eq.${enc(orderId)}&or=(status.eq.paid,and(status.eq.generating,generation_started_at.lt.${enc(staleBefore)}))`,
    { status: "generating", generation_started_at: new Date(now).toISOString() },
  );
  return updated[0] ?? null;
}

/** generating -> delivered. False when another run already finished this order. */
export async function saveDelivered(orderId: string, pick: PickResult, pickText: string, model: string): Promise<boolean> {
  const updated = await patch(`id=eq.${enc(orderId)}&status=eq.generating`, {
    status: "delivered",
    delivered_at: new Date().toISOString(),
    pick,
    pick_text: pickText,
    model,
    error: null,
  });
  return updated.length > 0;
}

/** generating -> failed. False when another run already finished this order. */
export async function saveFailed(orderId: string, error: string): Promise<boolean> {
  const updated = await patch(`id=eq.${enc(orderId)}&status=eq.generating`, { status: "failed", error: error.slice(0, 1000) });
  return updated.length > 0;
}

export async function flagOrder(sessionId: string, reason: string): Promise<OrderRow | null> {
  const updated = await patch(`stripe_session_id=eq.${enc(sessionId)}&status=eq.delivered&flagged_at=is.null`, {
    flagged_at: new Date().toISOString(),
    flag_reason: reason,
  });
  return updated[0] ?? null;
}

export type MemoryPick = { deliveredAt: string; lineLabel: string; bet: string; confidence: string };

/** The house's own recent picks on the same game and market (never shown to buyers). */
export async function recentPicks(gameId: string, key: string, now: number, excludeId: string): Promise<MemoryPick[]> {
  try {
    const since = new Date(now - MEMORY_WINDOW_MS).toISOString();
    const found = await rows<Pick<OrderRow, "id" | "delivered_at" | "pick" | "request">>(
      `/rest/v1/chat_orders?select=id,delivered_at,pick,request&status=eq.delivered&game_id=eq.${enc(gameId)}` +
        `&market_key=eq.${enc(key)}&delivered_at=gte.${enc(since)}&order=delivered_at.desc&limit=5`,
    );
    return found
      .filter((r) => r.id !== excludeId && r.pick && r.delivered_at)
      .map((r) => ({
        deliveredAt: r.delivered_at as string,
        lineLabel: r.request?.lineLabel ?? "",
        bet: r.pick?.bet ?? "",
        confidence: r.pick?.confidence ?? "",
      }));
  } catch {
    return [];
  }
}
