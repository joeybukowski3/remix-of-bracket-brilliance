/**
 * Newsletter signup (docs/features/nfl-jkb-breakdowns.md, "Newsletter").
 *
 * POST { email, source?, company? } -> adds the reader to the owner's Kit form through
 * Kit's v4 API: create (or update) the subscriber, then add them to the form, which
 * is what Kit documents for adding someone to a form by email. The Kit API key stays
 * on the server. Server env: KIT_API_KEY, KIT_FORM_ID. Until both are set this
 * answers 503 and stores nothing. `company` is a honeypot field that real readers
 * never fill in.
 */
import { newsletterSubscribeRequest } from "../../src/lib/newsletter.js";

const KIT_API = "https://api.kit.com/v4";

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.KIT_API_KEY;
  const formId = process.env.KIT_FORM_ID;
  if (!apiKey || !formId || !/^\d+$/.test(formId)) {
    return Response.json({ ok: false, error: "The newsletter is not set up yet." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Send a JSON body with an email." }, { status: 400 });
  }
  const parsed = newsletterSubscribeRequest(body);
  if (!parsed.ok) return Response.json({ ok: false, error: parsed.error }, { status: 400 });
  // Honeypot filled in: answer like a success so bots learn nothing, and store nothing.
  if (parsed.bot) return Response.json({ ok: true });

  const headers = { "Content-Type": "application/json", Accept: "application/json", "X-Kit-Api-Key": apiKey };
  try {
    const created = await fetch(`${KIT_API}/subscribers`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email_address: parsed.email, fields: parsed.source ? { signup_source: parsed.source } : undefined }),
    });
    if (!created.ok) return Response.json({ ok: false, error: "Signup failed. Please try again." }, { status: 502 });
    const added = await fetch(`${KIT_API}/forms/${formId}/subscribers`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email_address: parsed.email }),
    });
    if (!added.ok) return Response.json({ ok: false, error: "Signup failed. Please try again." }, { status: 502 });
  } catch {
    return Response.json({ ok: false, error: "Signup failed. Please try again." }, { status: 502 });
  }
  return Response.json({ ok: true });
}
