/**
 * Newsletter signup contract for the signup form and its server endpoint
 * (/api/newsletter/subscribe). The endpoint is not deployed yet: the site is at the
 * Vercel Hobby plan's 12-function limit, so it ships once a function slot is freed
 * (docs/features/nfl-jkb-breakdowns.md, "Newsletter"). The form stays hidden until
 * VITE_NEWSLETTER_ENABLED is "true", so readers never see a form that cannot deliver.
 */

export const NEWSLETTER_ENDPOINT = "/api/newsletter/subscribe";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SOURCE = /^[a-z0-9-]{1,40}$/;

export type NewsletterParse = { ok: true; email: string; source: string | null; bot: boolean } | { ok: false; error: string };

export function newsletterSubscribeRequest(body: unknown): NewsletterParse {
  if (!body || typeof body !== "object") return { ok: false, error: "Enter your email address." };
  const b = body as Record<string, unknown>;
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL.test(email)) return { ok: false, error: "Enter a valid email address." };
  const source = typeof b.source === "string" && SOURCE.test(b.source) ? b.source : null;
  const bot = typeof b.company === "string" && b.company.trim().length > 0;
  return { ok: true, email, source, bot };
}

export function isNewsletterEnabled(env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>): boolean {
  return env.VITE_NEWSLETTER_ENABLED === "true";
}
