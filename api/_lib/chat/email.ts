// Resend emails for Chat Part B: admin copy of every paid pick, FLAGGED alerts, and the
// buyer's opt-in copy. Best-effort: a failed email never blocks delivering the pick on the page.

import { parseBreakdown, plainBreakdown, type Inline } from "../../../src/lib/chat/breakdownText.js";
import { isFreeOrder, type OrderRow } from "./orders.js";

const DEFAULT_FROM = "JoeKnowsBall <picks@joeknowsball.com>";
const DISCLAIMER =
  "21+. For entertainment and information only; no guaranteed results. Gambling problem? Call 1-800-GAMBLER.";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const inlineHtml = (content: Inline[]) =>
  content
    .map(({ text, bold, href }) =>
      href ? `<a href="${escapeHtml(href)}" style="color:#1d4ed8">${escapeHtml(text)}</a>` : bold ? `<strong>${escapeHtml(text)}</strong>` : escapeHtml(text),
    )
    .join("");

/** Styles are inline because many mail apps drop style sheets. */
export function emailHtml(text: string): string {
  const body = parseBreakdown(text).map((block) => {
    switch (block.kind) {
      case "title":
        return `<h1 style="font-size:22px;line-height:1.3;margin:0 0 12px">${inlineHtml(block.content)}</h1>`;
      case "section":
        return `<h2 style="font-size:18px;color:#166534;border-top:1px solid #dddddd;margin:24px 0 8px;padding-top:16px">${inlineHtml(block.content)}</h2>`;
      case "subtitle":
        return `<h3 style="font-size:16px;margin:16px 0 6px">${inlineHtml(block.content)}</h3>`;
      case "table": {
        const row = (cells: Inline[][], tag: "th" | "td") =>
          `<tr>${cells.map((c) => `<${tag} style="text-align:left;vertical-align:top;padding:6px 12px 6px 0;border-bottom:1px solid #dddddd">${inlineHtml(c)}</${tag}>`).join("")}</tr>`;
        return `<table style="border-collapse:collapse;width:100%;font-size:14px;margin:0 0 12px">${block.rows.map((r, i) => row(r, i ? "td" : "th")).join("")}</table>`;
      }
      case "bullets":
        return `<ul style="margin:0 0 12px;padding-left:20px">${block.lines.map((l) => `<li style="margin-bottom:8px">${inlineHtml(l)}</li>`).join("")}</ul>`;
      default:
        return `<p style="margin:0 0 12px">${block.lines.map(inlineHtml).join("<br>")}</p>`;
    }
  });
  return `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.5;color:#111111;max-width:640px">${body.join("")}</div>`;
}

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
        text: plainBreakdown(text),
        html: emailHtml(text),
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
    isFreeOrder(order) ? "Stripe: none (promo code)" : `Stripe: ${stripePaymentLink(order)}`,
  ].join("\n");
}

/** Never names the AI model: it, and the per-model error details, stay on the order record and in the logs. */
export async function emailAdminResult(order: OrderRow, result: { pickText?: string; error?: string; payment: string }): Promise<void> {
  const status = result.error ? "FAILED" : "Delivered";
  await send(
    process.env.ADMIN_EMAIL ?? "",
    `[JKB pick] ${status}: ${order.request.lineLabel} ($${(order.price_cents / 100).toFixed(0)})`,
    [orderSummary(order), `Payment: ${result.payment}`, "", result.error ? `Error: ${result.error.split("\n")[0]}` : result.pickText ?? ""].join("\n"),
  );
}

export async function emailAdminFlag(order: OrderRow, reason: string): Promise<void> {
  await send(
    process.env.ADMIN_EMAIL ?? "",
    `[JKB pick] FLAGGED: ${order.request.lineLabel}`,
    [`Reason: ${reason.replace(/[[\]*#]/g, "")}`, "", orderSummary(order), "", "Refund decision is yours (no automatic refunds).", "", order.pick_text ?? ""].join("\n"),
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
