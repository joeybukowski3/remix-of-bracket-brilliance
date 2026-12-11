/**
 * Email signup for the weekly JKB Pick of the Week newsletter. Renders nothing until
 * VITE_NEWSLETTER_ENABLED is "true" (see src/lib/newsletter.ts), so the site never
 * shows a form that cannot deliver.
 */
import { useId, useState, type FormEvent } from "react";
import { isNewsletterEnabled, NEWSLETTER_ENDPOINT } from "@/lib/newsletter";

type Tone = "light" | "dark";

export default function NewsletterSignup({
  source,
  tone = "light",
  title = "Get the JKB Pick of the Week by email",
  enabled = isNewsletterEnabled(),
}: {
  /** Where the form sits, recorded with the signup (letters, digits and dashes). */
  source: string;
  tone?: Tone;
  title?: string;
  /** Test hook; defaults to the environment flag. */
  enabled?: boolean;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  if (!enabled) return null;

  const dark = tone === "dark";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setState("sending");
    setMessage("");
    try {
      const response = await fetch(NEWSLETTER_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source, company }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (response.ok && body.ok) {
        setState("done");
        setMessage("You're in. Watch your inbox for the next Pick of the Week.");
        setEmail("");
      } else {
        setState("error");
        setMessage(body.error ?? "Signup failed. Please try again.");
      }
    } catch {
      setState("error");
      setMessage("Signup failed. Please try again.");
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      data-testid="newsletter-signup"
      className={`rounded-xl border p-4 ${dark ? "border-white/15 bg-white/8 text-white" : "border-slate-300 bg-white text-slate-900"}`}
    >
      <p id={`${id}-title`} className="text-sm font-black">{title}</p>
      <p className={`mt-1 text-[12px] leading-5 ${dark ? "text-white/80" : "text-slate-600"}`}>One email a week: the pick, the reasoning and the record. Free. Unsubscribe anytime.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-email`} className="sr-only">Email address</label>
        <input
          id={`${id}-email`}
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={state === "sending"}
          className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm ${dark ? "border-white/30 bg-white/10 text-white placeholder:text-white/60" : "border-slate-300 bg-white text-slate-900"}`}
        />
        {/* Honeypot: hidden from people and screen readers, filled in only by bots. */}
        <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" value={company} onChange={(e) => setCompany(e.target.value)} className="hidden" />
        <button
          type="submit"
          disabled={state === "sending"}
          className={`rounded-lg px-4 py-2 text-sm font-black ${dark ? "bg-cyan-300 text-[#04141a] hover:bg-cyan-200" : "bg-slate-900 text-white hover:bg-slate-700"} disabled:opacity-60`}
        >
          {state === "sending" ? "Signing up…" : "Sign up"}
        </button>
      </div>
      <p role="status" aria-live="polite" className={`mt-2 min-h-[1rem] text-[12px] font-semibold ${state === "error" ? (dark ? "text-red-200" : "text-red-700") : dark ? "text-cyan-100" : "text-emerald-800"}`}>
        {message}
      </p>
    </form>
  );
}
