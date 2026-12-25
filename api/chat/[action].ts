// /api/chat/:action -- the on-site betting analyst, all in ONE serverless function
// (Vercel Hobby allows 12 functions and the project is at 12).
//   POST message   free chat turn: message | select | confirm (Part A)
//   POST checkout  email + 21+ check -> re-validated, frozen request -> Stripe Checkout hold ($1 first / $5 after)
//                  (a valid promo code skips Stripe: free order, straight to the pick page)
//   POST webhook   Stripe checkout.session.completed -> mark paid -> generate the pick -> take the held money
//                  only if the breakdown is complete; otherwise cancel the hold and tell the buyer why
//   GET  pick      ?session_id=cs_... -> the buyer's pick (generates it if the webhook has not yet)
//   POST flag      buyer flags a delivered pick with a reason -> FLAGGED email to admin

import { randomUUID } from "node:crypto";
import { detectMarket, extractIntent } from "../_lib/chat/intent.js";
import { loadChatData } from "../_lib/chat/data.js";
import { answerFantasy, lineupWeek, loadFantasyData, scanFantasyMentions } from "../_lib/chat/fantasy.js";
import { CHAT_LINE_MAX_AGE_MS, CHECKOUT_LINE_MAX_AGE_MS, lineChanged, withLiveLines } from "../_lib/chat/liveLines.js";
import { normalize, resolveHint, resolveIntent, resolveSelection } from "../_lib/chat/resolve.js";
import { isRateLimited, isUuid, logConversationAndMessages, type LoggedMessage } from "../_lib/chat/store.js";
import {
  attachStripeSession,
  claimGeneration,
  countPaidOrders,
  flagOrder,
  freeOrderLimitReached,
  getOrderBySession,
  insertOrder,
  isFreeOrder,
  isValidPromoCode,
  marketKey,
  markPaid,
  newPromoSessionId,
  normalizeEmail,
  priceForPaidCount,
  recentPicks,
  REPEAT_PICK_CENTS,
  saveDelivered,
  saveFailed,
  type OrderRow,
} from "../_lib/chat/orders.js";
import {
  capturePayment,
  createCheckoutSession,
  isCheckoutSessionId,
  isPaymentSecured,
  releasePayment,
  retrieveCheckoutSession,
  verifyStripeSignature,
  type CheckoutSession,
} from "../_lib/chat/stripe.js";
import { buildSiteContext } from "../_lib/chat/context.js";
import { ANALYST_NAME, buildPickPrompt, failureReason, formatPickText, generatePick } from "../_lib/chat/pick.js";
import { emailAdminFlag, emailAdminResult, emailBuyerCopy, emailBuyerFailed } from "../_lib/chat/email.js";
import type { ChatData, ChatIntent, ChatMarket, FantasyReply, FrozenRequest, PropStat, RequestHint, ResolveResult } from "../_lib/chat/types.js";

// Pick generation (web research) can take a minute or two. 300 s is the Hobby maximum with Fluid compute.
export const config = { maxDuration: 300 };

const MAX_MESSAGE_CHARS = 500;
const MAX_FLAG_CHARS = 500;
const GREETING =
  "I can write you an in-depth breakdown of any NFL game, side, total or player prop, with a betting lean included, or give you a free fantasy sit/start call. " +
  'Try "What side do you like in the Dallas game?" or "Start CeeDee Lamb or Justin Jefferson?"';

const MARKETS: ChatMarket[] = ["spread", "total", "moneyline", "prop"];
const STATS: PropStat[] = ["passingYards", "rushingYards", "receivingYards", "anytimeTd"];

export function parseHint(input: unknown): RequestHint | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (typeof o.gameId !== "string" || !/^\d{4}_\d{2}_[A-Z]{2,3}_[A-Z]{2,3}$/.test(o.gameId)) return null;
  if (!MARKETS.includes(o.market as ChatMarket)) return null;
  const hint: RequestHint = { gameId: o.gameId, market: o.market as ChatMarket };
  if (typeof o.playerId === "string" && o.playerId.length <= 40) hint.playerId = o.playerId;
  if (STATS.includes(o.propStat as PropStat)) hint.propStat = o.propStat as PropStat;
  if (o.pickMarket === true) hint.pickMarket = true;
  return hint;
}

/** Same-site path only, so Stripe never redirects buyers off joeknowsball.com. */
export function safeReturnPath(pagePath: unknown): string {
  return typeof pagePath === "string" && /^\/(?!\/)[A-Za-z0-9/_\-.]*$/.test(pagePath) ? pagePath.slice(0, 200) : "/";
}

type Reply = ResolveResult | FantasyReply | { kind: "confirmed"; text: string; request: FrozenRequest } | { kind: "info"; text: string };

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function actionOf(request: Request): string {
  return new URL(request.url).pathname.split("/").filter(Boolean).pop() ?? "";
}

/** Keeps work alive after the response on Vercel (same hook @vercel/functions' waitUntil uses). */
function waitUntil(promise: Promise<unknown>): boolean {
  const context = (globalThis as Record<symbol, { get?: () => { waitUntil?: (p: Promise<unknown>) => void } } | undefined>)[
    Symbol.for("@vercel/request-context")
  ]?.get?.();
  if (!context?.waitUntil) return false;
  context.waitUntil(promise);
  return true;
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const action = actionOf(request);
  if (action === "webhook") return handleWebhook(request);
  const body = await readJson(request);
  if (!body) return json({ error: "Invalid JSON" }, 400);
  if (action === "message") return handleMessage(request, body);
  if (action === "checkout") return handleCheckout(request, body);
  if (action === "flag") return handleFlag(body);
  return json({ error: "Not found" }, 404);
}

export async function GET(request: Request) {
  if (actionOf(request) === "pick") return handlePick(request);
  return json({ error: "Not found" }, 404);
}

// ---------- message (Part A) ----------

/** Fantasy answer, or null when the message is really about a bet. */
async function fantasyReply(
  request: Request,
  message: string,
  intent: ChatIntent,
  data: ChatData,
  afterFantasy: boolean,
  now: number,
): Promise<FantasyReply | null> {
  const isNfl = !intent.sport || intent.sport === "nfl";
  // Right after a fantasy reply, bare names ("Lamb or Nacua") or no topic at all continue that conversation.
  const mayContinue = afterFantasy && intent.teams.length === 0 && !intent.propStat && !detectMarket(normalize(message), false);
  if (!isNfl || !(intent.fantasy || mayContinue)) return null;
  const week = lineupWeek(data, now);
  // Protected preview deployments need the visitor's own cookie to read the site's data files.
  const cookie = process.env.VERCEL_ENV === "preview" ? request.headers.get("cookie") : null;
  const fantasy = week === null ? null : await loadFantasyData(new URL(request.url).origin, week, now, cookie);
  if (intent.fantasy) return answerFantasy(message, intent, data, fantasy, now);
  const named = intent.players?.length ? intent.players : scanFantasyMentions(message, fantasy?.players ?? []);
  if (named.length === 0 && !intent.offTopic) return null;
  return answerFantasy(message, { ...intent, players: named }, data, fantasy, now);
}

/** Swaps the saved line for the current one once a buyer is looking at a specific game line. */
async function withLiveLine(result: ResolveResult, data: ChatData, now: number, maxAgeMs: number): Promise<ResolveResult> {
  if (result.kind !== "confirm" || result.request.market === "prop") return result;
  const live = await withLiveLines(data, result.request.gameId, now, maxAgeMs);
  return live ? resolveHint(result.request.hint, live, now) : result;
}

async function handleMessage(request: Request, body: Record<string, unknown>) {
  const { visitorId, conversationId } = body;
  if (!isUuid(visitorId) || !isUuid(conversationId)) return json({ error: "Missing visitor or conversation id" }, 400);
  const action = body.action === "select" || body.action === "confirm" ? body.action : "message";
  const pagePath = typeof body.pagePath === "string" ? body.pagePath.slice(0, 200) : null;
  const now = Date.now();

  if (await isRateLimited(visitorId, now)) {
    return json(
      { reply: { kind: "info", text: "You've hit the free chat limit for now. Try again in a little while." }, rateLimited: true },
      429,
    );
  }

  const origin = new URL(request.url).origin;
  const logged: LoggedMessage[] = [];
  let reply: Reply;

  try {
    const data = await loadChatData(origin, now);

    if (action === "message") {
      const message = typeof body.message === "string" ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : "";
      if (!message) return json({ error: "Empty message" }, 400);
      logged.push({ conversationId, visitorId, role: "user", content: message, pagePath });
      const { intent, source } = await extractIntent(message, data);
      reply =
        (await fantasyReply(request, message, intent, data, body.afterFantasy === true, now)) ??
        (intent.offTopic ? { kind: "info", text: GREETING } : await withLiveLine(resolveIntent(intent, data, { pagePath, now }), data, now, CHAT_LINE_MAX_AGE_MS));
      logged.push({ conversationId, visitorId, role: "assistant", content: reply.text, payload: { reply, intent, intentSource: source }, pagePath });
    } else {
      const hint = parseHint(body.hint);
      if (!hint) return json({ error: "Invalid selection" }, 400);
      logged.push({ conversationId, visitorId, role: "event", content: action, payload: { hint }, pagePath });
      const maxAge = action === "confirm" ? CHECKOUT_LINE_MAX_AGE_MS : CHAT_LINE_MAX_AGE_MS;
      const resolved = await withLiveLine(resolveSelection(hint, data, now), data, now, maxAge);
      reply =
        action === "confirm" && resolved.kind === "confirm"
          ? {
              kind: "confirmed",
              text: `Locked in: ${resolved.request.awayTeam} @ ${resolved.request.homeTeam} — ${resolved.request.lineLabel}. Enter your email to check out: $1 for your first breakdown, $5 after that.`,
              request: resolved.request,
            }
          : resolved;
      logged.push({ conversationId, visitorId, role: "assistant", content: reply.text, payload: { reply }, pagePath });
    }
  } catch (error) {
    console.error("[api/chat/message]", error instanceof Error ? error.message : error);
    reply = { kind: "info", text: "I couldn't load today's lines just now. Please try again in a minute." };
  }

  await logConversationAndMessages(
    { id: conversationId, visitorId, pagePath, userAgent: request.headers.get("user-agent") },
    logged,
  );
  return json({ reply });
}

// ---------- checkout ----------

async function handleCheckout(request: Request, body: Record<string, unknown>) {
  const { visitorId, conversationId } = body;
  if (!isUuid(visitorId) || !isUuid(conversationId)) return json({ error: "Missing visitor or conversation id" }, 400);
  if (body.ageConfirmed !== true) return json({ error: "Please confirm you are 21 or older." }, 400);
  const email = normalizeEmail(body.email);
  if (!email) return json({ error: "Please enter a valid email." }, 400);
  const hint = parseHint(body.hint);
  if (!hint) return json({ error: "Invalid request" }, 400);
  // A wrong code stops here, so nobody expecting a free breakdown lands on a payment page.
  const promoCode = typeof body.promoCode === "string" ? body.promoCode.trim() : "";
  if (promoCode && !isValidPromoCode(promoCode)) return json({ error: "That promo code isn't valid. Check it, or clear it to pay by card." }, 400);
  const emailOptIn = body.emailOptIn === true;
  const returnPath = safeReturnPath(body.pagePath);
  const origin = new URL(request.url).origin;
  const now = Date.now();

  // Re-validate on the server: the game must still be upcoming with a live line.
  const data = await loadChatData(origin, now);
  const resolved = await withLiveLine(resolveSelection(hint, data, now), data, now, CHECKOUT_LINE_MAX_AGE_MS);
  if (resolved.kind !== "confirm") return json({ error: resolved.text }, 409);
  const frozen = resolved.request;
  // Never charge for a line the buyer has not seen: ask them to confirm the new one first.
  if (lineChanged(body.seenLine, frozen)) {
    const lostLive = Boolean((body.seenLine as Record<string, unknown>).checkedAt) && !frozen.line.checkedAt;
    const text = `${lostLive ? "I couldn't re-check the live line just now." : "The line moved before you checked out."} You have not been charged. ${resolved.text}`;
    return json({ error: text, reply: { ...resolved, text } }, 409);
  }

  if (promoCode) {
    try {
      if (await freeOrderLimitReached(now)) return json({ error: "Promo codes have hit their limit for today. Try again tomorrow, or clear the code to pay by card." }, 429);
      const orderId = randomUUID();
      const promoSessionId = newPromoSessionId();
      await insertOrder({ id: orderId, visitorId, conversationId, email, emailOptIn, priceCents: 0, request: frozen, pagePath: returnPath, promoSessionId });
      await logConversationAndMessages(
        { id: conversationId, visitorId, pagePath: returnPath, userAgent: request.headers.get("user-agent") },
        [{ conversationId, visitorId, role: "event", content: "checkout", payload: { orderId, priceCents: 0, request: frozen }, pagePath: returnPath }],
      );
      return json({ url: `${origin}${returnPath}?jkb_pick=${promoSessionId}`, priceCents: 0 });
    } catch (error) {
      console.error("[api/chat/checkout] promo order failed:", error instanceof Error ? error.message : error);
      return json({ error: "I couldn't start your free breakdown. You have not been charged. Please try again." }, 503);
    }
  }

  let paidCount: number;
  try {
    paidCount = await countPaidOrders(email);
  } catch (error) {
    console.error("[api/chat/checkout] orders unavailable:", error instanceof Error ? error.message : error);
    return json({ error: "Paid breakdowns aren't open yet. Please check back soon." }, 503);
  }
  const priceCents = priceForPaidCount(paidCount);
  const orderId = randomUUID();

  try {
    await insertOrder({ id: orderId, visitorId, conversationId, email, emailOptIn, priceCents, request: frozen, pagePath: returnPath });
    const session = await createCheckoutSession({
      orderId,
      email,
      priceCents,
      productName: `${ANALYST_NAME} game breakdown: ${frozen.awayTeam} @ ${frozen.homeTeam}`,
      description: `In-depth AI betting analysis: matchup edges, key stats, risks and a betting lean. Market: ${frozen.lineLabel}. For entertainment and information only; 21+.`,
      successUrl: `${origin}${returnPath}?jkb_pick={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}${returnPath}?jkb_checkout=cancelled`,
      metadata: {
        order_id: orderId,
        game_id: frozen.gameId,
        market: marketKey(frozen).slice(0, 100),
        line_label: frozen.lineLabel.slice(0, 450),
        hint: JSON.stringify(frozen.hint).slice(0, 450),
      },
    });
    await attachStripeSession(orderId, session.id);
    await logConversationAndMessages(
      { id: conversationId, visitorId, pagePath: returnPath, userAgent: request.headers.get("user-agent") },
      [{ conversationId, visitorId, role: "event", content: "checkout", payload: { orderId, priceCents, request: frozen }, pagePath: returnPath }],
    );
    if (!session.url) throw new Error("Stripe returned no checkout URL");
    return json({ url: session.url, priceCents });
  } catch (error) {
    console.error("[api/chat/checkout]", error instanceof Error ? error.message : error);
    return json({ error: "Checkout is unavailable right now. You have not been charged." }, 502);
  }
}

// ---------- pick generation (shared by webhook and pick poll) ----------

/** What the buyer is told when there is no breakdown: what it means for their money, and why. */
export function failedText(order: OrderRow, error: string | null, payment: "released" | "charged"): string {
  const opening = `I couldn't finish a complete breakdown for ${order.request.lineLabel}`;
  const why = `Why: ${failureReason(error)}.`;
  if (payment === "charged") {
    return `${opening}. ${why} Your payment had already gone through, so Joey has been notified and will make it right, including a refund if needed.`;
  }
  if (isFreeOrder(order)) return `${opening}. ${why} This one was free with your promo code, so you have not been charged. You're welcome to ask again.`;
  const price = `$${(order.price_cents / 100).toFixed(0)}`;
  return `${opening}, so you have not been charged. ${why} The ${price} hold on your card has been cancelled, though your bank may take a few days to stop showing it. You're welcome to ask again.`;
}

async function releaseOrder(order: OrderRow): Promise<"released" | "charged"> {
  return order.stripe_payment_intent ? releasePayment(order.stripe_payment_intent) : "released";
}

async function generateForOrder(order: OrderRow, origin: string): Promise<void> {
  const now = Date.now();
  const claimed = await claimGeneration(order.id, now);
  if (!claimed) return; // already delivered, or another request is generating it
  try {
    const data = await loadChatData(origin, now);
    const game = data.games.find((g) => g.gameId === claimed.game_id);
    const siteContext = game
      ? await buildSiteContext(claimed.request, game.homeAbbr, game.awayAbbr, origin, data, now)
      : "No additional site data available for this game.";
    const memory = await recentPicks(claimed.game_id, claimed.market_key, now, claimed.id);
    const prompt = buildPickPrompt(claimed.request, siteContext, memory, new Date(now));
    const { pick, model, errors } = await generatePick(prompt, claimed.request);
    if (errors.length) console.warn("[api/chat/pick] primary failed, used fallback:", errors.join(" | "));
    const pickText = formatPickText(claimed.request, pick);
    if (!(await saveDelivered(claimed.id, pick, pickText, model))) return;
    // Taken only after the breakdown is saved, so nobody is charged for one they can't open.
    let payment = isFreeOrder(claimed) ? "free (promo code)" : "charged";
    try {
      if (!isFreeOrder(claimed)) {
        if (!claimed.stripe_payment_intent) throw new Error("no payment id on the order");
        await capturePayment(claimed.stripe_payment_intent);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[api/chat/pick] capture failed:", message);
      payment = `NOT CHARGED, capture failed (${message}). To collect it, press Capture on the Stripe payment before the hold ends.`;
    }
    await Promise.all([emailAdminResult(claimed, { pickText, payment }), emailBuyerCopy(claimed, pickText, origin)]);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[api/chat/pick] generation failed:", message);
    // Unless this run marked it failed, another run may still deliver it: leave the hold alone (it lapses if unused).
    if (!(await saveFailed(claimed.id, message).catch(() => false))) return;
    try {
      const outcome = await releaseOrder(claimed);
      await Promise.all([
        emailAdminResult(claimed, { error: message, payment: isFreeOrder(claimed) ? "free (promo code)" : outcome === "released" ? "not charged, hold cancelled" : "ALREADY CHARGED, refund decision is yours" }),
        emailBuyerFailed(claimed, failedText(claimed, message, outcome)),
      ]);
    } catch (releaseError) {
      const detail = releaseError instanceof Error ? releaseError.message : String(releaseError);
      console.error("[api/chat/pick] hold release failed:", detail);
      await emailAdminResult(claimed, { error: message, payment: `hold not cancelled yet (${detail}). It ends by itself in about 7 days.` });
    }
  }
}

async function paidOrderFromSession(session: CheckoutSession) {
  return session.client_reference_id && isUuid(session.client_reference_id) && (await isPaymentSecured(session))
    ? { orderId: session.client_reference_id, sessionId: session.id, paymentIntent: session.payment_intent }
    : null;
}

async function handleWebhook(request: Request) {
  const raw = await request.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!verifyStripeSignature(raw, request.headers.get("stripe-signature"), secret, Math.floor(Date.now() / 1000))) {
    return json({ error: "Invalid signature" }, 400);
  }
  let event: { type?: string; data?: { object?: CheckoutSession } };
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return json({ received: true });
  }
  try {
    const paid = event.data?.object ? await paidOrderFromSession(event.data.object) : null;
    if (!paid) return json({ received: true });
    const order = await markPaid(paid.orderId, { sessionId: paid.sessionId, paymentIntent: paid.paymentIntent });
    if (order && (order.status === "paid" || order.status === "generating")) {
      const work = generateForOrder(order, new URL(request.url).origin);
      if (!waitUntil(work)) await work;
    }
    return json({ received: true });
  } catch (error) {
    console.error("[api/chat/webhook]", error instanceof Error ? error.message : error);
    return json({ error: "Temporary failure" }, 500); // Stripe retries
  }
}

async function handlePick(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("session_id");
  if (!isCheckoutSessionId(sessionId)) return json({ error: "Invalid session" }, 400);
  try {
    let order = await getOrderBySession(sessionId);
    if (!order) return json({ error: "Order not found" }, 404);

    if (order.status === "pending") {
      // The webhook may lag; confirm payment directly with Stripe.
      const paid = await paidOrderFromSession(await retrieveCheckoutSession(sessionId));
      if (paid && paid.orderId === order.id) order = (await markPaid(order.id, paid)) ?? order;
    }
    if (order.status === "paid" || order.status === "generating") {
      await generateForOrder(order, url.origin); // no-op unless this request wins the claim
      order = (await getOrderBySession(sessionId)) ?? order;
    }
    return json({
      status: order.status,
      lineLabel: order.request.lineLabel,
      matchup: `${order.request.awayTeam} @ ${order.request.homeTeam}`,
      pick: order.status === "delivered" ? order.pick : null,
      pickText: order.status === "delivered" ? order.pick_text : null,
      // Also cancels a hold that could not be cancelled when the breakdown failed.
      failedText: order.status === "failed" ? failedText(order, order.error, await releaseOrder(order)) : null,
      flagged: Boolean(order.flagged_at),
      // For counting sales (src/lib/chat/track.ts).
      orderId: order.id,
      priceCents: order.price_cents,
      repeatOrder: order.price_cents >= REPEAT_PICK_CENTS,
    });
  } catch (error) {
    console.error("[api/chat/pick]", error instanceof Error ? error.message : error);
    return json({ error: "Could not load your breakdown yet. Please refresh in a moment." }, 503);
  }
}

// ---------- flag ----------

async function handleFlag(body: Record<string, unknown>) {
  const sessionId = body.sessionId;
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, MAX_FLAG_CHARS) : "";
  if (!isCheckoutSessionId(sessionId)) return json({ error: "Invalid session" }, 400);
  if (!reason) return json({ error: "Please add a reason." }, 400);
  try {
    const order = await flagOrder(sessionId, reason);
    if (!order) return json({ error: "This breakdown was already flagged, or is not ready yet." }, 409);
    await emailAdminFlag(order, reason);
    return json({ ok: true });
  } catch (error) {
    console.error("[api/chat/flag]", error instanceof Error ? error.message : error);
    return json({ error: "Could not send the flag. Please try again." }, 503);
  }
}
