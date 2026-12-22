// Resend emails for Chat Part B: admin copy of every paid pick, FLAGGED alerts, and the
// buyer's opt-in copy. Best-effort: a failed email never blocks delivering the pick on the page.

import type { OrderRow } from "./orders.js";

const DEFAULT_FROM = "JoeKnowsBall <picks@joeknowsball.com>";
const DISCLAIMER =
  "21+. For entertainment and information only; no guaranteed results. Gambling problem? Call 1-800-GAMBLER.";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function send(to: string, subject: string, text: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !to) return;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.CHAT_FROM_EMAIL || DEFAULT_FROM,
        to: [to],
        subject: subject.slice(0, 200),
        text,
        html: `<pre style="font-family:system-ui,sans-serif;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
      }),
    });
    if (!response.ok) console.error(`[chat/email] Resend HTTP ${response.status}`);
  } catch (error) {
    console.error("[chat/email] send failed:", error instanceof Error ? error.message : error);
  }
}

export function stripePaymentLink(order: Pick<OrderRow, "stripe_payment_intent" | "stripe_session_id">): string {
  return order.stripe_payment_intent
    ? `https://dashboard.stripe.com/payments/${order.stripe_payment_intent}`
    : `https://dashboard.stripe.com/search?query=${encodeURIComponent(order.stripe_session_id ?? "")}`;
}

function orderSummary(order: OrderRow): string {
  return [
    `Buyer: ${order.email} (opt-in: ${order.email_opt_in ? "yes" : "no"})`,
    `Price: $${(order.price_cents / 100).toFixed(2)}`,
    `Request: ${order.request.awayTeam} @ ${order.request.homeTeam} — ${order.request.lineLabel}`,
    `Page: ${order.page_path ?? "-"}`,
    `Order: ${order.id}`,
    `Stripe: ${stripePaymentLink(order)}`,
  ].join("\n");
}

export async function emailAdminResult(order: OrderRow, result: { pickText?: string; model?: string; error?: string; payment: string }): Promise<void> {
  const status = result.error ? "FAILED" : "Delivered";
  await send(
    process.env.ADMIN_EMAIL ?? "",
    `[JKB pick] ${status}: ${order.request.lineLabel} ($${(order.price_cents / 100).toFixed(0)})`,
    [orderSummary(order), `Payment: ${result.payment}`, `Model: ${result.model ?? "-"}`, "", result.error ? `Error: ${result.error}` : result.pickText ?? ""].join("\n"),
  );
}

export async function emailAdminFlag(order: OrderRow, reason: string): Promise<void> {
  await send(
    process.env.ADMIN_EMAIL ?? "",
    `[JKB pick] FLAGGED: ${order.request.lineLabel}`,
    [`Reason: ${reason}`, "", orderSummary(order), "", "Refund decision is yours (no automatic refunds).", "", order.pick_text ?? ""].join("\n"),
  );
}

/** Tells an opted-in buyer who may have closed the page why there is no breakdown. */
export async function emailBuyerFailed(order: OrderRow, text: string): Promise<void> {
  if (!order.email_opt_in) return;
  await send(order.email, `About your JKB breakdown: ${order.request.lineLabel}`, [text, "", DISCLAIMER].join("\n"));
}

export async function emailBuyerCopy(order: OrderRow, pickText: string, siteUrl: string): Promise<void> {
  if (!order.email_opt_in) return;
  await send(
    order.email,
    `Your JKB breakdown: ${order.request.lineLabel}`,
    [pickText, "", `More free NFL analytics: ${siteUrl}`, "", DISCLAIMER, "You're getting this because you asked for an email copy and future breakdowns and picks. Reply to unsubscribe."].join("\n"),
  );
}
