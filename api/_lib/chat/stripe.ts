// Minimal Stripe REST client for Chat Part B (no SDK dependency).
// Checkout session create/retrieve and webhook signature verification.

import { createHmac, timingSafeEqual } from "node:crypto";

const STRIPE_API = "https://api.stripe.com/v1";
const SIGNATURE_TOLERANCE_S = 300;

function secretKey(): string {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  return key;
}

/** Flattens nested objects into Stripe's form encoding: a[b][0][c]=v */
export function toStripeForm(value: Record<string, unknown>): URLSearchParams {
  const params = new URLSearchParams();
  const walk = (prefix: string, v: unknown) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((item, i) => walk(`${prefix}[${i}]`, item));
    else if (typeof v === "object") for (const [k, inner] of Object.entries(v)) walk(prefix ? `${prefix}[${k}]` : k, inner);
    else params.append(prefix, String(v));
  };
  walk("", value);
  return params;
}

async function stripeRequest<T>(path: string, init: { method: "GET" | "POST"; form?: Record<string, unknown>; idempotencyKey?: string }): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${secretKey()}` };
  if (init.form) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  const response = await fetch(`${STRIPE_API}${path}`, {
    method: init.method,
    headers,
    body: init.form ? toStripeForm(init.form).toString() : undefined,
  });
  const body = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!response.ok || !body) throw new Error(`Stripe ${path} HTTP ${response.status}: ${body?.error?.message ?? "no body"}`);
  return body;
}

export type CheckoutSession = {
  id: string;
  url: string | null;
  payment_status: "paid" | "unpaid" | "no_payment_required";
  status: "open" | "complete" | "expired";
  client_reference_id: string | null;
  payment_intent: string | null;
  amount_total: number | null;
  customer_details?: { email?: string | null } | null;
  metadata?: Record<string, string>;
};

export async function createCheckoutSession(input: {
  orderId: string;
  email: string;
  priceCents: number;
  productName: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<CheckoutSession> {
  return stripeRequest<CheckoutSession>("/checkout/sessions", {
    method: "POST",
    idempotencyKey: `chat-order-${input.orderId}`,
    form: {
      mode: "payment",
      customer_email: input.email,
      client_reference_id: input.orderId,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      // 30 minutes (Stripe's minimum): the frozen line should not sit open for a day.
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: input.priceCents,
            product_data: { name: input.productName, description: input.description },
          },
        },
      ],
      metadata: input.metadata,
      payment_intent_data: { metadata: input.metadata, description: input.productName },
    },
  });
}

export async function retrieveCheckoutSession(sessionId: string): Promise<CheckoutSession> {
  return stripeRequest<CheckoutSession>(`/checkout/sessions/${encodeURIComponent(sessionId)}`, { method: "GET" });
}

/** Verifies a Stripe-Signature header (t=...,v1=...) against the raw request body. */
export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, nowSeconds: number): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const timestamp = Number(parts.find(([k]) => k === "t")?.[1]);
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_S) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex"), "utf8");
  return signatures.some((sig) => {
    const given = Buffer.from(sig, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

export function isCheckoutSessionId(value: unknown): value is string {
  return typeof value === "string" && /^cs_(test_|live_)?[A-Za-z0-9]{10,200}$/.test(value);
}
